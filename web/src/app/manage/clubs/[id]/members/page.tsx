"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import {
  assignRole,
  getClubMembers,
  getMemberConfirmations,
  rejectMember,
  setPosition,
  verifyMember,
} from "@/lib/api/clubs";
import { extractErrorMessage } from "@/lib/api/client";
import { setHandlesMoney } from "@/lib/api/funds";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";
import { Avatar } from "@/components/avatar";
import type { ClubMember, ClubRole, PointDispute } from "@/lib/api/types";

const ROLES: Array<{ value: ClubRole; label: string }> = [
  { value: "lead", label: "Lead" },
  { value: "core", label: "Core team" },
  { value: "volunteer", label: "Volunteer" },
  { value: "member", label: "Member" },
];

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

  const [members, setMembers] = useState<ClubMember[]>([]);
  const [claims, setClaims] = useState<PointDispute[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    Promise.all([
      getClubMembers(clubId).then((r) => setMembers(r.data)),
      getMemberConfirmations(clubId, semester).then(setClaims).catch(() => setClaims([])),
    ])
      .catch((err) => toast(extractErrorMessage(err), "error"))
      .finally(() => setLoading(false));
  }, [state.status, clubId, semester, toast]);

  const me = state.status === "authenticated" ? state.user.id : null;

  async function changeRole(member: ClubMember, role: ClubRole) {
    setActing(member.id);
    try {
      await assignRole(clubId, member.user_id, role);
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, role } : m)));
      toast("Role updated.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setActing(null);
    }
  }

  async function changeMoney(member: ClubMember, allowed: boolean) {
    setActing(member.id);
    try {
      await setHandlesMoney(clubId, member.user_id, allowed);
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, can_manage_funds: allowed } : m)));
      toast(allowed ? `${member.user?.name ?? "They"} can now handle the club's money.` : "Done.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setActing(null);
    }
  }

  async function changePosition(member: ClubMember, position: string) {
    if ((member.position ?? "") === position.trim()) return;
    try {
      await setPosition(clubId, member.user_id, position.trim() || null);
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, position: position.trim() || null } : m)));
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function decide(claim: PointDispute, confirm: boolean) {
    setActing(claim.id);
    try {
      await (confirm ? verifyMember(clubId, claim.id) : rejectMember(clubId, claim.id));
      setClaims((prev) =>
        prev.map((c) =>
          c.id === claim.id ? { ...c, lead_verified: confirm, status: confirm ? "APPROVED" : "REJECTED" } : c,
        ),
      );
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setActing(null);
    }
  }

  if (loading || state.status !== "authenticated") {
    return (
      <main className="flex-1 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </main>
    );
  }

  const pending = claims.filter((c) => c.status === "PENDING");
  const decided = claims.filter((c) => c.status !== "PENDING");
  const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] divide-y divide-divider overflow-hidden";
  const heading = "text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3";

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-8">
        <div className="mx-auto max-w-2xl">
          <Link href={`/clubs/${clubId}`} className="text-xs text-white/50 hover:text-white/80">
            &larr; Back to club
          </Link>
          <h1 className="mt-3 text-[22px] font-bold text-white">Members</h1>
          <p className="mt-1 text-sm text-white/50">
            Roles, positions, and who was active in {formatSemester(semester)}
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6 space-y-6">
        <section>
          <p className={heading}>Team ({members.length})</p>
          <div className={card}>
            {members.map((m) => m.user && (
              <div key={m.id} className="px-4 py-3 flex flex-wrap items-center gap-3">
                <Avatar name={m.user.name} src={m.user.avatar_url} size={36} />
                <div className="flex-1 min-w-[140px]">
                  <Link href={`/people/${m.user.id}`} className="text-sm font-medium text-text-primary hover:text-primary">
                    {m.user.name}{m.user_id === me ? " (you)" : ""}
                  </Link>
                  <input
                    defaultValue={m.position ?? ""}
                    onBlur={(e) => void changePosition(m, e.target.value)}
                    placeholder="Add a position"
                    maxLength={60}
                    className="block w-full bg-transparent text-xs text-text-secondary outline-none placeholder:text-text-secondary/60 focus:text-text-primary"
                  />
                </div>
                <select
                  value={m.role}
                  disabled={acting === m.id}
                  onChange={(e) => void changeRole(m, e.target.value as ClubRole)}
                  className="h-9 rounded-lg border border-divider bg-surface-card px-2 text-sm outline-none focus:border-primary disabled:opacity-50"
                >
                  {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
                {m.role === "core" && (
                  <label className="flex items-center gap-1.5 text-xs text-text-secondary" title="Can confirm payments, keep the ledger and pay expense claims">
                    <input
                      type="checkbox"
                      checked={!!m.can_manage_funds}
                      disabled={acting === m.id}
                      onChange={(e) => void changeMoney(m, e.target.checked)}
                    />
                    Handles money
                  </label>
                )}
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-text-secondary">
            You can make others leads and step down yourself, but not demote another lead. A club always keeps one lead.
            Leads always handle the club&apos;s money; tick &ldquo;Handles money&rdquo; for a core member such as the treasurer.
          </p>
        </section>

        <section>
          <p className={heading}>Semester confirmations ({pending.length} waiting)</p>
          {claims.length === 0 ? (
            <div className="rounded-2xl bg-surface-card p-6 text-center text-sm text-text-secondary">
              No member has confirmed this semester yet.
            </div>
          ) : (
            <div className={card}>
              {[...pending, ...decided].map((c) => (
                <div key={c.id} className="px-4 py-3.5 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-text-primary">{c.student?.name ?? "Unknown"}</p>
                    {c.student?.roll_number && <p className="text-xs text-text-secondary">{c.student.roll_number}</p>}
                  </div>
                  {c.status === "PENDING" ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void decide(c, false)}
                        disabled={acting === c.id}
                        className="text-xs px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50 transition"
                      >
                        Not active
                      </button>
                      <Button onClick={() => void decide(c, true)} loading={acting === c.id} className="text-xs px-3 py-1.5">
                        Confirm
                      </Button>
                    </div>
                  ) : (
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        c.status === "APPROVED" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                      }`}
                    >
                      {c.status === "APPROVED" ? "Confirmed" : "Not active"}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
          <p className="mt-2 text-xs text-text-secondary">
            Confirming credits the member&apos;s activity points for this semester. Decisions are final.
          </p>
        </section>
      </div>
    </main>
  );
}
