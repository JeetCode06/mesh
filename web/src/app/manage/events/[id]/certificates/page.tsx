"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { apiClient, extractErrorMessage } from "@/lib/api/client";
import { getEvent, getEventRegistrations } from "@/lib/api/events";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";
import type { ApiEnvelope, Event } from "@/lib/api/types";
import { getCertificateFonts, type CertificateFontInfo } from "@/lib/api/certificates";
import { certificateFont, certificateFontFamily, loadCertificateFont } from "@/lib/certificate-fonts";

/** Mirrors the backend's CertificateField; positions are in image pixels. */
interface CertField {
  variable: string;
  x: number;
  y: number;
  fontSize: number;
  color: string;
  align: "left" | "center" | "right";
  bold: boolean;
  width: number;
  /** A key from GET /certificate-fonts; Helvetica when missing. */
  font?: string;
}

const VARIABLES: Array<{ value: string; label: string }> = [
  { value: "student_name", label: "Name" },
  { value: "roll_number", label: "Roll number" },
  { value: "event_title", label: "Event" },
  { value: "event_date", label: "Date" },
  { value: "club_name", label: "Club" },
  { value: "college_name", label: "College" },
  { value: "certificate_id", label: "Certificate code" },
  { value: "year", label: "Year" },
];

const FONT = (f: CertField, size = f.fontSize) => certificateFont(f.font, f.bold, size);

