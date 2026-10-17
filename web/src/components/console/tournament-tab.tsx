"use client";

import { useCallback, useEffect, useState, type SubmitEvent } from "react";
import {
  drawTournament,
  finishTournament,
  getTournament,
  setupTournament,
  type TournamentFormat,
  type TournamentView,
} from "@/lib/api/tournaments";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Switch } from "@/components/switch";
import { TournamentBoard } from "@/components/tournament-board";
import type { Event } from "@/lib/api/types";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";
const field = "h-10 rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary";

/**
 * Running the event as a sports tournament: knockout or league, the draw,
 * when and where each match is, and declaring the winners. Volunteers and
 * organisers keep score from the event page or here.
 */
export function TournamentTab({ event }: { event: Event }) {
  const { toast } = useToast();
  const [view, setView] = useState<TournamentView | null>(null);
  const [busy, setBusy] = useState(false);
  const [shuffle, setShuffle] = useState(true);

  const load = useCallback(
    () => getTournament(event.id).then(setView).catch((err) => toast(extractErrorMessage(err), "error")),
    [event.id, toast],
  );
  useEffect(() => {
    void load();
  }, [load]);

  if (!view) return <div className={`${card} h-32 animate-pulse`} />;
  const t = view.tournament;
  const who = event.allow_teams ? "teams" : "people";

  async function act(run: () => Promise<TournamentView>, done: string, ask?: string) {
    if (ask && !confirm(ask)) return;
    setBusy(true);
    try {
      setView(await run());
      toast(done, "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  const played = view.rounds?.some((r) => r.matches.some((m) => !m.bye && m.status !== "scheduled")) ?? false;

  return (
    <div className="space-y-4">
      <p className="text-sm text-text-secondary">
        Run a knockout or a league between the registered {who}. Your club&apos;s volunteers and core team keep score from the event page,
        and everyone sees the scores update live. The winners get an achievement on their profile.
      </p>

      {!t?.finished_at && <SetupCard view={view} busy={busy} onSave={(input) => act(() => setupTournament(event.id, input), "Saved.")} />}

      {t && !t.finished_at && (
        <div className={`${card} space-y-3 p-4`}>
          <p className="text-sm font-semibold text-text-primary">The draw</p>
          <p className="text-xs text-text-secondary">
            {view.candidates?.length ?? 0} {who} registered{view.candidates?.length ? `: ${view.candidates.slice(0, 12).join(", ")}${view.candidates.length > 12 ? "…" : ""}` : "."}
            {event.allow_teams && " Only teams with at least one registered member are drawn."}
          </p>
          {played ? (
            <p className="text-xs text-text-secondary">Matches have been played, so the draw is fixed.</p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-[220px] flex-1">
                <Switch
                  label="Draw at random"
                  hint={shuffle ? undefined : `Off: in registration order${t.format === "knockout" ? ", and the first get any byes" : ""}.`}
                  on={shuffle}
                  onChange={setShuffle}
                />
              </div>
              <button
                type="button"
                disabled={busy || (view.candidates?.length ?? 0) < 2}
                onClick={() =>
                  void act(
                    () => drawTournament(event.id, shuffle),
                    "Fixtures made.",
                    t.drawn_at ? "Make the draw again? The current fixtures are replaced." : undefined,
                  )
                }
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {t.drawn_at ? "Draw again" : "Make the draw"}
              </button>
            </div>
          )}
        </div>
      )}

      {t?.drawn_at && (
        <>
          <TournamentBoard view={view} onChange={setView} scheduling={!t.finished_at} />
          {!t.finished_at && (
            <div className={`${card} flex flex-wrap items-center justify-between gap-3 p-4`}>
              <p className="text-xs text-text-secondary">
                {t.format === "knockout" ? "Once the final is over, declare the winners." : "Once every match is played, declare the winners."} Scores
                can&apos;t change after that.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void act(() => finishTournament(event.id), "Winners declared.", "Declare the winners? Scores are fixed after this and the winners are told.")
                }
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                Declare winners
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SetupCard({
  view,
  busy,
  onSave,
}: {
  view: TournamentView;
  busy: boolean;
  onSave: (input: { format: TournamentFormat; sport?: string; points_win: number; points_draw: number; points_loss: number }) => void;
}) {
  const t = view.tournament;
  const [format, setFormat] = useState<TournamentFormat>(t?.format ?? "knockout");
  const [sport, setSport] = useState(t?.sport ?? "");
  const [points, setPoints] = useState(t?.points ?? { win: 3, draw: 1, loss: 0 });
  const locked = !!t?.drawn_at;

  function save(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    onSave({ format, sport: sport.trim() || undefined, points_win: points.win, points_draw: points.draw, points_loss: points.loss });
  }

  return (
    <form onSubmit={save} className={`${card} space-y-3 p-4`}>
      <p className="text-sm font-semibold text-text-primary">{t ? "Tournament" : "Run this event as a tournament"}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {(
          [
            ["knockout", "Knockout", "Lose and you're out; byes fill the bracket."],
            ["league", "League", "Everyone plays everyone; a table decides."],
          ] as const
        ).map(([value, label, hint]) => (
          <label
            key={value}
            className={`flex cursor-pointer gap-2 rounded-xl border p-3 ${format === value ? "border-primary bg-primary/5" : "border-divider"} ${locked && format !== value ? "opacity-40" : ""}`}
          >
            <input type="radio" name="format" checked={format === value} disabled={locked} onChange={() => setFormat(value)} className="mt-1" />
            <span>
              <span className="block text-sm font-medium text-text-primary">{label}</span>
              <span className="block text-xs text-text-secondary">{hint}</span>
            </span>
          </label>
        ))}
      </div>
      {locked && <p className="text-xs text-text-secondary">The draw is made; draw again to change the format.</p>}
      <label className="block text-xs text-text-secondary">
        Sport
        <input value={sport} onChange={(e) => setSport(e.target.value)} maxLength={40} placeholder="Football, Chess, Badminton doubles" className={`${field} mt-1 w-full`} />
      </label>
      {format === "league" && (
        <div className="flex flex-wrap gap-3">
          {(["win", "draw", "loss"] as const).map((k) => (
            <label key={k} className="flex flex-col gap-1 text-xs capitalize text-text-secondary">
              Points for a {k}
              <input
                type="number"
                min={0}
                max={10}
                value={points[k]}
                onChange={(e) => setPoints((p) => ({ ...p, [k]: Number(e.target.value) }))}
                className={`${field} w-24`}
              />
            </label>
          ))}
        </div>
      )}
      <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
        {t ? "Save" : "Set up tournament"}
      </button>
    </form>
  );
}
