"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useAccess, type AccessLevel } from "@/lib/auth/access-context";

const WHY: Record<Exclude<AccessLevel, "member">, string> = {
  organiser: "This is for club leads and core teams.",
  operator: "This is for the people who run this Mesh.",
};

/** Shows the page only to people with at least `level`; others get a short note. */
export function RequiresAccess({ level, children }: { level: Exclude<AccessLevel, "member">; children: ReactNode }) {
  const access = useAccess();
  if (!access.ready) {
    return (
      <main className="flex-1 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </main>
    );
  }
  if (access.can(level)) return <>{children}</>;
  return (
    <main className="flex-1 flex items-center justify-center px-5">
      <div className="max-w-sm text-center">
        <p className="text-lg font-semibold text-text-primary">Not available</p>
        <p className="mt-2 text-sm text-text-secondary">
          {WHY[level]} If you run a club, ask its lead to add you to the core team, or{" "}
          <Link href="/clubs/new" className="text-primary">start a club</Link>.
        </p>
        <Link href="/events" className="mt-5 inline-block text-sm font-semibold text-primary">
          Back to events
        </Link>
      </div>
    </main>
  );
}
