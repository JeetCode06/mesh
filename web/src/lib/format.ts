/** Dates, times and semesters, written the same way everywhere. */

/** "5 Nov 2026" */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** "06:30 pm" */
export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
}

/** "Thu, 5 November 2026, 06:30 pm" */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

/** "2026-odd" → "Jul–Dec 2026"; anything else is shown as given. */
export function formatSemester(value: string): string {
  const match = /^(\d{4})-(odd|even)$/.exec(value);
  if (!match) return value;
  const [, year, half] = match;
  return half === "even" ? `Jan–Jun ${year}` : `Jul–Dec ${year}`;
}

/** yyyy-mm-ddThh:mm in local time, for datetime-local inputs. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
