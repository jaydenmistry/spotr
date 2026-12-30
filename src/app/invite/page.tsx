"use client";

import { Address, PasswordLink } from "@/components/auth/PasswordLink";
import type { InviteDetails } from "@/lib/oneTimeLink";
import { ROLE_INFO } from "@/lib/roles";

/** Where an invite link lands. */
export default function InvitePage() {
  return (
    <PasswordLink<InviteDetails>
      api="/api/invites"
      what="invite"
      form={({ email, role, invitedBy }, signedInAs) => ({
        title: "Join your team",
        intro: <><Address>{invitedBy}</Address> invited you to Spotr. Set a password to get in.</>,
        submit: "Join",
        submitting: "Joining…",
        note: signedInAs
          ? `You're signed in ${signedInAs === "the demo" ? "to" : "as"} ${signedInAs}. Joining signs you in as ${email} instead.`
          : `You'll join as ${ROLE_INFO[role].one}. ${ROLE_INFO[role].about}`,
      })}
    />
  );
}
