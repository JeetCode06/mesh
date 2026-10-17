/** "20–22 Nov 2026", or "30 Nov – 2 Dec 2026", or one day. Dates are yyyy-mm-dd. */
export function festDates(startsOn: string, endsOn: string): string {
  const start = new Date(`${startsOn}T00:00:00`);
  const end = new Date(`${endsOn}T00:00:00`);
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-IN", o);
  if (startsOn === endsOn) return fmt(start, { day: "numeric", month: "short", year: "numeric" });
  if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
    return `${start.getDate()}–${fmt(end, { day: "numeric", month: "short", year: "numeric" })}`;
  }
  return `${fmt(start, { day: "numeric", month: "short" })} – ${fmt(end, { day: "numeric", month: "short", year: "numeric" })}`;
}
