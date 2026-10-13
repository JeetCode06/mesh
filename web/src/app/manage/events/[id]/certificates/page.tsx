"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { apiClient } from "@/lib/api/client";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";
import { SelectField } from "@/components/select-field";
import type { ApiEnvelope } from "@/lib/api/types";

interface CertField {
  variable: string;
  x: number;
  y: number;
  fontSize: number;
  color: string;
  align: "left" | "center" | "right";
  bold: boolean;
}

const VARIABLES = [
  { value: "student_name", label: "Student Name" },
  { value: "roll_number", label: "Roll Number" },
  { value: "event_title", label: "Event Title" },
  { value: "event_date", label: "Event Date" },
  { value: "club_name", label: "Club Name" },
  { value: "custom_text", label: "Custom Text" },
];

const ALIGN_OPTIONS = [
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
];

function makeDefaultField(): CertField {
  return { variable: "student_name", x: 100, y: 100, fontSize: 32, color: "#000000", align: "center", bold: false };
}

export default function CertificatesPage() {
  const { state } = useAuth();
  const router = useRouter();
  const params = useParams();
  const eventId = params.id as string;
  const { toast } = useToast();

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [fields, setFields] = useState<CertField[]>([makeDefaultField()]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [imageSize, setImageSize] = useState({ w: 1, h: 1 });
  const imgRef = useRef<HTMLImageElement>(null);
  const [eventTitle, setEventTitle] = useState("");

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    // load event title
    apiClient.get<ApiEnvelope<{ title: string }>>(`/events/${eventId}`)
      .then((r) => setEventTitle(r.data.data.title))
      .catch(() => null);
    // load existing template
    apiClient.get<ApiEnvelope<{ template_url: string; fields: CertField[] }>>(`/certificates/template/${eventId}`)
      .then((r) => {
        const d = r.data.data;
        if (d?.template_url) setImageUrl(d.template_url);
        if (d?.fields?.length) setFields(d.fields);
      })
      .catch(() => null);
  }, [state.status, eventId]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    const url = URL.createObjectURL(file);
    setImagePreview(url);
  }

  function handleImageClick(e: React.MouseEvent<HTMLImageElement>) {
    const rect = imgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.round(((e.clientX - rect.left) / rect.width) * imageSize.w);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * imageSize.h);
    setFields((prev) => {
      const updated = [...prev];
      updated[selectedIdx] = { ...updated[selectedIdx], x, y };
      return updated;
    });
  }

  function handleImgLoad() {
    const img = imgRef.current;
    if (img) setImageSize({ w: img.naturalWidth, h: img.naturalHeight });
  }

  function updateField(idx: number, patch: Partial<CertField>) {
    setFields((prev) => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], ...patch };
      return updated;
    });
  }

  function addField() {
    setFields((prev) => [...prev, makeDefaultField()]);
    setSelectedIdx(fields.length);
  }

  function removeField(idx: number) {
    setFields((prev) => prev.filter((_, i) => i !== idx));
    setSelectedIdx(Math.max(0, idx - 1));
  }

  const handleSave = useCallback(async () => {
    if (!imageFile && !imageUrl) {
      toast("Upload a template image first.", "error");
      return;
    }
    setSaving(true);
    try {
      const form = new FormData();
      if (imageFile) form.append("template", imageFile);
      form.append("fields", JSON.stringify(fields));
      await apiClient.post(`/certificates/template/${eventId}`, form, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      toast("Certificate template saved.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }, [imageFile, imageUrl, fields, eventId, toast]);

  if (state.status !== "authenticated") return null;

  const displayImage = imagePreview ?? imageUrl;
  const selected = fields[selectedIdx];

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-8">
        <div className="mx-auto max-w-4xl">
          <button onClick={() => router.back()} className="text-xs text-white/50 hover:text-white/80 mb-3">
            &larr; Back
          </button>
          <h1 className="text-[22px] font-bold text-white">Certificate Template</h1>
          <p className="mt-1 text-sm text-white/50">{eventTitle || eventId}</p>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-5 py-6">
        <div className="flex flex-col lg:flex-row gap-5">
          {/* Canvas */}
          <div className="flex-1 min-w-0">
            {!displayImage ? (
              <label className="flex flex-col items-center justify-center border-2 border-dashed border-divider rounded-2xl h-64 cursor-pointer hover:border-primary transition">
                <p className="text-sm font-medium text-text-secondary">Click to upload template image</p>
                <p className="text-xs text-text-secondary mt-1">PNG, JPEG, or WebP</p>
                <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
              </label>
            ) : (
              <div className="relative rounded-2xl overflow-hidden border border-divider">
                <img
                  ref={imgRef}
                  src={displayImage}
                  alt="Certificate template"
                  className="w-full cursor-crosshair"
                  onClick={handleImageClick}
                  onLoad={handleImgLoad}
                />
                {/* Field pins */}
                {fields.map((f, i) => {
                  const rect = imgRef.current?.getBoundingClientRect();
                  if (!rect || imageSize.w === 1) return null;
                  const left = (f.x / imageSize.w) * 100;
                  const top = (f.y / imageSize.h) * 100;
                  return (
                    <button
                      key={i}
                      onClick={(e) => { e.stopPropagation(); setSelectedIdx(i); }}
                      className={`absolute w-5 h-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 text-[9px] font-bold flex items-center justify-center transition ${
                        i === selectedIdx
                          ? "bg-primary border-white text-white shadow-lg scale-125"
                          : "bg-white border-primary text-primary shadow"
                      }`}
                      style={{ left: `${left}%`, top: `${top}%` }}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
            )}
            {displayImage && (
              <label className="mt-2 inline-block text-xs text-primary font-medium cursor-pointer hover:opacity-70">
                Replace image
                <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
              </label>
            )}
            <p className="text-xs text-text-secondary mt-2">Click on the image to move the selected field pin.</p>
          </div>

          {/* Field editor */}
          <div className="lg:w-72 shrink-0 space-y-3">
            {/* Field selector */}
            <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Text Fields</p>
                <button onClick={addField} className="text-xs font-semibold text-primary hover:opacity-70">
                  + Add
                </button>
              </div>
              <div className="space-y-1.5">
                {fields.map((f, i) => (
                  <div
                    key={i}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl cursor-pointer transition ${
                      i === selectedIdx ? "bg-primary/10 border border-primary/30" : "hover:bg-gray-50"
                    }`}
                    onClick={() => setSelectedIdx(i)}
                  >
                    <span className={`w-5 h-5 rounded-full text-[9px] font-bold flex items-center justify-center ${
                      i === selectedIdx ? "bg-primary text-white" : "bg-gray-200 text-gray-600"
                    }`}>{i + 1}</span>
                    <span className="text-xs font-medium text-text-primary flex-1 truncate">
                      {VARIABLES.find((v) => v.value === f.variable)?.label ?? f.variable}
                    </span>
                    {fields.length > 1 && (
                      <button
                        onClick={(e) => { e.stopPropagation(); removeField(i); }}
                        className="text-red-400 hover:text-red-600 text-xs"
                      >
                        x
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Selected field config */}
            {selected && (
              <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 space-y-3">
                <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Field {selectedIdx + 1}</p>
                <SelectField
                  label="Variable"
                  value={selected.variable}
                  onChange={(e) => updateField(selectedIdx, { variable: e.target.value })}
                >
                  {VARIABLES.map((v) => (
                    <option key={v.value} value={v.value}>{v.label}</option>
                  ))}
                </SelectField>
                <div className="grid grid-cols-2 gap-2">
                  <TextField
                    label="X (px)"
                    type="number"
                    value={String(selected.x)}
                    onChange={(e) => updateField(selectedIdx, { x: Number(e.target.value) })}
                  />
                  <TextField
                    label="Y (px)"
                    type="number"
                    value={String(selected.y)}
                    onChange={(e) => updateField(selectedIdx, { y: Number(e.target.value) })}
                  />
                </div>
                <TextField
                  label="Font size"
                  type="number"
                  value={String(selected.fontSize)}
                  onChange={(e) => updateField(selectedIdx, { fontSize: Number(e.target.value) })}
                />
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <label className="text-xs font-medium text-text-secondary mb-1 block">Color</label>
                    <input
                      type="color"
                      value={selected.color}
                      onChange={(e) => updateField(selectedIdx, { color: e.target.value })}
                      className="h-9 w-full rounded-lg border border-divider cursor-pointer"
                    />
                  </div>
                  <div className="flex-1">
                    <SelectField
                      label="Align"
                      value={selected.align}
                      onChange={(e) => updateField(selectedIdx, { align: e.target.value as CertField["align"] })}
                    >
                      {ALIGN_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </SelectField>
                  </div>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selected.bold}
                    onChange={(e) => updateField(selectedIdx, { bold: e.target.checked })}
                    className="rounded"
                  />
                  <span className="text-sm text-text-primary">Bold</span>
                </label>
              </div>
            )}

            <Button onClick={handleSave} loading={saving} className="w-full">
              Save template
            </Button>
          </div>
        </div>
      </div>
    </main>
  );
}
