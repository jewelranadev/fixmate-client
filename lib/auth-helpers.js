const DASHBOARDS = {
  customer: "/dashboard/customer",
  technician: "/dashboard/technician",
  admin: "/dashboard/admin",
};

export const dashboardFor = (role) => DASHBOARDS[role] ?? DASHBOARDS.customer;

// Better Auth 1.7.x returns HTTP failures as
// { error: { status, statusText, code?, message? } }. Classify them centrally
// so both auth forms agree, and never render the server-provided `message`.
export const AUTH_ERROR_KIND = {
  INVALID_CREDENTIALS: "invalid-credentials",
  SERVER: "server",
  UNKNOWN: "unknown",
};

export const classifyAuthError = (error) => {
  const status = Number(error?.status);

  if (error?.code === "INVALID_EMAIL_OR_PASSWORD" || status === 401) {
    return AUTH_ERROR_KIND.INVALID_CREDENTIALS;
  }

  if (Number.isInteger(status) && status >= 500 && status <= 599) {
    return AUTH_ERROR_KIND.SERVER;
  }

  return AUTH_ERROR_KIND.UNKNOWN;
};

const FALLBACK_ORIGIN = "http://localhost";

const currentOrigin = () => {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return FALLBACK_ORIGIN;
};

// Backslash is treated as "/" by the WHATWG URL parser, and ASCII control
// characters (tab, LF, CR, ...) are stripped from URLs. Both let a value such
// as "/\evil.com" or "/<tab>/evil.com" resolve to another origin, so reject
// them before parsing.
const hasUnsafeCharacters = (value) => {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 0x5c || code < 0x20 || code === 0x7f) return true;
  }
  return false;
};

// Post-auth redirects must not land back on an auth page, or the user can
// bounce between the dashboard and sign-in. Trailing slashes (and encoded
// equivalents) are treated the same as the plain path.
const AUTH_PAGE_PATH = /^\/(?:sign-in|sign-up)\/?$/;

const isAuthPagePath = (pathname) => {
  if (AUTH_PAGE_PATH.test(pathname)) return true;
  try {
    return AUTH_PAGE_PATH.test(decodeURIComponent(pathname));
  } catch {
    return false;
  }
};

// Only allow in-site paths. External URLs, protocol-relative URLs
// ("//evil.com"), backslashes, control characters and anything that resolves
// to a different origin fall back. Legitimate paths keep query and hash.
export const safeRedirect = (target, fallback) => {
  if (typeof target !== "string") return fallback;

  // Must be an absolute path, but not protocol-relative ("//host").
  if (!target.startsWith("/") || target.startsWith("//")) return fallback;

  if (hasUnsafeCharacters(target)) return fallback;

  try {
    const origin = currentOrigin();
    const resolved = new URL(target, origin);
    if (resolved.origin !== origin) return fallback;
    // Never send a freshly authenticated user back to an auth page.
    if (isAuthPagePath(resolved.pathname)) return fallback;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
};

// Coordinates a single navigation owner across sign-in/sign-up.
//
// The auth clients begin a flow when a submission starts and end it when the
// attempt fails or the page unmounts. RedirectIfAuthed stays out of the way
// while any flow is active, so only one component navigates.
const authFlowListeners = new Set();
let activeAuthFlows = 0;

const notifyAuthFlowListeners = () => {
  for (const listener of authFlowListeners) listener();
};

// Lets RedirectIfAuthed react when a flow ends even if the session store has
// not changed. A plain subscription keeps this dependency-free.
export const subscribeAuthFlow = (listener) => {
  authFlowListeners.add(listener);
  return () => {
    authFlowListeners.delete(listener);
  };
};

export const isAuthFlowActive = () => activeAuthFlows > 0;

export const beginAuthFlow = () => {
  activeAuthFlows += 1;
  notifyAuthFlowListeners();

  let ended = false;

  // `end` notifies subscribers (used on failures, so other auth UI can react).
  // `endSilent` is used on unmount, when nobody needs to be notified.
  const finish = (notify) => {
    if (ended) return;
    ended = true;
    activeAuthFlows = Math.max(0, activeAuthFlows - 1);
    if (notify) notifyAuthFlowListeners();
  };

  return {
    end: () => finish(true),
    endSilent: () => finish(false),
  };
};
