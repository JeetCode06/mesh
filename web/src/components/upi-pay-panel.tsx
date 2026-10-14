"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getTicketPayment, rupees, submitUtr } from "@/lib/api/funds";
import { cancelRegistration } from "@/lib/api/registrations";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import type { UpiPayment } from "@/lib/api/types";

function holdText(until: string | null | undefined, now: number) {
  if (!until) return null;
  const mins = Math.round((new Date(until).getTime() - now) / 60000);
  if (mins <= 0) return "Your seat hold is ending. Pay and send the reference soon.";
  if (mins < 60) return `We'll hold your seat for ${mins} more minute${mins === 1 ? "" : "s"}.`;
  const hrs = Math.floor(mins / 60);
  return `We'll hold your seat for about ${hrs} hour${hrs === 1 ? "" : "s"}.`;
}

/**
 * Paying a club directly over UPI: scan or tap to pay the exact amount with
 * the reference in the note, then send the UPI transaction reference (UTR)
 * so the treasurer can match it against the bank statement.
 */
export function UpiPayPanel({
  registrationId,
  onChange,
}: {
  registrationId: string;
  /** Called after the payment state changes, e.g. to refresh the ticket. */
  onChange?: (p: UpiPayment | null) => void;
}) {
  const { toast } = useToast();
  const [pay, setPay] = useState<UpiPayment | null>(null);
  const [utr, setUtr] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);

  useEffect(() => {
    getTicketPayment(registrationId)
      .then((p) => {
        setNow(Date.now());
        setPay(p);
      })
      .catch(() => setPay(null));
  }, [registrationId]);

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const p = await submitUtr(registrationId, utr);
      setPay(p);
      setUtr("");
      onChange?.(p);
      toast("Thanks. The treasurer will confirm your ticket once they see the payment.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!confirm("Give up your seat? You haven't paid yet, so nothing needs refunding.")) return;
    try {
      await cancelRegistration(registrationId);
      onChange?.(null);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied.`, "success");
    } catch {
      toast(text, "info");
    }
  }

  if (!pay || pay.method !== "UPI" || pay.status !== "PENDING_PAYMENT") return null;

  if (pay.utr) {
    return (
      <div className="rounded-2xl bg-sky-50 border border-sky-200 px-4 py-3.5">
        <p className="text-sm font-semibold text-sky-900">Payment being checked</p>
        <p className="mt-0.5 text-xs text-sky-800">
          You sent UTR <span className="font-mono">{pay.utr}</span>. Your ticket appears here once the club&apos;s treasurer
          confirms it, usually within a day.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-5 space-y-4">
      <div>
        <p className="text-sm font-semibold text-text-primary">
          Pay {rupees(Math.round((pay.amount ?? 0) * 100))} to {pay.payee}
        </p>
        <p className="mt-0.5 text-xs text-text-secondary">{holdText(pay.hold_until, now)}</p>
      </div>

      {pay.note && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2.5">
          <p className="text-xs font-semibold text-red-800">The treasurer couldn&apos;t find your payment</p>
          <p className="mt-0.5 text-xs text-red-700">{pay.note}</p>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-4 items-center">
        {pay.qr && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={pay.qr} alt="UPI QR code" width={180} height={180} className="rounded-xl border border-divider" />
        )}
        <div className="flex-1 space-y-2 text-sm w-full">
          <p className="text-xs text-text-secondary">Scan with any UPI app, or on your phone:</p>
          {pay.upi_link && (
            <a href={pay.upi_link} className="block rounded-xl bg-primary px-4 py-2.5 text-center text-sm font-semibold text-white">
              Open UPI app
            </a>
          )}
          <dl className="grid grid-cols-[auto_1fr_auto] gap-x-3 gap-y-1.5 text-xs">
            <dt className="text-text-secondary">UPI ID</dt>
            <dd className="font-mono text-text-primary truncate">{pay.upi_id}</dd>
            <button type="button" onClick={() => void copy(pay.upi_id ?? "", "UPI ID")} className="text-primary">Copy</button>
            <dt className="text-text-secondary">Note</dt>
            <dd className="font-mono text-text-primary">{pay.ref}</dd>
            <button type="button" onClick={() => void copy(pay.ref ?? "", "Reference")} className="text-primary">Copy</button>
          </dl>
          <p className="text-xs text-text-secondary">
            Pay the exact amount and keep <span className="font-mono">{pay.ref}</span> in the note so the treasurer can
            match it.
          </p>
        </div>
      </div>

      <form onSubmit={send} className="space-y-2">
        <label htmlFor="utr" className="text-sm font-medium text-text-primary">
          After paying, enter the UPI transaction ID
        </label>
        <p className="text-xs text-text-secondary">
          Your UPI app shows it on the payment receipt as UTR, UPI Ref No. or Transaction ID, usually 12 digits.
        </p>
        <div className="flex gap-2">
          <input
            id="utr"
            value={utr}
            onChange={(e) => setUtr(e.target.value)}
            inputMode="numeric"
            autoComplete="off"
            placeholder="e.g. 412356789012"
            maxLength={60}
            className="h-10 flex-1 rounded-xl border border-divider bg-surface-card px-3 font-mono text-sm outline-none focus:border-primary"
          />
          <button type="submit" disabled={busy || utr.trim().length < 6} className="rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50">
            Send
          </button>
        </div>
      </form>

      <button type="button" onClick={() => void cancel()} className="text-xs text-text-secondary hover:text-red-600">
        Changed your mind? Give up the seat
      </button>
    </div>
  );
}
