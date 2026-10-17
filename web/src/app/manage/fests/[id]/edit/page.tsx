"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { getFest, type Fest } from "@/lib/api/fests";
import { FestForm } from "@/components/fest-form";
import { ManageHeader } from "@/components/manage-header";

export default function EditFestPage() {
  const { id } = useParams<{ id: string }>();
  const [fest, setFest] = useState<Fest | null | undefined>(undefined);

  useEffect(() => {
    getFest(id)
      .then(setFest)
      .catch(() => setFest(null));
  }, [id]);

  return (
    <main className="flex-1">
      <div className="mx-auto max-w-2xl px-5 py-8 flex flex-col gap-6">
        <ManageHeader backHref={`/fests/${id}`} backLabel="Back to the fest" title="Edit fest" />
        {fest === null && <p className="text-sm text-text-secondary">Fest not found.</p>}
        {fest && !fest.can_manage && <p className="text-sm text-text-secondary">Only the host club’s core team can edit this fest.</p>}
        {fest?.can_manage && <FestForm fest={fest} />}
      </div>
    </main>
  );
}
