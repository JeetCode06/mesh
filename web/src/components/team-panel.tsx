"use client";

import { useCallback, useEffect, useState, type SubmitEvent } from "react";
import {
  answerTeamInvite,
  createTeam,
  getMyTeamForEvent,
  getTeamInvites,
  inviteToTeam,
  removeTeamMember,
} from "@/lib/api/teams";
import { extractErrorMessage } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/auth-context";
import { useToast } from "@/components/toast";
import { Avatar } from "@/components/avatar";
import type { Event, TeamInvite, TeamView } from "@/lib/api/types";

const card = "mt-4 rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4";
const heading = "text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2";
const field = "h-9 flex-1 rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary";
const smallButton = "rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50";

function fetchTeamState(eventId: string): Promise<[TeamView | null, TeamInvite[]]> {
  return Promise.all([getMyTeamForEvent(eventId).catch(() => null), getTeamInvites().catch(() => [])]);
}

/** Team events: your team, invites waiting for you, or a form to start one. */
export function TeamPanel({ event }: { event: Event }) {
  const { toast } = useToast();
  const { state } = useAuth();
  const myId = state.status === "authenticated" ? state.user.id : null;
  const [team, setTeam] = useState<TeamView | null>(null);
  const [invites, setInvites] = useState<TeamInvite[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  const apply = useCallback(
    ([t, inv]: [TeamView | null, TeamInvite[]]) => {
      setTeam(t);
      setInvites(inv.filter((i) => i.team.event_id === event.id));
      setLoaded(true);
    },
    [event.id],
  );
  const load = useCallback(() => fetchTeamState(event.id).then(apply), [event.id, apply]);

  useEffect(() => {
    fetchTeamState(event.id).then(apply);
  }, [event.id, apply]);

  async function run(action: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await action();
      if (done) toast(done, "success");
      await load();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  function start(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    void run(() => createTeam(event.id, name), "Team created.").then(() => setName(""));
  }

  function invite(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!team) return;
    void run(async () => toast(await inviteToTeam(team.id, email), "success")).then(() => setEmail(""));
  }

  if (!loaded) return null;

  if (team) {
    const me = team.members.find((m) => m.user_id === myId);
    const seats = event.max_team_size - team.members.length;
    return (
      <div className={card}>
        <p className={heading}>Your team</p>
        <p className="text-sm font-semibold text-text-primary">{team.name}</p>
        <div className="mt-3 flex flex-col gap-2">
          {team.members.map((m) => (
            <div key={m.id} className="flex items-center gap-2">
              <Avatar name={m.name ?? "?"} src={m.avatar_url} size={28} />
              <span className="flex-1 text-sm text-text-primary">
                {m.name ?? "Unknown"}
                {m.is_captain && <span className="text-text-secondary"> · captain</span>}
                {m.status === "PENDING" && <span className="text-text-secondary"> · invited</span>}
              </span>
              {team.is_captain && !m.is_captain && (
                <button type="button" disabled={busy} onClick={() => void run(() => removeTeamMember(m.id))} className="text-xs text-text-secondary hover:text-red-600">
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
        {team.is_captain && seats > 0 && (
          <form onSubmit={invite} className="mt-3 flex gap-2">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Invite by college email" className={field} />
            <button type="submit" disabled={busy || !email.trim()} className={smallButton}>Invite</button>
          </form>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (!me) return;
            if (!confirm(team.is_captain ? "Leaving ends the team for everyone. Continue?" : "Leave this team?")) return;
            void run(() => removeTeamMember(me.id), team.is_captain ? "Team ended." : "You left the team.");
          }}
          className="mt-3 text-xs text-text-secondary hover:text-red-600"
        >
          {team.is_captain ? "End team" : "Leave team"}
        </button>
      </div>
    );
  }

  return (
    <div className={card}>
      <p className={heading}>Teams of up to {event.max_team_size}</p>
      {invites.map((i) => (
        <div key={i.invite_id} className="mb-3 flex items-center justify-between gap-3">
          <p className="text-sm text-text-primary">
            {i.invited_by} invited you to <span className="font-semibold">{i.team.name}</span>
          </p>
          <div className="flex shrink-0 gap-2">
            <button type="button" disabled={busy} onClick={() => void run(() => answerTeamInvite(i.invite_id, true), "You joined the team.")} className={smallButton}>
              Join
            </button>
            <button type="button" disabled={busy} onClick={() => void run(() => answerTeamInvite(i.invite_id, false))} className="rounded-lg border border-divider px-3 py-1.5 text-xs">
              Decline
            </button>
          </div>
        </div>
      ))}
      <form onSubmit={start} className="flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Start a team: name it" maxLength={100} className={field} />
        <button type="submit" disabled={busy || !name.trim()} className={smallButton}>Create</button>
      </form>
      <p className="mt-2 text-xs text-text-secondary">Each person still registers on their own; your tickets are grouped under the team.</p>
    </div>
  );
}
