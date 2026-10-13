"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { getMemberConfirmations, verifyMember, rejectMember } from "@/lib/api/clubs";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";
import type { PointDispute } from "@/lib/api/types";

function getCurrentSemester() {
  const now = new Date();
  const year = now.getFullYear();
  return now.getMonth() < 6 ? `${year}-even` : `${year}-odd`;
}

function formatSemester(s: string) {
  const [year, half] = s.split("-");
  return half === "even" ? `Jan-Jun ${year}` : `Jul-Dec ${year}`;
}

export default function ClubMembersPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { id: clubId } = useParams<{ id: string }>();
  const { toast } = useToast();
  const semester = getCurrentSemester();

  const [disputes, setDisputes] = useState<PointDispute[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getMemberConfirmations(clubId, semester)
      .then(setDisputes)
      .catch((err) => toast(extractErrorMessage(err), "error"))
      .finally(() => setLoading(false));
  }, [state.status, clubId, semester]);

  async function handleVerify(disputeId: string) {
    setActing(disputeId);
    try {
      await verifyMember(clubId, disputeId);
      setDisputes((prev) =>
        prev.map((d) => d.id === disputeId ? { ...d, lead_verified: true } : d)
      );
      toast("Marked as active.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setActing(null);
    }
  }

  async function handleReject(disputeId: string) {
    setActing(disputeId);
    try {
      await rejectMember(clubId, disputeId);
      setDisputes((prev) =>
        prev.map((d) => d.id === disputeId ? { ...d, lead_verified: false } : d)
      );
      toast("Marked as inactive.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setActing(null);
    }
  }

  const pending = disputes.filter((d) => d.lead_verified === null || d.lead_verified === undefined);
  const verified = disputes.filter((d) => d.lead_verified === true);
  const rejected = disputes.filter((d) => d.lead_verified === false);

  if (loading || state.status !== "authenticated") {
    return (
      <main className="flex-1 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </main>
    );
  }

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-8">
        <div className="mx-auto max-w-2xl">
          <button onClick={() => router.back()} className="text-xs text-white/50 hover:text-white/80 mb-3">
            &larr; Back
          </button>
          <h1 className="text-[22px] font-bold text-white">Member Confirmations</h1>
          <p className="mt-1 text-sm text-white/50">{formatSemester(semester)} - verify who is still active</p>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6 space-y-6">
        {disputes.length === 0 && (
          <div className="text-center py-16">
            <p className="text-sm font-medium text-text-secondary">No confirmations this semester</p>
            <p className="text-xs text-text-secondary mt-1">Members who confirmed will appear here</p>
          </div>
        )}

        {pending.length > 0 && (
          <section>
            <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">
              Awaiting your review ({pending.length})
            </p>
            <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] divide-y divide-divider overflow-hidden">
              {pending.map((d) => (
                <MemberRow
                  key={d.id}
                  dispute={d}
                  onVerify={() => handleVerify(d.id)}
                  onReject={() => handleReject(d.id)}
                  loading={acting === d.id}
                />
              ))}
            </div>
          </section>
        )}

        {verified.length > 0 && (
          <section>
            <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">
              Confirmed active ({verified.length})
            </p>
            <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] divide-y divide-divider overflow-hidden">
              {verified.map((d) => (
                <MemberRow
                  key={d.id}
                  dispute={d}
                  onVerify={() => handleVerify(d.id)}
                  onReject={() => handleReject(d.id)}
                  loading={acting === d.id}
                />
              ))}
            </div>
          </section>
        )}

        {rejected.length > 0 && (
          <section>
            <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">
              Marked inactive ({rejected.length})
            </p>
            <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] divide-y divide-divider overflow-hidden">
              {rejected.map((d) => (
                <MemberRow
                  key={d.id}
                  dispute={d}
                  onVerify={() => handleVerify(d.id)}
                  onReject={() => handleReject(d.id)}
                  loading={acting === d.id}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

function MemberRow({
  dispute, onVerify, onReject, loading,
}: {
  dispute: PointDispute;
  onVerify: () => void;
  onReject: () => void;
  loading: boolean;
}) {
  const student = (dispute as any).student as { name: string; roll_number: string | null } | undefined;
  const isVerified = dispute.lead_verified === true;
  const isRejected = dispute.lead_verified === false;

  return (
    <div className="px-4 py-3.5 flex items-center gap-3">
      <div className="w-9 h-9 rounded-full bg-navy/10 flex items-center justify-center shrink-0">
        <span className="text-xs font-bold text-navy/50">
          {student?.name?.charAt(0).toUpperCase() ?? "?"}
        </span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-text-primary">{student?.name ?? "Unknown"}</p>
        {student?.roll_number && (
          <p className="text-xs text-text-secondary">{student.roll_number}</p>
        )}
      </div>
      {isVerified && (
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Active</span>
          <button
            onClick={onReject}
            disabled={loading}
            className="text-xs text-text-secondary hover:text-red-500 transition disabled:opacity-40"
          >
            Undo
          </button>
        </div>
      )}
      {isRejected && (
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700">Inactive</span>
          <button
            onClick={onVerify}
            disabled={loading}
            className="text-xs text-text-secondary hover:text-emerald-600 transition disabled:opacity-40"
          >
            Undo
          </button>
        </div>
      )}
      {!isVerified && !isRejected && (
        <div className="flex gap-2">
          <button
            onClick={onReject}
            disabled={loading}
            className="text-xs px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50 transition"
          >
            Inactive
          </button>
          <Button
            onClick={onVerify}
            loading={loading}
            className="text-xs px-3 py-1.5"
          >
            Active
          </Button>
        </div>
      )}
    </div>
  );
}
