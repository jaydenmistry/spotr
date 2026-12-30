"use client";

import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { AnimatePresence } from "motion/react";
import { Mail, RefreshCw, Users } from "lucide-react";
import { useSession } from "next-auth/react";
import { INVITE_EMAIL_ID, InviteForm } from "@/components/dashboard/team/InviteForm";
import { LinkCard, type MadeLink } from "@/components/dashboard/team/LinkCard";
import { TeamHistory } from "@/components/dashboard/team/TeamHistory";
import { TeamRow, type RowAction } from "@/components/dashboard/team/TeamRow";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Toast } from "@/components/ui/Toast";
import { expiresLabel, oneTimeLink } from "@/lib/oneTimeLink";
import { ROLE_INFO, type Role } from "@/lib/roles";
import { focusWhenReady } from "@/lib/shortcuts";
import type { Team } from "@/lib/team";

const NOTICE_MS = 5000;

const fetchTeam = () => axios.get<Team>("/api/team").then(({ data }) => data);
const errorText = (error: unknown) =>
  (axios.isAxiosError(error) && (error.response?.data as { error?: string } | undefined)?.error) || "That didn't save. Check your connection and try again.";

const plural = (count: number, thing: string) => `${count} ${thing}${count === 1 ? "" : "s"}`;
const sentence = (parts: string[]) => new Intl.ListFormat("en-GB").format(parts);
const resetButton = (id: string) => `reset-${id}`;

/** For someone who lost theirs. */
const NEW_LINK = { label: "New link", confirm: { question: "The link they have will stop working.", label: "Make new link" }, movesFocus: true };

type Person = Team["people"][number];

