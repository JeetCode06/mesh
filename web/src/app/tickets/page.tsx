"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { getMyTickets } from "@/lib/api/registrations";
import type { Registration } from "@/lib/api/types";

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function StatusPill({ status }: { status: Registration["status"] }) {
  const config: Record<Registration["status"], { label: string; className: string }> = {
    CONFIRMED: { label: "Confirmed", className: "bg-green-50 text-green-700" },
    PENDING_PAYMENT: { label: "Payment pending", className: "bg-amber-50 text-amber-700" },
    PENDING: { label: "Pending", className: "bg-amber-50 text-amber-700" },
    AWAITING_APPROVAL: { label: "Awaiting approval", className: "bg-amber-50 text-amber-700" },
    REJECTED: { label: "Not approved", className: "bg-red-50 text-red-600" },
    ATTENDED: { label: "Attended", className: "bg-navy/5 text-text-secondary" },
    NO_SHOW: { label: "No show", className: "bg-navy/5 text-text-secondary" },
    CANCELLED: { label: "Cancelled", className: "bg-red-50 text-red-600" },
  };
  const { label, className } = config[status] ?? { label: status, className: "bg-navy/5 text-text-secondary" };
  return (
    <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${className}`}>
      {label}
    </span>
  );
}

export default function TicketsPage() {
  const { state } = useAuth();
  const router = useRouter();
  const [tickets, setTickets] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getMyTickets()
      .then((res) => setTickets(res.data))
      .catch(() => setTickets([]))
      .finally(() => setLoading(false));
  }, [state.status]);

  const now = new Date();
  const upcoming = tickets.filter((t) => new Date(t.event.start_time) >= now);
  const past = tickets.filter((t) => new Date(t.event.start_time) < now);

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-5">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-[26px] font-bold text-white leading-tight tracking-tight">My Tickets</h1>
          <p className="mt-1 text-sm text-white/50">Your registered events</p>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6 space-y-8">
        {loading ? (
          <div className="flex flex-col gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="rounded-2xl bg-surface-card h-24 animate-pulse" />
            ))}
          </div>
        ) : tickets.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <p className="text-lg font-semibold text-text-primary">No tickets yet</p>
            <p className="mt-1 text-sm text-text-secondary">Register for an event to get started.</p>
            <Link href="/events" className="mt-4 text-sm font-medium text-primary">Browse events &rarr;</Link>
          </div>
        ) : (
          <>
            {upcoming.length > 0 && (
              <section>
                <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">Upcoming</h2>
                <div className="flex flex-col gap-3">
                  {upcoming.map((t) => <TicketCard key={t.id} ticket={t} />)}
                </div>
              </section>
            )}
            {past.length > 0 && (
              <section>
                <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">Past</h2>
                <div className="flex flex-col gap-3">
                  {past.map((t) => <TicketCard key={t.id} ticket={t} />)}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}

function TicketCard({ ticket }: { ticket: Registration }) {
  return (
    <Link
      href={`/tickets/${ticket.id}`}
      className="block rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 hover:shadow-[0px_0px_32px_rgba(0,0,0,0.09)] transition-shadow"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-[15px] font-semibold text-text-primary truncate">{ticket.event.title}</p>
          <p className="mt-0.5 text-xs text-text-secondary">{ticket.event.club.name}</p>
          <p className="mt-2 text-xs text-text-secondary">
            {formatDate(ticket.event.start_time)} - {formatTime(ticket.event.start_time)}
            {ticket.event.venue && ` - ${ticket.event.venue}`}
          </p>
        </div>
        <StatusPill status={ticket.status} />
      </div>
    </Link>
  );
}
