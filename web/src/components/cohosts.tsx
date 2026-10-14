"use client";

import { useEffect, useState } from "react";
import { acceptCohost, getCohosts, inviteCohost, removeCohost } from "@/lib/api/events";
import { getClubs } from "@/lib/api/clubs";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import type { Club, CohostView } from "@/lib/api/types";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";

/** On the event page: an invitation for a club the viewer helps run. */
export function CohostInvitation({ eventId }: { eventId: string }) {
  const { toast } = useToast();
  const [view, setView] = useState<CohostView | null>(null);

  useEffect(() => {
    getCohosts(eventId).then(setView).catch(() => {});
  }, [eventId]);

  const pending = view?.cohosts.filter((c) => c.mine && c.status === "invited") ?? [];
  if (pending.length === 0) return null;

  async function answer(clubId: string, yes: boolean) {
    try {
      setView(yes ? await acceptCohost(eventId, clubId) : await removeCohost(eventId, clubId));
      toast(yes ? "You're co-hosting. Open the organiser console to get started." : "Invitation declined.", "success");
      if (yes) window.location.reload();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  return (
    <div className="mt-4 rounded-2xl bg-sky-50 border border-sky-200 px-4 py-3.5 space-y-2">
      {pending.map((c) => (
        <div key={c.club.id} className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-sky-900">
            <span className="font-semibold">{c.club.name}</span> is invited to co-host this event. Your core team would
            organise it alongside the host.
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => void answer(c.club.id, true)} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white">
              Accept
            </button>
            <button type="button" onClick={() => void answer(c.club.id, false)} className="rounded-lg border border-sky-300 px-3 py-1.5 text-xs text-sky-900">
              Decline
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

/** In the organiser console: who runs this event, and inviting another club. */
export function CohostsCard({ eventId, hostClubId }: { eventId: string; hostClubId: string }) {
  const { toast } = useToast();
  const [view, setView] = useState<CohostView | null>(null);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [pick, setPick] = useState("");

  useEffect(() => {
    getCohosts(eventId).then(setView).catch(() => {});
    getClubs(1, 100).then((r) => setClubs(r.data)).catch(() => {});
  }, [eventId]);

  async function run(p: Promise<CohostView>, done?: string) {
    try {
      setView(await p);
      if (done) toast(done, "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  if (!view) return null;
  const taken = new Set([hostClubId, ...view.cohosts.map((c) => c.club.id)]);
  const options = clubs.filter((c) => !taken.has(c.id));

  return (
    <div className={`${card} p-4 space-y-3`}>
      <p className="text-sm font-semibold text-text-primary">Co-hosts</p>
      <p className="text-xs text-text-secondary">
        Run this event with another club. Once they accept, their core team can manage registrants, check-in, polls,
        volunteers, paperwork and certificates. Payments and the budget stay with your club.
      </p>
      {view.cohosts.length > 0 && (
        <ul className="space-y-1.5">
          {view.cohosts.map((c) => (
            <li key={c.club.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-text-primary">
                {c.club.name}
                <span className="ml-2 text-xs text-text-secondary">{c.status === "accepted" ? "co-hosting" : "invited"}</span>
              </span>
              {(view.can_invite || c.mine) && (
                <button
                  type="button"
                  onClick={() => void run(removeCohost(eventId, c.club.id))}
                  className="text-xs text-text-secondary hover:text-red-600"
                >
                  {view.can_invite ? (c.status === "accepted" ? "Remove" : "Withdraw") : "Leave"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {view.can_invite && options.length > 0 && (
        <div className="flex gap-2">
          <select value={pick} onChange={(e) => setPick(e.target.value)} className="h-9 flex-1 rounded-lg border border-divider bg-surface-card px-2 text-sm" aria-label="Club to invite">
            <option value="">Invite a club…</option>
            {options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button
            type="button"
            disabled={!pick}
            onClick={() => void run(inviteCohost(eventId, pick), "Invitation sent.").then(() => setPick(""))}
            className="rounded-lg bg-primary px-4 text-xs font-semibold text-white disabled:opacity-50"
          >
            Invite
          </button>
        </div>
      )}
    </div>
  );
}
