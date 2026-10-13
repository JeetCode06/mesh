"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { EventForm } from "@/components/event-form";

export default function NewEventPage() {
  const { state } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state, router]);

  if (state.status !== "authenticated") return null;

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
        <EventForm />
      </div>
    </main>
  );
}
