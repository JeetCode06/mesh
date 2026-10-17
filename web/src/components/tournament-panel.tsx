"use client";

import { useCallback, useEffect, useState } from "react";
import { getTournament, type TournamentView } from "@/lib/api/tournaments";
import { TournamentBoard } from "@/components/tournament-board";

const LIVE_REFRESH_MS = 10_000;
const REFRESH_MS = 60_000;

/**
 * A tournament on the event page: fixtures, live scores, the table or
 * bracket. It refreshes itself, quickly while a match is live. Hidden for
 * events that aren't tournaments.
 */
export function TournamentPanel({ eventId }: { eventId: string }) {
  const [view, setView] = useState<TournamentView | null>(null);

  const load = useCallback(() => getTournament(eventId).then(setView).catch(() => {}), [eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  const t = view?.tournament;
  const live = view?.rounds?.some((r) => r.matches.some((m) => m.status === "live")) ?? false;
  const running = !!t?.drawn_at && !t.finished_at;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, live ? LIVE_REFRESH_MS : REFRESH_MS);
    return () => clearInterval(timer);
  }, [running, live, load]);

  if (!view || !t) return null;
  return (
    <div className="mt-4 space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
        {t.sport ? `${t.sport} · ` : ""}
        {t.format === "knockout" ? "Knockout" : "League"}
        {view.can_score && !t.finished_at && " · tap a match to keep score"}
      </p>
      {t.drawn_at ? (
        <TournamentBoard view={view} onChange={setView} />
      ) : (
        <p className="rounded-2xl bg-surface-card p-4 text-sm text-text-secondary shadow-[0px_0px_24px_rgba(0,0,0,0.05)]">
          The fixtures appear here once the organisers make the draw.
        </p>
      )}
    </div>
  );
}
