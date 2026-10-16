"use client";

import { useEffect, useState } from "react";
import { BadgeCheck } from "lucide-react";
import {
  getCollegesForReview,
  setCollegeVerified,
  updateCollege,
  type CollegeForReview,
} from "@/lib/api/operators";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";

/** Colleges students have added, for operators to check and verify. */
export function CollegesReview() {
  const { toast } = useToast();
  const [colleges, setColleges] = useState<CollegeForReview[] | null>(null);
  const [showAll, setShowAll] = useState(false);

  const load = () =>
    getCollegesForReview()
      .then(setColleges)
      .catch(() => setColleges([]));
  useEffect(() => {
    void load();
  }, []);

  async function verify(c: CollegeForReview, verified: boolean) {
    try {
      await setCollegeVerified(c.id, verified);
      await load();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function rename(c: CollegeForReview) {
    const name = prompt("College name", c.name)?.trim();
    if (!name || name === c.name) return;
    try {
      await updateCollege(c.id, { name });
      await load();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  if (colleges === null) return <div className={`${card} h-24 animate-pulse`} />;
  const unverified = colleges.filter((c) => !c.is_verified);
  const shown = showAll ? colleges : unverified;

  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-text-primary">
          Colleges {unverified.length > 0 && <span className="text-text-secondary">· {unverified.length} to check</span>}
        </h2>
        <button type="button" onClick={() => setShowAll((v) => !v)} className="text-xs font-medium text-primary">
          {showAll ? "Only unverified" : `All ${colleges.length}`}
        </button>
      </div>
      {shown.length === 0 ? (
        <p className={`${card} px-4 py-5 text-center text-sm text-text-secondary`}>Every college is verified.</p>
      ) : (
        <div className={`${card} divide-y divide-divider`}>
          {shown.map((c) => (
            <div key={c.id} className="flex items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
                  {c.name}
                  {c.is_verified && <BadgeCheck size={14} className="text-emerald-600" aria-label="Verified" />}
                </p>
                <p className="text-xs text-text-secondary">
                  {c.short_name} · {[c.city, c.state].filter(Boolean).join(", ") || "Place not given"} · {c.domains}
                </p>
                <p className="text-xs text-text-secondary">
                  {c.students} {c.students === 1 ? "person" : "people"} · {c.clubs} {c.clubs === 1 ? "club" : "clubs"} · added{" "}
                  {new Date(c.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <button type="button" onClick={() => void rename(c)} className="text-xs text-text-secondary hover:text-primary">
                  Rename
                </button>
                <button
                  type="button"
                  onClick={() => void verify(c, !c.is_verified)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${c.is_verified ? "border border-divider text-text-secondary" : "bg-primary text-white"}`}
                >
                  {c.is_verified ? "Unverify" : "Verify"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
