"use client";

import { useCallback, useEffect, useState, type SubmitEvent } from "react";
import { createPoll, deletePoll, getEventPolls, setPollActive } from "@/lib/api/polls";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { PollBars } from "@/components/poll-bars";
import type { Poll } from "@/lib/api/types";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";
const REFRESH_MS = 5000;

/** Organisers write polls ahead of time and run one at a time during the event. */
export function PollsTab({ eventId }: { eventId: string }) {
  const { toast } = useToast();
  const [polls, setPolls] = useState<Poll[] | null>(null);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(
    () => getEventPolls(eventId).then(setPolls).catch((err) => toast(extractErrorMessage(err), "error")),
    [eventId, toast],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Keep results moving while a poll is running.
  const running = polls?.some((p) => p.is_active) ?? false;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(t);
  }, [running, load]);

  async function add(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const opts = options.map((o) => o.trim()).filter(Boolean);
    if (opts.length < 2) {
      toast("Give at least two options.", "error");
      return;
    }
    setSaving(true);
    try {
      await createPoll(eventId, question.trim(), opts);
      setQuestion("");
      setOptions(["", ""]);
      await load();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(p: Poll) {
    try {
      await setPollActive(p.id, !p.is_active);
      await load();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function remove(p: Poll) {
    if (!confirm("Delete this poll and its votes?")) return;
    try {
      await deletePoll(p.id);
      setPolls((prev) => prev?.filter((x) => x.id !== p.id) ?? null);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-text-secondary">
        Registered attendees see the running poll on the event page. Starting a poll stops any other.
      </p>

      {polls === null && <div className={`${card} h-24 animate-pulse`} />}

      {polls?.map((p) => (
        <div key={p.id} className={`${card} p-4 space-y-3`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-text-primary">{p.question}</p>
              <p className="text-xs text-text-secondary mt-0.5">
                {p.is_active ? "Running" : "Not running"} · {p.results.total_votes} vote{p.results.total_votes === 1 ? "" : "s"}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => void toggle(p)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${p.is_active ? "border border-divider text-text-primary" : "bg-primary text-white"}`}
              >
                {p.is_active ? "Stop" : "Start"}
              </button>
              <button type="button" onClick={() => void remove(p)} className="rounded-lg border border-divider px-3 py-1.5 text-xs text-red-600">
                Delete
              </button>
            </div>
          </div>
          <PollBars results={p.results} />
        </div>
      ))}

      <form onSubmit={add} className={`${card} p-4 space-y-2`}>
        <p className="text-sm font-semibold text-text-primary">New poll</p>
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Question"
          maxLength={500}
          className="h-10 w-full rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary"
        />
        {options.map((o, i) => (
          <div key={i} className="flex gap-2">
            <input
              value={o}
              onChange={(e) => setOptions((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
              placeholder={`Option ${i + 1}`}
              maxLength={200}
              className="h-9 flex-1 rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary"
            />
            {options.length > 2 && (
              <button
                type="button"
                onClick={() => setOptions((prev) => prev.filter((_, j) => j !== i))}
                className="text-xs text-text-secondary hover:text-red-600"
                aria-label={`Remove option ${i + 1}`}
              >
                Remove
              </button>
            )}
          </div>
        ))}
        <div className="flex items-center justify-between">
          {options.length < 10 ? (
            <button type="button" onClick={() => setOptions((prev) => [...prev, ""])} className="text-xs font-medium text-primary">
              + Add option
            </button>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={saving || !question.trim()}
            className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            Save poll
          </button>
        </div>
      </form>
    </div>
  );
}
