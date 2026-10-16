"use client";

import { useId, useState } from "react";
import { addRoom } from "@/lib/api/venues";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import type { VenueBuilding } from "@/lib/api/types";

const field = "h-10 rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary";

/** "Room not listed? Add it": keeps the college's room list current. */
export function AddRoom({ buildings, onAdded }: { buildings: VenueBuilding[]; onAdded: (roomId: string) => void }) {
  const { toast } = useToast();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [building, setBuilding] = useState("");
  const [name, setName] = useState("");
  const [capacity, setCapacity] = useState("");
  const [saving, setSaving] = useState(false);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs font-semibold text-primary">
        Room not listed? Add it
      </button>
    );
  }

  async function save() {
    if (!building.trim() || !name.trim()) return toast("Give the building and the room.", "error");
    setSaving(true);
    try {
      const room = await addRoom({
        building: building.trim(),
        name: name.trim(),
        ...(Number(capacity) > 0 ? { capacity: Number(capacity) } : {}),
      });
      toast("Room added for everyone at your college.", "success");
      setOpen(false);
      setName("");
      setCapacity("");
      onAdded(room.id);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-divider p-3">
      <p className="text-xs text-text-secondary">Rooms you add show for every club at your college.</p>
      <div className="grid grid-cols-2 gap-2">
        <input value={building} onChange={(e) => setBuilding(e.target.value)} list={listId} placeholder="Building" maxLength={100} className={field} aria-label="Building" />
        <datalist id={listId}>
          {buildings.map((b) => <option key={b.id} value={b.name} />)}
        </datalist>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Room, e.g. Seminar Hall 1" maxLength={100} className={field} aria-label="Room" />
      </div>
      <div className="flex items-center gap-2">
        <input type="number" min={1} value={capacity} onChange={(e) => setCapacity(e.target.value)} placeholder="Seats (optional)" className={`${field} w-40`} aria-label="Seats" />
        <button type="button" onClick={() => void save()} disabled={saving} className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
          Add room
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-xs text-text-secondary">Cancel</button>
      </div>
    </div>
  );
}
