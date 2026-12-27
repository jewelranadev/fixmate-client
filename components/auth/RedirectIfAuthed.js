"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  dashboardFor,
  isAuthFlowActive,
  safeRedirect,
  subscribeAuthFlow,
} from "@/lib/auth-helpers";
import { AUTH_STATUS, useAuthUser } from "@/lib/use-auth-user";

export default function RedirectIfAuthed() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status, user } = useAuthUser();
  const navigatedRef = useRef(false);

  // Re-render when an auth flow starts or ends, even if the session store has
  // not changed. This lets us act when a submission's flow ends.
  const authFlowActive = useSyncExternalStore(
    subscribeAuthFlow,
    isAuthFlowActive,
    isAuthFlowActive,
  );

  useEffect(() => {
    // A sign-in/sign-up submission owns navigation while it is being
    // confirmed. Staying out of the way prevents a duplicate push + replace.
    if (authFlowActive) return;
    if (navigatedRef.current) return;
    if (status !== AUTH_STATUS.AUTHENTICATED || !user) return;

    navigatedRef.current = true;
    router.replace(
      safeRedirect(searchParams.get("redirect"), dashboardFor(user.role)),
    );
  }, [authFlowActive, status, user, router, searchParams]);

  return null;
}
