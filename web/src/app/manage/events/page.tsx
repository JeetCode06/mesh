"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { getManagedEvents, deleteEvent } from "@/lib/api/events";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import type { Event } from "@/lib/api/types";
import { getMyMemberships } from "@/lib/api/clubs";

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

const STATUS_PILL: Record<string, { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-navy/5 text-text-secondary" },
  published: { label: "Published", className: "bg-green-50 text-green-700" },
  cancelled: { label: "Cancelled", className: "bg-red-50 text-red-600" },
  completed: { label: "Completed", className: "bg-navy/5 text-text-secondary" },
};

export default function ManageEventsPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // Deleting is for the host club's leads; the core team and co-hosts can't.
  const [leadOf, setLeadOf] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getMyMemberships()
      .then((ms) => setLeadOf(new Set(ms.filter((m) => m.role === "lead").map((m) => m.club.id))))
      .catch(() => {});
    getManagedEvents()
      .then(setEvents)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [state]);

  async function handleDelete(id: string, title: string) {
    if (!confirm(`Delete "${title}"? This cannot be undone.`)) return;
    setDeletingId(id);
    try {
      await deleteEvent(id);
      setEvents((prev) => prev.filter((e) => e.id !== id));
      toast("Event deleted.", "info");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-5">
        <div className="mx-auto max-w-2xl flex items-end justify-between">
          <div>
            <h1 className="text-[26px] font-bold text-white leading-tight tracking-tight">Manage Events</h1>
            <p className="mt-1 text-sm text-white/50">Events you organise</p>
          </div>
          <Link
            href="/manage/events/new"
            className="h-9 px-4 rounded-full bg-primary text-white text-sm font-semibold flex items-center hover:opacity-90 transition"
          >
            + New event
          </Link>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6">
        {loading ? (
          <div className="flex flex-col gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-2xl bg-surface-card h-20 animate-pulse" />
            ))}
          </div>
        ) : events.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <p className="text-lg font-semibold text-text-primary">No events yet</p>
            <p className="mt-1 text-sm text-text-secondary">Create your first event to get started.</p>
            <Link href="/manage/events/new" className="mt-4 text-sm font-medium text-primary">
              Create event &rarr;
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {events.map((event) => {
              const pill = STATUS_PILL[event.status] ?? STATUS_PILL.draft;
              return (
                <div
                  key={event.id}
                  className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 flex items-center gap-4"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Link href={`/manage/events/${event.id}`} className="text-[15px] font-semibold text-text-primary truncate hover:text-primary">{event.title}</Link>
                      <span className={`shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full ${pill.className}`}>
                        {pill.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-text-secondary">
                      {event.club.name} · {formatDate(event.start_time)} · {event.registered_count} registered
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      href={`/manage/events/${event.id}/edit`}
                      className="text-xs font-semibold text-primary hover:opacity-70 transition"
                    >
                      Edit
                    </Link>
                    <Link
                      href={`/manage/events/${event.id}/certificates`}
                      className="text-xs font-semibold text-text-secondary hover:text-primary transition"
                    >
                      Certificates
                    </Link>
                    {leadOf.has(event.club_id) && (
                      <button
                        type="button"
                        onClick={() => handleDelete(event.id, event.title)}
                        disabled={deletingId === event.id}
                        className="text-xs font-semibold text-red-500 hover:text-red-700 transition disabled:opacity-40"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
