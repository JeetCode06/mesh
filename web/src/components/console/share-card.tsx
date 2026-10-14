"use client";

import { useState } from "react";
import Link from "next/link";
import { publishTemplate } from "@/lib/api/library";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import type { Event, FormQuestion, TemplateKind } from "@/lib/api/types";

const CHOICES: Array<{ kind: TemplateKind; label: string; hint: string }> = [
  { kind: "event_format", label: "This event as a format", hint: "Length, seats, price, teams, approval and its form. Not the title, date or place." },
  { kind: "form", label: "Its registration form", hint: "Just the questions." },
  { kind: "certificate", label: "Its certificate design", hint: "The artwork and where names go." },
];

/** In the organiser console: give other clubs a copy of what worked. */
export function ShareCard({ event, questions }: { event: Event; questions: FormQuestion[] }) {
  const { toast } = useToast();
  const [kind, setKind] = useState<TemplateKind | null>(null);
  const [name, setName] = useState(event.title);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState(false);

  async function share() {
    if (!kind) return;
    setBusy(true);
    try {
      await publishTemplate(event.club_id, {
        kind,
        name: name.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(kind === "form" ? { questions } : { event_id: event.id }),
      });
      setShared(true);
      setKind(null);
      toast("Shared to the template library.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  const choices = CHOICES.filter((c) => c.kind !== "form" || questions.length > 0);

  return (
    <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 space-y-3">
      <p className="text-sm font-semibold text-text-primary">Share with other clubs</p>
      <p className="text-xs text-text-secondary">
        Put a copy in the <Link href="/library" className="text-primary">template library</Link> for any club to reuse.
        {shared && " Thanks for sharing!"}
      </p>
      <div className="flex flex-wrap gap-2">
        {choices.map((c) => (
          <button
            key={c.kind}
            type="button"
            onClick={() => setKind(kind === c.kind ? null : c.kind)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${kind === c.kind ? "bg-navy text-white" : "border border-divider text-text-primary"}`}
          >
            {c.label}
          </button>
        ))}
      </div>
      {kind && (
        <div className="space-y-2">
          <p className="text-xs text-text-secondary">{choices.find((c) => c.kind === kind)?.hint}</p>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Name in the library" className="h-9 w-full rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary" />
          <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder="What it's good for (optional)" className="h-9 w-full rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary" />
          <button type="button" disabled={busy || !name.trim()} onClick={() => void share()} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
            Share
          </button>
        </div>
      )}
    </div>
  );
}
