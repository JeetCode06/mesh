"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getCategories } from "@/lib/api/categories";
import { getMyMemberships } from "@/lib/api/clubs";
import { createEvent, getCalendar, updateEvent, type CreateEventData } from "@/lib/api/events";
import { checkRoom, getVenues } from "@/lib/api/venues";
import { extractErrorMessage, apiClient } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";
import { SelectField } from "@/components/select-field";
import { FormBuilder, cleanForm } from "@/components/form-builder";
import type {
  CalendarEvent,
  EventFormat,
  ApiEnvelope,
  Club,
  Event,
  EventCategory,
  EventContact,
  EventAudience,
  EventVisibility,
  FormQuestion,
  RoomClash,
  VenueBuilding,
} from "@/lib/api/types";
import { Switch } from "@/components/switch";
import { useMeta } from "@/lib/meta/meta-context";
import { AddRoom } from "@/components/add-room";
import { CollegePicker, type PickedCollege } from "@/components/college-picker";
import { getFestsForClub, type FestSummary } from "@/lib/api/fests";

interface Props {
  event?: Event;
  /** A format from the template library to start a new event from. */
  preset?: EventFormat;
  /** For a new event: start with this club, and as part of this fest. */
  initialClubId?: string;
  initialFestId?: string;
}

type Where = "room" | "other" | "online";

const AUDIENCES: Array<{ value: EventAudience; label: string; hint: string }> = [
  { value: "college", label: "My college only", hint: "Your college's students" },
  { value: "colleges", label: "Chosen colleges", hint: "Yours and the ones you pick" },
  { value: "open", label: "Every college", hint: "Anyone on Mesh" },
];

const STEPS = ["Basics", "When & where", "Registration", "Review"] as const;

