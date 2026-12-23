// Sign-in outcomes shared by authorize() (server) and the login page (browser).

/** Thrown by authorize(); NextAuth hands the message back as the sign-in error. */
export const TOO_MANY_ATTEMPTS = "TooManyAttempts";
export const TOO_MANY_DEMOS = "TooManyDemos";
export const DEMOS_FULL = "DemosFull";

export function loginErrorMessage(code: string): string {
  return code === TOO_MANY_ATTEMPTS
    ? "Too many sign-in attempts. Please wait 15 minutes and try again."
    : "That email and password don't match. Please try again.";
}

export function demoErrorMessage(code: string): string {
  if (code === TOO_MANY_DEMOS) return "Too many demos were started from your network. Please try again in an hour.";
  if (code === DEMOS_FULL) return "A lot of people are trying Spotr right now. Please try again later.";
  return "Something went wrong on our side. Please try again.";
}

/** Back to the page that sent you to sign in, but only if it's inside the app. */
export function afterLogin(callbackUrl: string | null | undefined): string {
  try {
    // Resolved the way the browser will, so "//elsewhere" and "/dashboard/../x" can't slip through.
    const url = new URL(callbackUrl ?? "", "http://spotr.invalid");
    if (url.origin === "http://spotr.invalid" && /^\/dashboard(\/|$)/.test(url.pathname)) {
      return url.pathname + url.search + url.hash;
    }
  } catch {
    // Not a URL at all.
  }
  return "/dashboard";
}
