"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { decideClaim, getClaims, rupees, submitClaim, toPaise } from "@/lib/api/funds";
import { uploadDocument } from "@/lib/api/paperwork";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { PrivateFileLink } from "@/components/private-file-link";
import type { ClaimStatus, ExpenseClaim } from "@/lib/api/types";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";
const field = "h-9 rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary";

const LABELS: Record<ClaimStatus, { text: string; tone: string }> = {
  pending: { text: "Waiting", tone: "bg-amber-100 text-amber-800" },
  approved: { text: "Approved, to be paid", tone: "bg-sky-100 text-sky-800" },
  rejected: { text: "Turned down", tone: "bg-red-100 text-red-700" },
  paid: { text: "Paid", tone: "bg-emerald-100 text-emerald-800" },
};

/**
 * Members claim back what they spent for the club; treasurers approve and
 * pay, and paid claims go into the ledger. Members see only their own.
 */
export function ClaimsPanel({
  clubId,
  events,
  onChanged,
  compact = false,
}: {
  clubId: string;
  events: Array<{ id: string; title: string }>;
  onChanged?: () => void;
  /** On the club page: just the member's own claims and the form. */
  compact?: boolean;
}) {
  const { toast } = useToast();
  const [data, setData] = useState<{ can_decide: boolean; claims: ExpenseClaim[] } | null>(null);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [eventId, setEventId] = useState("");
  const [receipt, setReceipt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getClaims(clubId).then(setData).catch(() => setData({ can_decide: false, claims: [] }));
  }, [clubId]);

  const reload = () => getClaims(clubId).then(setData);

  async function attach(file: File) {
    if (file.size > 10 * 1024 * 1024) return toast("Files can be up to 10 MB.", "error");
    setBusy(true);
    try {
      setReceipt(await uploadDocument(file));
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function send(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const paise = toPaise(amount);
    if (!paise) return toast("Enter an amount in rupees, like 250 or 249.50.", "error");
    setBusy(true);
    try {
      await submitClaim(clubId, {
        amount_paise: paise,
        category: category.trim() || "Other",
        description: description.trim(),
        ...(eventId ? { event_id: eventId } : {}),
        ...(receipt ? { receipt_url: receipt } : {}),
      });
      await reload();
      setOpen(false);
      setAmount("");
      setDescription("");
      setReceipt(null);
      toast("Claim sent to the treasurer.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function decide(c: ExpenseClaim, status: Exclude<ClaimStatus, "pending">) {
    const note =
      status === "rejected"
        ? prompt("Why? They'll see this.") ?? undefined
        : status === "paid"
          ? undefined
          : prompt("Anything to tell them? (optional)") ?? undefined;
    if (status === "rejected" && !note?.trim()) return;
    try {
      await decideClaim(c.id, status, note?.trim() || undefined);
      await reload();
      onChanged?.();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  if (!data) return compact ? null : <div className={`${card} h-32 animate-pulse`} />;
  const shown = data.claims;

  return (
    <div className="space-y-3">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="rounded-lg border border-divider px-4 py-2 text-xs font-semibold text-text-primary hover:border-primary">
          Claim back money you spent for the club
        </button>
      ) : (
        <form onSubmit={send} className={`${card} p-4 space-y-2`}>
          <div className="grid gap-2 sm:grid-cols-2">
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="Amount (₹)" className={field} aria-label="Amount in rupees" />
            <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Category, e.g. Food" maxLength={60} className={field} aria-label="Category" />
          </div>
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What you bought and why" maxLength={300} className={`${field} w-full`} aria-label="Description" />
          <div className="flex flex-wrap items-center gap-3">
            {events.length > 0 && (
              <select value={eventId} onChange={(e) => setEventId(e.target.value)} className={field} aria-label="Event">
                <option value="">Not for a particular event</option>
                {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
              </select>
            )}
            <label className="cursor-pointer text-xs font-medium text-primary">
              {receipt ? "Bill attached ✓" : "Attach the bill"}
              <input type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => e.target.files?.[0] && void attach(e.target.files[0])} />
            </label>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !amount || !description.trim()} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
              Send claim
            </button>
            <button type="button" onClick={() => setOpen(false)} className="text-xs text-text-secondary">Cancel</button>
          </div>
        </form>
      )}

      {shown.length === 0 ? (
        !compact && <p className="text-sm text-text-secondary">No claims yet.</p>
      ) : (
        <div className={`${card} divide-y divide-divider`}>
          {shown.map((c) => (
            <div key={c.id} className="px-4 py-3 text-sm space-y-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-text-primary">
                  <span className="font-semibold">{rupees(c.amount_paise)}</span> · {c.description}
                </p>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${LABELS[c.status].tone}`}>{LABELS[c.status].text}</span>
              </div>
              <p className="text-xs text-text-secondary">
                {data.can_decide && c.requester ? `${c.requester.name} · ` : ""}
                {c.category}
                {c.event && ` · ${c.event.title}`}
                {c.receipt_url && (
                  <>
                    {" · "}
                    <PrivateFileLink url={c.receipt_url} className="text-primary hover:underline">bill</PrivateFileLink>
                  </>
                )}
              </p>
              {c.decision_note && <p className="text-xs text-text-secondary">&ldquo;{c.decision_note}&rdquo;</p>}
              {data.can_decide && !compact && (c.status === "pending" || c.status === "approved") && (
                <div className="flex gap-3 pt-1">
                  {c.status === "pending" && (
                    <button type="button" onClick={() => void decide(c, "approved")} className="text-xs font-semibold text-primary">Approve</button>
                  )}
                  <button type="button" onClick={() => void decide(c, "paid")} className="text-xs font-semibold text-emerald-700">Mark paid</button>
                  <button type="button" onClick={() => void decide(c, "rejected")} className="text-xs text-red-600">Turn down</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
