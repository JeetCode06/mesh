"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { departmentLabel, useMeta } from "@/lib/meta/meta-context";
import {
  acceptConnection,
  getConnectionRequests,
  getConnections,
  removeConnection,
  searchPeople,
} from "@/lib/api/people";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { PersonRow } from "@/components/person-row";
import type { PersonSummary } from "@/lib/api/types";

export default function PeoplePage() {
  const { state } = useAuth();
  const meta = useMeta();
  const router = useRouter();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PersonSummary[]>([]);
  const [requests, setRequests] = useState<PersonSummary[]>([]);
  const [connections, setConnections] = useState<PersonSummary[]>([]);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getConnectionRequests().then(setRequests).catch(() => {});
    getConnections().then(setConnections).catch(() => {});
  }, [state.status]);

  // Search a moment after the user stops typing.
  useEffect(() => {
    if (query.trim().length < 2) return;
    const timer = setTimeout(() => {
      searchPeople(query).then(setResults).catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  async function respond(person: PersonSummary, accept: boolean) {
    try {
      if (accept) {
        await acceptConnection(person.id);
        setConnections((prev) => [person, ...prev]);
      } else {
        await removeConnection(person.id);
      }
      setRequests((prev) => prev.filter((p) => p.id !== person.id));
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  const dept = (p: PersonSummary) => (p.department ? departmentLabel(meta, p.department) : undefined);
  const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] divide-y divide-divider overflow-hidden";
  const heading = "text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3";
  const searching = query.trim().length >= 2;

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-5">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-[26px] font-bold text-white leading-tight tracking-tight">People</h1>
          <p className="mt-1 text-sm text-white/50">Connect to share your email, and your phone if you allow it</p>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or roll number"
            className="mt-4 h-11 w-full rounded-xl bg-white/10 px-4 text-sm text-white outline-none placeholder:text-white/40 focus:bg-white/15"
          />
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6 space-y-6">
        {searching ? (
          <section>
            <p className={heading}>Results</p>
            {results.length === 0 ? (
              <p className="text-sm text-text-secondary">No one found.</p>
            ) : (
              <div className={card}>
                {results.map((p) => <PersonRow key={p.id} person={p} departmentLabel={dept(p)} />)}
              </div>
            )}
          </section>
        ) : (
          <>
            {requests.length > 0 && (
              <section>
                <p className={heading}>Requests ({requests.length})</p>
                <div className={card}>
                  {requests.map((p) => (
                    <PersonRow key={p.id} person={p} departmentLabel={dept(p)}>
                      <button type="button" onClick={() => void respond(p, false)} className="text-xs text-text-secondary hover:text-red-600 px-2">
                        Decline
                      </button>
                      <button type="button" onClick={() => void respond(p, true)} className="rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-white">
                        Accept
                      </button>
                    </PersonRow>
                  ))}
                </div>
              </section>
            )}
            <section>
              <p className={heading}>Your connections ({connections.length})</p>
              {connections.length === 0 ? (
                <p className="text-sm text-text-secondary">
                  Search for people above, or open someone from a club&apos;s member list.
                </p>
              ) : (
                <div className={card}>
                  {connections.map((p) => <PersonRow key={p.id} person={p} departmentLabel={dept(p)} />)}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
