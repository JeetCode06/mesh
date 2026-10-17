"use client";

import { useCallback, useEffect, useState, type SubmitEvent } from "react";
import { Copy, ExternalLink, Trash2 } from "lucide-react";
import {
  addJudge,
  getCompetitionBoard,
  publishResults,
  removeJudge,
  setupCompetition,
  type Award,
  type CompetitionBoard,
} from "@/lib/api/competitions";
import { extractErrorMessage } from "@/lib/api/client";
import { formatDateTime, toLocalInput } from "@/lib/format";
import { useToast } from "@/components/toast";
import { PrivateFileLink } from "@/components/private-file-link";
import type { Event } from "@/lib/api/types";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";
const field = "h-10 rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary";
const PLACES = ["Winner", "1st runner-up", "2nd runner-up"];

/**
 * Running the event as a hackathon or competition: what judges mark, when
 * entries close, who judges, the ranking, and publishing the winners.
 */
export function CompetitionTab({ event }: { event: Event }) {
  const { toast } = useToast();
  const [board, setBoard] = useState<CompetitionBoard | null>(null);

  const load = useCallback(
    () => getCompetitionBoard(event.id).then(setBoard).catch((err) => toast(extractErrorMessage(err), "error")),
    [event.id, toast],
  );

  useEffect(() => {
    void load();
  }, [load]);

  if (!board) return <div className={`${card} h-32 animate-pulse`} />;

  return (
    <div className="space-y-4">
      <p className="text-sm text-text-secondary">
        Registered participants (or teams) send in one entry each. Judges mark entries against your criteria through a private link, no account
        needed. You then pick the winners, who get an achievement on their profile.
      </p>
      <RubricCard event={event} board={board} onSaved={setBoard} />
      {board.competition && (
        <>
          <JudgesCard eventId={event.id} board={board} onChange={load} />
          <EntriesCard eventId={event.id} board={board} onPublished={load} />
        </>
      )}
    </div>
  );
}

