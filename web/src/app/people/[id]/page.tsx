"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { departmentLabel, programmeLabel, useMeta } from "@/lib/meta/meta-context";
import { acceptConnection, connect, getPerson, removeConnection } from "@/lib/api/people";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Avatar } from "@/components/avatar";
import type { ConnectionState, PersonProfile } from "@/lib/api/types";
import { PersonAchievementsCard } from "@/components/person-achievements-card";

const ROLE_LABELS: Record<string, string> = {
  lead: "Lead",
  core: "Core team",
  volunteer: "Volunteer",
  member: "Member",
};

export default function PersonPage() {
  const { state } = useAuth();
  const meta = useMeta();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const [person, setPerson] = useState<PersonProfile | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getPerson(id).then(setPerson).catch(() => router.replace("/people"));
  }, [state.status, id, router]);

  async function act(action: (userId: string) => Promise<ConnectionState>) {
    if (!person) return;
    setBusy(true);
    try {
      await action(person.id);
      // Reload: becoming connected reveals contact details.
      setPerson(await getPerson(person.id));
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  if (!person) {
    return (
      <main className="flex-1 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </main>
    );
  }

  const button = "h-9 px-4 rounded-full text-sm font-semibold transition disabled:opacity-50";
  const study = [
    person.programme ? programmeLabel(meta, person.programme) : null,
    person.department ? departmentLabel(meta, person.department) : null,
    person.batch_year ? `Batch ${person.batch_year}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-8">
        <div className="mx-auto max-w-2xl flex flex-col items-center text-center">
          <Avatar name={person.name} src={person.avatar_url} size={80} />
          <h1 className="mt-4 text-[22px] font-bold text-white">{person.name}</h1>
          {study && <p className="mt-1 text-sm text-white/50">{study}</p>}
          <div className="mt-4 flex gap-2">
            {person.connection === "none" && (
              <button type="button" disabled={busy} onClick={() => void act(connect)} className={`${button} bg-primary text-white`}>
                Connect
              </button>
            )}
            {person.connection === "requested" && (
              <button type="button" disabled={busy} onClick={() => void act(removeConnection)} className={`${button} bg-white/10 text-white`}>
                Requested · Cancel
              </button>
            )}
            {person.connection === "incoming" && (
              <>
                <button type="button" disabled={busy} onClick={() => void act(acceptConnection)} className={`${button} bg-primary text-white`}>
                  Accept request
                </button>
                <button type="button" disabled={busy} onClick={() => void act(removeConnection)} className={`${button} bg-white/10 text-white`}>
                  Decline
                </button>
              </>
            )}
            {person.connection === "connected" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (confirm(`Remove ${person.name} from your connections?`)) void act(removeConnection);
                }}
                className={`${button} bg-white/10 text-white`}
              >
                Connected
              </button>
            )}
            {person.connection === "self" && (
              <Link href="/profile" className={`${button} bg-white/10 text-white inline-flex items-center`}>
                Edit your profile
              </Link>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6 space-y-4">
        <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4">
          <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">Contact</p>
          {person.contact ? (
            <div className="space-y-1 text-sm">
              <a href={`mailto:${person.contact.email}`} className="block text-primary">
                {person.contact.email}
              </a>
              {person.contact.phone ? (
                <a href={`tel:${person.contact.phone}`} className="block text-primary">
                  {person.contact.phone}
                </a>
              ) : (
                <p className="text-text-secondary">Phone not shared</p>
              )}
            </div>
          ) : (
            <p className="text-sm text-text-secondary">Contact details are shared once you are connected.</p>
          )}
        </div>

        <PersonAchievementsCard userId={person.id} />

        {person.clubs.length > 0 && (
          <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] divide-y divide-divider overflow-hidden">
            <p className="px-4 pt-4 pb-3 text-xs font-semibold text-text-secondary uppercase tracking-wider">Clubs</p>
            {person.clubs.map((c) => (
              <Link key={c.id} href={`/clubs/${c.id}`} className="flex items-center justify-between px-4 py-3 hover:bg-surface-base">
                <span className="text-sm font-medium text-text-primary">{c.name}</span>
                <span className="text-xs text-text-secondary">
                  {c.position ? `${c.position} · ` : ""}
                  {ROLE_LABELS[c.role] ?? c.role}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
