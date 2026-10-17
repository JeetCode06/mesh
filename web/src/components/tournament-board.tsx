"use client";

import { useState } from "react";
import { Minus, Plus, Trophy } from "lucide-react";
import { scoreMatch, updateMatch, type TournamentMatch, type TournamentView } from "@/lib/api/tournaments";
import { extractErrorMessage } from "@/lib/api/client";
import { formatDateTime, toLocalInput } from "@/lib/format";
import { useToast } from "@/components/toast";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";
const heading = "text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3";

/**
 * A tournament as people follow it: winners, the league table or bracket,
 * and every match. Scorers can open a match to keep its score; organisers
 * can also set when and where it's played (`scheduling`).
 */
export function TournamentBoard({
  view,
  onChange,
  scheduling = false,
}: {
  view: TournamentView;
  onChange: (v: TournamentView) => void;
  scheduling?: boolean;
}) {
  const t = view.tournament;
  const [open, setOpen] = useState<string | null>(null);
  if (!t || !view.rounds?.length) return null;
  const finished = !!t.finished_at;
  const canScore = !!view.can_score && !finished;

  const matchCard = (m: TournamentMatch, compact = false) => (
    <MatchCard
      key={m.id}
      match={m}
      compact={compact}
      knockout={t.format === "knockout"}
      expanded={open === m.id}
      onToggle={canScore || scheduling ? () => setOpen(open === m.id ? null : m.id) : undefined}
      canScore={canScore}
      scheduling={scheduling}
      onChange={onChange}
    />
  );

  return (
    <div className="space-y-4">
      {view.awards && view.awards.length > 0 && (
        <div className={`${card} p-4`}>
          <p className={heading}>Winners</p>
          <ul className="space-y-2">
            {view.awards.map((a) => {
              const who = winnerName(view, a.rank);
              return (
                <li key={a.rank} className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden>
                    <Trophy size={16} />
                  </span>
                  <span className="text-sm">
                    <span className="font-semibold text-text-primary">{who}</span>
                    <span className="text-text-secondary"> · {a.title}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {t.format === "league" && view.standings && (
        <div className={`${card} overflow-x-auto p-4`}>
          <p className={heading}>Table</p>
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="text-left text-xs text-text-secondary">
                <th className="w-6 py-1 font-medium">#</th>
                <th className="py-1 font-medium">Team</th>
                {["P", "W", "D", "L", "+/−", "Pts"].map((h) => (
                  <th key={h} className="w-10 py-1 text-right font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-divider">
              {view.standings.map((r, i) => (
                <tr key={r.entrant_id}>
                  <td className="py-2 text-text-secondary">{i + 1}</td>
                  <td className="py-2 font-medium text-text-primary">{r.name}</td>
                  {[r.played, r.won, r.drawn, r.lost, r.difference > 0 ? `+${r.difference}` : r.difference].map((v, j) => (
                    <td key={j} className="py-2 text-right text-text-secondary">{v}</td>
                  ))}
                  <td className="py-2 text-right font-semibold text-text-primary">{r.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {t.format === "knockout" ? (
        <div className={`${card} p-4`}>
          <p className={heading}>Bracket</p>
          <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
            {view.rounds.map((r) => (
              <div key={r.round} className="flex w-56 shrink-0 flex-col">
                <p className="mb-2 text-xs font-semibold text-text-primary">{r.name}</p>
                <div className="flex flex-1 flex-col justify-around gap-3">
                  {r.matches.filter((m) => !m.bye).map((m) => matchCard(m, true))}
                  {r.matches.every((m) => m.bye) && <p className="text-xs text-text-secondary">Byes only</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        view.rounds.map((r) => (
          <div key={r.round} className={`${card} p-4`}>
            <p className={heading}>{r.name}</p>
            <div className="space-y-2">{r.matches.map((m) => matchCard(m))}</div>
          </div>
        ))
      )}
    </div>
  );
}

function winnerName(view: TournamentView, rank: number): string {
  if (view.tournament?.format === "league") return view.standings?.[rank - 1]?.name ?? "";
  const final = view.rounds?.at(-1)?.matches[0];
  if (!final) return "";
  const winner = final.winner_id === final.home?.id ? final.home : final.away;
  const loser = winner === final.home ? final.away : final.home;
  return (rank === 1 ? winner?.name : loser?.name) ?? "";
}

function MatchCard({
  match: m,
  compact,
  knockout,
  expanded,
  onToggle,
  canScore,
  scheduling,
  onChange,
}: {
  match: TournamentMatch;
  compact: boolean;
  knockout: boolean;
  expanded: boolean;
  onToggle?: () => void;
  canScore: boolean;
  scheduling: boolean;
  onChange: (v: TournamentView) => void;
}) {
  const side = (s: TournamentMatch["home"], score: number | null) => {
    const won = m.status === "finished" && m.winner_id && s?.id === m.winner_id;
    return (
      <div className="flex items-center justify-between gap-2">
        <span className={`truncate text-sm ${s ? (won ? "font-semibold text-text-primary" : "text-text-primary") : "italic text-text-secondary"}`}>
          {s?.name ?? "To be decided"}
        </span>
        <span className={`shrink-0 text-sm tabular-nums ${won ? "font-bold text-text-primary" : "text-text-secondary"}`}>{score ?? ""}</span>
      </div>
    );
  };
  const playable = !!m.home && !!m.away;

  return (
    <div className={`rounded-xl border ${m.status === "live" ? "border-red-300" : "border-divider"}`}>
      <button
        type="button"
        onClick={onToggle}
        disabled={!onToggle || (!playable && !scheduling)}
        aria-expanded={expanded}
        className="block w-full space-y-1 px-3 py-2 text-left disabled:cursor-default"
      >
        {side(m.home, m.home_score)}
        {side(m.away, m.away_score)}
        <p className="flex items-center gap-1.5 text-[11px] text-text-secondary">
          {m.status === "live" && (
            <span className="inline-flex items-center gap-1 font-semibold text-red-600">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-600" /> LIVE
            </span>
          )}
          {m.status === "finished" && "Full time"}
          {m.status === "scheduled" && (m.starts_at ? formatDateTime(m.starts_at) : !compact && "Not scheduled yet")}
          {m.venue && ` · ${m.venue}`}
        </p>
      </button>
      {expanded && (
        <div className="space-y-3 border-t border-divider px-3 py-3">
          {canScore && playable && <Scorer match={m} knockout={knockout} onChange={onChange} />}
          {scheduling && <Schedule match={m} onChange={onChange} />}
        </div>
      )}
    </div>
  );
}

function Scorer({ match: m, knockout, onChange }: { match: TournamentMatch; knockout: boolean; onChange: (v: TournamentView) => void }) {
  const { toast } = useToast();
  const [home, setHome] = useState(m.home_score ?? 0);
  const [away, setAway] = useState(m.away_score ?? 0);
  const [through, setThrough] = useState<"home" | "away" | null>(
    m.winner_id ? (m.winner_id === m.home?.id ? "home" : "away") : null,
  );
  const [busy, setBusy] = useState(false);
  const level = home === away;

  async function save(status: "live" | "finished") {
    if (status === "finished" && knockout && level && !through) return toast("It's level: choose who goes through.", "error");
    setBusy(true);
    try {
      onChange(
        await scoreMatch(m.id, {
          home_score: home,
          away_score: away,
          status,
          ...(status === "finished" && knockout && level && through ? { winner: through } : {}),
        }),
      );
      toast(status === "finished" ? "Result saved." : "Score updated.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  const stepper = (label: string, value: number, set: (n: number) => void) => (
    <div className="flex items-center justify-between gap-2">
      <span className="truncate text-sm text-text-primary">{label}</span>
      <span className="flex items-center gap-2">
        <button type="button" onClick={() => set(Math.max(0, value - 1))} aria-label={`One less for ${label}`} className="rounded-lg border border-divider p-1.5">
          <Minus size={14} />
        </button>
        <span className="w-8 text-center text-lg font-bold tabular-nums">{value}</span>
        <button type="button" onClick={() => set(Math.min(999, value + 1))} aria-label={`One more for ${label}`} className="rounded-lg bg-primary p-1.5 text-white">
          <Plus size={14} />
        </button>
      </span>
    </div>
  );

  return (
    <div className="space-y-2">
      {stepper(m.home?.name ?? "Home", home, setHome)}
      {stepper(m.away?.name ?? "Away", away, setAway)}
      {knockout && level && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-text-secondary">
          Level. Goes through:
          {(["home", "away"] as const).map((s) => (
            <label key={s} className="flex items-center gap-1">
              <input type="radio" name={`through-${m.id}`} checked={through === s} onChange={() => setThrough(s)} />
              {(s === "home" ? m.home?.name : m.away?.name) ?? s}
            </label>
          ))}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" disabled={busy} onClick={() => void save("live")} className="rounded-lg border border-divider px-3 py-1.5 text-xs font-semibold text-text-primary disabled:opacity-50">
          {m.status === "live" ? "Update live score" : "Start, live"}
        </button>
        <button type="button" disabled={busy} onClick={() => void save("finished")} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
          {m.status === "finished" ? "Correct result" : "Final result"}
        </button>
      </div>
    </div>
  );
}

function Schedule({ match: m, onChange }: { match: TournamentMatch; onChange: (v: TournamentView) => void }) {
  const { toast } = useToast();
  const [when, setWhen] = useState(m.starts_at ? toLocalInput(m.starts_at) : "");
  const [venue, setVenue] = useState(m.venue ?? "");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      onChange(await updateMatch(m.id, { starts_at: when ? new Date(when).toISOString() : null, venue: venue.trim() || null }));
      toast("Saved.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  const field = "h-9 rounded-lg border border-divider bg-surface-card px-2 text-xs outline-none focus:border-primary";
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-[11px] text-text-secondary">
        When
        <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={field} />
      </label>
      <label className="flex flex-1 flex-col gap-1 text-[11px] text-text-secondary">
        Where
        <input value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={100} placeholder="Court 2" className={`${field} min-w-[100px]`} />
      </label>
      <button type="button" disabled={busy} onClick={() => void save()} className="h-9 rounded-lg border border-divider px-3 text-xs font-semibold text-text-primary disabled:opacity-50">
        Save
      </button>
    </div>
  );
}
