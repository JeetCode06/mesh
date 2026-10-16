import Link from "next/link";
import type { Event } from "@/lib/api/types";
import { formatDate, formatTime } from "@/lib/format";

/** `showCollege`: name the college too, for lists that span colleges. */
export function EventCard({ event, showCollege = false }: { event: Event; showCollege?: boolean }) {
  const isFree = Number(event.price) === 0;

  return (
    <Link
      href={`/events/${event.id}`}
      className="block rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] overflow-hidden hover:shadow-[0px_0px_32px_rgba(0,0,0,0.09)] transition-shadow"
    >
      {event.poster_url ? (
        <img
          src={event.poster_url}
          alt={event.title}
          className="w-full h-44 object-cover"
        />
      ) : (
        <div className="w-full h-44 bg-navy/5 flex items-center justify-center">
          <span className="text-3xl font-bold text-navy/20">{event.title[0]}</span>
        </div>
      )}

      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-[15px] font-semibold text-text-primary leading-snug flex-1">
            {event.title}
          </h2>
          <span className="shrink-0 text-xs font-semibold text-primary">
            {isFree ? "Free" : `₹${Number(event.price).toFixed(0)}`}
          </span>
        </div>

        <p className="mt-1 text-xs font-medium text-text-secondary">
          {event.club.name}
          {showCollege && event.club.college && <span className="text-text-secondary/70"> · {event.club.college.short_name}</span>}
        </p>

        <div className="mt-3 flex items-center gap-4 text-xs text-text-secondary">
          <span>{formatDate(event.start_time)} - {formatTime(event.start_time)}</span>
          {event.venue && <span className="truncate">{event.venue}</span>}
        </div>
      </div>
    </Link>
  );
}
