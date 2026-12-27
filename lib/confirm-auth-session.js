// Client-side session confirmation used after sign-in/sign-up.
//
// Better Auth sets the session cookie during the auth request, but the shared
// useSession()/useAuthUser() store updates asynchronously. Reading /get-session
// here gives a definitive, cookie-backed answer before we navigate.
//
// Only an explicit HTTP 401 means "signed out"; timeouts, network and server
// failures are reported as `unknown_error` and must not send the user back to
// sign-in.

import { authClient } from "@/lib/auth-client";

export const CONFIRM_STATUS = Object.freeze({
  AUTHENTICATED: "authenticated",
  UNAUTHENTICATED: "unauthenticated",
  UNKNOWN_ERROR: "unknown_error",
});

const ATTEMPTS = 5;
const RETRY_DELAY_MS = 300;
// Cap each request so an unresponsive server becomes a retryable failure
// instead of hanging the form forever.
const REQUEST_TIMEOUT_MS = 2500;
// Cap the whole confirmation (all attempts and delays).
const OVERALL_TIMEOUT_MS = 6000;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function confirmAuthSession() {
  const deadline = Date.now() + OVERALL_TIMEOUT_MS;
  let sawFailure = false;
  let lastError = null;

  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      // Out of time without a definitive answer.
      sawFailure = true;
      break;
    }

    let result = null;

    try {
      result = await authClient.getSession({
        // better-fetch only applies a timeout when no signal is passed, which
        // is the case for this direct route call. An abort rejects, so it is
        // caught below as a transient failure.
        fetchOptions: { timeout: Math.min(REQUEST_TIMEOUT_MS, remaining) },
      });
    } catch (error) {
      // Network-level failures and aborts reject instead of returning
      // { data, error }; treat them as transient.
      sawFailure = true;
      lastError = error;
    }

    if (result?.data?.user) {
      return {
        status: CONFIRM_STATUS.AUTHENTICATED,
        data: result.data,
        error: null,
      };
    }

    if (result?.error) {
      sawFailure = true;
      lastError = result.error;

      // 401 is the only definitive "not signed in" answer.
      if (result.error.status === 401) {
        return {
          status: CONFIRM_STATUS.UNAUTHENTICATED,
          data: null,
          error: result.error,
        };
      }
    }

    if (attempt < ATTEMPTS - 1) {
      const delay = Math.min(RETRY_DELAY_MS, Math.max(0, deadline - Date.now()));
      if (delay > 0) await wait(delay);
    }
  }

  // A transient failure (including a timeout) was seen during the window:
  // never report signed out.
  if (sawFailure) {
    return {
      status: CONFIRM_STATUS.UNKNOWN_ERROR,
      data: null,
      error: lastError,
    };
  }

  // Every read completed and returned no user: the session did not persist.
  return { status: CONFIRM_STATUS.UNAUTHENTICATED, data: null, error: null };
}
