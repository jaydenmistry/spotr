"use client";

import { Address, PasswordLink } from "@/components/auth/PasswordLink";
import type { ResetDetails } from "@/lib/oneTimeLink";

/** Where a password reset link lands. */
export default function ResetPage() {
  return (
    <PasswordLink<ResetDetails>
      api="/api/resets"
      what="reset link"
      form={({ email, madeBy, linksMade }, signedInAs) => ({
        title: "Set a new password",
        intro: <><Address>{madeBy}</Address> made this link so you can get back into Spotr.</>,
        submit: "Save and sign in",
        submitting: "Saving…",
        note: `${
          // Like an admin checking the link they just made.
          signedInAs && signedInAs !== email
            ? `You're signed in ${signedInAs === "the demo" ? "to" : "as"} ${signedInAs}. Saving changes ${email}'s password and signs you in as them.`
            : "This signs you out everywhere else."
        }${linksMade > 0 ? ` ${linksMade === 1 ? "A link" : `${linksMade} links`} you made for someone else will stop working too.` : ""}`,
      })}
    />
  );
}
