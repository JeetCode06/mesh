"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getFests, type FestSummary } from "@/lib/api/fests";
import { useAccess } from "@/lib/auth/access-context";
import { useCollegeScope } from "@/lib/college-scope";
import { CollegeScopeSwitch } from "@/components/college-scope-switch";
import { FestCard } from "@/components/fest-card";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";

/** Upcoming fests across colleges. Open to anyone. */
export default function FestsPage() {
  const access = useAccess();
  const scope = useCollegeScope();
  const [fests, setFests] = useState<FestSummary[] | null>(null);

  useEffect(() => {
    if (!scope.ready) return;
    getFests({ college: scope.slug })
      .then(setFests)
      .catch(() => setFests([]));
  }, [scope.ready, scope.slug]);

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-5">
        <div className="mx-auto flex max-w-2xl items-start justify-between gap-3">
          <div>
            <h1 className="text-[26px] font-bold leading-tight tracking-tight text-white">Fests</h1>
            <p className="mt-1 text-sm text-white/50">Techfests, cultural fests and sports meets</p>
            {scope.mine && (
              <div className="mt-3">
                <CollegeScopeSwitch mineLabel={scope.mine.short_name} all={scope.all} onChange={scope.choose} />
              </div>
            )}
          </div>
          {access.can("organiser") && (
            <Link href="/manage/fests/new" className="shrink-0 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white">
              Start a fest
            </Link>
          )}
        </div>
      </div>
      <div className="mx-auto max-w-2xl px-5 py-6">
        {fests === null ? (
          <div className={`${card} h-40 animate-pulse`} />
        ) : fests.length === 0 ? (
          <p className="py-16 text-center text-sm text-text-secondary">No fests coming up.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {fests.map((f) => (
              <FestCard key={f.id} fest={f} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
