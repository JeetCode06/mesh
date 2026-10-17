"use client";

import { useCallback, useEffect, useState } from "react";
import { getActivePoll, votePoll } from "@/lib/api/polls";
import { confirmShift, getMyShifts } from "@/lib/api/volunteers";
import { getMyFeedback, sendFeedback } from "@/lib/api/feedback";
import { getMyWaitlistPosition, leaveWaitlist } from "@/lib/api/waitlist";
import { TeamPanel } from "@/components/team-panel";
import { CompetitionPanel } from "@/components/competition-panel";
import { TournamentPanel } from "@/components/tournament-panel";
import { getEventPaperwork } from "@/lib/api/paperwork";
import { PaperworkItemRow } from "@/components/paperwork-item-row";
import { useAuth } from "@/lib/auth/auth-context";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { PollBars } from "@/components/poll-bars";
import type { ActivePoll, Event, MyFeedback, MyShift, PaperworkItem, WaitlistPosition } from "@/lib/api/types";
import { Star } from "lucide-react";
import { Stars } from "@/components/stars";

const card = "mt-4 rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4";
const heading = "text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2";
const POLL_REFRESH_MS = 8000;

const time = (d: string) =>
  new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/**
 * What someone involved in an event sees on its page: their volunteer shifts,
 * the poll running right now, and a rating form once they've attended.
 * Each panel stays hidden when it doesn't apply to the viewer.
 */
export function EventAttendeePanels({ event }: { event: Event }) {
  return (
    <>
      <WaitlistSpot eventId={event.id} />
      {event.allow_teams && event.status === "published" && <TeamPanel event={event} />}
      {event.status !== "draft" && <CompetitionPanel event={event} />}
      {event.status !== "draft" && <TournamentPanel eventId={event.id} />}
      <MyShifts eventId={event.id} />
      <MyPaperwork eventId={event.id} />
      {event.status === "published" && <LivePoll eventId={event.id} />}
      <RateEvent eventId={event.id} />
    </>
  );
}

function WaitlistSpot({ eventId }: { eventId: string }) {
  const { toast } = useToast();
  const [spot, setSpot] = useState<WaitlistPosition | null>(null);

  useEffect(() => {
    getMyWaitlistPosition(eventId).then(setSpot).catch(() => {});
  }, [eventId]);

  async function leave() {
    if (!spot || !confirm("Leave the waitlist? You'll lose your place.")) return;
    try {
      await leaveWaitlist(spot.id);
      setSpot(null);
      toast("You left the waitlist.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  if (!spot) return null;
  return (
    <div className={card}>
      <p className={heading}>Waitlist</p>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-text-primary">
          You&apos;re number <span className="font-semibold">{spot.position}</span> in line. If a seat opens up, you get it
          automatically and we&apos;ll let you know.
        </p>
        <button type="button" onClick={() => void leave()} className="shrink-0 text-xs text-text-secondary hover:text-red-600">
          Leave
        </button>
      </div>
    </div>
  );
}

/** Signatures the viewer has been asked to chase for this event. */
function MyPaperwork({ eventId }: { eventId: string }) {
  const { state } = useAuth();
  const myId = state.status === "authenticated" ? state.user.id : null;
  const [items, setItems] = useState<PaperworkItem[]>([]);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!myId) return;
    getEventPaperwork(eventId)
      .then((p) => {
        setNow(Date.now());
        setItems(p.items.filter((i) => i.assignee?.id === myId));
      })
      .catch(() => {});
  }, [eventId, myId]);

  if (items.length === 0) return null;
  return (
    <div className={`${card} p-0 overflow-hidden`}>
      <p className={`${heading} px-4 pt-4`}>Paperwork you&apos;re chasing</p>
      <div className="divide-y divide-divider">
        {items.map((item) => (
          <PaperworkItemRow
            key={item.id}
            item={item}
            canManage={false}
            members={[]}
            now={now}
            onChange={(next) => setItems((prev) => prev.map((i) => (i.id === next.id ? next : i)))}
          />
        ))}
      </div>
    </div>
  );
}

