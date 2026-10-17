"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { EventForm } from "@/components/event-form";
import { getMyMemberships } from "@/lib/api/clubs";
import { applyTemplate } from "@/lib/api/library";
import type { EventFormat } from "@/lib/api/types";

// Reading ?format= needs a Suspense boundary on a prerendered page.
export default function NewEventPage() {
  return (
    <Suspense fallback={null}>
      <NewEvent />
    </Suspense>
  );
}

function NewEvent() {
  const { state } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const formatId = params.get("format");
  // From a fest page: "Add an event" starts it in the fest, for that club.
  const festId = params.get("fest") ?? undefined;
  const clubId = params.get("club") ?? undefined;
  // undefined: still loading a format; null: none asked for (or it failed).
  const [preset, setPreset] = useState<EventFormat | null | undefined>(formatId ? undefined : null);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state, router]);

  // Starting from a library format: count the use for one of the user's clubs.
  useEffect(() => {
    if (!formatId || state.status !== "authenticated") return;
    getMyMemberships()
      .then((ms) => {
        const club = ms.find((m) => m.role === "lead" || m.role === "core")?.club;
        if (!club) throw new Error("no club");
        return applyTemplate(formatId, { club_id: club.id });
      })
      .then((r) => setPreset(r.format ?? null))
      .catch(() => setPreset(null));
  }, [formatId, state.status]);

  if (state.status !== "authenticated" || preset === undefined) return null;

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-5">
        <div className="mx-auto max-w-2xl">
          <Link href="/manage/events" className="text-xs font-medium text-white/50 hover:text-white/80 transition">
            &larr; My events
          </Link>
          <h1 className="mt-4 text-[26px] font-bold text-white leading-tight tracking-tight">New event</h1>
        </div>
      </div>
      <div className="mx-auto max-w-2xl px-5 py-6">
        {preset && (
          <p className="mb-4 rounded-xl bg-sky-50 border border-sky-200 px-4 py-3 text-sm text-sky-900">
            Started from a shared format. Give it a title, time and place, and change anything else you like.
          </p>
        )}
        <EventForm preset={preset ?? undefined} initialClubId={clubId} initialFestId={festId} />
      </div>
    </main>
  );
}
