"use client";

import { useState } from "react";
import { deletePaperwork, downloadLetter, updatePaperwork, uploadDocument } from "@/lib/api/paperwork";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { PrivateFileLink } from "@/components/private-file-link";
import type { ClubMember, PaperworkItem, PaperworkStatus } from "@/lib/api/types";

export const STATUS_LABELS: Record<PaperworkStatus, string> = {
  not_started: "Not started",
  letter_ready: "Letter printed",
  submitted: "Submitted, waiting",
  signed: "Signed",
  rejected: "Sent back",
};

const STATUS_TONE: Record<PaperworkStatus, string> = {
  not_started: "bg-navy/5 text-text-secondary",
  letter_ready: "bg-sky-100 text-sky-800",
  submitted: "bg-amber-100 text-amber-800",
  signed: "bg-emerald-100 text-emerald-800",
  rejected: "bg-red-100 text-red-700",
};

const field = "h-9 rounded-lg border border-divider bg-surface-card px-2 text-sm outline-none focus:border-primary";
const day = 86400e3;

function dueText(due: string | null, now: number, signed: boolean) {
  if (!due) return null;
  const d = new Date(due);
  const label = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  if (signed) return { text: `due ${label}`, late: false };
  const days = Math.floor((d.getTime() - now) / day);
  if (days < 0) return { text: `overdue since ${label}`, late: true };
  if (days === 0) return { text: "due today", late: true };
  return { text: `due ${label} (${days} day${days === 1 ? "" : "s"})`, late: false };
}

/** yyyy-mm-dd in local time, for date inputs. */
function toDateInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * One signature to chase. The core team can change everything; the member
 * it's assigned to can move it along, print the letter and upload the scan.
 */
export function PaperworkItemRow({
  item,
  canManage,
  members,
  letterFields,
  now,
  onChange,
  onDelete,
}: {
  item: PaperworkItem;
  canManage: boolean;
  members: ClubMember[];
  letterFields?: string[];
  now: number;
  onChange: (item: PaperworkItem) => void;
  onDelete?: (id: string) => void;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState(item.notes ?? "");
  const [letter, setLetter] = useState(item.letter_template ?? "");
  const [editingLetter, setEditingLetter] = useState(false);
  const due = dueText(item.due_at, now, item.status === "signed");

  async function patch(p: Parameters<typeof updatePaperwork>[1], done?: string) {
    setBusy(true);
    try {
      onChange(await updatePaperwork(item.id, p));
      if (done) toast(done, "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function letterPdf() {
    setBusy(true);
    try {
      await downloadLetter(item.id);
      if (item.status === "not_started") onChange({ ...item, status: "letter_ready" });
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function uploadScan(file: File) {
    if (file.size > 10 * 1024 * 1024) {
      toast("Files can be up to 10 MB.", "error");
      return;
    }
    setBusy(true);
    try {
      const url = await uploadDocument(file);
      // A signed copy usually means it's signed; leave "sent back" alone.
      const status = item.status === "rejected" ? undefined : ("signed" as const);
      onChange(await updatePaperwork(item.id, { signed_scan_url: url, ...(status ? { status } : {}) }));
      toast("Signed copy saved.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm(`Remove "${item.title}" from this event?`)) return;
    try {
      await deletePaperwork(item.id);
      onDelete?.(item.id);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  return (
    <details className="group">
      <summary className="flex items-center gap-3 px-4 py-3 cursor-pointer list-none">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.status === "signed" ? "bg-emerald-500" : due?.late ? "bg-red-500" : "bg-amber-400"}`} />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-text-primary truncate">
            {item.title}
            {!item.mandatory && <span className="ml-1.5 text-xs font-normal text-text-secondary">optional</span>}
          </p>
          <p className="text-xs text-text-secondary truncate">
            {item.signer}
            {item.assignee ? ` · ${item.assignee.name}` : " · nobody assigned"}
            {due && <span className={due.late ? " text-red-600" : ""}> · {due.text}</span>}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_TONE[item.status]}`}>
          {STATUS_LABELS[item.status]}
        </span>
      </summary>

      <div className="px-4 pb-4 pt-1 space-y-3 text-sm">
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-xs text-text-secondary">
            Status
            <select
              value={item.status}
              disabled={busy}
              onChange={(e) => void patch({ status: e.target.value as PaperworkStatus })}
              className={field}
            >
              {Object.entries(STATUS_LABELS).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </label>
          {canManage && (
            <>
              <label className="flex flex-col gap-1 text-xs text-text-secondary">
                Chased by
                <select
                  value={item.assignee?.id ?? ""}
                  disabled={busy}
                  onChange={(e) => void patch({ assignee_id: e.target.value || null }, e.target.value ? "Assigned. They'll get a note." : undefined)}
                  className={field}
                >
                  <option value="">Nobody yet</option>
                  {members.map((m) => m.user && (
                    <option key={m.user_id} value={m.user_id}>
                      {m.user.name}{m.position ? ` (${m.position})` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-text-secondary">
                Due
                <input
                  type="date"
                  value={toDateInput(item.due_at)}
                  disabled={busy}
                  onChange={(e) => void patch({ due_at: e.target.value ? new Date(`${e.target.value}T09:00`).toISOString() : null })}
                  className={field}
                />
              </label>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {item.has_letter && (
            <button type="button" disabled={busy} onClick={() => void letterPdf()} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
              Download letter (PDF)
            </button>
          )}
          <label className="rounded-lg border border-divider px-3 py-1.5 text-xs font-medium text-text-primary cursor-pointer hover:border-primary">
            {item.signed_scan_url ? "Replace signed copy" : "Upload signed copy"}
            <input
              type="file"
              accept="application/pdf,image/*"
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void uploadScan(f);
              }}
            />
          </label>
          {item.signed_scan_url && (
            <PrivateFileLink url={item.signed_scan_url} className="text-xs font-medium text-primary hover:underline">
              View signed copy
            </PrivateFileLink>
          )}
          {canManage && (
            <button type="button" onClick={() => setEditingLetter((v) => !v)} className="text-xs text-text-secondary hover:text-text-primary">
              {item.has_letter ? "Edit letter" : "Add a letter"}
            </button>
          )}
        </div>

        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => notes !== (item.notes ?? "") && void patch({ notes: notes || null })}
          placeholder="Notes: who you met, what they asked for…"
          rows={2}
          maxLength={2000}
          className="w-full rounded-lg border border-divider bg-surface-card px-3 py-2 text-sm outline-none focus:border-primary"
        />

        {canManage && editingLetter && (
          <div className="space-y-2">
            <textarea
              value={letter}
              onChange={(e) => setLetter(e.target.value)}
              rows={10}
              maxLength={10000}
              placeholder={"To\nThe {{signer}},\n\nSubject: …"}
              className="w-full rounded-lg border border-divider bg-surface-card px-3 py-2 font-mono text-xs outline-none focus:border-primary"
            />
            {letterFields && (
              <p className="text-xs text-text-secondary">
                Fields you can use: {letterFields.map((f) => `{{${f}}}`).join(" ")}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void patch({ letter_template: letter.trim() || null }, "Letter saved.").then(() => setEditingLetter(false))}
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Save letter
              </button>
              <button type="button" onClick={() => setEditingLetter(false)} className="text-xs text-text-secondary">Cancel</button>
            </div>
          </div>
        )}

        {canManage && onDelete && (
          <button type="button" onClick={() => void remove()} className="text-xs text-text-secondary hover:text-red-600">
            Remove from this event
          </button>
        )}
      </div>
    </details>
  );
}
