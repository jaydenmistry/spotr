"use client";

import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { AnimatePresence } from "motion/react";
import { Mail, RefreshCw, Users } from "lucide-react";
import { useSession } from "next-auth/react";
import { INVITE_EMAIL_ID, InviteForm, InviteLink } from "@/components/dashboard/team/InviteCard";
import { TeamRow, type RowAction } from "@/components/dashboard/team/TeamRow";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Toast } from "@/components/ui/Toast";
import { expiresLabel, inviteLink } from "@/lib/invite";
import { ROLE_INFO, type Role } from "@/lib/roles";
import { focusWhenReady } from "@/lib/shortcuts";
import type { Team } from "@/lib/team";

const NOTICE_MS = 5000;

const fetchTeam = () => axios.get<Team>("/api/team").then(({ data }) => data);
const errorText = (error: unknown) =>
  (axios.isAxiosError(error) && (error.response?.data as { error?: string } | undefined)?.error) || "That didn't save. Check your connection and try again.";

const plural = (count: number, thing: string) => `${count} ${thing}${count === 1 ? "" : "s"}`;
const sentence = (parts: string[]) => new Intl.ListFormat("en-GB").format(parts);

export default function TeamPage() {
  const demo = useSession().data?.user?.demo === true;
  const [team, setTeam] = useState<Team | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [link, setLink] = useState<{ email: string; url: string; replaced: boolean } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const peopleRef = useRef<HTMLHeadingElement>(null);
  const waitingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let active = true;
    fetchTeam().then(
      (data) => active && setTeam(data),
      (problem) => {
        console.error("Failed to load the team", problem);
        if (active) setFailed(true);
      }
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const retry = () => {
    setFailed(false);
    setAttempt((count) => count + 1);
  };

  /** Makes a change, then reads the team back, so the page always shows what the server has. */
  const change = async (request: () => Promise<unknown>, done: string): Promise<string | null> => {
    let message = done;
    try {
      await request();
    } catch (problem) {
      // Someone else got there first. The row is about to go, so the reason can't stay on it.
      if (!axios.isAxiosError(problem) || problem.response?.status !== 404) return errorText(problem);
      message = errorText(problem);
    }
    await fetchTeam().then(setTeam, () => {
      message = `${message} The list didn't refresh, so reload the page to see it.`;
    });
    setNotice(message);
    return null;
  };

  /** A change that takes its row away, along with the button the keyboard was on. It goes to the top of that list instead. */
  const remove = async (list: "people" | "waiting", request: () => Promise<unknown>, done: string) => {
    const problem = await change(request, done);
    // The waiting list itself is gone once it's empty.
    if (!problem) ((list === "waiting" && waitingRef.current) || peopleRef.current)?.focus({ preventScroll: true });
    return problem;
  };

  const createLink = async (email: string, role: Role): Promise<string | null> => {
    try {
      const { data } = await axios.post<{ email: string; token: string }>("/api/team/invites", { email, role });
      const replaced = team?.invites.some((invite) => invite.email === data.email) ?? false;
      setLink({ email: data.email, url: inviteLink(window.location.origin, data.token), replaced });
      await fetchTeam().then(setTeam, () => {});
      return null;
    } catch (problem) {
      return errorText(problem);
    }
  };

  const finishInvite = () => {
    setLink(null);
    focusWhenReady(INVITE_EMAIL_ID);
  };

  const personActions = ({ id, email, role, openCars }: Team["people"][number]): RowAction[] => {
    const invitesMade = team?.invites.filter(({ invitedBy }) => invitedBy === email).length ?? 0;
    // Whoever runs Spotr can't be removed, so the warning would be wrong for them.
    const safe = team?.people.some((person) => person.you && person.locked);
    const cancelsInvites = invitesMade > 0 ? [`cancel the ${plural(invitesMade, "invite")} they made`] : [];
    const setRole = (next: Role, done: string) => () => change(() => axios.patch("/api/team", { id, role: next }), done);
    return [
      role === "admin"
        ? {
            label: "Make member",
            run: setRole("member", `${email} is now a member.`),
            confirm: invitesMade > 0 ? { question: `This will also ${sentence(cancelsInvites)}.`, label: "Make member" } : undefined,
          }
        : {
            label: "Make admin",
            run: setRole("admin", `${email} is now an admin.`),
            confirm: { question: safe ? "They could invite and remove people too." : "They could remove people too, including you.", label: "Make admin" },
          },
      {
        label: "Remove",
        confirm: { question: `This will ${sentence(["sign them out", `unassign their cars${openCars > 0 ? ` (${openCars} open)` : ""}`, ...cancelsInvites])}.`, label: "Remove" },
        danger: true,
        movesFocus: true,
        run: () =>
          remove(
            "people",
            () => axios.delete("/api/team", { params: { id } }),
            `${email} is off the team. ${openCars > 0 ? `${plural(openCars, "open car")} now need${openCars === 1 ? "s" : ""} someone.` : "They've been signed out."}`
          ),
      },
    ];
  };

  const inviteActions = ({ id, email, role }: Team["invites"][number]): RowAction[] => [
    {
      label: "New link",
      confirm: { question: "The link they have will stop working.", label: "Make new link" },
      movesFocus: true,
      run: async () => {
        const problem = await createLink(email, role);
        if (!problem) window.scrollTo({ top: 0 });
        return problem;
      },
    },
    {
      label: "Cancel invite",
      confirm: { question: "Their link will stop working.", label: "Cancel invite" },
      danger: true,
      movesFocus: true,
      run: async () => {
        const problem = await remove("waiting", () => axios.delete("/api/team/invites", { params: { id } }), `${email} can't join with that link anymore.`);
        // It may still be on screen, ready to send.
        if (!problem) setLink((shown) => (shown?.email === email ? null : shown));
        return problem;
      },
    },
  ];

  if (demo) {
    return (
      <div className="page" style={{ maxWidth: 960 }}>
        <PageHeader title="Team" subtitle="Everyone who shares the same cars and buy box." />
        <EmptyState icon={Users} title="It's just you in the demo" body="In a real workspace, an admin invites the rest of the desk from here with a link. Everyone works the same cars, and you can see who's on each one." />
      </div>
    );
  }

  return (
    <div className="page" style={{ maxWidth: 960 }}>
      <PageHeader title="Team" subtitle={`Everyone here shares the same cars and buy box.${team && !team.canManage ? " Ask an admin to add someone." : ""}`} />

      {!team ? (
        failed ? (
          <EmptyState
            icon={RefreshCw}
            tone="var(--red)"
            title="Couldn't load your team"
            action={<button type="button" className="btn btn-secondary pressable" onClick={retry}><RefreshCw size={14} aria-hidden="true" /> Retry</button>}
          />
        ) : (
          <div role="status" style={{ display: "flex", flexDirection: "column", gap: 28 }}>
            <span className="sr-only">Loading your team</span>
            {[188, 188].map((height, index) => <div key={index} className="skeleton" style={{ height, borderRadius: "var(--radius-lg)" }} />)}
          </div>
        )
      ) : (
        <>
          {team.canManage && (link ? <InviteLink key={link.url} email={link.email} link={link.url} replaced={link.replaced} onDone={finishInvite} /> : <InviteForm onCreate={createLink} />)}

          <Group title={team.people.length === 1 ? "1 person" : `${team.people.length} people`} titleRef={peopleRef}>
            {team.people.map((person) => (
              <TeamRow
                key={person.id}
                icon={person.email[0].toUpperCase()}
                name={person.email}
                tag={person.you ? "You" : undefined}
                detail={`${ROLE_INFO[person.role].label} · ${person.openCars === 0 ? "no open cars" : plural(person.openCars, "open car")}`}
                actions={team.canManage && !person.you && !person.locked ? personActions(person) : []}
              />
            ))}
          </Group>

          {team.invites.length > 0 && (
            <Group title="Waiting to join" titleRef={waitingRef}>
              {team.invites.map((invite) => (
                <TeamRow
                  key={invite.id}
                  icon={<Mail size={16} />}
                  name={invite.email}
                  detail={`${ROLE_INFO[invite.role].label} · link expires ${expiresLabel(invite.expiresAt)}`}
                  actions={inviteActions(invite)}
                />
              ))}
            </Group>
          )}
        </>
      )}

      <Toast show={Boolean(notice)}>
        <span style={{ minWidth: 0, padding: "4px 8px 4px 0", overflowWrap: "anywhere" }}>{notice}</span>
      </Toast>
    </div>
  );
}

function Group({ title, titleRef, children }: { title: string; titleRef: React.Ref<HTMLHeadingElement>; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="card" style={{ marginBottom: 28, overflow: "hidden" }}>
      <h2 ref={titleRef} tabIndex={-1} className="t-headline" style={{ padding: "16px 20px 12px", color: "var(--label)", outlineOffset: -4, borderRadius: "var(--radius-lg)" }}>{title}</h2>
      <ul>
        <AnimatePresence initial={false}>{children}</AnimatePresence>
      </ul>
    </section>
  );
}
