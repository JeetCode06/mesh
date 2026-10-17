"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { ExternalLink, Trophy } from "lucide-react";
import { getMyCompetition, getResults, submitEntry, type MyCompetition, type Results } from "@/lib/api/competitions";
import { extractErrorMessage } from "@/lib/api/client";
import { formatDateTime } from "@/lib/format";
import { useToast } from "@/components/toast";
import { FileAnswer } from "@/components/form-fields";
import { PrivateFileLink } from "@/components/private-file-link";
import type { Event } from "@/lib/api/types";

const card = "mt-4 rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4";
const heading = "text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2";
const field = "w-full rounded-xl border border-divider bg-surface-card px-3 py-2.5 text-sm outline-none focus:border-primary";

/**
 * A competition on the event page: the winners once they're out, how entries
 * are judged, and the viewer's (or their team's) entry. Hidden for events
 * that aren't competitions.
 */
export function CompetitionPanel({ event }: { event: Event }) {
  const [mine, setMine] = useState<MyCompetition | null>(null);
  const [results, setResults] = useState<Results | null>(null);

  useEffect(() => {
    getMyCompetition(event.id).then(setMine).catch(() => {});
    getResults(event.id).then(setResults).catch(() => {});
  }, [event.id]);

  const c = mine?.competition;
  if (!c) return null;

  return (
    <>
      {results?.published && results.awards.length > 0 && <Winners results={results} />}
      <div className={card}>
        <p className={heading}>Competition</p>
        <p className="text-sm text-text-secondary">
          Judges mark each entry on {c.rubric.map((r) => `${r.label} (${r.max})`).join(", ")}.
          {!c.results_published_at &&
            (c.submissions_close_at
              ? ` Entries close ${formatDateTime(c.submissions_close_at)}.`
              : " Entries stay open until the event ends.")}
        </p>
        {mine.registered ? (
          mine.open ? (
            <EntryForm event={event} mine={mine} onSaved={setMine} />
          ) : mine.entry ? (
            <SentEntry entry={mine.entry} />
          ) : (
            <p className="mt-3 text-sm text-text-secondary">Entries are closed.</p>
          )
        ) : (
          <p className="mt-3 text-sm text-text-secondary">
            {mine.open ? "Register for the event to send an entry." : "Entries are closed."}
          </p>
        )}
      </div>
    </>
  );
}

function Winners({ results }: { results: Results }) {
  return (
    <div className={card}>
      <p className={heading}>Winners</p>
      <ul className="space-y-3">
        {results.awards.map((a, i) => (
          <li key={i} className="flex items-start gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden>
              <Trophy size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-text-primary">{a.title}</p>
              <p className="text-sm text-text-secondary">
                {a.entry?.title}
                {a.entry?.team ? ` by ${a.entry.team}` : ""}
              </p>
              {a.people.length > 0 && <p className="text-xs text-text-secondary">{a.people.map((p) => p.name).join(", ")}</p>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SentEntry({ entry }: { entry: NonNullable<MyCompetition["entry"]> }) {
  return (
    <div className="mt-3 space-y-1.5 rounded-xl border border-divider p-3 text-sm">
      <p className="font-semibold text-text-primary">{entry.title}</p>
      {entry.summary && <p className="whitespace-pre-line text-text-secondary">{entry.summary}</p>}
      {entry.links.map((l) => (
        <a key={l} href={l} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 break-all text-primary">
          <ExternalLink size={14} className="shrink-0" /> {l}
        </a>
      ))}
      {entry.file_url && <PrivateFileLink url={entry.file_url}>Your attached file</PrivateFileLink>}
    </div>
  );
}

function EntryForm({ event, mine, onSaved }: { event: Event; mine: MyCompetition; onSaved: (m: MyCompetition) => void }) {
  const { toast } = useToast();
  const entry = mine.entry;
  const [title, setTitle] = useState(entry?.title ?? "");
  const [summary, setSummary] = useState(entry?.summary ?? "");
  const [links, setLinks] = useState((entry?.links ?? []).join("\n"));
  const [fileUrl, setFileUrl] = useState(entry?.file_url ?? "");
  const [saving, setSaving] = useState(false);

  async function save(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const list = links.split(/\s+/).map((l) => l.trim()).filter(Boolean);
    if (list.some((l) => !l.startsWith("https://"))) return toast("Links must start with https://", "error");
    if (list.length > 5) return toast("Up to five links.", "error");
    setSaving(true);
    try {
      onSaved(await submitEntry(event.id, { title: title.trim(), summary: summary.trim() || undefined, links: list, file_url: fileUrl || null }));
      toast(entry ? "Entry updated." : "Entry sent. You can change it until entries close.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-3 space-y-3">
      <p className="text-sm font-semibold text-text-primary">
        {entry ? "Your entry" : event.allow_teams ? "Send your team's entry" : "Send your entry"}
      </p>
      {event.allow_teams && <p className="text-xs text-text-secondary">One entry per team. Anyone in the team can send or change it.</p>}
      <label className="block text-xs text-text-secondary">
        Project name *
        <input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} maxLength={150} className={`${field} mt-1`} />
      </label>
      <label className="block text-xs text-text-secondary">
        What it does
        <textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={4} maxLength={3000} className={`${field} mt-1`} />
      </label>
      <label className="block text-xs text-text-secondary">
        Links: code, demo, slides (one per line, up to five)
        <textarea
          value={links}
          onChange={(e) => setLinks(e.target.value)}
          rows={3}
          placeholder="https://github.com/..."
          className={`${field} mt-1 font-mono text-xs`}
        />
      </label>
      <div className="space-y-1 text-xs text-text-secondary">
        <p>A file, if you have one (PDF or image, up to 10 MB)</p>
        <FileAnswer id="entry-file" url={fileUrl} onUploaded={setFileUrl} />
        {fileUrl && (
          <div className="flex gap-3">
            <PrivateFileLink url={fileUrl}>Open the file</PrivateFileLink>
            <button type="button" onClick={() => setFileUrl("")} className="text-red-600">
              Remove
            </button>
          </div>
        )}
      </div>
      <button type="submit" disabled={saving} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
        {entry ? "Save changes" : "Send entry"}
      </button>
    </form>
  );
}
