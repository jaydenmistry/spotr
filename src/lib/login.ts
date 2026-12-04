// Sign-in outcomes shared by authorize() (server) and the login page (browser).

/** Thrown by authorize(); NextAuth hands the message back as the sign-in error. */
export const TOO_MANY_ATTEMPTS = "TooManyAttempts";

export function loginErrorMessage(code: string): string {
  return code === TOO_MANY_ATTEMPTS
    ? "Too many sign-in attempts. Please wait 15 minutes and try again."
    : "That email and password don't match. Please try again.";
}

/** Back to the page that sent you to sign in, but only if it's inside the app. */
export function afterLogin(callbackUrl: string | null | undefined): string {
  return callbackUrl && /^\/dashboard(?:[/?#]|$)/.test(callbackUrl) ? callbackUrl : "/dashboard";
}
