"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { useParams } from "next/navigation";
import { CircleCheck, ExternalLink, FileText } from "lucide-react";
import { getJudgeSheet, scoreEntry, type JudgeSheet } from "@/lib/api/competitions";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4";

/** A judge's marking sheet, opened from their private link. No account needed. */
export default function JudgePage() {
  const { token } = useParams<{ token: string }>();
  const [sheet, setSheet] = useState<JudgeSheet | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getJudgeSheet(token)
      .then(setSheet)
      .catch((err) => setError(extractErrorMessage(err)));
  }, [token]);

  if (error) {
    return (
      <main className="flex-1 flex flex-col items-center justify-center gap-2 px-5 text-center">
        <p className="text-lg font-semibold text-text-primary">{error}</p>
        <p className="text-sm text-text-secondary">Ask the organisers to send you a new link.</p>
      </main>
    );
  }

  if (!sheet) {
    return (
      <main className="flex-1 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </main>
    );
  }

  const outOf = sheet.rubric.reduce((s, c) => s + c.max, 0);
  const marked = sheet.entries.filter((e) => e.my_score).length;

  return (
    <main className="flex-1 pb-12">
      <div className="bg-navy px-5 py-7">
        <div className="mx-auto max-w-2xl">
          <p className="text-xs text-white/50">Judging</p>
          <h1 className="mt-1 text-[22px] font-bold text-white">{sheet.event.title}</h1>
          <p className="mt-1 text-sm text-white/60">
            Hello {sheet.judge.name}. {marked} of {sheet.entries.length} entries marked.
          </p>
        </div>
      </div>
      <div className="mx-auto max-w-2xl space-y-4 px-5 py-6">
        <p className="text-sm text-text-secondary">
          {sheet.locked
            ? "Results are out, so marks are final. Thank you for judging."
            : `Mark each entry out of ${outOf}. Entrants' names are hidden so the marks are about the work. You can change a mark until the organisers publish results.`}
        </p>
        {sheet.entries.length === 0 && <p className={`${card} text-sm text-text-secondary`}>No entries yet. Check back after entries close.</p>}
        {sheet.entries.map((entry, i) => (
          <EntrySheet key={entry.id} index={i + 1} token={token} sheet={sheet} entry={entry} outOf={outOf} onSaved={setSheet} />
        ))}
      </div>
    </main>
  );
}

function EntrySheet({
  index,
  token,
  sheet,
  entry,
  outOf,
  onSaved,
}: {
  index: number;
  token: string;
  sheet: JudgeSheet;
  entry: JudgeSheet["entries"][number];
  outOf: number;
  onSaved: (s: JudgeSheet) => void;
}) {
  const { toast } = useToast();
  const [marks, setMarks] = useState<Record<string, string>>(() =>
    Object.fromEntries(sheet.rubric.map((c) => [c.id, entry.my_score?.marks[c.id]?.toString() ?? ""])),
  );
  const [comment, setComment] = useState(entry.my_score?.comment ?? "");
  const [saving, setSaving] = useState(false);
  const total = sheet.rubric.reduce((s, c) => s + (Number(marks[c.id]) || 0), 0);

  async function save(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    try {
      const values = Object.fromEntries(sheet.rubric.map((c) => [c.id, Number(marks[c.id])]));
      onSaved(await scoreEntry(token, entry.id, values, comment.trim() || undefined));
      toast(`Entry ${index} marked.`, "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className={`${card} space-y-3`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 text-xs font-semibold text-text-secondary">#{index}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-text-primary">{entry.title}</p>
          {entry.summary && <p className="mt-1 whitespace-pre-line text-sm text-text-secondary">{entry.summary}</p>}
        </div>
        {entry.my_score && (
          <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700">
            <CircleCheck size={14} /> {Number(entry.my_score.total)} / {outOf}
          </span>
        )}
      </div>
      {(entry.links.length > 0 || entry.file_link) && (
        <div className="space-y-1 text-sm">
          {entry.links.map((l) => (
            <a key={l} href={l} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 break-all text-primary">
              <ExternalLink size={14} className="shrink-0" /> {l}
            </a>
          ))}
          {entry.file_link && (
            <a href={entry.file_link} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-primary">
              <FileText size={14} className="shrink-0" /> Attached file
            </a>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {sheet.rubric.map((c) => (
          <label key={c.id} className="flex flex-col gap-1 text-xs text-text-secondary">
            {c.label} (0–{c.max})
            <input
              type="number"
              min={0}
              max={c.max}
              step="any"
              required
              disabled={sheet.locked}
              value={marks[c.id]}
              onChange={(e) => setMarks((prev) => ({ ...prev, [c.id]: e.target.value }))}
              className="h-10 rounded-lg border border-divider bg-surface-card px-3 text-sm text-text-primary outline-none focus:border-primary"
            />
          </label>
        ))}
      </div>
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        disabled={sheet.locked}
        rows={2}
        maxLength={2000}
        placeholder="A note for the organisers (optional)"
        aria-label="Note for the organisers"
        className="w-full rounded-lg border border-divider bg-surface-card px-3 py-2 text-sm outline-none focus:border-primary"
      />
      {!sheet.locked && (
        <div className="flex items-center justify-between">
          <span className="text-xs text-text-secondary">
            Total {total} / {outOf}
          </span>
          <button type="submit" disabled={saving} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
            {entry.my_score ? "Update marks" : "Save marks"}
          </button>
        </div>
      )}
    </form>
  );
}
