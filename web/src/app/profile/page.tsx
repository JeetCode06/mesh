"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { updateProfile } from "@/lib/api/users";
import { getMyPoints } from "@/lib/api/activity-points";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";
import { SelectField } from "@/components/select-field";
import { ContactSharingCard } from "@/components/contact-sharing-card";
import { YourDataCard } from "@/components/your-data-card";
import { PersonAchievementsCard } from "@/components/person-achievements-card";
import { MyCertificatesCard } from "@/components/my-certificates-card";
import type { MyPointsResult } from "@/lib/api/types";
import type { Meta } from "@/lib/api/meta";
import { departmentLabel, programmeLabel, useMeta } from "@/lib/meta/meta-context";

function studentDeptLabel(meta: Meta | null, programme: string | null | undefined, department: string | null | undefined) {
  if (!department) return "-";
  const dept = departmentLabel(meta, department);
  if (!programme) return dept;
  return `${programmeLabel(meta, programme)} in ${dept}`;
}

interface EditState { name: string; department: string; batch_year: string; }

export default function ProfilePage() {
  const { state, logout, refreshUser } = useAuth();
  const meta = useMeta();
  const router = useRouter();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<EditState>({ name: "", department: "", batch_year: "" });
  const [points, setPoints] = useState<MyPointsResult | null>(null);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getMyPoints().then(setPoints).catch(() => null);
  }, [state]);

  if (state.status !== "authenticated") return null;
  const user = state.user;

  const initials = user.name.split(" ").map((w: string) => w[0]).slice(0, 2).join("").toUpperCase();

  async function handleSave() {
    if (state.status !== "authenticated") return;
    setSaving(true);
    try {
      await updateProfile(state.user.id, {
        name: form.name.trim() || undefined,
        department: form.department || undefined,
        batch_year: form.batch_year ? Number(form.batch_year) : undefined,
      });
      await refreshUser();
      toast("Profile updated.", "success");
      setEditing(false);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  function handleCancel() {
    setForm({ name: user.name ?? "", department: user.department ?? "", batch_year: user.batch_year ? String(user.batch_year) : "" });
    setEditing(false);
  }

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-8">
        <div className="mx-auto max-w-2xl flex flex-col items-center text-center">
          {user.avatar_url ? (
            <img src={user.avatar_url} alt={user.name} className="w-20 h-20 rounded-full object-cover border-2 border-white/20" />
          ) : (
            <div className="w-20 h-20 rounded-full bg-white/10 flex items-center justify-center">
              <span className="text-2xl font-bold text-white/60">{initials}</span>
            </div>
          )}
          <h1 className="mt-4 text-[22px] font-bold text-white">{user.name}</h1>
          <p className="mt-1 text-sm text-white/50">{user.email}</p>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6 space-y-4">
        <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] overflow-hidden">
          <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-divider">
            <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Details</p>
            {!editing && (
              <button onClick={() => {
                setForm({ name: user.name ?? "", department: user.department ?? "", batch_year: user.batch_year ? String(user.batch_year) : "" });
                setEditing(true);
              }} className="text-xs font-semibold text-primary hover:opacity-70 transition">
                Edit
              </button>
            )}
          </div>

          {editing ? (
            <div className="p-4 space-y-3">
              <TextField label="Full name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Your name" />
              <SelectField
                label="Department"
                value={form.department}
                onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
              >
                <option value="">Select department</option>
                {Object.entries(meta?.departments ?? {}).map(([code, name]) => (
                  <option key={code} value={code}>{name}</option>
                ))}
              </SelectField>
              <TextField label="Batch year" type="number" value={form.batch_year} onChange={(e) => setForm((f) => ({ ...f, batch_year: e.target.value }))} placeholder="e.g. 2022" />
              <div className="flex gap-3 pt-1">
                <Button variant="outline" onClick={handleCancel} className="flex-1">Cancel</Button>
                <Button loading={saving} onClick={handleSave} className="flex-1">Save</Button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-divider">
              <InfoRow label="Name" value={user.name} />

              <InfoRow label="Roll no" value={user.roll_number ?? "-"} />
              <InfoRow label="Department" value={studentDeptLabel(meta, user.programme, user.department)} />
              <InfoRow label="Batch year" value={user.batch_year ? String(user.batch_year) : "-"} />

              <InfoRow label="Verified" value={user.is_verified ? "Yes" : "No"} />
            </div>
          )}
        </div>

        <ContactSharingCard userId={user.id} showPhone={user.show_phone ?? false} />

        <PersonAchievementsCard userId={user.id} />

        <MyCertificatesCard />

        <Link
          href="/recruitment"
          className="block rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] px-4 py-3.5 text-sm font-medium text-text-primary hover:text-primary"
        >
          My club applications &rarr;
        </Link>

        {/* Points card, for colleges that use activity points */}
        {meta?.activity_points && points && (
          <Link href="/activity-points" className="block rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] overflow-hidden hover:opacity-90 transition">
            <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-divider">
              <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Activity Points</p>
              <span className="text-xs font-semibold text-primary">View all &rarr;</span>
            </div>
            <div className="grid grid-cols-2 divide-x divide-divider">
              <div className="px-4 py-3.5">
                <p className="text-xs text-text-secondary">Confirmed</p>
                <p className="text-2xl font-bold text-text-primary mt-0.5">{points.confirmed.total}</p>
                <p className="text-xs text-text-secondary mt-0.5">Inst {points.confirmed.institute} / Dept {points.confirmed.department}</p>
              </div>
              <div className="px-4 py-3.5">
                <p className="text-xs text-text-secondary">Estimated</p>
                <p className="text-2xl font-bold text-amber-600 mt-0.5">{points.estimated.total}</p>
                <p className="text-xs text-text-secondary mt-0.5">Inst {points.estimated.institute} / Dept {points.estimated.department}</p>
              </div>
            </div>
            <div className="px-4 pb-3.5">
              <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
                <div className="h-full bg-primary rounded-full" style={{ width: `${Math.min(100, (points.confirmed.total / points.total_required) * 100)}%` }} />
              </div>
              <p className="text-xs text-text-secondary mt-1.5">
                {points.confirmed.total} / {points.total_required} required
                {points.confirmed.minimums_met.total && " - requirement met"}
              </p>
            </div>
          </Link>
        )}

        <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] overflow-hidden divide-y divide-divider">
          <div className="px-4 py-3">
            <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Account</p>
          </div>
          {!user.is_verified && (
            <div className="px-4 py-3.5 flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-text-primary">Email not verified</p>
                <p className="text-xs text-text-secondary">Verify to unlock all features</p>
              </div>
              <a href="/dashboard" className="text-xs font-semibold text-primary hover:opacity-70 transition">Verify &rarr;</a>
            </div>
          )}
          <div className="px-4 py-3.5">
            <p className="text-xs text-text-secondary">Password changes are not yet available on web.</p>
          </div>
        </div>

        <YourDataCard />

        <button onClick={logout} className="w-full text-sm font-medium text-red-500 hover:text-red-700 transition py-2">
          Sign out
        </button>
      </div>
    </main>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-4 px-4 py-3.5">
      <span className="text-xs font-medium text-text-secondary w-24 shrink-0">{label}</span>
      <span className="text-sm font-medium text-text-primary">{value}</span>
    </div>
  );
}
