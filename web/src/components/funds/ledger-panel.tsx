"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { addLedgerEntry, deleteLedgerEntry, downloadLedgerCsv, getLedger, rupees, toPaise } from "@/lib/api/funds";
import { uploadDocument } from "@/lib/api/paperwork";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { PrivateFileLink } from "@/components/private-file-link";
import type { LedgerRow, MoneyKind } from "@/lib/api/types";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";
const field = "h-9 rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary";
const SUGGESTED = ["Registration fees", "Sponsorship", "Food", "Printing", "Prizes", "Travel", "Equipment", "Decoration", "Other"];

function todayInput() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Everything that came in and went out, with receipts. Exportable for audits. */
export function LedgerPanel({
  clubId,
  events,
  onChanged,
}: {
  clubId: string;
  events: Array<{ id: string; title: string }>;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [rows, setRows] = useState<LedgerRow[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<MoneyKind>("expense");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(todayInput);
  const [eventId, setEventId] = useState("");
  const [receipt, setReceipt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => getLedger(clubId).then(setRows);

  useEffect(() => {
    getLedger(clubId)
      .then(setRows)
      .catch((err) => {
        setRows([]);
        toast(extractErrorMessage(err), "error");
      });
  }, [clubId, toast]);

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

  async function save(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const paise = toPaise(amount);
    if (!paise) return toast("Enter an amount in rupees, like 250 or 249.50.", "error");
    setBusy(true);
    try {
      await addLedgerEntry(clubId, {
        kind,
        amount_paise: paise,
        category: category.trim() || "Other",
        description: description.trim(),
        occurred_on: date,
        ...(eventId ? { event_id: eventId } : {}),
        ...(receipt ? { receipt_url: receipt } : {}),
      });
      await load();
      onChanged();
      setAmount("");
      setDescription("");
      setReceipt(null);
      setAdding(false);
      toast("Recorded.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove(r: LedgerRow) {
    if (!confirm(`Delete "${r.description}"?`)) return;
    try {
      await deleteLedgerEntry(r.id);
      setRows((prev) => prev?.filter((x) => x.id !== r.id) ?? null);
      onChanged();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {!adding && (
          <button type="button" onClick={() => setAdding(true)} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white">
            Record income or spending
          </button>
        )}
        <button
          type="button"
          onClick={() => void downloadLedgerCsv(clubId).catch((err) => toast(extractErrorMessage(err), "error"))}
          className="rounded-lg border border-divider px-4 py-2 text-xs font-semibold text-text-primary"
        >
          Download CSV
        </button>
      </div>

      {adding && (
        <form onSubmit={save} className={`${card} p-4 space-y-3`}>
          <div className="flex gap-2">
            {(["expense", "income"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold ${kind === k ? "bg-navy text-white" : "border border-divider text-text-primary"}`}
              >
                {k === "expense" ? "Money spent" : "Money received"}
              </button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="Amount (₹)" className={field} aria-label="Amount in rupees" />
            <input value={category} onChange={(e) => setCategory(e.target.value)} list="ledger-categories" placeholder="Category" maxLength={60} className={field} aria-label="Category" />
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} aria-label="Date" />
          </div>
          <datalist id="ledger-categories">
            {SUGGESTED.map((c) => <option key={c} value={c} />)}
          </datalist>
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What for, e.g. Tea and snacks for volunteers" maxLength={300} className={`${field} w-full`} aria-label="Description" />
          <div className="flex flex-wrap items-center gap-3">
            <select value={eventId} onChange={(e) => setEventId(e.target.value)} className={field} aria-label="Event">
              <option value="">Not for a particular event</option>
              {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
            </select>
            <label className="cursor-pointer text-xs font-medium text-primary">
              {receipt ? "Receipt attached ✓" : "Attach receipt"}
              <input type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => e.target.files?.[0] && void attach(e.target.files[0])} />
            </label>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !amount || !description.trim()} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
              Save
            </button>
            <button type="button" onClick={() => setAdding(false)} className="text-xs text-text-secondary">Cancel</button>
          </div>
        </form>
      )}

      {rows === null ? (
        <div className={`${card} h-32 animate-pulse`} />
      ) : rows.length === 0 ? (
        <div className={`${card} p-6 text-center`}>
          <p className="text-sm text-text-secondary">Nothing recorded yet. Confirmed payments and paid claims appear here on their own.</p>
        </div>
      ) : (
        <div className={`${card} divide-y divide-divider`}>
          {rows.map((r) => (
            <div key={r.id} className="flex items-start gap-3 px-4 py-3 text-sm">
              <div className="w-16 shrink-0 text-xs text-text-secondary">
                {new Date(r.occurred_on).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-text-primary truncate">{r.description}</p>
                <p className="text-xs text-text-secondary">
                  {r.category}
                  {r.event && ` · ${r.event.title}`}
                  {r.source !== "manual" && ` · ${r.source === "registration" ? "payment" : "reimbursement"}`}
                  {r.receipt_url && (
                    <>
                      {" · "}
                      <PrivateFileLink url={r.receipt_url} className="text-primary hover:underline">receipt</PrivateFileLink>
                    </>
                  )}
                </p>
              </div>
              <div className="text-right">
                <p className={`font-semibold ${r.kind === "income" ? "text-emerald-700" : "text-text-primary"}`}>
                  {r.kind === "income" ? "+" : "−"}{rupees(r.amount_paise)}
                </p>
                {r.source === "manual" && (
                  <button type="button" onClick={() => void remove(r)} className="text-xs text-text-secondary hover:text-red-600">
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
