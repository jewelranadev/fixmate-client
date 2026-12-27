"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AUTH_STATUS, useAuthUser } from "@/lib/use-auth-user";
import { dashboardFor } from "@/lib/auth-helpers";
import Button from "@/components/ui/Button";
import ForbiddenState from "@/components/system/ForbiddenState";

// Which role each dashboard section belongs to. /dashboard/profile is open to everyone logged in.
const SECTION_ROLE = [
  ["/dashboard/customer", "customer"],
  ["/dashboard/technician", "technician"],
  ["/dashboard/admin", "admin"],
];

// Bounded redirect attempts: an interrupted router.replace() (or a router that
// never navigates) must not block a later attempt, but a broken router must not
// cause an endless redirect loop either.
const REDIRECT_RETRY_MS = 1000;
const MAX_REDIRECT_ATTEMPTS = 2;

export default function DashboardGuard({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, status, refetch, isRefetching } = useAuthUser();

  const required = SECTION_ROLE.find(
    ([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  )?.[1];

  const signInHref = `/sign-in?redirect=${encodeURIComponent(pathname)}`;

  // Attempt budget for the current sign-in destination. Cleared whenever the
  // guard leaves the unauthenticated state, and re-budgeted when the destination
  // changes, so a failed or interrupted replace is never permanently latched.
  const redirectRef = useRef({ pathname: null, attempts: 0 });

  useEffect(() => {
    if (status !== AUTH_STATUS.UNAUTHENTICATED) {
      redirectRef.current = { pathname: null, attempts: 0 };
      return;
    }

    if (redirectRef.current.pathname !== pathname) {
      redirectRef.current = { pathname, attempts: 0 };
    }

    let timer;

    const attemptRedirect = () => {
      const state = redirectRef.current;
      // Destination changed while a retry was pending: drop this chain.
      if (state.pathname !== pathname) return;
      if (state.attempts >= MAX_REDIRECT_ATTEMPTS) return;

      state.attempts += 1;
      router.replace(signInHref);

      // router.replace() is fire-and-forget: it returns no promise and reports
      // no failure. Retry once in case the navigation was interrupted; a
      // successful navigation unmounts this guard, and the cleanup clears the
      // pending timer so the stale retry cannot fire.
      if (state.attempts < MAX_REDIRECT_ATTEMPTS) {
        timer = setTimeout(attemptRedirect, REDIRECT_RETRY_MS);
      }
    };

    attemptRedirect();

    return () => clearTimeout(timer);
  }, [status, pathname, signInHref, router]);

  // Better Auth's refetch() resolves to undefined and reports HTTP failures via
  // the session store (it does not reject for a 401/500 response). It is still
  // awaited inside try/catch so a rejected promise cannot become an unhandled
  // rejection; the original `status`/`error` from useAuthUser stays visible.
  const handleRetry = async () => {
    try {
      await refetch?.();
    } catch (error) {
      console.error("Session retry failed:", error);
    }
  };

  if (status === AUTH_STATUS.LOADING) {
    return (
      <p role="status" className="p-8 text-center text-sm">
        Checking your session...
      </p>
    );
  }

  if (status === AUTH_STATUS.UNAUTHENTICATED) {
    return (
      <div role="status" className="mx-auto max-w-md p-8 text-center text-sm">
        <p className="text-muted">Redirecting to sign in...</p>
        <div className="mt-4 flex items-center justify-center">
          {/* Manual fallback if both automatic attempts were interrupted. */}
          <Button href={signInHref} variant="ghost">
            Go to sign in
          </Button>
        </div>
      </div>
    );
  }

  if (status === AUTH_STATUS.UNKNOWN_ERROR) {
    return (
      <div role="alert" className="mx-auto max-w-md p-8 text-center text-sm">
        <p className="text-muted">
          We couldn&apos;t verify your session right now. Check your connection
          and try again.
        </p>
        <div className="mt-4 flex items-center justify-center gap-3">
          <Button
            type="button"
            loading={isRefetching}
            onClick={handleRetry}
          >
            Try again
          </Button>
          <Button href="/sign-in" variant="ghost">
            Go to sign in
          </Button>
        </div>
      </div>
    );
  }

  if (status === AUTH_STATUS.AUTHENTICATED && user) {
    if (required && user.role !== required) {
      return <ForbiddenState dashboardHref={dashboardFor(user.role)} />;
    }

    return children;
  }

  // Defensive fallback: the contract should be exhaustive, but never render
  // protected children without a confirmed user.
  return (
    <p role="status" className="p-8 text-center text-sm">
      Checking your session...
    </p>
  );
}
