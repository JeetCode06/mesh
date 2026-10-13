"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { getMyApplications } from "@/lib/api/recruitment";
import { APPLICATION_LABELS } from "@/components/recruitment-card";
import type { Application } from "@/lib/api/types";

const TONE: Record<Application["status"], string> = {
  PENDING: "bg-surface-base text-text-primary",
  SHORTLISTED: "bg-amber-100 text-amber-800",
  ACCEPTED: "bg-emerald-100 text-emerald-800",
  REJECTED: "bg-surface-base text-text-secondary",
};

/** The clubs someone has applied to and where each application stands. */
export default function MyApplicationsPage() {
  const { state } = useAuth();
  const router = useRouter();
  const [apps, setApps] = useState<Application[] | null>(null);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getMyApplications().then(setApps).catch(() => setApps([]));
  }, [state.status]);

  return (
    <main className="flex-1">
      <div className="mx-auto max-w-2xl px-5 py-8 flex flex-col gap-4">
        <h1 className="text-2xl font-bold text-text-primary">My applications</h1>
        {apps === null && <div className="rounded-2xl bg-surface-card h-24 animate-pulse" />}
        {apps?.length === 0 && (
          <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-6 text-center">
            <p className="text-sm text-text-secondary">
              You haven&apos;t applied anywhere yet. Clubs that are recruiting show it on their page.
            </p>
            <Link href="/clubs" className="mt-3 inline-block text-sm font-medium text-primary">Browse clubs &rarr;</Link>
          </div>
        )}
        {apps && apps.length > 0 && (
          <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] divide-y divide-divider">
            {apps.map((a) => (
              <div key={a.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-text-primary truncate">{a.period?.title}</p>
                    {a.period?.club && (
                      <Link href={`/clubs/${a.period.club.id}`} className="text-xs text-primary">{a.period.club.name}</Link>
                    )}
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${TONE[a.status]}`}>
                    {APPLICATION_LABELS[a.status]}
                  </span>
                </div>
                {a.reviewer_note && (
                  <p className="mt-2 text-sm text-text-secondary whitespace-pre-line">&ldquo;{a.reviewer_note}&rdquo;</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
