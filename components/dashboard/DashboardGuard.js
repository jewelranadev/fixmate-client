"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { dashboardFor } from "@/lib/auth-helpers";
import Button from "@/components/ui/Button";
import ForbiddenState from "@/components/system/ForbiddenState";

// Which role each dashboard section belongs to. /dashboard/profile is open to everyone logged in.
const SECTION_ROLE = [
  ["/dashboard/customer", "customer"],
  ["/dashboard/technician", "technician"],
  ["/dashboard/admin", "admin"],
];

const isUnauthorizedError = (error) => error?.status === 401;

export default function DashboardGuard({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data, error, isPending, isRefetching, refetch } =
    authClient.useSession();
  const user = data?.user;

  // A non-401 error means the session check did not complete: a network blip,
  // a temporary server error, or an aborted request. That is "unknown", not
  // "signed out", so it must never trigger the Sign In redirect.
  const sessionUnknown = Boolean(error) && !isUnauthorizedError(error);

  // Only a completed check with no user (successful null result or an explicit
  // 401) definitively proves the visitor is signed out.
  const confirmedSignedOut = !isPending && !user && !sessionUnknown;

  const required = SECTION_ROLE.find(
    ([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  )?.[1];

  // Latch so a single signed-out state issues one redirect, not one per render.
  const redirectingRef = useRef(false);

  useEffect(() => {
    if (user) {
      redirectingRef.current = false;
      return;
    }
    if (!confirmedSignedOut || isRefetching) return;
    if (redirectingRef.current) return;
    redirectingRef.current = true;
    router.replace(`/sign-in?redirect=${encodeURIComponent(pathname)}`);
  }, [user, confirmedSignedOut, isRefetching, pathname, router]);

  if (isPending) {
    return (
      <p role="status" className="p-8 text-center text-sm">
        Checking your session…
      </p>
    );
  }

  // We could not verify the session. Never bounce a possibly signed-in user to
  // Sign In on a temporary failure: show a retry instead.
  if (!user && sessionUnknown) {
    return (
      <div role="alert" className="mx-auto max-w-md p-8 text-center text-sm">
        <p className="text-muted">
          We couldn&apos;t verify your session right now. Check your connection
          and try again.
        </p>
        <Button
          type="button"
          className="mt-4"
          loading={isRefetching}
          onClick={() => refetch?.()}
        >
          Try again
        </Button>
      </div>
    );
  }

  // Confirmed signed out: the effect above is sending us to Sign In.
  if (!user) {
    return (
      <p role="status" className="p-8 text-center text-sm">
        Redirecting to sign in…
      </p>
    );
  }

  if (required && user.role !== required) {
    return <ForbiddenState dashboardHref={dashboardFor(user.role)} />;
  }

  return children;
}
