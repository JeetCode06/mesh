import type { Registration } from "@/lib/api/types";

const STATUS: Record<Registration["status"], { label: string; className: string }> = {
  CONFIRMED: { label: "Confirmed", className: "bg-green-50 text-green-700" },
  PENDING_PAYMENT: { label: "Payment pending", className: "bg-amber-50 text-amber-700" },
  PENDING: { label: "Payment pending", className: "bg-amber-50 text-amber-700" },
  AWAITING_APPROVAL: { label: "Awaiting approval", className: "bg-amber-50 text-amber-700" },
  REJECTED: { label: "Not approved", className: "bg-red-50 text-red-600" },
  ATTENDED: { label: "Attended", className: "bg-navy/5 text-text-secondary" },
  NO_SHOW: { label: "No show", className: "bg-navy/5 text-text-secondary" },
  CANCELLED: { label: "Cancelled", className: "bg-red-50 text-red-600" },
};

/** A ticket's status as a small coloured pill. */
export function RegistrationStatusPill({ status }: { status: Registration["status"] }) {
  const { label, className } = STATUS[status] ?? { label: status, className: "bg-navy/5 text-text-secondary" };
  return <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${className}`}>{label}</span>;
}
