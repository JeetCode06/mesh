"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { getClub, getMyMembership, updateClub, updateClubSettings } from "@/lib/api/clubs";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { TextField } from "@/components/text-field";
import { Button } from "@/components/button";
import type { ClubModule, ClubSettings } from "@/lib/api/types";

const MODULES: Array<{ key: ClubModule; label: string; hint: string; fallback: boolean }> = [
  { key: "recruitment", label: "Recruitment", hint: "Application forms and a review board", fallback: true },
  { key: "volunteers", label: "Volunteers", hint: "Volunteer stations at events", fallback: true },
  { key: "certificates", label: "Certificates", hint: "Issue certificates to attendees", fallback: true },
  { key: "polls", label: "Live polls", hint: "Polls during events", fallback: true },
  { key: "paperwork", label: "Paperwork", hint: "Track approvals and signatures for events", fallback: true },
  { key: "funds", label: "Funds", hint: "UPI collection and a club ledger", fallback: false },
  { key: "photos", label: "Photo gallery", hint: "Event photos from volunteers", fallback: false },
];

type Link_ = { label: string; url: string };

export default function ClubSettingsPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { id: clubId } = useParams<{ id: string }>();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [settings, setSettings] = useState<ClubSettings>({});
  const [links, setLinks] = useState<Link_[]>([]);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    Promise.all([getClub(clubId), getMyMembership(clubId)])
      .then(([club, membership]) => {
        if (membership?.role !== "lead") {
          router.replace(`/clubs/${clubId}`);
          return;
        }
        setName(club.name);
        setDescription(club.description ?? "");
        setSettings(club.settings ?? {});
        setLinks(club.settings?.links ?? []);
      })
      .catch(() => router.replace("/clubs"))
      .finally(() => setLoading(false));
  }, [state.status, clubId, router]);

  function set<K extends keyof ClubSettings>(key: K, value: ClubSettings[K]) {
    setSettings((s) => ({ ...s, [key]: value }));
  }

  function toggleModule(key: ClubModule, on: boolean) {
    setSettings((s) => ({ ...s, modules: { ...s.modules, [key]: on } }));
  }

  async function handleSave(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    try {
      await updateClub(clubId, { name: name.trim(), description: description.trim() });
      await updateClubSettings(clubId, {
        modules: settings.modules,
        tagline: settings.tagline?.trim() || undefined,
        color: settings.color || undefined,
        banner_url: settings.banner_url?.trim() || undefined,
        upi_id: settings.upi_id?.trim() || undefined,
        links: links.filter((l) => l.label.trim() && l.url.trim()),
      });
      toast("Club settings saved.", "success");
      router.push(`/clubs/${clubId}`);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
      setSaving(false);
    }
  }

  if (loading || state.status !== "authenticated") {
    return (
      <main className="flex-1 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </main>
    );
  }

  const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 space-y-4";
  const heading = "text-xs font-semibold text-text-secondary uppercase tracking-wider";

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-5">
        <div className="mx-auto max-w-2xl">
          <Link href={`/clubs/${clubId}`} className="text-xs font-medium text-white/50 hover:text-white/80 transition">
            &larr; Back to club
          </Link>
          <h1 className="mt-4 text-[26px] font-bold text-white leading-tight tracking-tight">Club settings</h1>
        </div>
      </div>

      <form onSubmit={handleSave} className="mx-auto max-w-2xl px-5 py-6 space-y-4">
        <div className={card}>
          <p className={heading}>Profile</p>
          <TextField id="name" label="Club name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} required />
          <TextField
            id="tagline"
            label="Tagline"
            value={settings.tagline ?? ""}
            onChange={(e) => set("tagline", e.target.value)}
            maxLength={120}
            placeholder="One line about the club"
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="description" className="text-xs text-text-secondary">About</label>
            <textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              maxLength={2000}
              className="rounded-xl bg-surface-card px-4 py-3 text-sm text-text-primary outline-none border border-divider focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
          </div>
          <div className="flex items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="color" className="text-xs text-text-secondary">Accent colour</label>
              <input
                id="color"
                type="color"
                value={settings.color ?? "#FFA600"}
                onChange={(e) => set("color", e.target.value)}
                className="h-[52px] w-16 rounded-xl border border-divider bg-surface-card p-1"
              />
            </div>
            <div className="flex-1">
              <TextField
                id="banner"
                label="Banner image (https link)"
                value={settings.banner_url ?? ""}
                onChange={(e) => set("banner_url", e.target.value)}
                placeholder="https://..."
              />
            </div>
          </div>
        </div>

        <div className={card}>
          <p className={heading}>Links</p>
          {links.map((link, i) => (
            <div key={i} className="flex gap-2">
              <input
                value={link.label}
                onChange={(e) => setLinks((ls) => ls.map((l, j) => (j === i ? { ...l, label: e.target.value } : l)))}
                placeholder="Instagram"
                maxLength={30}
                className="h-10 w-32 rounded-xl border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary"
              />
              <input
                value={link.url}
                onChange={(e) => setLinks((ls) => ls.map((l, j) => (j === i ? { ...l, url: e.target.value } : l)))}
                placeholder="https://..."
                className="h-10 flex-1 rounded-xl border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary"
              />
              <button type="button" onClick={() => setLinks((ls) => ls.filter((_, j) => j !== i))} className="px-2 text-sm text-text-secondary hover:text-red-600">
                Remove
              </button>
            </div>
          ))}
          {links.length < 5 && (
            <button type="button" onClick={() => setLinks((ls) => [...ls, { label: "", url: "" }])} className="text-sm font-semibold text-primary">
              + Add link
            </button>
          )}
        </div>

        <div className={card}>
          <p className={heading}>Features</p>
          {MODULES.map((m) => {
            const on = settings.modules?.[m.key] ?? m.fallback;
            return (
              <label key={m.key} className="flex items-center justify-between gap-4 cursor-pointer">
                <span>
                  <span className="block text-sm font-medium text-text-primary">{m.label}</span>
                  <span className="block text-xs text-text-secondary">{m.hint}</span>
                </span>
                <input type="checkbox" checked={on} onChange={(e) => toggleModule(m.key, e.target.checked)} className="h-5 w-5 accent-[var(--color-primary)]" />
              </label>
            );
          })}
        </div>

        <div className={card}>
          <p className={heading}>Payments</p>
          <TextField
            id="upi"
            label="UPI ID for event fees"
            value={settings.upi_id ?? ""}
            onChange={(e) => set("upi_id", e.target.value)}
            placeholder="clubtreasurer@okaxis"
          />
          <p className="text-xs text-text-secondary">
            Used when Funds is on. Students pay this address directly and enter their transaction reference; a lead or the treasurer confirms payments under Club funds.
          </p>
        </div>

        <div className={card}>
          <p className={heading}>Developers</p>
          <p className="text-xs text-text-secondary">
            API keys and webhooks for your club&apos;s own website, bot or dashboard.
          </p>
          <Link href={`/manage/clubs/${clubId}/developers`} className="text-sm font-medium text-primary">
            Open developer settings &rarr;
          </Link>
        </div>

        <Button type="submit" loading={saving} className="w-full">Save</Button>
      </form>
    </main>
  );
}
