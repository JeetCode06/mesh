"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { getRules, submitClaim } from "@/lib/api/activity-points";
import type { ApiEnvelope } from "@/lib/api/types";
import { apiClient, extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";
import { SelectField } from "@/components/select-field";
import type { ActivityPointRule } from "@/lib/api/types";

export default function AddClaimPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const [rules, setRules] = useState<ActivityPointRule[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    claimedActivityType: "",
    activityDetails: "",
    proofUrl: "",
    proofFileName: "",
    semester: "",
  });

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getRules().then(setRules).catch(() => null);
  }, [state.status]);

  const selectedRule = rules.find((r) => r.activity_type === form.claimedActivityType);
  const isClubType =
    form.claimedActivityType === "club_member" ||
    form.claimedActivityType === "club_office_bearer" ||
    form.claimedActivityType === "club_lead";

  async function uploadFile(file: File) {
    if (file.size > 5 * 1024 * 1024) {
      toast("File must be under 5 MB.", "error");
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiClient.post<ApiEnvelope<{ url: string }>>("/upload/document", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setForm((f) => ({ ...f, proofUrl: res.data.data.url, proofFileName: file.name }));
      toast("File uploaded.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setUploading(false);
    }
  }

  function handleFileDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) uploadFile(file);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) uploadFile(file);
  }

  async function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form.claimedActivityType || !form.activityDetails.trim()) {
      toast("Please fill in all required fields.", "error");
      return;
    }
    setLoading(true);
    try {
      await submitClaim({
        claimedActivityType: form.claimedActivityType,
        activityDetails: form.activityDetails.trim(),
        proofUrl: form.proofUrl || undefined,
        semester: form.semester || undefined,
      });
      toast("Activity added. It appears on your report for your faculty advisor.", "success");
      router.push("/activity-points");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setLoading(false);
    }
  }

  if (state.status !== "authenticated") return null;

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-8">
        <div className="mx-auto max-w-2xl">
          <button onClick={() => router.back()} className="text-xs text-white/50 hover:text-white/80 mb-3">
            &larr; Back
          </button>
          <h1 className="text-[22px] font-bold text-white">Add Activity</h1>
          <p className="mt-1 text-sm text-white/50">Declare an activity with proof</p>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 space-y-4">
            <SelectField
              label="Activity type *"
              value={form.claimedActivityType}
              onChange={(e) => setForm((f) => ({ ...f, claimedActivityType: e.target.value }))}
            >
              <option value="">Select activity type</option>
              {rules.map((r) => (
                <option key={r.activity_type} value={r.activity_type}>
                  {r.label} ({r.points} pts{r.max_points ? ` / max ${r.max_points}` : ""})
                </option>
              ))}
            </SelectField>

            {selectedRule && (
              <div className="rounded-xl bg-amber-50 px-3 py-2.5">
                <p className="text-xs font-semibold text-amber-700">{selectedRule.points} pts per claim</p>
                {selectedRule.description && (
                  <p className="text-xs text-amber-600 mt-0.5">{selectedRule.description}</p>
                )}
                {selectedRule.max_points && (
                  <p className="text-xs text-amber-600 mt-0.5">Capped at {selectedRule.max_points} pts total</p>
                )}
              </div>
            )}

            <TextField
              label="Activity description *"
              value={form.activityDetails}
              onChange={(e) => setForm((f) => ({ ...f, activityDetails: e.target.value }))}
              placeholder="Describe the activity, dates, outcomes..."
            />

            {isClubType && (
              <SelectField
                label="Semester"
                value={form.semester}
                onChange={(e) => setForm((f) => ({ ...f, semester: e.target.value }))}
              >
                <option value="">Not applicable</option>
                {generateSemesterOptions().map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </SelectField>
            )}

            {/* Proof upload */}
            <div>
              <p className="text-xs font-normal text-text-secondary mb-1.5">Proof (optional)</p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf"
                className="hidden"
                onChange={handleFileChange}
              />
              {form.proofFileName ? (
                <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5">
                  <p className="text-xs font-medium text-emerald-700 truncate">{form.proofFileName}</p>
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, proofUrl: "", proofFileName: "" }))}
                    className="text-xs text-emerald-500 hover:text-emerald-700 ml-2 shrink-0"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleFileDrop}
                  disabled={uploading}
                  className={`w-full rounded-xl border-2 border-dashed px-4 py-5 text-center transition
                    ${dragOver ? "border-primary bg-primary/5" : "border-divider hover:border-primary/40"}
                    disabled:opacity-50`}
                >
                  {uploading ? (
                    <p className="text-xs text-text-secondary">Uploading...</p>
                  ) : (
                    <>
                      <p className="text-xs font-medium text-text-primary">Drop file here or click to upload</p>
                      <p className="text-xs text-text-secondary mt-0.5">Certificate, screenshot, or letter - max 5 MB</p>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4">
            <p className="text-xs text-text-secondary">
              Self-declared activities count towards your estimate and are listed on your report, where your faculty advisor checks them against the proof you give.
            </p>
          </div>

          <Button type="submit" loading={loading} className="w-full">
            Submit claim
          </Button>
        </form>
      </div>
    </main>
  );
}

function generateSemesterOptions() {
  const options: { value: string; label: string }[] = [];
  const currentYear = new Date().getFullYear();
  for (let y = currentYear; y >= currentYear - 4; y--) {
    options.push({ value: `${y}-odd`, label: `${y} Odd (Jul-Dec)` });
    options.push({ value: `${y}-even`, label: `${y} Even (Jan-Jun)` });
  }
  return options;
}
