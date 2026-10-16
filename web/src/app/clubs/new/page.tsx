"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { createClub } from "@/lib/api/clubs";
import { extractErrorMessage } from "@/lib/api/client";
import { TextField } from "@/components/text-field";
import { Button } from "@/components/button";
import { useToast } from "@/components/toast";
import { useAccess } from "@/lib/auth/access-context";

export default function NewClubPage() {
  const { state } = useAuth();
  const router = useRouter();
  const access = useAccess();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  if (state.status !== "authenticated") return null;

  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    try {
      const club = await createClub({
        name: name.trim(),
        description: description.trim() || undefined,
      });
      toast("Club created. You are its lead.", "success");
      access.refresh();
      router.replace(`/clubs/${club.id}`);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
      setSaving(false);
    }
  }

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-5">
        <div className="mx-auto max-w-2xl">
          <Link href="/clubs" className="text-xs font-medium text-white/50 hover:text-white/80 transition">
            &larr; Clubs
          </Link>
          <h1 className="mt-4 text-[26px] font-bold text-white leading-tight tracking-tight">Start a club</h1>
          <p className="mt-1 text-sm text-white/50">
            You become its lead and can invite members, run events and hand over the role later.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 space-y-4">
            <TextField
              id="club-name"
              label="Club name *"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={200}
              required
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="club-description" className="text-xs font-normal text-text-secondary">
                What is the club about?
              </label>
              <textarea
                id="club-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={2000}
                rows={4}
                className="rounded-xl bg-surface-card px-4 py-3 text-sm text-text-primary outline-none border border-divider transition focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>
          <Button type="submit" loading={saving} disabled={name.trim().length < 2} className="w-full">
            Create club
          </Button>
        </form>
      </div>
    </main>
  );
}
