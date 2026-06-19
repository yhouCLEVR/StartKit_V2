// Map Better Auth error codes to user-friendly strings used by the
// sign-in / sign-up forms. The Better Auth client surfaces errors in a few
// shapes depending on the call site (thrown Error with a `.code`, a
// `{ data, error }` return, or a response body parsed by the React plugin),
// so we sniff each layer rather than rely on one.
//
// Unknown codes fall back to the server message when available, otherwise
// the supplied generic fallback. The aim is: never swallow the reason.

type MaybeAuthError = {
  code?: string;
  message?: string;
  body?: { code?: string; message?: string };
  status?: number;
  statusText?: string;
  error?: { code?: string; message?: string };
};

const COPY: Record<string, string> = {
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:
    "An account with this email already exists. Try signing in instead.",
  INVALID_EMAIL: "Please enter a valid email address.",
  INVALID_EMAIL_OR_PASSWORD: "Invalid email or password.",
  PASSWORD_TOO_SHORT: "Password must be at least 8 characters.",
  PASSWORD_TOO_LONG: "Password is too long.",
  INVALID_PASSWORD: "That password isn't valid.",
  EMAIL_NOT_VERIFIED:
    "Please verify your email address before signing in.",
  USER_NOT_FOUND: "No account found for that email.",
  ACCOUNT_NOT_LINKED:
    "This email is registered with a different sign-in method.",
  TOO_MANY_REQUESTS: "Too many attempts. Please wait a moment and try again.",
};

export function formatAuthError(err: unknown, fallback: string): string {
  const e = (err ?? {}) as MaybeAuthError;
  const code = e.code ?? e.body?.code ?? e.error?.code;
  if (code && COPY[code]) return COPY[code];
  const msg = e.message ?? e.body?.message ?? e.error?.message;
  if (msg) return msg;
  return fallback;
}
