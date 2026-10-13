"use client";

import { useState } from "react";
import { confirmSemesterMembership } from "@/lib/api/activity-points";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";
import type { MembershipConfirmation } from "@/lib/api/types";

interface Props {
  confirmations: MembershipConfirmation[];
  semester: string;
  onDone: () => void;
}

function formatSemester(s: string) {
  const [year, half] = s.split("-");
  return half === "even" ? `Jan-Jun ${year}` : `Jul-Dec ${year}`;
}

export function MembershipConfirmModal({ confirmations, semester, onDone }: Props) {
  const { toast } = useToast();
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(false);

  const current = confirmations[index];
  if (!current) return null;

  const total = confirmations.length;
  const isLast = index === total - 1;

  async function handleConfirm() {
    setLoading(true);
    try {
      await confirmSemesterMembership(current.club.id, semester);
      toast(`Confirmed membership in ${current.club.name}.`, "success");
      advance();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
      advance();
    } finally {
      setLoading(false);
    }
  }

  function handleSkip() {
    advance();
  }

  function advance() {
    if (isLast) {
      onDone();
    } else {
      setIndex((i) => i + 1);
    }
  }

  const roleLabel =
    current.role === "lead" || current.role === "admin" ? "Office Bearer" : "Member";

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-navy/40 backdrop-blur-sm" />
      <div className="relative w-full sm:max-w-sm bg-surface-card rounded-t-3xl sm:rounded-2xl shadow-2xl p-6 pb-8">
        <div className="flex items-center justify-between mb-1">
          <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
            Club membership - {index + 1} of {total}
          </p>
          <p className="text-xs text-text-secondary">{formatSemester(semester)}</p>
        </div>

        <h2 className="mt-3 text-[18px] font-bold text-text-primary">
          Still a {roleLabel} in {current.club.name}?
        </h2>
        <p className="mt-1.5 text-sm text-text-secondary">
          Confirming earns you activity points for this semester. You can skip if you are no longer active.
        </p>

        <div className="mt-6 flex gap-3">
          <Button variant="outline" onClick={handleSkip} className="flex-1" disabled={loading}>
            Skip
          </Button>
          <Button onClick={handleConfirm} loading={loading} className="flex-1">
            Yes, confirm
          </Button>
        </div>
      </div>
    </div>
  );
}
