"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getClubsForReview, revokeSessions, setClubVerified, type ClubForReview } from "@/lib/api/operators";
import { extractErrorMessage } from "@/lib/api/client";
import { formatDate } from "@/lib/format";
import { useToast } from "@/components/toast";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";

/** New clubs for operators to look over: verify the genuine ones, deal with spam. */
export function ClubsReview() {
  const { toast } = useToast();
  const [clubs, setClubs] = useState<ClubForReview[] | null>(null);
  const [showAll, setShowAll] = useState(false);

  const load = () =>
    getClubsForReview()
      .then(setClubs)
      .catch(() => setClubs([]));
  useEffect(() => {
    void load();
  }, []);

  async function verify(c: ClubForReview) {
    try {
      await setClubVerified(c.id, true);
      toast(`${c.name} verified.`, "success");
      await load();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function signOut(c: ClubForReview) {
    if (!c.lead_id || !confirm(`Sign ${c.lead_name} (${c.lead_email}) out on every device?`)) return;
    try {
      await revokeSessions(c.lead_id);
      toast(`${c.lead_name} is signed out everywhere.`, "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  if (clubs === null) return <div className={`${card} h-24 animate-pulse`} />;
  const shown = showAll ? clubs : clubs.slice(0, 10);

  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-text-primary">
        New clubs {clubs.length > 0 && <span className="text-text-secondary">· {clubs.length} not verified</span>}
      </h2>
      {clubs.length === 0 ? (
        <p className={`${card} px-4 py-6 text-center text-sm text-text-secondary`}>Every club is verified.</p>
      ) : (
        <div className={`${card} divide-y divide-divider`}>
          {shown.map((c) => (
            <div key={c.id} className="flex items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <Link href={`/clubs/${c.id}`} className="text-sm font-medium text-text-primary hover:text-primary">
                  {c.name}
                </Link>
                <p className="text-xs text-text-secondary">
                  {c.college ?? "No college"}
                  {c.college_verified === false && " (college not verified)"} · started {formatDate(c.created_at)} · {c.members} member
                  {c.members === "1" ? "" : "s"}, {c.events} event{c.events === "1" ? "" : "s"}
                </p>
                {c.lead_name && (
                  <p className="text-xs text-text-secondary">
                    Lead: {c.lead_name} ({c.lead_email})
                  </p>
                )}
                {c.description && <p className="mt-1 line-clamp-2 text-xs text-text-secondary">{c.description}</p>}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <button type="button" onClick={() => void verify(c)} className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-white">
                  Verify
                </button>
                {c.lead_id && (
                  <button type="button" onClick={() => void signOut(c)} className="text-[11px] font-medium text-red-600">
                    Sign lead out
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {clubs.length > 10 && (
        <button type="button" onClick={() => setShowAll((v) => !v)} className="text-xs font-medium text-primary">
          {showAll ? "Show fewer" : `Show all ${clubs.length}`}
        </button>
      )}
    </section>
  );
}
