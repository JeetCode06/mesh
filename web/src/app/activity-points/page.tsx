"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { getMyPoints, getMyClaims, downloadPointsReport } from "@/lib/api/activity-points";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import type { MyPointsResult, PointDispute } from "@/lib/api/types";

function formatSemester(value: string): string {
  const match = value.match(/^(\d{4})-(odd|even)$/);
  if (!match) return value;
  const [, year, half] = match;
  return half === "odd" ? `${year} Odd (Jul-Dec)` : `${year} Even (Jan-Jun)`;
}

export default function ActivityPointsPage() {
  const { state } = useAuth();
  const router = useRouter();
  const [points, setPoints] = useState<MyPointsResult | null>(null);
  const [claims, setClaims] = useState<PointDispute[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const { toast } = useToast();

  async function handleDownload() {
    setDownloading(true);
    try {
      await downloadPointsReport();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setDownloading(false);
    }
  }

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    Promise.all([getMyPoints(), getMyClaims()])
      .then(([p, c]) => {
        setPoints(p);
        setClaims(c);
      })
      .finally(() => setLoading(false));
  }, [state.status]);

  if (state.status !== "authenticated" || loading) {
    return (
      <main className="flex-1 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </main>
    );
  }

  if (!points) return null;

  const { confirmed, estimated, institute_minimum, department_minimum, total_required } = points;

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-8">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-[22px] font-bold text-white">Activity Points</h1>
          <p className="mt-1 text-sm text-white/50">Your earned and pending activity credit</p>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6 space-y-4">
        {/* Estimated vs Confirmed counters */}
        <div className="grid grid-cols-2 gap-3">
          <PointsCard
            label="Confirmed"
            total={confirmed.total}
            institute={confirmed.institute}
            department={confirmed.department}
            color="green"
          />
          <PointsCard
            label="Estimated"
            total={estimated.total}
            institute={estimated.institute}
            department={estimated.department}
            color="amber"
          />
        </div>

        {/* Minimums progress */}
        <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 space-y-3">
          <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Requirements</p>
          <ProgressBar label="Institute" value={confirmed.institute} max={institute_minimum} estimated={estimated.institute} />
          <ProgressBar label="Department" value={confirmed.department} max={department_minimum} estimated={estimated.department} />
          <ProgressBar label="Total" value={confirmed.total} max={total_required} estimated={estimated.total} />
        </div>

        {/* Add claim CTA */}
        <Link
          href="/activity-points/add"
          className="flex items-center justify-between rounded-2xl bg-primary px-4 py-3.5 shadow-[0px_0px_24px_rgba(0,0,0,0.05)]"
        >
          <div>
            <p className="text-sm font-semibold text-white">Add activity</p>
            <p className="text-xs text-white/70 mt-0.5">Declare an activity with proof</p>
          </div>
          <span className="text-white text-lg font-bold">+</span>
        </Link>

        {/* Report for the faculty advisor */}
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          className="w-full flex items-center justify-between rounded-2xl bg-surface-card px-4 py-3.5 shadow-[0px_0px_24px_rgba(0,0,0,0.05)] text-left disabled:opacity-60"
        >
          <div>
            <p className="text-sm font-semibold text-text-primary">Download report</p>
            <p className="text-xs text-text-secondary mt-0.5">
              A Word document listing every activity, to print and take to your faculty advisor
            </p>
          </div>
          <span className="text-xs font-semibold text-primary">{downloading ? "Preparing..." : ".docx"}</span>
        </button>

        {/* Breakdown */}
        {claims.length > 0 && (
          <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] overflow-hidden">
            <div className="px-4 pt-4 pb-3 border-b border-divider">
              <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">All claims</p>
            </div>
            <div className="divide-y divide-divider">
              {claims.map((c) => (
                <ClaimRow key={c.id} claim={c} />
              ))}
            </div>
          </div>
        )}

        {claims.length === 0 && (
          <div className="text-center py-10">
            <p className="text-sm font-medium text-text-secondary">No claims yet</p>
            <p className="text-xs text-text-secondary mt-1">Submit your first activity above</p>
          </div>
        )}
      </div>
    </main>
  );
}

function PointsCard({
  label, total, institute, department, color,
}: {
  label: string;
  total: number;
  institute: number;
  department: number;
  color: "green" | "amber";
}) {
  const bg = color === "green" ? "bg-emerald-50" : "bg-amber-50";
  const text = color === "green" ? "text-emerald-700" : "text-amber-700";
  const sub = color === "green" ? "text-emerald-600" : "text-amber-600";
  return (
    <div className={`rounded-2xl ${bg} p-4`}>
      <p className={`text-xs font-semibold uppercase tracking-wider ${sub}`}>{label}</p>
      <p className={`text-3xl font-bold mt-1 ${text}`}>{total}</p>
      <div className="mt-2 space-y-0.5">
        <p className={`text-xs ${sub}`}>Institute: {institute}</p>
        <p className={`text-xs ${sub}`}>Dept: {department}</p>
      </div>
    </div>
  );
}

function ProgressBar({
  label, value, max, estimated,
}: {
  label: string;
  value: number;
  max: number;
  estimated: number;
}) {
  const confirmedPct = Math.min(100, (value / max) * 100);
  const estimatedPct = Math.min(100, (estimated / max) * 100);
  const met = value >= max;

  return (
    <div>
      <div className="flex justify-between mb-1">
        <span className="text-xs font-medium text-text-primary">{label}</span>
        <span className={`text-xs font-semibold ${met ? "text-emerald-600" : "text-text-secondary"}`}>
          {value} / {max} {met ? "- met" : ""}
        </span>
      </div>
      <div className="h-2 rounded-full bg-gray-100 relative overflow-hidden">
        {/* Estimated background */}
        <div
          className="absolute inset-y-0 left-0 bg-amber-200 rounded-full"
          style={{ width: `${estimatedPct}%` }}
        />
        {/* Confirmed foreground */}
        <div
          className={`absolute inset-y-0 left-0 rounded-full ${met ? "bg-emerald-500" : "bg-primary"}`}
          style={{ width: `${confirmedPct}%` }}
        />
      </div>
    </div>
  );
}

function claimStatus(claim: PointDispute): { label: string; color: string } {
  if (claim.status === "APPROVED") {
    return { label: "Confirmed by club lead", color: "bg-emerald-100 text-emerald-700" };
  }
  if (claim.status === "REJECTED") {
    return { label: "Not confirmed", color: "bg-red-100 text-red-700" };
  }
  return claim.club_id
    ? { label: "Awaiting club lead", color: "bg-amber-100 text-amber-700" }
    : { label: "Self-declared", color: "bg-gray-100 text-gray-700" };
}

function ClaimRow({ claim }: { claim: PointDispute }) {
  const { label, color } = claimStatus(claim);

  return (
    <div className="flex items-start gap-3 px-4 py-3.5">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-text-primary truncate">
          {claim.claimed_activity_type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
        </p>
        <p className="text-xs text-text-secondary mt-0.5 line-clamp-2">{claim.activity_details}</p>
        {claim.semester && (
          <p className="text-xs text-text-secondary mt-0.5">{formatSemester(claim.semester)}</p>
        )}
      </div>
      <span className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full ${color}`}>
        {label}
      </span>
    </div>
  );
}