function RubricCard({ event, board, onSaved }: { event: Event; board: CompetitionBoard; onSaved: (b: CompetitionBoard) => void }) {
  const { toast } = useToast();
  const c = board.competition;
  const [rows, setRows] = useState(c?.rubric.map(({ label, max }) => ({ label, max })) ?? [
    { label: "Idea", max: 10 },
    { label: "Execution", max: 10 },
    { label: "Presentation", max: 10 },
  ]);
  const [closes, setCloses] = useState(c?.submissions_close_at ? toLocalInput(c.submissions_close_at) : "");
  const [saving, setSaving] = useState(false);
  const locked = !!c?.results_published_at;

  async function save(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const rubric = rows.map((r) => ({ label: r.label.trim(), max: Number(r.max) })).filter((r) => r.label);
    if (rubric.length === 0) return toast("Add at least one thing to mark.", "error");
    setSaving(true);
    try {
      onSaved(await setupCompetition(event.id, rubric, closes ? new Date(closes).toISOString() : null));
      toast(c ? "Saved." : "Entries are open. Participants can send theirs from the event page.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className={`${card} p-4 space-y-3`}>
      <div>
        <p className="text-sm font-semibold text-text-primary">{c ? "What judges mark" : "Run this event as a competition"}</p>
        <p className="mt-0.5 text-xs text-text-secondary">
          Each criterion is marked from 0 to its maximum. Out of {rows.reduce((s, r) => s + (Number(r.max) || 0), 0)} in all.
        </p>
      </div>
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            value={r.label}
            disabled={locked}
            onChange={(e) => setRows((prev) => prev.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
            placeholder="e.g. Originality"
            maxLength={80}
            aria-label={`Criterion ${i + 1}`}
            className={`${field} flex-1`}
          />
          <span className="text-xs text-text-secondary">out of</span>
          <input
            type="number"
            min={1}
            max={100}
            value={r.max}
            disabled={locked}
            onChange={(e) => setRows((prev) => prev.map((x, j) => (j === i ? { ...x, max: Number(e.target.value) } : x)))}
            aria-label={`Maximum for criterion ${i + 1}`}
            className={`${field} w-20`}
          />
          {rows.length > 1 && !locked && (
            <button
              type="button"
              onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
              className="text-text-secondary hover:text-red-600"
              aria-label={`Remove criterion ${i + 1}`}
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      ))}
      {rows.length < 10 && !locked && (
        <button type="button" onClick={() => setRows((prev) => [...prev, { label: "", max: 10 }])} className="text-xs font-medium text-primary">
          + Add criterion
        </button>
      )}
      <label className="flex flex-col gap-1 text-xs text-text-secondary">
        Entries close (leave empty to keep them open until the event ends)
        <input type="datetime-local" value={closes} disabled={locked} onChange={(e) => setCloses(e.target.value)} className={`${field} max-w-xs`} />
      </label>
      {locked ? (
        <p className="text-xs text-text-secondary">Results are out, so the criteria are fixed.</p>
      ) : (
        <button type="submit" disabled={saving} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
          {c ? "Save" : "Open entries"}
        </button>
      )}
    </form>
  );
}

function JudgesCard({ eventId, board, onChange }: { eventId: string; board: CompetitionBoard; onChange: () => Promise<unknown> }) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  const entries = board.entries?.length ?? 0;

  async function invite(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    try {
      const judge = await addJudge(eventId, name.trim(), email.trim());
      setLink({ name: name.trim(), url: judge.link });
      setName("");
      setEmail("");
      await onChange();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string, who: string) {
    if (!confirm(`Remove ${who}? Their link stops working and their marks are deleted.`)) return;
    try {
      await removeJudge(eventId, id);
      await onChange();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  return (
    <div className={`${card} p-4 space-y-3`}>
      <p className="text-sm font-semibold text-text-primary">Judges</p>
      {board.judges?.length === 0 && <p className="text-xs text-text-secondary">No judges yet. Invite them by email; they don&apos;t need a Mesh account.</p>}
      {board.judges?.map((j) => (
        <div key={j.id} className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-text-primary">{j.name}</p>
            <p className="truncate text-xs text-text-secondary">{j.email}</p>
          </div>
          <span className="text-xs text-text-secondary">
            {j.scored} of {entries} marked
          </span>
          <button type="button" onClick={() => void remove(j.id, j.name)} className="text-text-secondary hover:text-red-600" aria-label={`Remove ${j.name}`}>
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      {link && (
        <div className="rounded-xl bg-primary/10 p-3 text-xs text-text-primary">
          <p>
            We emailed {link.name} their link. It is shown only now, in case you want to send it another way:
          </p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate">{link.url}</code>
            <button
              type="button"
              onClick={() => void navigator.clipboard.writeText(link.url).then(() => toast("Link copied.", "success"))}
              className="flex items-center gap-1 font-semibold text-primary"
            >
              <Copy size={14} /> Copy
            </button>
          </div>
        </div>
      )}
      <form onSubmit={invite} className="flex flex-wrap gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" required minLength={2} maxLength={100} className={`${field} flex-1 min-w-[140px]`} />
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" required maxLength={254} className={`${field} flex-1 min-w-[180px]`} />
        <button type="submit" disabled={saving} className="h-10 rounded-lg bg-primary px-4 text-xs font-semibold text-white disabled:opacity-50">
          Invite
        </button>
      </form>
    </div>
  );
}

function EntriesCard({ eventId, board, onPublished }: { eventId: string; board: CompetitionBoard; onPublished: () => Promise<unknown> }) {
  const { toast } = useToast();
  const entries = board.entries ?? [];
  const published = board.competition?.results_published_at;
  // Award titles by entry; prefilled from what was published, or the top three.
  const [awards, setAwards] = useState<Record<string, string>>(() => {
    if (board.awards?.length) return Object.fromEntries(board.awards.map((a) => [a.submission_id ?? "", a.title]));
    return Object.fromEntries(entries.filter((e) => e.average !== null).slice(0, 3).map((e, i) => [e.id, PLACES[i]]));
  });
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  async function publish() {
    const chosen: Award[] = entries
      .filter((e) => awards[e.id]?.trim())
      .map((e) => ({ submission_id: e.id, title: awards[e.id].trim() }))
      .map((a, i) => ({ ...a, rank: i + 1 }));
    if (chosen.length === 0) return toast("Give at least one entry an award.", "error");
    const list = chosen.map((a) => a.title).join(", ");
    if (!confirm(`Publish ${list}? Marking stops, entries close and the winners are told.`)) return;
    setSaving(true);
    try {
      await publishResults(eventId, chosen);
      toast("Results are out.", "success");
      await onPublished();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`${card} p-4 space-y-3`}>
      <div>
        <p className="text-sm font-semibold text-text-primary">Entries ({entries.length})</p>
        <p className="mt-0.5 text-xs text-text-secondary">
          {published
            ? `Results published ${formatDateTime(published)}. You can change the awards and publish again.`
            : board.competition?.submissions_close_at
              ? `Entries close ${formatDateTime(board.competition.submissions_close_at)}. Ranked by the judges' average mark.`
              : "Entries close when the event ends. Ranked by the judges' average mark."}
        </p>
      </div>
      {entries.length === 0 && <p className="text-xs text-text-secondary">No entries yet.</p>}
      {entries.map((e, i) => (
        <div key={e.id} className="rounded-xl border border-divider">
          <div className="flex items-center gap-3 px-3 py-2.5">
            <span className="w-5 text-xs font-semibold text-text-secondary">{i + 1}</span>
            <button
              type="button"
              onClick={() => setOpen((prev) => (prev === e.id ? null : e.id))}
              aria-expanded={open === e.id}
              className="min-w-0 flex-1 text-left"
            >
              <p className="truncate text-sm font-medium text-text-primary">{e.title}</p>
              <p className="truncate text-xs text-text-secondary">{e.entrant}</p>
            </button>
            <span className="text-right text-xs text-text-secondary">
              <span className="block text-sm font-semibold text-text-primary">
                {e.average ?? "—"}
                {e.average !== null && <span className="text-xs font-normal text-text-secondary"> / {board.out_of}</span>}
              </span>
              {e.judged_by} judge{e.judged_by === 1 ? "" : "s"}
            </span>
            <input
              value={awards[e.id] ?? ""}
              onChange={(ev) => setAwards((prev) => ({ ...prev, [e.id]: ev.target.value }))}
              placeholder="Award"
              maxLength={100}
              aria-label={`Award for ${e.title}`}
              className={`${field} h-8 w-32`}
            />
          </div>
          {open === e.id && (
            <div className="space-y-2 border-t border-divider px-3 py-3 text-sm">
              {e.summary && <p className="whitespace-pre-line text-text-secondary">{e.summary}</p>}
              {e.links.map((l) => (
                <a key={l} href={l} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 break-all text-primary">
                  <ExternalLink size={14} className="shrink-0" /> {l}
                </a>
              ))}
              {e.file_url && <PrivateFileLink url={e.file_url}>Open the attached file</PrivateFileLink>}
              {!e.summary && e.links.length === 0 && !e.file_url && <p className="text-text-secondary">Only a title.</p>}
            </div>
          )}
        </div>
      ))}
      {entries.length > 0 && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-text-secondary">Type an award next to each winner, in order. Leave the rest empty.</p>
          <button type="button" disabled={saving} onClick={() => void publish()} className="shrink-0 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
            {published ? "Publish again" : "Publish results"}
          </button>
        </div>
      )}
    </div>
  );
}
