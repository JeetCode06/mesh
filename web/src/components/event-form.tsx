"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getCategories } from "@/lib/api/categories";
import { getMyMemberships } from "@/lib/api/clubs";
import { createEvent, updateEvent, type CreateEventData } from "@/lib/api/events";
import { extractErrorMessage, apiClient } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";
import { SelectField } from "@/components/select-field";
import type { Event, EventCategory, Club } from "@/lib/api/types";

interface Props {
  event?: Event;
}

function toLocalDatetime(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EventForm({ event }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const isEdit = Boolean(event);

  const [categories, setCategories] = useState<EventCategory[]>([]);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [posterFileName, setPosterFileName] = useState<string | null>(
    event?.poster_url ? "Current poster" : null
  );
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    clubId: event?.club_id ?? "",
    title: event?.title ?? "",
    description: event?.description ?? "",
    capacity: event?.capacity ? String(event.capacity) : "100",
    startTime: event?.start_time ? toLocalDatetime(event.start_time) : "",
    endTime: event?.end_time ? toLocalDatetime(event.end_time) : "",
    venue: event?.venue ?? "",
    price: event?.price ? String(Number(event.price)) : "0",
    categoryId: event?.category?.id ?? "",
    posterUrl: event?.poster_url ?? "",
    allowTeams: event?.allow_teams ?? false,
    maxTeamSize: event?.max_team_size ? String(event.max_team_size) : "2",
    status: (event?.status ?? "draft") as "draft" | "published",
  });

  useEffect(() => {
    Promise.all([getCategories(), getMyMemberships()]).then(([cats, memberships]) => {
      setCategories(cats);
      const leadClubs = memberships
        .filter((m) => m.role === "lead" || m.role === "admin")
        .map((m) => m.club);
      setClubs(leadClubs);
      if (!form.clubId && leadClubs.length > 0) {
        setForm((f) => ({ ...f, clubId: leadClubs[0].id }));
      }
    }).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function set(key: keyof typeof form, val: string | boolean) {
    setForm((f) => ({ ...f, [key]: val }));
  }

  async function uploadPoster(file: File) {
    if (!file.type.startsWith("image/")) { toast("Only image files are allowed.", "error"); return; }
    if (file.size > 5 * 1024 * 1024) { toast("Max file size is 5 MB.", "error"); return; }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiClient.post<{ url: string }>("/upload/image", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      set("posterUrl", res.data.url);
      setPosterFileName(file.name);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setUploading(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) uploadPoster(file);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) uploadPoster(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.clubId) { toast("Select a club first.", "error"); return; }
    if (!form.startTime || !form.endTime) { toast("Set start and end times.", "error"); return; }

    const data: CreateEventData = {
      clubId: form.clubId,
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      capacity: Number(form.capacity),
      startTime: new Date(form.startTime).toISOString(),
      endTime: new Date(form.endTime).toISOString(),
      venue: form.venue.trim() || undefined,
      price: Number(form.price) > 0 ? Number(form.price) : undefined,
      categoryId: form.categoryId || undefined,
      posterUrl: form.posterUrl.trim() || undefined,
      allowTeams: form.allowTeams,
      maxTeamSize: form.allowTeams ? Number(form.maxTeamSize) : undefined,
      status: form.status,
    };

    setLoading(true);
    try {
      if (isEdit && event) {
        await updateEvent(event.id, data);
        toast("Event updated.", "success");
      } else {
        const created = await createEvent(data);
        toast("Event created.", "success");
        router.push(`/events/${created.id}`);
        return;
      }
      router.push("/manage/events");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {clubs.length > 0 && (
        <SelectField
          label="Club"
          value={form.clubId}
          onChange={(e) => set("clubId", e.target.value)}
          required
        >
          <option value="" disabled>Select club</option>
          {clubs.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </SelectField>
      )}

      <TextField
        label="Event title *"
        value={form.title}
        onChange={(e) => set("title", e.target.value)}
        placeholder="e.g. Hackfest 2026"
        required
        maxLength={200}
      />

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-normal text-text-secondary">Description</label>
        <textarea
          value={form.description}
          onChange={(e) => set("description", e.target.value)}
          placeholder="What's this event about?"
          rows={4}
          maxLength={5000}
          className="rounded-xl bg-surface-card px-4 py-3 text-sm text-text-primary outline-none border border-divider transition focus:border-primary focus:ring-2 focus:ring-primary/20 placeholder:text-text-secondary resize-none"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Start time *"
          type="datetime-local"
          value={form.startTime}
          onChange={(e) => set("startTime", e.target.value)}
          required
        />
        <TextField
          label="End time *"
          type="datetime-local"
          value={form.endTime}
          onChange={(e) => set("endTime", e.target.value)}
          required
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Capacity *"
          type="number"
          value={form.capacity}
          onChange={(e) => set("capacity", e.target.value)}
          min="1"
          max="100000"
          required
        />
        <TextField
          label="Entry fee (Rs., 0 = free)"
          type="number"
          value={form.price}
          onChange={(e) => set("price", e.target.value)}
          min="0"
          step="0.01"
        />
      </div>

      <TextField
        label="Venue"
        value={form.venue}
        onChange={(e) => set("venue", e.target.value)}
        placeholder="e.g. Main Auditorium"
        maxLength={500}
      />

      {categories.length > 0 && (
        <SelectField
          label="Category"
          value={form.categoryId}
          onChange={(e) => set("categoryId", e.target.value)}
        >
          <option value="">No category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </SelectField>
      )}

      {/* Poster upload */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-normal text-text-secondary">Event poster</label>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />
        {posterFileName ? (
          <div className="rounded-xl border border-divider bg-surface-card px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              {form.posterUrl && (
                <img src={form.posterUrl} alt="poster preview" className="w-10 h-10 rounded-lg object-cover shrink-0" />
              )}
              <span className="text-sm text-text-primary truncate">{posterFileName}</span>
            </div>
            <button
              type="button"
              onClick={() => { set("posterUrl", ""); setPosterFileName(null); }}
              className="text-xs text-red-500 hover:text-red-700 transition shrink-0 ml-3"
            >
              Remove
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            disabled={uploading}
            className={`rounded-xl border-2 border-dashed px-4 py-6 flex flex-col items-center gap-2 transition ${
              dragOver ? "border-primary bg-primary/5" : "border-divider hover:border-primary/50"
            } disabled:opacity-50`}
          >
            {uploading ? (
              <div className="w-5 h-5 rounded-full border-2 border-primary border-t-transparent animate-spin" />
            ) : (
              <svg className="w-6 h-6 text-text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
              </svg>
            )}
            <span className="text-sm text-text-secondary">
              {uploading ? "Uploading..." : "Drop image here or tap to browse"}
            </span>
            <span className="text-xs text-text-secondary">PNG, JPG up to 5 MB</span>
          </button>
        )}
      </div>

      <SelectField
        label="Status"
        value={form.status}
        onChange={(e) => set("status", e.target.value as "draft" | "published")}
      >
        <option value="draft">Draft</option>
        <option value="published">Published</option>
      </SelectField>

      <div className="rounded-xl border border-divider px-4 py-3.5 flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-text-primary">Team registration</p>
          <p className="text-xs text-text-secondary mt-0.5">Allow teams to register together</p>
        </div>
        <button
          type="button"
          onClick={() => set("allowTeams", !form.allowTeams)}
          className={`w-11 h-6 rounded-full transition-colors relative ${
            form.allowTeams ? "bg-emerald-500" : "bg-navy/20"
          }`}
        >
          <span
            className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${
              form.allowTeams ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      {form.allowTeams && (
        <TextField
          label="Max team size"
          type="number"
          value={form.maxTeamSize}
          onChange={(e) => set("maxTeamSize", e.target.value)}
          min="2"
          max="1000"
        />
      )}

      <div className="pt-2 flex gap-3">
        <Button type="button" variant="outline" onClick={() => router.back()} className="flex-1">
          Cancel
        </Button>
        <Button type="submit" loading={loading} className="flex-1">
          {isEdit ? "Save changes" : "Create event"}
        </Button>
      </div>
    </form>
  );
}
