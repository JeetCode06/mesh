import { Star } from "lucide-react";

/** A 1–5 rating as filled and empty stars. */
export function Stars({ rating, size = 14 }: { rating: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 text-primary" role="img" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} strokeWidth={1.75} fill={i <= rating ? "currentColor" : "none"} className={i <= rating ? "" : "text-text-secondary/40"} />
      ))}
    </span>
  );
}
