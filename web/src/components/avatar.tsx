import { BadgeCheck } from "lucide-react";

/** A round picture, or initials when there is none. */
export function Avatar({
  name,
  src,
  size = 40,
}: {
  name: string;
  src?: string | null;
  size?: number;
}) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-navy/10 font-semibold text-navy"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {src ? (
        <img src={src} alt="" className="h-full w-full object-cover" />
      ) : (
        initials
      )}
    </span>
  );
}

/** A "Verified" mark for clubs an operator has confirmed. */
export function VerifiedBadge({ className = "" }: { className?: string }) {
  return (
    <span
      title="Verified by the people running Mesh here"
      className={`inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ${className}`}
    >
      <BadgeCheck size={12} strokeWidth={2.25} aria-hidden />
      Verified
    </span>
  );
}
