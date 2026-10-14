"use client";

import { useEffect, useMemo, useState } from "react";
import { confirmPayments, getPaymentsToCheck, rejectPayment, rupees } from "@/lib/api/funds";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import type { PaymentToCheck } from "@/lib/api/types";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";
const when = (d: string) =>
  new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/**
 * UPI payments waiting for the treasurer. Match each UTR against the bank
 * statement, tick the ones that arrived and confirm them together.
 */
export function PaymentsPanel({ clubId, onChanged }: { clubId: string; onChanged: () => void }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<PaymentToCheck[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getPaymentsToCheck(clubId)
      .then(setRows)
      .catch((err) => {
        setRows([]);
        toast(extractErrorMessage(err), "error");
      });
  }, [clubId, toast]);

  const reported = useMemo(() => rows?.filter((r) => r.utr) ?? [], [rows]);
  const waiting = useMemo(() => rows?.filter((r) => !r.utr) ?? [], [rows]);
  const pickedTotal = reported.filter((r) => picked.has(r.id)).reduce((s, r) => s + r.amount_paise, 0);

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function confirmPicked() {
    if (!picked.size) return;
    if (!confirm(`Confirm ${picked.size} payment${picked.size === 1 ? "" : "s"} (${rupees(pickedTotal)})? Tickets will be issued.`)) return;
    setBusy(true);
    try {
      const out = await confirmPayments(clubId, [...picked]);
      setRows((prev) => prev?.filter((r) => !picked.has(r.id) || out.skipped.includes(r.id)) ?? null);
      setPicked(new Set());
      toast(`${out.confirmed} confirmed${out.skipped.length ? `, ${out.skipped.length} skipped` : ""}.`, "success");
      onChanged();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function notFound(r: PaymentToCheck) {
    const reason = prompt(
      `Tell ${r.user?.name ?? "them"} what's wrong. They'll be asked to check and resend.`,
      `We couldn't find a ${rupees(r.amount_paise)} payment with UTR ${r.utr}. Please check the number.`,
    );
    if (!reason?.trim()) return;
    try {
      await rejectPayment(clubId, r.id, reason.trim());
      setRows((prev) => prev?.map((x) => (x.id === r.id ? { ...x, utr: null, note: reason.trim() } : x)) ?? null);
      setPicked((prev) => {
        const next = new Set(prev);
        next.delete(r.id);
        return next;
      });
      onChanged();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  if (!rows) return <div className={`${card} h-32 animate-pulse`} />;

  return (
    <div className="space-y-4">
      <p className="text-sm text-text-secondary">
        Open your bank or UPI app&apos;s statement, find each transaction by its UTR (and the MSH reference in the note),
        then confirm the ones that arrived. Confirming issues the ticket and records the money in the ledger.
      </p>

      {reported.length === 0 ? (
        <div className={`${card} p-6 text-center`}>
          <p className="text-sm text-text-secondary">No payments waiting to be checked.</p>
        </div>
      ) : (
        <div className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider px-4 py-3">
            <label className="flex items-center gap-2 text-sm text-text-primary">
              <input
                type="checkbox"
                checked={picked.size === reported.length}
                onChange={(e) => setPicked(e.target.checked ? new Set(reported.map((r) => r.id)) : new Set())}
              />
              Select all
            </label>
            <button
              type="button"
              disabled={busy || picked.size === 0}
              onClick={() => void confirmPicked()}
              className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {picked.size ? `Confirm ${picked.size} · ${rupees(pickedTotal)}` : "Confirm selected"}
            </button>
          </div>
          <div className="divide-y divide-divider">
            {reported.map((r) => (
              <div key={r.id} className="flex items-start gap-3 px-4 py-3">
                <input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} className="mt-1" aria-label={`Select ${r.user?.name}`} />
                <div className="flex-1 min-w-0 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-medium text-text-primary">
                      {r.user?.name ?? "Unknown"} <span className="text-text-secondary font-normal">· {r.event.title}</span>
                    </p>
                    <p className="font-semibold text-text-primary">{rupees(r.amount_paise)}</p>
                  </div>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    UTR <span className="font-mono text-text-primary">{r.utr}</span> · note <span className="font-mono">{r.ref}</span>
                    {r.utr_submitted_at && ` · sent ${when(r.utr_submitted_at)}`}
                  </p>
                  <button type="button" onClick={() => void notFound(r)} className="mt-1 text-xs text-red-600 hover:underline">
                    Can&apos;t find it
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {waiting.length > 0 && (
        <section>
          <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
            Holding a seat, not paid yet ({waiting.length})
          </h3>
          <div className={`${card} divide-y divide-divider`}>
            {waiting.map((r) => (
              <div key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5 text-sm">
                <p className="text-text-primary">
                  {r.user?.name ?? "Unknown"} <span className="text-text-secondary">· {r.event.title}</span>
                </p>
                <p className="text-xs text-text-secondary">
                  {r.note ? "Asked to resend the UTR" : `Registered ${when(r.registered_at)}`}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-text-secondary">
            Seats are released automatically if nobody reports a payment within three hours.
          </p>
        </section>
      )}
    </div>
  );
}
