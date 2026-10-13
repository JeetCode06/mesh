"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { getFaPendingDisputes, reviewDispute } from "@/lib/api/fa";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";
import type { PointDispute } from "@/lib/api/types";

export default function FaDashboardPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const [disputes, setDisputes] = useState<PointDispute[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewing, setReviewing] = useState<string | null>(null);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
    if (state.status === "authenticated" && state.user.role === "STUDENT") {
      router.replace("/");
    }
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getFaPendingDisputes()
      .then(setDisputes)
      .catch((err) => toast(extractErrorMessage(err), "error"))
      .finally(() => setLoading(false));
  }, [state.status]);

  async function handleApprove(id: string) {
    setReviewing(id);
    try {
      await reviewDispute(id, { status: "APPROVED" });
      setDisputes((prev) => prev.filter((d) => d.id !== id));
      toast("Approved.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setReviewing(null);
    }
  }

  async function handleReject(id: string) {
    setReviewing(id);
    try {
      await reviewDispute(id, { status: "REJECTED" });
      setDisputes((prev) => prev.filter((d) => d.id !== id));
      toast("Rejected.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setReviewing(null);
    }
  }

  async function handleBulkApproveAll() {
    const membershipIds = disputes
      .filter((d) => d.claimed_activity_type === "club_member" || d.claimed_activity_type === "club_office_bearer")
      .map((d) => d.id);
    if (membershipIds.length === 0) {
      toast("No membership claims to bulk approve.", "error");
      return;
    }
    setReviewing("bulk");
    try {
      await Promise.all(membershipIds.map((id) => reviewDispute(id, { status: "APPROVED" })));
      setDisputes((prev) => prev.filter((d) => !membershipIds.includes(d.id)));
      toast(`Approved ${membershipIds.length} membership claim(s).`, "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setReviewing(null);
    }
  }

  if (loading || state.status !== "authenticated") {
    return (
      <main className="flex-1 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </main>
    );
  }

  const membershipClaimsCount = disputes.filter(
    (d) => d.claimed_activity_type === "club_member" || d.claimed_activity_type === "club_office_bearer"
  ).length;

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-8">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-[22px] font-bold text-white">FA Dashboard</h1>
          <p className="mt-1 text-sm text-white/50">
            {disputes.length} pending dispute{disputes.length !== 1 ? "s" : ""}
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6 space-y-4">
        {membershipClaimsCount > 0 && (
          <div className="rounded-2xl bg-amber-50 p-4 flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-amber-800">
                {membershipClaimsCount} semester membership claim{membershipClaimsCount !== 1 ? "s" : ""}
              </p>
              <p className="text-xs text-amber-600 mt-0.5">Bulk approve confirmed club memberships</p>
            </div>
            <Button
              onClick={handleBulkApproveAll}
              loading={reviewing === "bulk"}
              className="shrink-0 text-xs px-3 py-2"
            >
              Approve all
            </Button>
          </div>
        )}

        {disputes.length === 0 && (
          <div className="text-center py-16">
            <p className="text-sm font-medium text-text-secondary">All caught up</p>
            <p className="text-xs text-text-secondary mt-1">No pending disputes in your cohorts</p>
          </div>
        )}

        <div className="space-y-3">
          {disputes.map((d) => (
            <DisputeCard
              key={d.id}
              dispute={d}
              onApprove={() => handleApprove(d.id)}
              onReject={() => handleReject(d.id)}
              loading={reviewing === d.id || reviewing === "bulk"}
            />
          ))}
        </div>
      </div>
    </main>
  );
}

function DisputeCard({
  dispute, onApprove, onReject, loading,
}: {
  dispute: PointDispute;
  onApprove: () => void;
  onReject: () => void;
  loading: boolean;
}) {
  return (
    <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] overflow-hidden">
      <div className="px-4 pt-4 pb-3 border-b border-divider">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-text-primary">
            {dispute.claimed_activity_type.replace(/_/g, " ")}
          </p>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
            {dispute.category}
          </span>
        </div>
        {dispute.semester && (
          <p className="text-xs text-text-secondary mt-0.5">Semester: {dispute.semester}</p>
        )}
        {dispute.lead_verified === true && (
          <span className="inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
            Lead verified
          </span>
        )}
        {dispute.lead_verified === false && (
          <span className="inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-600">
            Lead marked inactive
          </span>
        )}
      </div>
      <div className="px-4 py-3">
        <p className="text-sm text-text-secondary line-clamp-3">{dispute.activity_details}</p>
        {dispute.proof_url && (
          <a
            href={dispute.proof_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-primary font-medium mt-2 inline-block hover:opacity-70"
          >
            View proof &rarr;
          </a>
        )}
      </div>
      <div className="px-4 pb-4 flex gap-2">
        <Button
          variant="outline"
          onClick={onReject}
          loading={loading}
          className="flex-1 text-xs py-2 text-red-600 border-red-200 hover:bg-red-50"
        >
          Reject
        </Button>
        <Button onClick={onApprove} loading={loading} className="flex-1 text-xs py-2">
          Approve
        </Button>
      </div>
    </div>
  );
}
