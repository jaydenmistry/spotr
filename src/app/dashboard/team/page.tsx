"use client";

import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { AnimatePresence } from "motion/react";
import { Mail, RefreshCw, Users } from "lucide-react";
import { useSession } from "next-auth/react";
import { INVITE_EMAIL_ID, InviteForm, InviteLink } from "@/components/dashboard/team/InviteCard";
import { TeamRow } from "@/components/dashboard/team/TeamRow";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormError } from "@/components/ui/FormError";
import { PageHeader } from "@/components/ui/PageHeader";
import { Toast } from "@/components/ui/Toast";
import { expiresLabel, inviteLink } from "@/lib/invite";
import { ROLE_INFO, type Role } from "@/lib/roles";
import { focusWhenReady } from "@/lib/shortcuts";
import type { Team } from "@/lib/team";

const NOTICE_MS = 5000;

const errorText = (error: unknown) =>
  (axios.isAxiosError(error) && (error.response?.data as { error?: string } | undefined)?.error) || "That didn't save. Check your connection and try again.";

const openCars = (count: number) => (count === 0 ? "no open cars" : `${count} open car${count === 1 ? "" : "s"}`);

export default function TeamPage() {
  const demo = useSession().data?.user?.demo === true;
  const [team, setTeam] = useState<Team | null>(null);
  const [failed, setFailed] = useState(false);
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const peopleRef = useRef<HTMLHeadingElement>(null);

  const [version, setVersion] = useState(0);
  const reload = () => setVersion((count) => count + 1);

  useEffect(() => {
    let active = true;
    axios.get<Team>("/api/team").then(
      ({ data }) => {
        if (!active) return;
        setTeam(data);
        setFailed(false);
      },
      (problem) => {
        console.error("Failed to load the team", problem);
        if (active) setFailed(true);
      }
    );
    return () => {
      active = false;
    };
  }, [version]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  /** Makes a change, then reads the team back, so the page always shows what the server has. */
  const change = async (request: () => Promise<unknown>, done: string) => {
    setError(null);
    try {
      await request();
      setNotice(done);
    } catch (problem) {
      setError(errorText(problem));
    }
    reload();
  };

  /** A change that takes its row away, along with the button the keyboard was on. */
  const remove = async (request: () => Promise<unknown>, done: string) => {
    await change(request, done);
    peopleRef.current?.focus({ preventScroll: true });
  };

  const createLink = async (email: string, role: Role): Promise<string | null> => {
    try {
      const { data } = await axios.post<{ email: string; token: string }>("/api/team/invites", { email, role });
      setError(null);
      setLink({ email: data.email, url: inviteLink(window.location.origin, data.token) });
      reload();
      return null;
    } catch (problem) {
      return errorText(problem);
    }
  };

  const newLink = async (email: string, role: Role) => {
    setLink(null);
    const problem = await createLink(email, role);
    setError(problem);
    if (!problem) window.scrollTo({ top: 0 });
  };

  const finishInvite = () => {
    setLink(null);
    focusWhenReady(INVITE_EMAIL_ID);
  };

  if (demo) {
    return (
      <div className="page" style={{ maxWidth: 960 }}>
        <PageHeader title="Team" subtitle="Everyone who shares the same cars and buy box." />
        <EmptyState icon={Users} title="It's just you in the demo" body="In a real workspace, an admin invites the rest of the desk from here with a link. Everyone works the same cars, and each one shows who's on it." />
      </div>
    );
  }

  return (
    <div className="page" style={{ maxWidth: 960 }}>
      <PageHeader
        title="Team"
        subtitle={`Everyone here shares the same cars and buy box.${team && !team.canManage ? " Ask an admin to add someone." : ""}`}
      />

      {!team ? (
        failed ? (
          <EmptyState
            icon={RefreshCw}
            tone="var(--red)"
            title="Couldn't load your team"
            action={<button type="button" className="btn btn-secondary pressable" onClick={reload}><RefreshCw size={14} aria-hidden="true" /> Retry</button>}
          />
        ) : (
          <div aria-busy="true" aria-label="Loading your team" style={{ display: "flex", flexDirection: "column", gap: 28 }}>
            {[132, 220].map((height) => <div key={height} className="skeleton" style={{ height, borderRadius: "var(--radius-lg)" }} />)}
          </div>
        )
      ) : (
        <>
          {team.canManage && (link ? <InviteLink key={link.url} email={link.email} link={link.url} onDone={finishInvite} /> : <InviteForm onCreate={createLink} />)}

          <div style={{ marginBottom: error ? 16 : 0 }}>
            <FormError message={error} />
          </div>

          <Group title={team.people.length === 1 ? "1 person" : `${team.people.length} people`} titleRef={peopleRef}>
            {team.people.map((person) => (
              <TeamRow
                key={person.id}
                icon={person.email[0].toUpperCase()}
                name={person.email}
                tag={person.you ? "You" : undefined}
                detail={`${ROLE_INFO[person.role].label} · ${openCars(person.openCars)}`}
                actions={
                  team.canManage && !person.you && !person.locked
                    ? [
                        {
                          label: person.role === "admin" ? "Make member" : "Make admin",
                          run: () => {
                            const role: Role = person.role === "admin" ? "member" : "admin";
                            return change(() => axios.patch("/api/team", { id: person.id, role }), `${person.email} is now ${role === "admin" ? "an admin" : "a member"}.`);
                          },
                        },
                        {
                          label: "Remove",
                          confirm: { question: person.openCars > 0 ? `Remove them and unassign ${openCars(person.openCars)}?` : "Remove them from the team?", label: "Remove" },
                          run: () => remove(() => axios.delete("/api/team", { params: { id: person.id } }), `${person.email} is off the team and signed out.`),
                        },
                      ]
                    : []
                }
              />
            ))}
          </Group>

          {team.invites.length > 0 && (
            <Group title="Waiting to join">
              {team.invites.map((invite) => (
                <TeamRow
                  key={invite.id}
                  icon={<Mail size={16} />}
                  name={invite.email}
                  detail={`${ROLE_INFO[invite.role].label} · link expires ${expiresLabel(invite.expiresAt)}`}
                  actions={[
                    { label: "New link", run: () => newLink(invite.email, invite.role) },
                    {
                      label: "Cancel invite",
                      confirm: { question: "Stop their link from working?", label: "Cancel invite" },
                      run: () => remove(() => axios.delete("/api/team/invites", { params: { id: invite.id } }), `${invite.email}'s link doesn't work anymore.`),
                    },
                  ]}
                />
              ))}
            </Group>
          )}
        </>
      )}

      <Toast show={Boolean(notice)}>
        <span style={{ padding: "4px 8px 4px 0" }}>{notice}</span>
      </Toast>
    </div>
  );
}

function Group({ title, titleRef, children }: { title: string; titleRef?: React.Ref<HTMLHeadingElement>; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="card" style={{ marginBottom: 28, overflow: "hidden" }}>
      <h2 ref={titleRef} tabIndex={-1} className="t-headline" style={{ padding: "16px 20px 12px", color: "var(--label)", outline: "none" }}>{title}</h2>
      <ul>
        <AnimatePresence initial={false}>{children}</AnimatePresence>
      </ul>
    </section>
  );
}
