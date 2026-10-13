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
import type { MyPointsResult } from "@/lib/api/types";

const ROLE_LABELS: Record<string, string> = {
  STUDENT: "Student",
  FACULTY_ADVISOR: "Faculty Advisor",
  ADMIN: "Admin",
  SUPERADMIN: "Super Admin",
  GUEST: "Guest",
};

const PROGRAMME_LABELS: Record<string, string> = {
  B: "Bachelors",
  M: "Masters",
  P: "PhD",
};

const DEPARTMENT_LABELS: Record<string, string> = {
  CS: "Computer Science and Engineering",
  EC: "Electronics and Communication Engineering",
  EE: "Electrical Engineering",
  ME: "Mechanical Engineering",
  CE: "Civil Engineering",
  CH: "Chemical Engineering",
  BT: "Bioscience and Engineering",
  MA: "Mathematics",
  PH: "Physics",
  CY: "Chemistry",
  AP: "Architecture and Planning",
  MS: "Materials Science and Engineering",
  MT: "Materials Science and Engineering",
  HS: "Humanities, Arts and Social Sciences",
  MG: "Management Studies",
};

function deptLabel(code: string | null | undefined) {
  if (!code) return "-";
  return DEPARTMENT_LABELS[code.toUpperCase()] ?? code;
}

function studentDeptLabel(programme: string | null | undefined, department: string | null | undefined) {
  if (!department) return "-";
  const dept = deptLabel(department);
  if (!programme) return dept;
  const prog = PROGRAMME_LABELS[programme.toUpperCase()] ?? programme;
  return `${prog} in ${dept}`;
}

interface EditState { name: string; department: string; batch_year: string; }

export default function ProfilePage() {
  const { state, logout, refreshUser } = useAuth();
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
    const u = state.user;
    setForm({
      name: u.name ?? "",
      department: u.department ?? "",
      batch_year: u.batch_year ? String(u.batch_year) : "",
    });
    if (u.role === "STUDENT") {
      getMyPoints().then(setPoints).catch(() => null);
    }
  }, [state]);

  if (state.status !== "authenticated") return null;
  const user = state.user;
  const isStudent = user.role === "STUDENT";
  const isFA = user.role === "FACULTY_ADVISOR";
  const isAdmin = user.role === "ADMIN" || user.role === "SUPERADMIN";

  const initials = user.name.split(" ").map((w: string) => w[0]).slice(0, 2).join("").toUpperCase();
  const roleLabel = ROLE_LABELS[user.role] ?? user.role;

  async function handleSave() {
    if (state.status !== "authenticated") return;
    setSaving(true);
    try {
      await updateProfile(state.user.id, {
        name: form.name.trim() || undefined,
        ...(isStudent ? {
          department: form.department.trim() || undefined,
          batch_year: form.batch_year ? Number(form.batch_year) : undefined,
        } : {}),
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
          <span className="mt-2 inline-block px-2.5 py-0.5 rounded-full bg-white/10 text-xs font-medium text-white/70">
            {roleLabel}
          </span>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6 space-y-4">
        <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] overflow-hidden">
          <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-divider">
            <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Details</p>
            {!editing && (
              <button onClick={() => setEditing(true)} className="text-xs font-semibold text-primary hover:opacity-70 transition">
                Edit
              </button>
            )}
          </div>

          {editing ? (
            <div className="p-4 space-y-3">
              <TextField label="Full name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Your name" />
              {isStudent && (
                <>
                  <TextField label="Department code" value={form.department} onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))} placeholder="e.g. CS, EC, ME" />
                  <TextField label="Batch year" type="number" value={form.batch_year} onChange={(e) => setForm((f) => ({ ...f, batch_year: e.target.value }))} placeholder="e.g. 2022" />
                </>
              )}
              <div className="flex gap-3 pt-1">
                <Button variant="outline" onClick={handleCancel} className="flex-1">Cancel</Button>
                <Button loading={saving} onClick={handleSave} className="flex-1">Save</Button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-divider">
              <InfoRow label="Name" value={user.name} />

              {isStudent && (
                <>
                  <InfoRow label="Roll no" value={user.roll_number ?? "-"} />
                  <InfoRow label="Department" value={studentDeptLabel(user.programme, user.department)} />
                  <InfoRow label="Batch year" value={user.batch_year ? String(user.batch_year) : "-"} />
                </>
              )}

              {isFA && (
                <InfoRow label="Advises" value={deptLabel(user.department)} />
              )}

              <InfoRow label="Verified" value={user.is_verified ? "Yes" : "No"} />
            </div>
          )}
        </div>

        {/* Points card — students only */}
        {isStudent && points && (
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
