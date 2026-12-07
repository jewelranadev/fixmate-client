"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { dashboardFor, safeRedirect } from "@/lib/auth-helpers";
import { validateSignIn } from "@/lib/validators";
import SignInForm from "./SignInForm";

// The cookie is set on the sign-in response, so the very next session read can
// still be empty on a slow connection. Confirm it a few times before deciding.
const SESSION_CONFIRM_ATTEMPTS = 4;
const SESSION_CONFIRM_DELAY_MS = 150;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Read the session back from the server after sign-in.
// - `user` set: the session is confirmed and usable.
// - `user` null, `error` null: every read succeeded but had no user (signed out).
// - `user` null, `error` set: the reads failed, so we cannot tell either way.
async function readSession() {
  let lastError = null;

  for (let attempt = 0; attempt < SESSION_CONFIRM_ATTEMPTS; attempt += 1) {
    if (attempt > 0) await wait(SESSION_CONFIRM_DELAY_MS);
    const { data, error } = await authClient.getSession();
    if (data?.user) return { user: data.user, error: null };
    if (error) {
      lastError = error;
      continue;
    }
    // A successful read with no user may just be a cookie that has not landed
    // yet; retry, then treat the final empty read as definitively signed out.
    if (attempt === SESSION_CONFIRM_ATTEMPTS - 1) return { user: null, error: null };
  }

  return { user: null, error: lastError };
}

export default function SignInClient() {
  const searchParams = useSearchParams();
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = {
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    };

    const found = validateSignIn(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setIsSubmitting(true);
    const { data, error } = await authClient.signIn.email({
      email: values.email.trim(),
      password: values.password,
    });

    if (error) {
      setIsSubmitting(false);
      toast.error("Invalid email or password");
      return;
    }

    // Only leave this page once the browser can actually read the new session.
    const { user: confirmedUser, error: confirmError } = await readSession();
    // If the read-back failed we still have the user from the sign-in response.
    const user = confirmedUser ?? (confirmError ? data?.user : null);

    if (!user) {
      setIsSubmitting(false);
      toast.error("We couldn't finish signing you in. Please try again.");
      return;
    }

    toast.success("Signed in successfully");

    // Full page load so the first protected request carries the fresh cookie
    // and the server layout can verify the session immediately.
    window.location.assign(
      safeRedirect(searchParams.get("redirect"), dashboardFor(user.role))
    );
  }

  return <SignInForm onSubmit={handleSubmit} errors={errors} isSubmitting={isSubmitting} />;
}
