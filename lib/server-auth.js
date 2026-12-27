import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { auth } from "@/lib/auth";

// Server-side session read for App Router layouts/pages.
// - authenticated: verified session exists
// - unauthenticated: no valid session (or explicit 401)
// - unknown_error: transient/server failure; must NOT be treated as sign-out
export const SERVER_AUTH_STATUS = Object.freeze({
  AUTHENTICATED: "authenticated",
  UNAUTHENTICATED: "unauthenticated",
  UNKNOWN_ERROR: "unknown_error",
});

const isUnauthorizedError = (error) => error?.status === 401;

export async function getServerAuthSession() {
  try {
    const session = await auth.api.getSession({ headers: await headers() });

    if (session?.user) {
      return { status: SERVER_AUTH_STATUS.AUTHENTICATED, session, error: null };
    }

    return { status: SERVER_AUTH_STATUS.UNAUTHENTICATED, session: null, error: null };
  } catch (error) {
    // Preserve Next.js control-flow/prerender bailouts (e.g. headers() during
    // Cache Components/PPR prerender). Swallowing them logs false failures.
    unstable_rethrow(error);

    if (isUnauthorizedError(error)) {
      return {
        status: SERVER_AUTH_STATUS.UNAUTHENTICATED,
        session: null,
        error,
      };
    }

    console.error("Server session lookup failed:", error);
    return {
      status: SERVER_AUTH_STATUS.UNKNOWN_ERROR,
      session: null,
      error,
    };
  }
}
