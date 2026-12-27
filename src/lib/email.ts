export const EMAIL_MAX_LENGTH = 254;

// Conservative on purpose: no characters that could add mailto: headers
// (?, &, quotes, angle brackets) when someone clicks a stored address.
const EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/** The address as it's stored and compared, or null if it isn't one. */
export function parseEmail(value: unknown): string | null {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= EMAIL_MAX_LENGTH && EMAIL_PATTERN.test(email) ? email : null;
}
