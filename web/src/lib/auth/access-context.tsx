"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { getMyMemberships } from "@/lib/api/clubs";
import { amOperator } from "@/lib/api/operators";

/**
 * What the signed-in person can reach, from least to most (docs/roles.md):
 *
 * - member: everyone. Events, clubs, tickets, people, their own profile.
 *   Volunteers are members whose event pages also show their check-in duty.
 * - organiser: lead or core team of at least one club. Also managing events,
 *   the pages of clubs they run, and the template library.
 * - operator: runs this deployment (MESH_OPERATORS). Every page, plus the
 *   operators page.
 *
 * This only decides what the web app shows. The API checks every action on
 * its own, club by club.
 */
export type AccessLevel = "member" | "organiser" | "operator";

const RANK: Record<AccessLevel, number> = { member: 0, organiser: 1, operator: 2 };

interface Access {
  /** False until memberships have loaded. */
  ready: boolean;
  level: AccessLevel;
  /** Whether the person has at least this level. */
  can: (level: AccessLevel) => boolean;
  /** Look again, e.g. after starting a club. */
  refresh: () => void;
}

const AccessContext = createContext<Access>({ ready: false, level: "member", can: () => false, refresh: () => {} });

export function AccessProvider({ children }: Readonly<{ children: ReactNode }>) {
  const { state } = useAuth();
  const userId = state.status === "authenticated" ? state.user.id : null;
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState<{ userId: string; level: AccessLevel } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void Promise.all([getMyMemberships().catch(() => []), amOperator().catch(() => false)]).then(([memberships, operator]) => {
      if (cancelled) return;
      let level: AccessLevel = "member";
      if (memberships.some((m) => m.role === "lead" || m.role === "core")) level = "organiser";
      if (operator) level = "operator";
      setLoaded({ userId, level });
    });
    return () => {
      cancelled = true;
    };
  }, [userId, version]);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  // Results for someone else (after switching accounts) don't count.
  const current = loaded && loaded.userId === userId ? loaded : null;
  const level = current?.level ?? "member";
  const ready = current !== null;
  const value = useMemo<Access>(
    () => ({ ready, level, can: (min) => RANK[level] >= RANK[min], refresh }),
    [ready, level, refresh],
  );
  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>;
}

export function useAccess(): Access {
  return useContext(AccessContext);
}
