"use client";

import { authClient } from "@/lib/auth-client";

export const AUTH_STATUS = Object.freeze({
  LOADING: "loading",
  AUTHENTICATED: "authenticated",
  UNAUTHENTICATED: "unauthenticated",
  UNKNOWN_ERROR: "unknown_error",
});

const initialsOf = (name) =>
  (name || "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("") || "U";

// Explicit 401 means the session is unauthorized.
const isUnauthorizedError = (error) => error?.status === 401;

export function useAuthUser() {
  const { data, error, isPending, isRefetching, refetch } =
    authClient.useSession();

  const u = data?.user;

  const user = u
    ? {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role || "customer",
        image: u.image || "",
        initials: initialsOf(u.name),
      }
    : null;

  const isLoading =
    Boolean(isPending) ||
    (Boolean(isRefetching) && !error && !user);

  let status;

  // Priority 1: Explicit unauthorized response.
  if (isUnauthorizedError(error)) {
    status = AUTH_STATUS.UNAUTHENTICATED;
  }

  // Priority 2: A cached, valid user wins over a transient background error.
  else if (user) {
    status = AUTH_STATUS.AUTHENTICATED;
  }

  // Priority 3: Network, server, or other unknown errors.
  else if (error) {
    status = AUTH_STATUS.UNKNOWN_ERROR;
  }

  // Priority 4: Session is still loading.
  else if (isLoading) {
    status = AUTH_STATUS.LOADING;
  }

  // Priority 5: Successful session read with no user.
  else {
    status = AUTH_STATUS.UNAUTHENTICATED;
  }

  return {
    // Backward compatibility
    user,
    isPending,

    // Shared authentication state
    status,
    isLoading,
    error: error ?? null,
    isRefetching: Boolean(isRefetching),
    refetch,
  };
}
