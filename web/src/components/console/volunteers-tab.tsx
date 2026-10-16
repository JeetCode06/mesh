"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { assignToStation, createStation, deleteStation, getStations, removeAssignment } from "@/lib/api/volunteers";
import { getClubMembers } from "@/lib/api/clubs";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Avatar } from "@/components/avatar";
import type { ClubMember, Event, VolunteerStation } from "@/lib/api/types";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";
const field = "h-9 rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary";

const time = (d: string) =>
  new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** yyyy-mm-ddThh:mm in local time, for datetime-local inputs. */
function toLocalInput(d: string) {
  const x = new Date(d);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`;
}

/** Shifts for the event and who is on each. Only the club's volunteers, core team and leads can be placed. */
export function VolunteersTab({ event }: { event: Event }) {
  const { toast } = useToast();
  const [stations, setStations] = useState<VolunteerStation[] | null>(null);
  const [crew, setCrew] = useState<ClubMember[]>([]);
  const [name, setName] = useState("");
  const [capacity, setCapacity] = useState("1");
  const [start, setStart] = useState(() => toLocalInput(event.start_time));
  const [end, setEnd] = useState(() => toLocalInput(event.end_time));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getStations(event.id)
      .then(setStations)
      .catch((err) => {
        setStations([]);
        toast(extractErrorMessage(err), "error");
      });
    getClubMembers(event.club_id)
      .then((r) => setCrew(r.data.filter((m) => m.role !== "member")))
      .catch(() => {});
  }, [event.id, event.club_id, toast]);

  async function add(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    try {
      const s = await createStation(event.id, {
        name: name.trim(),
        capacity: Number(capacity) || 1,
        startTime: new Date(start).toISOString(),
        endTime: new Date(end).toISOString(),
      });
      setStations((prev) => [...(prev ?? []), { ...s, assignments: [] }]);
      setName("");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  async function assign(station: VolunteerStation, userId: string) {
    if (!userId) return;
    try {
      const a = await assignToStation(station.id, userId);
      const member = crew.find((m) => m.user_id === userId);
      const user = member?.user ? { id: member.user.id, name: member.user.name, avatar_url: member.user.avatar_url } : null;
      setStations((prev) =>
        prev?.map((s) => (s.id === station.id ? { ...s, assignments: [...s.assignments, { ...a, user }] } : s)) ?? null,
      );
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function unassign(station: VolunteerStation, assignmentId: string) {
    try {
      await removeAssignment(assignmentId);
      setStations((prev) =>
        prev?.map((s) =>
          s.id === station.id ? { ...s, assignments: s.assignments.filter((a) => a.id !== assignmentId) } : s,
        ) ?? null,
      );
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function removeStation(station: VolunteerStation) {
    if (!confirm(`Delete "${station.name}"?`)) return;
    try {
      await deleteStation(station.id);
      setStations((prev) => prev?.filter((s) => s.id !== station.id) ?? null);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-text-secondary">
        People you place here get a note in their inbox and confirm from the event page. Give someone the Volunteer
        role on the members page to make them available.
      </p>

      {stations === null && <div className={`${card} h-24 animate-pulse`} />}

      {stations?.map((s) => {
        const taken = new Set(s.assignments.map((a) => a.user_id));
        const free = crew.filter((m) => !taken.has(m.user_id));
        return (
          <div key={s.id} className={`${card} p-4 space-y-3`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-text-primary">{s.name}</p>
                <p className="text-xs text-text-secondary mt-0.5">
                  {time(s.start_time)} to {time(s.end_time)} · {s.assignments.length}/{s.capacity}
                </p>
              </div>
              <button type="button" onClick={() => void removeStation(s)} className="text-xs text-text-secondary hover:text-red-600">
                Delete
              </button>
            </div>
            {s.assignments.length > 0 && (
              <div className="flex flex-col gap-2">
                {s.assignments.map((a) => (
                  <div key={a.id} className="flex items-center gap-2">
                    <Avatar name={a.user?.name ?? "?"} src={a.user?.avatar_url ?? null} size={28} />
                    <span className="flex-1 text-sm text-text-primary">{a.user?.name ?? "Unknown"}</span>
                    <span className={`text-xs ${a.confirmed ? "text-emerald-700" : "text-text-secondary"}`}>
                      {a.confirmed ? "Confirmed" : "Not confirmed yet"}
                    </span>
                    <button type="button" onClick={() => void unassign(s, a.id)} className="text-xs text-text-secondary hover:text-red-600">
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
            {s.assignments.length < s.capacity && (
              <select
                value=""
                onChange={(e) => void assign(s, e.target.value)}
                className={`${field} w-full`}
                aria-label={`Add someone to ${s.name}`}
              >
                <option value="">{free.length ? "Add someone…" : "No volunteers left to add"}</option>
                {free.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.user?.name ?? m.user_id}
                    {m.position ? ` (${m.position})` : ""}
                  </option>
                ))}
              </select>
            )}
          </div>
        );
      })}

      <form onSubmit={add} className={`${card} p-4 space-y-2`}>
        <p className="text-sm font-semibold text-text-primary">New station</p>
        <div className="grid gap-2 sm:grid-cols-[1fr_6rem]">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Front desk, stage, registration…" maxLength={255} className={field} />
          <input type="number" min={1} value={capacity} onChange={(e) => setCapacity(e.target.value)} aria-label="People needed" className={field} />
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Shift starts" className={field} />
          <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} aria-label="Shift ends" className={field} />
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={saving || !name.trim()} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
            Add station
          </button>
        </div>
      </form>
    </div>
  );
}