export default function CertificateDesignerPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { id: eventId } = useParams<{ id: string }>();
  const { toast } = useToast();

  const [event, setEvent] = useState<Event | null>(null);
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [fields, setFields] = useState<CertField[]>([]);
  const [selected, setSelected] = useState(0);
  const [names, setNames] = useState<string[]>([]);
  const [eligible, setEligible] = useState(0);
  const [saving, setSaving] = useState(false);
  const [issuing, setIssuing] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ index: number; dx: number; dy: number } | null>(null);
  const [stageWidth, setStageWidth] = useState(0);
  const [fonts, setFonts] = useState<CertificateFontInfo[]>([]);
  // Bumped as fonts arrive, so text is measured again in the real font.
  const [fontsReady, setFontsReady] = useState(0);

  useEffect(() => {
    getCertificateFonts()
      .then((list) => {
        setFonts(list);
        // Regular weights for the picker; each shows its name in itself.
        void Promise.all(list.map((font) => loadCertificateFont(font))).then(() => setFontsReady((n) => n + 1));
      })
      .catch(() => {});
  }, []);

  // Bold weights as fields ask for them (not on every drag).
  const boldFonts = [...new Set(fields.filter((fd) => fd.bold).map((fd) => fd.font ?? "helvetica"))].sort().join(",");
  useEffect(() => {
    const wanted = boldFonts ? boldFonts.split(",").map((key) => fonts.find((ft) => ft.key === key)) : [];
    void Promise.all(wanted.map((ft) => (ft ? loadCertificateFont(ft, true) : undefined))).then(() => setFontsReady((n) => n + 1));
  }, [boldFonts, fonts]);

  // Text on the canvas is drawn at the size it will have in the PDF.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setStageWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, [imageSrc]);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getEvent(eventId).then(setEvent).catch(() => router.replace("/manage/events"));
    getEventRegistrations(eventId)
      .then(({ registrations }) => {
        setNames(registrations.map((r) => r.user?.name).filter((n): n is string => !!n));
        setEligible(registrations.filter((r) => r.status === "ATTENDED").length);
      })
      .catch(() => {});
    apiClient
      .get<ApiEnvelope<{ template_image_url: string; template_width: number; template_height: number; fields: CertField[] }>>(
        `/certificates/template/${eventId}`,
      )
      .then(({ data }) => {
        const t = data.data;
        setImageSrc(t.template_image_url);
        setSize({ w: t.template_width, h: t.template_height });
        setFields(
          t.fields.map((f) => ({
            ...f,
            color: f.color ?? "#000000",
            align: f.align ?? "left",
            bold: f.bold ?? false,
            width: f.width ?? Math.round(t.template_width * 0.6),
          })),
        );
      })
      .catch(() => {});
  }, [state.status, eventId, router]);

  /** Sample text for each variable; names use the longest real one. */
  const samples = useMemo(() => {
    const longest = names.reduce((a, b) => (b.length > a.length ? b : a), "Asha Krishnamurthy");
    return {
      student_name: longest,
      roll_number: "B220001CS",
      event_title: event?.title ?? "Event title",
      event_date: event ? new Date(event.start_time).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "1 January 2026",
      club_name: event?.club.name ?? "Club name",
      college_name: "College",
      certificate_id: "MESH-2026-1A2B3C4D5E",
      year: event ? String(new Date(event.start_time).getFullYear()) : "2026",
    } as Record<string, string>;
  }, [names, event]);

  /** Fields whose sample text is wider than their box. */
  const overflowing = useMemo(() => {
    if (typeof document === "undefined") return new Set<number>();
    const ctx = document.createElement("canvas").getContext("2d");
    const out = new Set<number>();
    fields.forEach((f, i) => {
      if (!ctx) return;
      ctx.font = FONT(f);
      if (ctx.measureText(samples[f.variable] ?? "").width > f.width) out.add(i);
    });
    return out;
    // fontsReady: measure again once the real fonts have loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fields, samples, fontsReady]);

  function update(i: number, patch: Partial<CertField>) {
    setFields((prev) => prev.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  }

  function chooseImage(file: File) {
    setImageFile(file);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setSize({ w: img.naturalWidth, h: img.naturalHeight });
      setImageSrc(url);
      if (fields.length === 0) {
        setFields([
          { variable: "student_name", x: Math.round(img.naturalWidth * 0.2), y: Math.round(img.naturalHeight * 0.45), fontSize: Math.round(img.naturalHeight / 18), color: "#000000", align: "center", bold: true, width: Math.round(img.naturalWidth * 0.6) },
        ]);
      }
    };
    img.src = url;
  }

  /** Converts a pointer position to image pixels. */
  function toImage(clientX: number, clientY: number) {
    const rect = stageRef.current!.getBoundingClientRect();
    return { x: ((clientX - rect.left) / rect.width) * size.w, y: ((clientY - rect.top) / rect.height) * size.h };
  }

  function startDrag(e: React.PointerEvent, i: number) {
    e.preventDefault();
    setSelected(i);
    const p = toImage(e.clientX, e.clientY);
    drag.current = { index: i, dx: p.x - fields[i].x, dy: p.y - fields[i].y };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }

  function moveDrag(e: React.PointerEvent) {
    if (!drag.current) return;
    const p = toImage(e.clientX, e.clientY);
    const { index, dx, dy } = drag.current;
    update(index, {
      x: Math.max(0, Math.min(size.w - 1, Math.round(p.x - dx))),
      y: Math.max(0, Math.min(size.h - 1, Math.round(p.y - dy))),
    });
  }

  async function save(): Promise<boolean> {
    if (!imageSrc) { toast("Upload the certificate artwork first.", "error"); return false; }
    setSaving(true);
    try {
      const form = new FormData();
      if (imageFile) form.append("template", imageFile);
      form.append("fields", JSON.stringify(fields));
      await apiClient.post(`/certificates/template/${eventId}`, form, { headers: { "Content-Type": "multipart/form-data" } });
      setImageFile(null);
      toast("Design saved.", "success");
      return true;
    } catch (err) {
      toast(extractErrorMessage(err), "error");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function previewPdf() {
    if (!(await save())) return;
    try {
      const res = await apiClient.get<Blob>(`/certificates/preview/${eventId}`, { responseType: "blob" });
      window.open(URL.createObjectURL(res.data), "_blank", "noopener");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function issue() {
    if (overflowing.size > 0 && !confirm("Some text will not fit its box. Issue anyway?")) return;
    if (!(await save())) return;
    try {
      const res = await apiClient.post<ApiEnvelope<{ jobId: string }>>("/certificates/generate", { eventId });
      setIssuing("Queued");
      const jobId = res.data.data.jobId;
      const poll = async () => {
        const s = await apiClient.get<ApiEnvelope<{ status: string }>>(`/certificates/job/${jobId}`);
        const st = s.data.data.status;
        setIssuing(st);
        if (st !== "completed" && st !== "failed") setTimeout(() => void poll(), 2000);
        else toast(st === "completed" ? "Certificates issued and emailed." : "Issuing failed; try again.", st === "completed" ? "success" : "error");
      };
      void poll();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  const f = fields[selected];
  const scale = stageWidth / (size.w || 1);
  const input = "h-9 rounded-lg border border-divider bg-surface-card px-2 text-sm outline-none focus:border-primary";

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-6">
        <div className="mx-auto max-w-5xl">
          <Link href={`/manage/events/${eventId}`} className="text-xs text-white/50 hover:text-white/80">&larr; Organiser console</Link>
          <h1 className="mt-3 text-[22px] font-bold text-white">Certificates</h1>
          <p className="mt-1 text-sm text-white/50">{event?.title}</p>
        </div>
      </div>

      <div className="mx-auto max-w-5xl px-5 py-6 flex flex-col lg:flex-row gap-5">
        <div className="flex-1 min-w-0 space-y-3">
          {imageSrc ? (
            <div
              ref={stageRef}
              onPointerMove={moveDrag}
              onPointerUp={() => (drag.current = null)}
              className="relative select-none rounded-xl overflow-hidden border border-divider touch-none"
            >
              <img src={imageSrc} alt="Certificate artwork" className="w-full" draggable={false} onLoad={() => setSelected((s) => s)} />
              {fields.map((fd, i) => (
                <div
                  key={i}
                  onPointerDown={(e) => startDrag(e, i)}
                  className={`absolute cursor-move whitespace-nowrap overflow-visible ${i === selected ? "outline outline-2 outline-primary" : "outline outline-1 outline-dashed outline-navy/30"} ${overflowing.has(i) ? "outline-red-500" : ""}`}
                  style={{
                    left: `${(fd.x / size.w) * 100}%`,
                    top: `${(fd.y / size.h) * 100}%`,
                    width: `${(fd.width / size.w) * 100}%`,
                    textAlign: fd.align,
                    font: FONT(fd, fd.fontSize * scale),
                    color: fd.color,
                    lineHeight: 1.15,
                  }}
                >
                  {samples[fd.variable]}
                </div>
              ))}
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center border-2 border-dashed border-divider rounded-2xl h-64 cursor-pointer hover:border-primary transition text-sm text-text-secondary">
              Upload the certificate artwork (PNG, JPEG or WebP)
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && chooseImage(e.target.files[0])} />
            </label>
          )}
          {imageSrc && (
            <label className="inline-block text-xs font-semibold text-primary cursor-pointer">
              Replace artwork
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && chooseImage(e.target.files[0])} />
            </label>
          )}
          <p className="text-xs text-text-secondary">Drag the boxes to position text. Names shown are the longest among registrants.</p>
        </div>

        <aside className="w-full lg:w-72 space-y-4">
          <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {fields.map((fd, i) => (
                <button key={i} type="button" onClick={() => setSelected(i)} className={`rounded-full px-2.5 py-1 text-xs font-medium ${i === selected ? "bg-primary text-white" : "bg-navy/5 text-text-secondary"} ${overflowing.has(i) ? "ring-2 ring-red-400" : ""}`}>
                  {VARIABLES.find((v) => v.value === fd.variable)?.label ?? fd.variable}
                </button>
              ))}
              <button
                type="button"
                disabled={!imageSrc}
                onClick={() => { setFields((prev) => [...prev, { variable: "event_title", x: Math.round(size.w * 0.2), y: Math.round(size.h * 0.6), fontSize: Math.round(size.h / 30) || 24, color: "#000000", align: "center", bold: false, width: Math.round(size.w * 0.6) }]); setSelected(fields.length); }}
                className="rounded-full px-2.5 py-1 text-xs font-semibold text-primary disabled:opacity-40"
              >
                + Add
              </button>
            </div>

            {f && (
              <div className="space-y-2.5 text-sm">
                <select value={f.variable} onChange={(e) => update(selected, { variable: e.target.value })} className={`${input} w-full`}>
                  {VARIABLES.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-text-secondary">Size
                    <input type="number" min={6} max={200} value={f.fontSize} onChange={(e) => update(selected, { fontSize: Number(e.target.value) || 12 })} className={`${input} w-full`} />
                  </label>
                  <label className="text-xs text-text-secondary">Box width
                    <input type="number" min={20} max={size.w} value={f.width} onChange={(e) => update(selected, { width: Number(e.target.value) || 100 })} className={`${input} w-full`} />
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <input type="color" value={f.color} onChange={(e) => update(selected, { color: e.target.value })} className="h-9 w-12 rounded-lg border border-divider" />
                  {(["left", "center", "right"] as const).map((a) => (
                    <button key={a} type="button" onClick={() => update(selected, { align: a })} className={`h-9 flex-1 rounded-lg border text-xs capitalize ${f.align === a ? "border-primary text-primary" : "border-divider text-text-secondary"}`}>{a}</button>
                  ))}
                </div>
                {fonts.length > 0 && (
                  <div>
                    <p className="text-xs text-text-secondary">Font</p>
                    <div className="mt-1 grid max-h-56 grid-cols-1 gap-1 overflow-y-auto pr-1">
                      {fonts.map((ft) => {
                        const active = (f.font ?? "helvetica") === ft.key;
                        return (
                          <button
                            key={ft.key}
                            type="button"
                            title={ft.description}
                            onClick={() => update(selected, { font: ft.key, bold: ft.bold ? f.bold : false })}
                            className={`flex items-baseline justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left ${active ? "border-primary bg-primary/5" : "border-divider hover:border-primary/40"}`}
                          >
                            <span className="truncate text-[15px] text-text-primary" style={{ fontFamily: certificateFontFamily(ft.key) }}>
                              {ft.label}
                            </span>
                            <span className="shrink-0 text-[10px] text-text-secondary">{ft.description}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                <label className="flex items-center gap-2 text-xs text-text-secondary">
                  <input
                    type="checkbox"
                    checked={f.bold}
                    disabled={fonts.find((ft) => ft.key === (f.font ?? "helvetica"))?.bold === false}
                    onChange={(e) => update(selected, { bold: e.target.checked })}
                  />{" "}
                  Bold
                  {fonts.find((ft) => ft.key === (f.font ?? "helvetica"))?.bold === false && <span>(this font has no bold)</span>}
                </label>
                {overflowing.has(selected) && (
                  <p className="text-xs text-red-600">The longest text does not fit; widen the box or lower the size.</p>
                )}
                <button type="button" onClick={() => { setFields((prev) => prev.filter((_, i) => i !== selected)); setSelected(0); }} className="text-xs text-red-500">Remove field</button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Button onClick={() => void save()} loading={saving} variant="outline" className="w-full">Save design</Button>
            <Button onClick={() => void previewPdf()} variant="outline" className="w-full">Preview PDF</Button>
            <Button onClick={() => void issue()} disabled={eligible === 0} className="w-full">
              Issue to {eligible} checked-in {eligible === 1 ? "person" : "people"}
            </Button>
            {issuing && <p className="text-xs text-text-secondary text-center capitalize">Status: {issuing}</p>}
            <p className="text-xs text-text-secondary">
              Each certificate carries a code anyone can check at <Link href="/verify" className="text-primary">/verify</Link>.
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}
