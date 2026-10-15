"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { getTicket, getTicketQr, cancelRegistration } from "@/lib/api/registrations";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";
import type { Registration } from "@/lib/api/types";
import { UpiPayPanel } from "@/components/upi-pay-panel";
import { RazorpayPayButton } from "@/components/razorpay-pay-button";

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function StatusPill({ status }: { status: Registration["status"] }) {
  const config: Record<Registration["status"], { label: string; className: string }> = {
    CONFIRMED: { label: "Confirmed", className: "bg-green-50 text-green-700" },
    PENDING_PAYMENT: { label: "Awaiting payment", className: "bg-amber-50 text-amber-700" },
    PENDING: { label: "Pending", className: "bg-amber-50 text-amber-700" },
    AWAITING_APPROVAL: { label: "Awaiting approval", className: "bg-amber-50 text-amber-700" },
    REJECTED: { label: "Not approved", className: "bg-red-50 text-red-600" },
    ATTENDED: { label: "Attended", className: "bg-navy/5 text-text-secondary" },
    NO_SHOW: { label: "No show", className: "bg-navy/5 text-text-secondary" },
    CANCELLED: { label: "Cancelled", className: "bg-red-50 text-red-600" },
  };
  const { label, className } = config[status] ?? { label: status, className: "bg-navy/5 text-text-secondary" };
  return (
    <span className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-semibold ${className}`}>
      {label}
    </span>
  );
}

export default function TicketDetailPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();

  const [ticket, setTicket] = useState<Registration | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (!id || state.status !== "authenticated") return;
    Promise.all([
      getTicket(id),
      getTicketQr(id).catch(() => null),
    ]).then(([reg, qr]) => {
      setTicket(reg);
      setQrCode(qr);
    }).catch(() => {
      router.replace("/tickets");
    }).finally(() => setLoading(false));
  }, [id, state.status, router]);

  async function handleCancel() {
    if (!ticket) return;
    setCancelling(true);
    try {
      await cancelRegistration(ticket.id);
      toast("Registration cancelled.", "info");
      router.replace("/tickets");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setCancelling(false);
      setShowCancelConfirm(false);
    }
  }

  if (loading) {
    return (
      <main className="flex-1">
        <div className="mx-auto max-w-2xl px-5 py-8 flex flex-col gap-4">
          <div className="rounded-2xl bg-surface-card h-48 animate-pulse" />
          <div className="rounded-2xl bg-surface-card h-64 animate-pulse" />
        </div>
      </main>
    );
  }

  if (!ticket) return null;

  const eventStarted = new Date(ticket.event.start_time) < new Date();
  const canCancel = ticket.status === "CONFIRMED" && !eventStarted;
  const isFree = Number(ticket.event.price) === 0;

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-5">
        <div className="mx-auto max-w-2xl">
          <Link href="/tickets" className="text-xs font-medium text-white/50 hover:text-white/80 transition">
            &larr; My tickets
          </Link>
          <div className="mt-4 flex items-start justify-between gap-4">
            <h1 className="text-[22px] font-bold text-white leading-tight">{ticket.event.title}</h1>
            <StatusPill status={ticket.status} />
          </div>
          <p className="mt-1 text-sm text-white/50">{ticket.event.club.name}</p>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6 space-y-4">
        {/* Paid to the club over UPI: pay, then send the transaction reference */}
        {ticket.payment_method === "UPI" && ticket.status === "PENDING_PAYMENT" && (
          <UpiPayPanel registrationId={ticket.id} onChange={(p) => !p && router.push("/tickets")} />
        )}

        {/* Paid through Razorpay */}
        {ticket.payment_method === "RAZORPAY" && ticket.status === "PENDING" && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3.5 flex items-center gap-3">
            <div className="flex-1">
              <p className="text-sm font-semibold text-amber-800">Payment pending</p>
              <p className="mt-0.5 text-xs text-amber-700">
                Pay within 30 minutes of registering to get your seat; after that the registration lapses.
              </p>
            </div>
            <RazorpayPayButton registrationId={ticket.id} onPaid={() => window.location.reload()} />
          </div>
        )}

        {/* Event details card */}
        <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] overflow-hidden divide-y divide-divider">
          <MetaRow label="Date" value={formatDateTime(ticket.event.start_time)} />
          {ticket.event.venue && <MetaRow label="Venue" value={ticket.event.venue} />}
          <MetaRow label="Entry" value={isFree ? "Free" : `₹${Number(ticket.event.price).toFixed(0)}`} />
        </div>

        {/* QR code */}
        {ticket.status === "CONFIRMED" && qrCode && (
          <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-6 flex flex-col items-center gap-3">
            <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Entry QR code</p>
            <img src={qrCode} alt="QR Code" className="w-52 h-52 rounded-xl" />
            <p className="text-xs text-text-secondary text-center">Show this at the venue entrance.</p>
          </div>
        )}

        {/* Cancel */}
        {canCancel && !showCancelConfirm && (
          <button
            onClick={() => setShowCancelConfirm(true)}
            className="w-full text-sm font-medium text-red-500 hover:text-red-700 transition py-2"
          >
            Cancel registration
          </button>
        )}

        {showCancelConfirm && (
          <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 space-y-3">
            <p className="text-sm font-semibold text-text-primary">Cancel this registration?</p>
            <p className="text-xs text-text-secondary">This action cannot be undone.</p>
            <div className="flex gap-3">
              <Button variant="outline" onClick={() => setShowCancelConfirm(false)} className="flex-1">
                Keep it
              </Button>
              <Button variant="destructive" loading={cancelling} onClick={handleCancel} className="flex-1">
                Cancel registration
              </Button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-4 px-4 py-3.5">
      <span className="text-xs font-medium text-text-secondary w-20 shrink-0">{label}</span>
      <span className="text-sm font-medium text-text-primary">{value}</span>
    </div>
  );
}
