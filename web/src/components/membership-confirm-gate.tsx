"use client";

import { useAuth } from "@/lib/auth/auth-context";
import { MembershipConfirmModal } from "@/components/membership-confirm-modal";

export function MembershipConfirmGate() {
  const { pendingMembershipConfirmations, currentSemester, dismissMembershipModal } = useAuth();

  if (pendingMembershipConfirmations.length === 0) return null;

  return (
    <MembershipConfirmModal
      confirmations={pendingMembershipConfirmations}
      semester={currentSemester}
      onDone={dismissMembershipModal}
    />
  );
}
