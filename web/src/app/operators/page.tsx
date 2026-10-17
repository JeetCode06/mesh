"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { amOperator } from "@/lib/api/operators";
import { getOpenReports, resolveReport, type OpenReport } from "@/lib/api/inbox";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { CollegesReview } from "@/components/colleges-review";
import { ClubsReview } from "@/components/clubs-review";

/**
 * For the people who run this deployment (MESH_OPERATORS): colleges and
 * clubs students have added, and open reports.
 */
export default function OperatorsPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const [reports, setReports] = useState<OpenReport[] | null>(null);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    amOperator()
      .then((yes) => (yes ? getOpenReports().then(setReports) : router.replace("/events")))
      .catch(() => router.replace("/events"));
  }, [state.status, router]);

  async function resolve(id: string) {
    try {
      await resolveReport(id);
      setReports((prev) => prev?.filter((r) => r.id !== id) ?? null);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-5">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-[26px] font-bold text-white leading-tight tracking-tight">Operators</h1>
          <p className="mt-1 text-sm text-white/50">New colleges and clubs to check, and reports.</p>
        </div>
      </div>
      <div className="mx-auto max-w-2xl px-5 py-6 space-y-3">
        {reports !== null && <CollegesReview />}
        {reports !== null && <ClubsReview />}
        <h2 className="pt-2 text-sm font-semibold text-text-primary">Reports</h2>
        {reports === null ? (
          <div className="rounded-2xl bg-surface-card h-32 animate-pulse" />
        ) : reports.length === 0 ? (
          <p className="py-12 text-center text-sm text-text-secondary">No open reports.</p>
        ) : (
          reports.map((r) => (
            <div key={r.id} className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  {r.event ? (
                    <Link href={`/events/${r.event.id}`} className="text-sm font-semibold text-text-primary hover:text-primary">
                      {r.event.title}
                    </Link>
                  ) : (
                    <p className="text-sm font-semibold text-text-secondary">Event deleted</p>
                  )}
                  <p className="text-xs text-text-secondary">
                    {r.event?.club ?? ""} · reported by {r.reporter?.name ?? "someone"} ({r.reporter?.email}) on{" "}
                    {new Date(r.created_at).toLocaleDateString("en-IN")}
                  </p>
                </div>
                <button type="button" onClick={() => void resolve(r.id)} className="shrink-0 rounded-full border border-divider px-3 py-1 text-xs font-semibold">
                  Resolve
                </button>
              </div>
              <p className="text-sm text-text-primary whitespace-pre-line">{r.reason}</p>
            </div>
          ))
        )}
      </div>
    </main>
  );
}
