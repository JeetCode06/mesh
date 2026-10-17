import Link from "next/link";
import type { ReactNode } from "react";
import { ExternalLink, Medal, Trophy } from "lucide-react";
import type { Achievement } from "@/lib/api/showcase";
import { formatDate } from "@/lib/format";

/**
 * Achievements as a list: what was won, where, when and by whom. `showClub`
 * names the club each belongs to, for lists that mix clubs.
 */
export function AchievementList({
  achievements,
  showClub = false,
  empty,
  actions,
}: {
  achievements: Achievement[];
  showClub?: boolean;
  empty?: string;
  actions?: (a: Achievement) => ReactNode;
}) {
  if (achievements.length === 0) {
    return empty ? <p className="text-sm text-text-secondary">{empty}</p> : null;
  }
  return (
    <ul className="space-y-4">
      {achievements.map((a) => {
        const Icon = a.rank === 1 || a.rank === null ? Trophy : Medal;
        return (
          <li key={a.id} className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden>
              <Icon size={17} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-text-primary">
                {a.title}
                {(a.event || a.event_name) && <span className="font-normal text-text-secondary"> at </span>}
                {a.event ? (
                  <Link href={`/events/${a.event.id}`} className="font-normal text-text-primary hover:text-primary">
                    {a.event.title}
                  </Link>
                ) : (
                  a.event_name && <span className="font-normal text-text-primary">{a.event_name}</span>
                )}
              </p>
              <p className="text-xs text-text-secondary">
                {formatDate(a.awarded_on)}
                {showClub && a.club && (
                  <>
                    {" · "}
                    <Link href={`/clubs/${a.club.id}`} className="hover:text-primary">{a.club.name}</Link>
                  </>
                )}
                {a.awarded_by && ` · run by ${a.awarded_by.name}`}
              </p>
              {a.people.length > 0 && (
                <p className="mt-0.5 text-xs text-text-secondary">
                  {a.people.map((p, i) => (
                    <span key={p.id}>
                      {i > 0 && ", "}
                      <Link href={`/people/${p.id}`} className="text-text-primary hover:text-primary">{p.name}</Link>
                    </span>
                  ))}
                </p>
              )}
              {a.description && <p className="mt-1 whitespace-pre-line text-sm text-text-secondary">{a.description}</p>}
              {a.proof_url && (
                <a href={a.proof_url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary">
                  <ExternalLink size={12} /> Proof
                </a>
              )}
              {actions && <div className="mt-1.5 flex gap-3">{actions(a)}</div>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
