"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { getEvent } from "@/lib/api/events";
import { RegisterModal } from "@/components/register-modal";
import type { Event } from "@/lib/api/types";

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

export default function EventDetailPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [event, setEvent] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (!id || state.status !== "authenticated") return;
    getEvent(id)
      .then(setEvent)
      .catch(() => setError("Event not found."))
      .finally(() => setLoading(false));
  }, [id, state.status]);

  if (loading) {
    return (
      <main className="flex-1">
        <div className="mx-auto max-w-2xl px-5 py-8 flex flex-col gap-4">
          <div className="rounded-2xl bg-surface-card h-56 animate-pulse" />
          <div className="rounded-2xl bg-surface-card h-32 animate-pulse" />
        </div>
      </main>
    );
  }

  if (error || !event) {
    return (
      <main className="flex-1 flex items-center justify-center flex-col gap-3 px-5">
        <p className="text-lg font-semibold text-text-primary">{error ?? "Something went wrong"}</p>
        <Link href="/events" className="text-sm font-medium text-primary">&larr; Back to events</Link>
      </main>
    );
  }

  const isFree = Number(event.price) === 0;
  const spotsLeft = event.capacity ? event.capacity - event.registered_count : null;
  const isSoldOut = spotsLeft !== null && spotsLeft <= 0;

  return (
    <>
      <main className="flex-1 pb-24">
        {event.poster_url ? (
          <img src={event.poster_url} alt={event.title} className="w-full h-56 object-cover" />
        ) : (
          <div className="w-full h-56 bg-navy flex items-center justify-center">
            <span className="text-5xl font-bold text-white/20">{event.title[0]}</span>
          </div>
        )}

        <div className="mx-auto max-w-2xl px-5">
          <Link href="/events" className="inline-block mt-5 text-xs font-medium text-text-secondary hover:text-text-primary transition">
            &larr; All events
          </Link>

          <div className="mt-3">
            <p className="text-xs font-semibold text-primary uppercase tracking-wider">{event.club.name}</p>
            <h1 className="mt-1.5 text-[26px] font-bold text-text-primary leading-tight tracking-tight">
              {event.title}
            </h1>
            {event.category && (
              <span className="inline-block mt-2.5 text-xs font-medium px-2.5 py-1 rounded-full bg-navy/5 text-text-secondary">
                {event.category.name}
              </span>
            )}
          </div>

          <div className="mt-5 rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] overflow-hidden divide-y divide-divider">
            <MetaRow label="Date" value={formatDateTime(event.start_time)} />
            {event.venue && <MetaRow label="Venue" value={event.venue} />}
            <MetaRow label="Entry" value={isFree ? "Free" : `Rs.${Number(event.price).toFixed(0)}`} />
            {spotsLeft !== null && (
              <MetaRow
                label="Availability"
                value={isSoldOut ? "Sold out" : `${spotsLeft} of ${event.capacity} spots left`}
              />
            )}
            {event.allow_teams && (
              <MetaRow label="Teams" value={`Up to ${event.max_team_size} members`} />
            )}
          </div>

          {event.description && (
            <div className="mt-4 rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4">
              <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">About</p>
              <p className="text-sm text-text-secondary leading-relaxed whitespace-pre-line">
                {event.description}
              </p>
            </div>
          )}
        </div>

        {/* Sticky CTA */}
        <div className="fixed bottom-0 left-0 right-0 bg-surface-card border-t border-divider px-5 py-4 flex items-center gap-4">
          <div className="flex-1">
            <p className="text-[15px] font-bold text-text-primary">
              {isFree ? "Free entry" : `Rs.${Number(event.price).toFixed(0)}`}
            </p>
            {spotsLeft !== null && !isSoldOut && (
              <p className="text-xs text-text-secondary">{spotsLeft} spots remaining</p>
            )}
          </div>
          <button
            disabled={isSoldOut}
            onClick={() => setShowModal(true)}
            className="h-[52px] px-8 rounded-[14px] bg-primary text-white text-sm font-medium transition hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isSoldOut ? "Sold out" : "Register"}
          </button>
        </div>
      </main>

      {showModal && event && (
        <RegisterModal
          eventId={event.id}
          isFree={isFree}
          price={Number(event.price)}
          onClose={() => setShowModal(false)}
        />
      )}
    </>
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
