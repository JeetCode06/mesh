"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { getEvent } from "@/lib/api/events";
import { EventForm } from "@/components/event-form";
import type { Event } from "@/lib/api/types";

export default function EditEventPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [event, setEvent] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
    if (state.status === "authenticated" && state.user.role === "STUDENT") {
      router.replace("/events");
    }
  }, [state, router]);

  useEffect(() => {
    if (!id || state.status !== "authenticated") return;
    getEvent(id)
      .then(setEvent)
      .catch(() => router.replace("/manage/events"))
      .finally(() => setLoading(false));
  }, [id, state.status, router]);

  if (loading) {
    return (
      <main className="flex-1">
        <div className="mx-auto max-w-2xl px-5 py-8">
          <div className="rounded-2xl bg-surface-card h-96 animate-pulse" />
        </div>
      </main>
    );
  }

  if (!event) return null;

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-5">
        <div className="mx-auto max-w-2xl">
          <Link href="/manage/events" className="text-xs font-medium text-white/50 hover:text-white/80 transition">
            &larr; My events
          </Link>
          <h1 className="mt-4 text-[22px] font-bold text-white leading-tight">Edit: {event.title}</h1>
        </div>
      </div>
      <div className="mx-auto max-w-2xl px-5 py-6">
        <EventForm event={event} />
      </div>
    </main>
  );
}