export default function TeamPage() {
  const demo = useSession().data?.user?.demo === true;
  const [team, setTeam] = useState<Team | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [link, setLink] = useState<MadeLink | null>(null);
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
  const change = async (request: () => Promise<unknown>, done: string | null): Promise<string | null> => {
    let message = done;
    try {
      await request();
    } catch (problem) {
      // Someone else got there first. The row is about to go, so the reason can't stay on it.
      if (!axios.isAxiosError(problem) || problem.response?.status !== 404) return errorText(problem);
      message = errorText(problem);
    }
    await fetchTeam().then(setTeam, () => {
      message = `${message ?? "Done."} The list didn't refresh, so reload the page to see it.`;
    });
    if (message) setNotice(message);
    return null;
  };

  /** A change that takes its row away, along with the button the keyboard was on. It goes to the top of that list instead. */
  const remove = async (list: "people" | "waiting", request: () => Promise<unknown>, done: string) => {
    const problem = await change(request, done);
    // The waiting list itself is gone once it's empty.
    if (!problem) ((list === "waiting" && waitingRef.current) || peopleRef.current)?.focus({ preventScroll: true });
    return problem;
  };

  /** Makes a one-time link and shows it at the top of the page, which is the only time anyone sees it. */
  const makeLink = (kind: MadeLink["kind"], request: object, madeFrom: string) =>
    change(async () => {
      const { data } = await axios.post<{ email: string; token: string; replaced: boolean }>(`/api/team/${kind}s`, request);
      setLink({ kind, email: data.email, url: oneTimeLink(window.location.origin, kind, data.token), replaced: data.replaced, madeFrom });
      window.scrollTo({ top: 0 });
    }, null);

  /** A link that stopped working may still be on screen, ready to send. */
  const putAway = (email: string) => setLink((shown) => (shown?.email === email ? null : shown));

  const finishLink = () => {
    setLink(null);
    if (link) focusWhenReady(link.madeFrom);
  };

  const you = team?.people.find((person) => person.you);
  const nameOf = (email: string) => (email === you?.email ? "you" : email);
  const resetNote = ({ resetLink }: Person) => resetLink && `Reset link from ${nameOf(resetLink.madeBy)}, expires ${expiresLabel(resetLink.expiresAt)}`;

  const personActions = ({ id, email, role, openCars, resetLink }: Person): RowAction[] => {
    // Invites and reset links they made for other people, which stop working when they can't make them anymore.
    const makers = [...(team?.invites ?? []).map(({ invitedBy }) => invitedBy), ...(team?.people ?? []).map((person) => person.resetLink?.madeBy)];
    const linksMade = makers.filter((maker) => maker === email).length;
    const cancelsLinks = linksMade > 0 ? [`cancel the ${plural(linksMade, "link")} they made`] : [];
    const setRole = (next: Role) => () => change(() => axios.patch("/api/team", { id, role: next }), `${email} is now ${ROLE_INFO[next].one}.`);
    const makeReset = () => makeLink("reset", { id }, resetButton(id));
    return [
      role === "admin"
        ? {
            label: "Make member",
            run: setRole("member"),
            confirm: linksMade > 0 ? { question: `This will also ${sentence(cancelsLinks)}.`, label: "Make member" } : undefined,
          }
        : {
            label: "Make admin",
            run: setRole("admin"),
            // Whoever runs Spotr can't be removed, so the warning would be wrong for them.
            confirm: { question: you?.locked ? "They could invite and remove people too." : "They could remove people too, including you.", label: "Make admin" },
          },
      ...(resetLink
        ? [
            {
              // In the same place as "Reset password", so the keyboard stays put when one turns into the other.
              id: resetButton(id),
              label: "Cancel reset",
              confirm: { question: "The link they have will stop working.", label: "Cancel reset" },
              run: async () => {
                const problem = await change(() => axios.delete("/api/team/resets", { params: { id } }), `${email}'s reset link doesn't work anymore.`);
                if (!problem) putAway(email);
                return problem;
              },
            },
            { ...NEW_LINK, run: makeReset },
          ]
        : [{ id: resetButton(id), label: "Reset password", movesFocus: true, run: makeReset }]),
      {
        label: "Remove",
        confirm: { question: `This will ${sentence(["sign them out", `unassign their cars${openCars > 0 ? ` (${openCars} open)` : ""}`, ...cancelsLinks])}.`, label: "Remove" },
        danger: true,
        movesFocus: true,
        run: async () => {
          const cars = openCars > 0 ? `${plural(openCars, "open car")} now need${openCars === 1 ? "s" : ""} someone.` : "They've been signed out.";
          const problem = await remove("people", () => axios.delete("/api/team", { params: { id } }), `${email} is off the team. ${cars}`);
          if (!problem) putAway(email);
          return problem;
        },
      },
    ];
  };

  const inviteActions = ({ id, email, role }: Team["invites"][number]): RowAction[] => [
    { ...NEW_LINK, run: () => makeLink("invite", { email, role }, INVITE_EMAIL_ID) },
    {
      label: "Cancel invite",
      confirm: { question: "Their link will stop working.", label: "Cancel invite" },
      danger: true,
      movesFocus: true,
      run: async () => {
        const problem = await remove("waiting", () => axios.delete("/api/team/invites", { params: { id } }), `${email} can't join with that link anymore.`);
        if (!problem) putAway(email);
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
          {team.canManage && (link ? <LinkCard key={link.url} {...link} onDone={finishLink} /> : <InviteForm onCreate={(email, role) => makeLink("invite", { email, role }, INVITE_EMAIL_ID)} />)}

          <Group title={team.people.length === 1 ? "1 person" : `${team.people.length} people`} titleRef={peopleRef}>
            {team.people.map((person) => (
              <TeamRow
                key={person.id}
                icon={person.email[0].toUpperCase()}
                name={person.email}
                tag={person.you ? "You" : undefined}
                detail={`${ROLE_INFO[person.role].label} · ${person.openCars === 0 ? "no open cars" : plural(person.openCars, "open car")}`}
                note={resetNote(person) ?? undefined}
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

          {/* Starts over when something new happens, so it never skips an entry. */}
          <TeamHistory key={team.history.entries[0]?.id} newest={team.history} reader={you?.email ?? ""} everyone={team.canManage} />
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