function MyShifts({ eventId }: { eventId: string }) {
  const { toast } = useToast();
  const [shifts, setShifts] = useState<MyShift[]>([]);

  useEffect(() => {
    getMyShifts(eventId).then(setShifts).catch(() => {});
  }, [eventId]);

  async function confirm(s: MyShift) {
    try {
      await confirmShift(s.id);
      setShifts((prev) => prev.map((x) => (x.id === s.id ? { ...x, confirmed: true } : x)));
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  if (shifts.length === 0) return null;
  return (
    <div className={card}>
      <p className={heading}>Your volunteer shift{shifts.length > 1 ? "s" : ""}</p>
      <div className="space-y-2">
        {shifts.map((s) => (
          <div key={s.id} className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-text-primary">{s.station.name}</p>
              <p className="text-xs text-text-secondary">
                {time(s.station.start_time)} to {time(s.station.end_time)}
              </p>
              {s.notes && <p className="text-xs text-text-secondary mt-0.5">{s.notes}</p>}
            </div>
            {s.confirmed ? (
              <span className="text-xs font-medium text-emerald-700">Confirmed</span>
            ) : (
              <button type="button" onClick={() => void confirm(s)} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white">
                I&apos;ll be there
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function LivePoll({ eventId }: { eventId: string }) {
  const { toast } = useToast();
  const [poll, setPoll] = useState<ActivePoll | null>(null);
  const [voting, setVoting] = useState(false);

  const load = useCallback(() => getActivePoll(eventId).then(setPoll).catch(() => {}), [eventId]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), POLL_REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  async function vote(i: number) {
    if (!poll) return;
    setVoting(true);
    try {
      await votePoll(poll.id, i);
      await load();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setVoting(false);
    }
  }

  if (!poll) return null;
  return (
    <div className={`${card} border-2 border-primary/30`}>
      <p className={heading}>Live poll</p>
      <p className="text-sm font-semibold text-text-primary mb-3">{poll.question}</p>
      {poll.results ? (
        <PollBars results={poll.results} mine={poll.my_vote} />
      ) : (
        <div className="flex flex-col gap-2">
          {poll.options.map((o, i) => (
            <button
              key={i}
              type="button"
              disabled={voting}
              onClick={() => void vote(i)}
              className="rounded-xl border border-divider px-4 py-2.5 text-left text-sm text-text-primary hover:border-primary disabled:opacity-50"
            >
              {o}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function RateEvent({ eventId }: { eventId: string }) {
  const { toast } = useToast();
  const [state, setState] = useState<{ attended: boolean; feedback: MyFeedback | null } | null>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    getMyFeedback(eventId).then(setState).catch(() => {});
  }, [eventId]);

  async function submit() {
    setSending(true);
    try {
      const feedback = await sendFeedback(eventId, rating, comment.trim() || undefined);
      setState({ attended: true, feedback });
      toast("Thanks for the feedback.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSending(false);
    }
  }

  if (!state?.attended) return null;
  if (state.feedback) {
    return (
      <div className={card}>
        <p className={heading}>Your rating</p>
        <Stars rating={state.feedback.rating} size={18} />
      </div>
    );
  }
  return (
    <div className={card}>
      <p className={heading}>How was it?</p>
      <div className="flex gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={rating === r}
            aria-label={`${r} star${r > 1 ? "s" : ""}`}
            onClick={() => setRating(r)}
            className={r <= rating ? "text-primary" : "text-text-secondary/40"}
          >
            <Star size={26} strokeWidth={1.75} fill={r <= rating ? "currentColor" : "none"} />
          </button>
        ))}
      </div>
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="Anything the organisers should know? (optional, anonymous)"
        rows={2}
        maxLength={2000}
        className="mt-3 w-full rounded-xl border border-divider bg-surface-card px-3 py-2 text-sm outline-none focus:border-primary"
      />
      <button
        type="button"
        disabled={rating === 0 || sending}
        onClick={() => void submit()}
        className="mt-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
      >
        Send
      </button>
    </div>
  );
}