function toLocalDatetime(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const formatTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** The form's starting values: the event being edited, a format, or blank. */
function initialForm(event?: Event, preset?: EventFormat, start?: { clubId?: string; festId?: string }) {
  const where: Where =
    event?.is_online || (!event && preset?.is_online) ? "online" : event && !event.venue_room_id ? "other" : "room";
  const asText = (n: number | null | undefined, fallback: string) => (n ? String(Number(n)) : fallback);
  return {
  clubId: event?.club_id ?? start?.clubId ?? "",
  festId: event?.fest_id ?? start?.festId ?? "",
  title: event?.title ?? "",
  description: event?.description ?? preset?.description ?? "",
  categoryId: event?.category?.id ?? preset?.category_id ?? "",
  posterUrl: event?.poster_url ?? "",
  startTime: event?.start_time ? toLocalDatetime(event.start_time) : "",
  endTime: event?.end_time ? toLocalDatetime(event.end_time) : "",
  where,
  venueRoomId: event?.venue_room_id ?? "",
  venue: event && !event.venue_room_id && !event.is_online ? (event.venue ?? "") : "",
  meetingLink: event?.meeting_link ?? "",
  capacity: event?.capacity ? String(event.capacity) : preset?.capacity === undefined ? "100" : String(preset.capacity),
  price: asText(event?.price, asText(preset?.price, "0")),
  visibility: (event?.visibility ?? preset?.visibility ?? "public") as EventVisibility,
  audience: (event?.audience ?? "college") as EventAudience,
  // The chosen colleges, with names to show (the event page lists them).
  audienceColleges: (event?.audience_colleges ?? []).filter((c) => event?.audience_college_ids.includes(c.id)) as PickedCollege[],
  requiresApproval: event?.requires_approval ?? preset?.requires_approval ?? false,
  allowTeams: event?.allow_teams ?? preset?.allow_teams ?? false,
  maxTeamSize: asText(event?.max_team_size, asText(preset?.max_team_size, "4")),
  status: (event?.status === "published" ? "published" : "draft") as "draft" | "published",
  };
}

type FormState = ReturnType<typeof initialForm>;

/** The first thing a step is missing, if anything. */
function stepProblem(step: number, form: FormState, questions: FormQuestion[], clashes: RoomClash[] | null): string | null {
  if (step === 0) {
    if (!form.clubId) return "Pick the organising club.";
    if (form.title.trim().length < 3) return "Give the event a title.";
  }
  if (step === 1) return placeProblem(form, clashes);
  if (step === 2) {
    if (!(Number(form.capacity) >= 0)) return "Capacity must be a number (0 for no limit).";
    if (Number(form.price) < 0) return "The fee cannot be negative.";
    if (form.audience === "colleges" && form.audienceColleges.length === 0) return "Choose the colleges that can come.";
    const bad = cleanForm(questions).find(
      (q) => (q.type === "single_choice" || q.type === "multiple_choice") && (q.options?.length ?? 0) < 2,
    );
    if (bad) return `"${bad.label}" needs at least two choices.`;
  }
  return null;
}

function placeProblem(form: FormState, clashes: RoomClash[] | null): string | null {
  if (!form.startTime || !form.endTime) return "Set when it starts and ends.";
  if (new Date(form.endTime) <= new Date(form.startTime)) return "The end must be after the start.";
  if (form.where === "room" && !form.venueRoomId) return "Pick a room, or choose another place.";
  if (form.where === "room" && clashes && clashes.length > 0) return "That room is taken then.";
  if (form.where === "online" && form.meetingLink && !form.meetingLink.startsWith("https://")) {
    return "The meeting link must start with https://";
  }
  return null;
}

/** What the API is sent for the form as it stands. */
function toEventData(
  form: FormState,
  questions: FormQuestion[],
  contacts: EventContact[],
  status: "draft" | "published",
): CreateEventData {
  return {
    clubId: form.clubId,
    festId: form.festId || null,
    title: form.title.trim(),
    description: form.description.trim() || undefined,
    categoryId: form.categoryId || undefined,
    posterUrl: form.posterUrl || undefined,
    startTime: new Date(form.startTime).toISOString(),
    endTime: new Date(form.endTime).toISOString(),
    isOnline: form.where === "online",
    meetingLink: form.where === "online" && form.meetingLink.trim() ? form.meetingLink.trim() : undefined,
    venueRoomId: form.where === "room" ? form.venueRoomId : null,
    venue: form.where === "other" ? form.venue.trim() : undefined,
    capacity: Number(form.capacity),
    price: Number(form.price) || 0,
    visibility: form.visibility,
    audience: form.audience,
    audienceCollegeIds: form.audience === "colleges" ? form.audienceColleges.map((c) => c.id) : [],
    requiresApproval: form.requiresApproval,
    registrationForm: cleanForm(questions),
    contacts: contacts.filter((c) => c.name.trim()),
    allowTeams: form.allowTeams,
    maxTeamSize: form.allowTeams ? Number(form.maxTeamSize) : undefined,
    status,
  };
}

/**
 * Creating and editing events, in four steps. Editing a published event is
 * allowed; when its time or place changes, registrants are told.
 */
export function EventForm({ event, preset, initialClubId, initialFestId }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const isEdit = Boolean(event);
  const myCollege = useMeta()?.college;
  const collegeSlug = myCollege?.slug;
  const collegeName = myCollege?.short_name;
  const collegeId = myCollege?.id;

  const [step, setStep] = useState(0);
  const [categories, setCategories] = useState<EventCategory[]>([]);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [venues, setVenues] = useState<VenueBuilding[]>([]);
  const [clashes, setClashes] = useState<RoomClash[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState(() =>
    initialForm(event, preset, { clubId: initialClubId, festId: initialFestId }),
  );
  // Fests the organising club can add this event to.
  const [fests, setFests] = useState<FestSummary[]>([]);
  useEffect(() => {
    if (!form.clubId) return;
    getFestsForClub(form.clubId)
      .then(setFests)
      .catch(() => setFests([]));
  }, [form.clubId]);
  const [questions, setQuestions] = useState<FormQuestion[]>(event?.registration_form ?? preset?.registration_form ?? []);
  const [contacts, setContacts] = useState<EventContact[]>(event?.contacts ?? []);

  useEffect(() => {
    Promise.all([getCategories(), getMyMemberships(), getVenues().catch(() => [])])
      .then(([cats, memberships, rooms]) => {
        setCategories(cats);
        setVenues(rooms);
        // Leads and the core team can create events for their clubs.
        const leadClubs = memberships.filter((m) => m.role === "lead" || m.role === "core").map((m) => m.club);
        setClubs(leadClubs);
        setForm((f) => (f.clubId || leadClubs.length === 0 ? f : { ...f, clubId: leadClubs[0].id }));
        if (rooms.length === 0) setForm((f) => (f.where === "room" ? { ...f, where: "other" } : f));
      })
      .catch(() => {});
  }, []);

  // What else is on across campus at that time, so clubs don't clash.
  const [alsoOn, setAlsoOn] = useState<CalendarEvent[]>([]);
  useEffect(() => {
    if (!form.startTime || !form.endTime) return;
    const start = new Date(form.startTime);
    const end = new Date(form.endTime);
    if (!(end > start)) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      // Only this college's events can clash.
      getCalendar(start, end, collegeSlug)
        .then((evs) => !cancelled && setAlsoOn(evs.filter((e) => e.id !== event?.id)))
        .catch(() => {});
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [form.startTime, form.endTime, event?.id, collegeSlug]);

  // Check the chosen room as soon as time and room are both known.
  useEffect(() => {
    if (form.where !== "room" || !form.venueRoomId || !form.startTime || !form.endTime) return;
    const start = new Date(form.startTime);
    const end = new Date(form.endTime);
    if (!(end > start)) return;
    let cancelled = false;
    checkRoom(form.venueRoomId, start.toISOString(), end.toISOString(), event?.id)
      .then((r) => !cancelled && setClashes(r.clashes))
      .catch(() => !cancelled && setClashes(null));
    return () => {
      cancelled = true;
    };
  }, [form.where, form.venueRoomId, form.startTime, form.endTime, event?.id]);

  function set<K extends keyof typeof form>(key: K, val: (typeof form)[K]) {
    // A format knows how long the event runs: fill in the end from the start.
    if (key === "startTime" && preset?.duration_minutes && !form.endTime && typeof val === "string" && val) {
      const end = new Date(new Date(val).getTime() + preset.duration_minutes * 60000);
      setForm((f) => ({ ...f, startTime: val, endTime: toLocalDatetime(end.toISOString()) }));
      return;
    }
    setForm((f) => ({ ...f, [key]: val }));
  }

  async function uploadPoster(file: File) {
    if (!file.type.startsWith("image/")) { toast("Only image files are allowed.", "error"); return; }
    if (file.size > 5 * 1024 * 1024) { toast("Max file size is 5 MB.", "error"); return; }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiClient.post<ApiEnvelope<{ url: string }>>("/upload/image", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      set("posterUrl", res.data.data.url);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setUploading(false);
    }
  }


  function next() {
    const problem = stepProblem(step, form, questions, clashes);
    if (problem) { toast(problem, "error"); return; }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  async function submit(status: "draft" | "published") {
    for (let s = 0; s < STEPS.length - 1; s++) {
      const problem = stepProblem(s, form, questions, clashes);
      if (problem) { setStep(s); toast(problem, "error"); return; }
    }

    const data = toEventData(form, questions, contacts, status);

    setLoading(true);
    try {
      if (isEdit && event) {
        // The organising club is fixed once the event exists.
        await updateEvent(event.id, { ...data, clubId: undefined });
        toast("Event saved.", "success");
        router.push(`/events/${event.id}`);
      } else {
        const created = await createEvent(data);
        toast(status === "published" ? "Event published." : "Draft saved.", "success");
        router.push(`/events/${created.id}`);
      }
    } catch (err) {
      toast(extractErrorMessage(err), "error");
      setLoading(false);
    }
  }

  const field = "rounded-xl bg-surface-card px-4 py-3 text-sm text-text-primary outline-none border border-divider transition focus:border-primary focus:ring-2 focus:ring-primary/20";
  const rooms = venues.flatMap((b) => b.rooms.map((r) => ({ ...r, building: b.name })));
  const chosenRoom = rooms.find((r) => r.id === form.venueRoomId);

  return (
    <div className="space-y-5">
      {/* Steps */}
      <ol className="flex gap-2">
        {STEPS.map((label, i) => (
          <li key={label} className="flex-1">
            <button
              type="button"
              onClick={() => (i < step ? setStep(i) : undefined)}
              className={`w-full text-left text-xs font-semibold pb-2 border-b-2 transition ${
                i === step ? "border-primary text-text-primary" : i < step ? "border-primary/40 text-text-secondary" : "border-divider text-text-secondary"
              }`}
            >
              {i + 1}. {label}
            </button>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className="space-y-4">
          {clubs.length > 1 && (
            <SelectField label="Organising club" value={form.clubId} onChange={(e) => set("clubId", e.target.value)} disabled={isEdit}>
              {clubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </SelectField>
          )}
          {clubs.length === 0 && !isEdit && (
            <p className="text-sm text-red-600">You need to be a club lead to create events.</p>
          )}
          <TextField label="Title *" value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={200} placeholder="e.g. Intro to Robotics" />
          {(fests.length > 0 || form.festId) && (
            <SelectField label="Part of a fest" value={form.festId} onChange={(e) => set("festId", e.target.value)}>
              <option value="">Not part of a fest</option>
              {fests.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </SelectField>
          )}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-text-secondary">Description</label>
            <textarea value={form.description} onChange={(e) => set("description", e.target.value)} rows={5} maxLength={5000} className={`${field} resize-none`} placeholder="What happens, who it's for, what to bring" />
          </div>
          {categories.length > 0 && (
            <SelectField label="Category" value={form.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
              <option value="">No category</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </SelectField>
          )}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-text-secondary">Poster</label>
            <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && void uploadPoster(e.target.files[0])} />
            {form.posterUrl ? (
              <div className="rounded-xl border border-divider px-4 py-3 flex items-center justify-between">
                <img src={form.posterUrl} alt="Poster" className="h-16 rounded-lg object-cover" />
                <button type="button" onClick={() => set("posterUrl", "")} className="text-xs text-red-500">Remove</button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) void uploadPoster(f); }}
                disabled={uploading}
                className="rounded-xl border-2 border-dashed border-divider hover:border-primary/50 px-4 py-6 text-sm text-text-secondary disabled:opacity-50"
              >
                {uploading ? "Uploading..." : "Drop an image here or tap to choose (up to 5 MB)"}
              </button>
            )}
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Starts *" type="datetime-local" value={form.startTime} onChange={(e) => set("startTime", e.target.value)} />
            <TextField label="Ends *" type="datetime-local" value={form.endTime} onChange={(e) => set("endTime", e.target.value)} />
          </div>
          {alsoOn.length > 0 && form.startTime && form.endTime && (
            <div className="rounded-xl bg-surface-base px-3 py-2.5 text-xs text-text-secondary">
              <p className="font-medium text-text-primary">Also on then</p>
              <ul className="mt-1 space-y-0.5">
                {alsoOn.slice(0, 5).map((e) => (
                  <li key={e.id}>
                    {e.title} · {e.club.name} · {formatTime(e.start_time)}
                    {e.venue ? ` · ${e.venue}` : e.is_online ? " · online" : ""}
                  </li>
                ))}
                {alsoOn.length > 5 && <li>and {alsoOn.length - 5} more</li>}
              </ul>
            </div>
          )}
          <div className="flex gap-2">
            {(["room", "other", "online"] as Where[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => set("where", w)}
                className={`flex-1 rounded-xl border px-3 py-2 text-sm font-medium transition ${form.where === w ? "border-primary bg-primary/5 text-text-primary" : "border-divider text-text-secondary"}`}
              >
                {w === "room" ? "A room on campus" : w === "other" ? "Somewhere else" : "Online"}
              </button>
            ))}
          </div>
          {form.where === "room" && (
            <>
              <SelectField label="Room" value={form.venueRoomId} onChange={(e) => set("venueRoomId", e.target.value)}>
                <option value="">Pick a room</option>
                {venues.map((b) => (
                  <optgroup key={b.id} label={b.name}>
                    {b.rooms.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}{r.capacity ? ` (${r.capacity})` : ""}</option>
                    ))}
                  </optgroup>
                ))}
              </SelectField>
              {clashes && clashes.length > 0 && (
                <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
                  Taken then by {clashes.map((c) => `"${c.title}"${c.club_name ? ` (${c.club_name})` : ""}, ${formatTime(c.start_time)}`).join("; ")}.
                </div>
              )}
              {clashes && clashes.length === 0 && form.venueRoomId && (
                <p className="text-xs text-emerald-700">Free at that time.</p>
              )}
              <AddRoom
                buildings={venues}
                onAdded={(roomId) => {
                  void getVenues()
                    .then(setVenues)
                    .then(() => set("venueRoomId", roomId));
                }}
              />
            </>
          )}
          {form.where === "other" && (
            <TextField label="Place" value={form.venue} onChange={(e) => set("venue", e.target.value)} maxLength={500} placeholder="e.g. Football ground" />
          )}
          {form.where === "online" && (
            <>
              <TextField label="Meeting link" value={form.meetingLink} onChange={(e) => set("meetingLink", e.target.value)} placeholder="https://..." />
              <p className="text-xs text-text-secondary">Registrants see the link from 30 minutes before the start. You can add it later.</p>
            </>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Seats (0 = no limit)" type="number" min="0" value={form.capacity} onChange={(e) => set("capacity", e.target.value)} />
            <TextField label="Fee in ₹ (0 = free)" type="number" min="0" step="1" value={form.price} onChange={(e) => set("price", e.target.value)} />
          </div>
          {chosenRoom?.capacity && Number(form.capacity) > chosenRoom.capacity && (
            <p className="text-xs text-amber-700">{chosenRoom.name} holds {chosenRoom.capacity}.</p>
          )}
          <SelectField label="Who can see it" value={form.visibility} onChange={(e) => set("visibility", e.target.value as EventVisibility)}>
            <option value="public">Everyone</option>
            <option value="members">Club members only</option>
            <option value="link">Anyone with the link (not listed)</option>
          </SelectField>
          <div className="space-y-2">
            <p className="text-xs text-text-secondary">Who can come</p>
            <div className="grid grid-cols-3 gap-2">
              {AUDIENCES.map((a) => (
                <button
                  key={a.value}
                  type="button"
                  onClick={() => set("audience", a.value)}
                  className={`rounded-xl border px-3 py-2 text-left text-sm transition ${form.audience === a.value ? "border-primary bg-primary/5 text-text-primary" : "border-divider text-text-secondary"}`}
                >
                  <span className="block font-medium">{a.value === "college" ? `${collegeName ?? "My college"} only` : a.label}</span>
                  <span className="block text-xs text-text-secondary">{a.hint}</span>
                </button>
              ))}
            </div>
            {form.audience === "colleges" && (
              <CollegePicker
                value={form.audienceColleges}
                onChange={(colleges) => set("audienceColleges", colleges)}
                exclude={collegeId ? [collegeId] : []}
              />
            )}
            {form.audience !== "open" && (
              <p className="text-xs text-text-secondary">Clubs you co-host with bring their college along.</p>
            )}
          </div>
          <Switch boxed label="Approve each registration" hint="People apply, and you choose who gets a seat." on={form.requiresApproval} onChange={(v) => set("requiresApproval", v)} />
          <Switch boxed label="Team registration" hint="Teams register together, up to the size you set." on={form.allowTeams} onChange={(v) => set("allowTeams", v)} />
          {form.allowTeams && (
            <TextField label="Largest team" type="number" min="2" max="1000" value={form.maxTeamSize} onChange={(e) => set("maxTeamSize", e.target.value)} />
          )}

          <section className="space-y-2">
            <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Registration questions</p>
            <FormBuilder value={questions} onChange={setQuestions} />
          </section>

          <section className="space-y-2">
            <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Contacts for questions</p>
            {contacts.map((c, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                <input value={c.name} onChange={(e) => setContacts((cs) => cs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Name" maxLength={100} className="h-10 rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary" />
                <input value={c.phone ?? ""} onChange={(e) => setContacts((cs) => cs.map((x, j) => (j === i ? { ...x, phone: e.target.value || undefined } : x)))} placeholder="Phone" className="h-10 rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary" />
                <button type="button" onClick={() => setContacts((cs) => cs.filter((_, j) => j !== i))} className="px-2 text-xs text-text-secondary hover:text-red-600">Remove</button>
              </div>
            ))}
            {contacts.length < 5 && (
              <button type="button" onClick={() => setContacts((cs) => [...cs, { name: "" }])} className="text-sm font-semibold text-primary">+ Add contact</button>
            )}
          </section>
        </div>
      )}

      {step === 3 && (
        <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 space-y-2 text-sm">
          <p className="text-base font-semibold text-text-primary">{form.title || "Untitled event"}</p>
          <p className="text-text-secondary">
            {form.startTime && formatTime(new Date(form.startTime).toISOString())} – {form.endTime && formatTime(new Date(form.endTime).toISOString())}
          </p>
          <p className="text-text-secondary">
            {form.where === "online" ? "Online" : form.where === "room" ? (chosenRoom ? `${chosenRoom.name}, ${chosenRoom.building}` : "No room picked") : form.venue || "Place not set"}
          </p>
          <p className="text-text-secondary">
            {Number(form.capacity) > 0 ? `${form.capacity} seats` : "No seat limit"} · {Number(form.price) > 0 ? `₹${form.price}` : "Free"}
            {form.requiresApproval ? " · needs approval" : ""}
            {form.visibility === "members" ? " · members only" : form.visibility === "link" ? " · unlisted" : ""}
            {form.audience === "open"
              ? " · open to every college"
              : form.audience === "colleges"
                ? ` · also ${form.audienceColleges.map((c) => c.short_name).join(", ")}`
                : ""}
          </p>
          <p className="text-text-secondary">{cleanForm(questions).length} registration question(s)</p>
          {isEdit && event?.status === "published" && (
            <p className="text-xs text-amber-700 pt-2">This event is live. If you change its time or place, everyone registered is told.</p>
          )}
        </div>
      )}

      <div className="flex gap-3 pt-2">
        {step > 0 ? (
          <Button type="button" variant="outline" onClick={() => setStep((s) => s - 1)} className="flex-1">Back</Button>
        ) : (
          <Button type="button" variant="outline" onClick={() => router.back()} className="flex-1">Cancel</Button>
        )}
        {step < STEPS.length - 1 ? (
          <Button type="button" onClick={next} className="flex-1">Next</Button>
        ) : isEdit && event?.status === "published" ? (
          <Button type="button" loading={loading} onClick={() => void submit("published")} className="flex-1">Save changes</Button>
        ) : (
          <>
            <Button type="button" variant="outline" loading={loading} onClick={() => void submit("draft")} className="flex-1">Save draft</Button>
            <Button type="button" loading={loading} onClick={() => void submit("published")} className="flex-1">Publish</Button>
          </>
        )}
      </div>
    </div>
  );
}
