"use client";

import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { getFaPendingDisputes, reviewDispute, downloadAnnexureIII } from "@/lib/api/fa";
import { getMyPoints } from "@/lib/api/activity-points";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";
import type { MyPointsResult, PointDispute } from "@/lib/api/types";
import { apiClient } from "@/lib/api/client";
import type { ApiEnvelope } from "@/lib/api/types";

export default function FaStudentPage() {
  const { state } = useAuth();
  const router = useRouter();
  const params = useParams();
  const studentId = params.id as string;
  const { toast } = useToast();

  const [points, setPoints] = useState<MyPointsResult | null>(null);
  const [disputes, setDisputes] = useState<PointDispute[]>([]);
  const [student, setStudent] = useState<{ name: string; email: string; roll_number: string | null; department: string | null; batch_year: number | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [reviewing, setReviewing] = useState<string | null>(null);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
    if (state.status === "authenticated" && state.user.role === "STUDENT") router.replace("/");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    Promise.all([
      apiClient.get<ApiEnvelope<typeof student>>(`/users/${studentId}`).then((r) => r.data.data),
      apiClient.get<ApiEnvelope<MyPointsResult>>(`/activity-points/mine?userId=${studentId}`).then((r) => r.data.data).catch((err) => { toast(extractErrorMessage(err), "error"); return null; }),
      apiClient.get<ApiEnvelope<PointDispute[]>>(`/activity-points/claims/mine?userId=${studentId}`).then((r) => r.data.data).catch((err) => { toast(extractErrorMessage(err), "error"); return [] as PointDispute[]; }),
    ])
      .then(([s, p, c]) => {
        setStudent(s);
        if (p) setPoints(p);
        setDisputes(c ?? []);
      })
      .finally(() => setLoading(false));
  }, [state.status, studentId]);

  async function handleDownloadDocx() {
    setDownloading(true);
    try {
      const blob = await downloadAnnexureIII(studentId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Annexure_III_${student?.name ?? studentId}.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setDownloading(false);
    }
  }

  async function handleReview(id: string, status: "APPROVED" | "REJECTED") {
    setReviewing(id);
    try {
      await reviewDispute(id, { status });
      setDisputes((prev) =>
        prev.map((d) => (d.id === id ? { ...d, status } : d))
      );
      toast(`${status === "APPROVED" ? "Approved" : "Rejected"}.`, "success");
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

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-8">
        <div className="mx-auto max-w-2xl">
          <button onClick={() => router.back()} className="text-xs text-white/50 hover:text-white/80 mb-3">
            &larr; Back
          </button>
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-[22px] font-bold text-white">{student?.name ?? "Student"}</h1>
              <p className="mt-0.5 text-sm text-white/50">{student?.email}</p>
              {student?.roll_number && (
                <p className="mt-0.5 text-xs text-white/40">{student.roll_number} - {student.department} {student.batch_year}</p>
              )}
            </div>
            <Button
              onClick={handleDownloadDocx}
              loading={downloading}
              className="shrink-0 text-xs px-3 py-2"
            >
              Annexure III
            </Button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6 space-y-4">
        {points && (
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-emerald-50 p-4">
              <p className="text-xs font-semibold text-emerald-600 uppercase tracking-wider">Confirmed</p>
              <p className="text-3xl font-bold text-emerald-700 mt-1">{points.confirmed.total}</p>
              <p className="text-xs text-emerald-600 mt-1">Inst: {points.confirmed.institute} / Dept: {points.confirmed.department}</p>
            </div>
            <div className="rounded-2xl bg-amber-50 p-4">
              <p className="text-xs font-semibold text-amber-600 uppercase tracking-wider">Estimated</p>
              <p className="text-3xl font-bold text-amber-700 mt-1">{points.estimated.total}</p>
              <p className="text-xs text-amber-600 mt-1">Inst: {points.estimated.institute} / Dept: {points.estimated.department}</p>
            </div>
          </div>
        )}

        {disputes.length > 0 && (
          <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] overflow-hidden">
            <div className="px-4 pt-4 pb-3 border-b border-divider">
              <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">All claims</p>
            </div>
            <div className="divide-y divide-divider">
              {disputes.map((d) => (
                <div key={d.id} className="px-4 py-3.5">
                  <div className="flex items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-text-primary">{d.claimed_activity_type.replace(/_/g, " ")}</p>
                      <p className="text-xs text-text-secondary mt-0.5 line-clamp-2">{d.activity_details}</p>
                      {d.semester && <p className="text-xs text-text-secondary mt-0.5">{d.semester}</p>}
                      {d.proof_url && (
                        <a href={d.proof_url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary mt-1 inline-block">
                          View proof &rarr;
                        </a>
                      )}
                    </div>
                    <span className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                      d.status === "APPROVED" ? "bg-emerald-100 text-emerald-700" :
                      d.status === "REJECTED" ? "bg-red-100 text-red-700" :
                      "bg-amber-100 text-amber-700"
                    }`}>
                      {d.status}
                    </span>
                  </div>
                  {d.status === "PENDING" && (
                    <div className="flex gap-2 mt-3">
                      <button
                        onClick={() => handleReview(d.id, "REJECTED")}
                        disabled={reviewing === d.id}
                        className="flex-1 text-xs py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        Reject
                      </button>
                      <button
                        onClick={() => handleReview(d.id, "APPROVED")}
                        disabled={reviewing === d.id}
                        className="flex-1 text-xs py-1.5 rounded-lg bg-primary text-white hover:opacity-90 disabled:opacity-50"
                      >
                        Approve
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
