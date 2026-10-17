import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { festDates } from "@/lib/fest-dates";
import type { FestSummary } from "@/lib/api/fests";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";

/** A fest in a list: banner, name, dates and college. */
export function FestCard({ fest }: { fest: FestSummary }) {
  return (
    <Link href={`/fests/${fest.id}`} className={`${card} block overflow-hidden transition-shadow hover:shadow-[0px_0px_32px_rgba(0,0,0,0.09)]`}>
      {fest.banner_url ? (
        <img src={fest.banner_url} alt="" className="h-32 w-full object-cover" />
      ) : (
        <div className="flex h-32 items-center justify-center bg-navy">
          <span className="text-2xl font-bold text-white/30">{fest.name}</span>
        </div>
      )}
      <div className="p-4">
        <p className="text-[15px] font-semibold text-text-primary">{fest.name}</p>
        {fest.tagline && <p className="mt-0.5 line-clamp-1 text-xs text-text-secondary">{fest.tagline}</p>}
        <p className="mt-2 flex items-center gap-1.5 text-xs text-text-secondary">
          <CalendarDays size={13} aria-hidden /> {festDates(fest.starts_on, fest.ends_on)}
          {fest.college && <span>· {fest.college.short_name}</span>}
        </p>
      </div>
    </Link>
  );
}
