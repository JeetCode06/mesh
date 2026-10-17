"use client";

import { useState, type SubmitEvent } from "react";
import { useRouter } from "next/navigation";
import { apiClient, extractErrorMessage } from "@/lib/api/client";
import { createFest, updateFest, type Fest, type FestInput } from "@/lib/api/fests";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";
import type { ApiEnvelope } from "@/lib/api/types";

/** Starting or editing a fest: its name, dates, words and banner. */
export function FestForm({ fest, clubId }: { fest?: Fest; clubId?: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [form, setForm] = useState<FestInput>({
    name: fest?.name ?? "",
    tagline: fest?.tagline ?? "",
    description: fest?.description ?? "",
    startsOn: fest?.starts_on ?? "",
    endsOn: fest?.ends_on ?? "",
    bannerUrl: fest?.banner_url ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const set = <K extends keyof FestInput>(key: K, value: FestInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function uploadBanner(file: File) {
    if (!file.type.startsWith("image/")) return toast("Only image files are allowed.", "error");
    if (file.size > 5 * 1024 * 1024) return toast("Images can be up to 5 MB.", "error");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiClient.post<ApiEnvelope<{ url: string }>>("/upload/image", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      set("bannerUrl", res.data.data.url);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setUploading(false);
    }
  }

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (form.endsOn < form.startsOn) return toast("The fest must end on or after its first day.", "error");
    setSaving(true);
    try {
      const input: FestInput = {
        ...form,
        tagline: form.tagline?.trim() || undefined,
        description: form.description?.trim() || undefined,
        bannerUrl: form.bannerUrl || undefined,
      };
      const saved = fest ? await updateFest(fest.id, input) : await createFest(clubId!, input);
      toast(fest ? "Fest saved." : "Fest created as a draft. Publish it when it's ready.", "success");
      router.push(`/fests/${saved.id}`);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <TextField label="Name *" required minLength={3} maxLength={120} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Tathva 2026" />
      <TextField label="Tagline" maxLength={200} value={form.tagline} onChange={(e) => set("tagline", e.target.value)} placeholder="e.g. South India's biggest techfest" />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="First day *" type="date" required value={form.startsOn} onChange={(e) => set("startsOn", e.target.value)} />
        <TextField label="Last day *" type="date" required value={form.endsOn} onChange={(e) => set("endsOn", e.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="fest-description" className="text-xs text-text-secondary">About the fest</label>
        <textarea
          id="fest-description"
          rows={5}
          maxLength={5000}
          value={form.description}
          onChange={(e) => set("description", e.target.value)}
          className="rounded-xl border border-divider bg-surface-card px-4 py-3 text-sm text-text-primary outline-none focus:border-primary"
        />
      </div>
      <div className="space-y-2">
        <p className="text-xs text-text-secondary">Banner</p>
        {form.bannerUrl && <img src={form.bannerUrl} alt="" className="h-36 w-full rounded-xl object-cover" />}
        <label className="inline-block cursor-pointer text-xs font-semibold text-primary">
          {uploading ? "Uploading…" : form.bannerUrl ? "Replace banner" : "Upload a banner"}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && void uploadBanner(e.target.files[0])} />
        </label>
      </div>
      <Button type="submit" loading={saving} className="w-full">
        {fest ? "Save" : "Create fest"}
      </Button>
    </form>
  );
}
