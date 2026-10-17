"use client";

import { useEffect, useState } from "react";
import { getPersonAchievements, type Achievement } from "@/lib/api/showcase";
import { AchievementList } from "@/components/achievement-list";

/** A person's achievements, on their profile. Hidden when they have none. */
export function PersonAchievementsCard({ userId }: { userId: string }) {
  const [list, setList] = useState<Achievement[]>([]);

  useEffect(() => {
    getPersonAchievements(userId).then(setList).catch(() => {});
  }, [userId]);

  if (list.length === 0) return null;
  return (
    <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4">
      <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">Achievements</p>
      <AchievementList achievements={list} showClub />
    </div>
  );
}
