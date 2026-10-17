"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getMyMemberships } from "@/lib/api/clubs";
import { FestForm } from "@/components/fest-form";
import { ManageHeader } from "@/components/manage-header";
import { SelectField } from "@/components/select-field";
import { RequiresAccess } from "@/components/requires-access";
import type { Club } from "@/lib/api/types";

// Reading ?club= needs a Suspense boundary on a prerendered page.
export default function NewFestPage() {
  return (
    <RequiresAccess level="organiser">
      <Suspense fallback={null}>
        <NewFest />
      </Suspense>
    </RequiresAccess>
  );
}

function NewFest() {
  const wanted = useSearchParams().get("club");
  const [clubs, setClubs] = useState<Club[] | null>(null);
  const [clubId, setClubId] = useState("");

  useEffect(() => {
    getMyMemberships()
      .then((ms) => {
        const mine = ms.filter((m) => m.role === "lead" || m.role === "core").map((m) => m.club);
        setClubs(mine);
        setClubId(mine.find((c) => c.id === wanted)?.id ?? mine[0]?.id ?? "");
      })
      .catch(() => setClubs([]));
  }, [wanted]);

  return (
    <main className="flex-1">
      <div className="mx-auto max-w-2xl px-5 py-8 flex flex-col gap-6">
        <ManageHeader backHref="/fests" backLabel="Fests" title="Start a fest">
          A fest groups many events under one name. Your club hosts it; invite clubs from any college to add their
          events.
        </ManageHeader>
        {clubs === null ? null : clubs.length === 0 ? (
          <p className="text-sm text-text-secondary">Fests are started by club leads and core teams.</p>
        ) : (
          <>
            {clubs.length > 1 && (
              <SelectField label="Hosting club" value={clubId} onChange={(e) => setClubId(e.target.value)}>
                {clubs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </SelectField>
            )}
            {clubId && <FestForm clubId={clubId} />}
          </>
        )}
      </div>
    </main>
  );
}
