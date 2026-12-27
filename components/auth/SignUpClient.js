"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { CONFIRM_STATUS, confirmAuthSession } from "@/lib/confirm-auth-session";
import {
  AUTH_ERROR_KIND,
  beginAuthFlow,
  classifyAuthError,
  dashboardFor,
  safeRedirect,
} from "@/lib/auth-helpers";
import { AUTH_STATUS, useAuthUser } from "@/lib/use-auth-user";
import { validateSignUp } from "@/lib/validators";
import SignUpForm from "./SignUpForm";

const SUCCESS_MESSAGE = "Account created successfully";
// Upper bound on waiting for the shared store to report AUTHENTICATED.
const STORE_SYNC_TIMEOUT_MS = 3000;

const CONNECTION_ERROR_MESSAGE =
  "Connection error. Check your connection and try again.";

const CREATE_ACCOUNT_ERROR_MESSAGE =
  "We couldn't create your account. Please try again.";

const AUTH_ERROR_MESSAGES = {
  // Sign-up is never rejected for bad credentials, so a 401 (for example from
  // a proxy in front of the API) gets the generic fallback instead of a
  // misleading "invalid email or password".
  [AUTH_ERROR_KIND.INVALID_CREDENTIALS]: CREATE_ACCOUNT_ERROR_MESSAGE,
  [AUTH_ERROR_KIND.SERVER]: "Temporary server error. Please try again.",
  [AUTH_ERROR_KIND.UNKNOWN]: CREATE_ACCOUNT_ERROR_MESSAGE,
  emailTaken:
    "An account with this email already exists. Try signing in instead.",
  invalidEmail: "Enter a valid email address.",
  invalidPassword: "Check your password and try again.",
};

const messageForAuthError = (error) => {
  const code = error?.code;

  if (
    code === "USER_ALREADY_EXISTS" ||
    code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
  ) {
    return AUTH_ERROR_MESSAGES.emailTaken;
  }

  if (code === "INVALID_EMAIL") return AUTH_ERROR_MESSAGES.invalidEmail;

  if (
    code === "INVALID_PASSWORD" ||
    code === "PASSWORD_TOO_SHORT" ||
    code === "PASSWORD_TOO_LONG"
  ) {
    return AUTH_ERROR_MESSAGES.invalidPassword;
  }

  return (
    AUTH_ERROR_MESSAGES[classifyAuthError(error)] ??
    CREATE_ACCOUNT_ERROR_MESSAGE
  );
};

export default function SignUpClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status, refetch } = useAuthUser();
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ status: "idle", message: "" });
  // Set only after the cookie-backed session is confirmed; navigation then
  // waits for the shared store to report AUTHENTICATED.
  const [pendingNav, setPendingNav] = useState(null);

  // Refs block duplicate work synchronously, before React re-renders.
  const submittingRef = useRef(false);
  const navigatedRef = useRef(false);
  const mountedRef = useRef(false);
  const flowEndRef = useRef(null);
  const storeTimerRef = useRef(null);

  const endFlow = () => {
    if (flowEndRef.current) {
      flowEndRef.current.end();
      flowEndRef.current = null;
    }
  };

  const unlock = () => {
    submittingRef.current = false;
    if (mountedRef.current) setIsSubmitting(false);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (storeTimerRef.current) {
        clearTimeout(storeTimerRef.current);
        storeTimerRef.current = null;
      }
      if (flowEndRef.current) {
        flowEndRef.current.endSilent();
        flowEndRef.current = null;
      }
    };
  }, []);

  // Single navigation owner while a submission is active. The cookie-backed
  // confirmation has already happened before pendingNav is set, and the shared
  // store must independently report AUTHENTICATED.
  useEffect(() => {
    if (!pendingNav) return;
    if (status !== AUTH_STATUS.AUTHENTICATED) return;
    if (navigatedRef.current || !mountedRef.current) return;

    navigatedRef.current = true;
    if (storeTimerRef.current) {
      clearTimeout(storeTimerRef.current);
      storeTimerRef.current = null;
    }

    toast.success(pendingNav.successMessage);
    router.push(pendingNav.target);
    router.refresh();
  }, [pendingNav, status, router]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submittingRef.current || navigatedRef.current) return;

    const form = new FormData(event.currentTarget);
    const values = {
      name: String(form.get("name") ?? ""),
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
      role: String(form.get("role") ?? "customer"),
    };

    const found = validateSignUp(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    submittingRef.current = true;
    setIsSubmitting(true);
    setFeedback({ status: "idle", message: "" });
    flowEndRef.current = beginAuthFlow();

    let result;

    try {
      result = await authClient.signUp.email({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
        role: values.role,
      });
    } catch {
      if (!mountedRef.current) {
        endFlow();
        return;
      }
      unlock();
      endFlow();
      setFeedback({
        status: "error",
        message: CONNECTION_ERROR_MESSAGE,
      });
      return;
    }

    if (!mountedRef.current) {
      endFlow();
      return;
    }

    if (result?.error) {
      unlock();
      endFlow();
      toast.error(messageForAuthError(result.error));
      return;
    }

    // Sign-up auto-signs-in by default and sets the session cookie. Confirm
    // the cookie-backed session, then wait for the shared store.
    const confirmation = await confirmAuthSession();

    if (!mountedRef.current) {
      endFlow();
      return;
    }

    if (confirmation.status !== CONFIRM_STATUS.AUTHENTICATED) {
      unlock();
      endFlow();

      if (confirmation.status === CONFIRM_STATUS.UNAUTHENTICATED) {
        setFeedback({
          status: "error",
          message:
            "Your account was created, but we couldn't sign you in. Please use the sign-in page.",
        });
      } else {
        setFeedback({
          status: "error",
          message:
            "Your account may already have been created, but we couldn't confirm your session because of a temporary problem. Please wait a moment and sign in instead of submitting this form again.",
        });
      }
      return;
    }

    // Use the confirmed, server-assigned role for the fallback destination.
    const fallback = dashboardFor(confirmation.data?.user?.role);
    const target = safeRedirect(searchParams.get("redirect"), fallback);

    setPendingNav({ target, successMessage: SUCCESS_MESSAGE });

    // Nudge the atom, but never treat this promise as proof: it can resolve on
    // an abort without updating the store. Navigation is gated on `status`.
    try {
      refetch?.();
    } catch {
      // Non-fatal: the session signal also refreshes the store.
    }

    if (storeTimerRef.current) clearTimeout(storeTimerRef.current);
    storeTimerRef.current = setTimeout(() => {
      storeTimerRef.current = null;
      if (navigatedRef.current) return;

      // The cookie session is valid but the shared store did not catch up.
      // Stay put (never bounce to sign-in) and let the user retry.
      setPendingNav(null);
      unlock();
      endFlow();
      if (mountedRef.current) {
        setFeedback({
          status: "error",
          message:
            "You're signed in, but the app couldn't finish loading your session. Please refresh the page.",
        });
      }
    }, STORE_SYNC_TIMEOUT_MS);
  }

  return (
    <SignUpForm
      onSubmit={handleSubmit}
      errors={errors}
      status={feedback.status}
      message={feedback.message}
      isSubmitting={isSubmitting}
    />
  );
}
