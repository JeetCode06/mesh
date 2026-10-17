import Link from "next/link";
import { ExternalLink } from "lucide-react";
import type { ClubPage, PageBlock } from "@/lib/api/showcase";
import type { ClubDetail, Event } from "@/lib/api/types";
import { EventCard } from "@/components/event-card";
import { Avatar } from "@/components/avatar";
import { AchievementList } from "@/components/achievement-list";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4";
const heading = "text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3";

/** What each kind of block is called when the club leaves the title empty. */
export const BLOCK_NAMES: Record<PageBlock["type"], string> = {
  about: "About",
  text: "Text",
  stats: "In numbers",
  events: "Upcoming events",
  achievements: "Achievements",
  team: "Team",
  gallery: "Gallery",
  sponsors: "Sponsors",
  links: "Links",
};

/** A club's page, block by block, in the order the club chose. */
export function ClubPageBlocks({ club, page, events }: { club: ClubDetail; page: ClubPage; events: Event[] }) {
  return (
    <>
      {page.blocks
        .filter((b) => !b.hidden)
        .map((b) => (
          <Block key={b.id} block={b} club={club} page={page} events={events} />
        ))}
    </>
  );
}

function Block({ block, club, page, events }: { block: PageBlock; club: ClubDetail; page: ClubPage; events: Event[] }) {
  const title = block.title || BLOCK_NAMES[block.type];
  const items = block.items ?? [];
  const links = club.settings?.links ?? [];

  switch (block.type) {
    case "about":
      if (!club.description && links.length === 0) return null;
      return (
        <section className={card}>
          <h2 className={heading}>{title}</h2>
          {club.description && <p className="whitespace-pre-line text-sm leading-relaxed text-text-secondary">{club.description}</p>}
          {links.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {links.map((l) => (
                <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="rounded-full border border-divider px-3 py-1 text-xs font-medium text-primary transition hover:border-primary">
                  {l.label}
                </a>
              ))}
            </div>
          )}
        </section>
      );

    case "text":
      return (
        <section className={card}>
          {block.title && <h2 className="mb-1.5 text-base font-semibold text-text-primary">{block.title}</h2>}
          {block.body && <p className="whitespace-pre-line text-sm leading-relaxed text-text-secondary">{block.body}</p>}
        </section>
      );

    case "stats":
      if (items.length === 0) return null;
      return (
        <section>
          {block.title && <h2 className={heading}>{block.title}</h2>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {items.map((s, i) => (
              <div key={i} className={card}>
                <p className="text-2xl font-bold text-text-primary">{s.value}</p>
                <p className="mt-0.5 text-xs text-text-secondary">{s.label}</p>
              </div>
            ))}
          </div>
        </section>
      );

    case "events":
      return (
        <section>
          <h2 className={heading}>{title}</h2>
          {events.length === 0 ? (
            <div className={`${card} text-center`}>
              <p className="text-sm text-text-secondary">No upcoming events from this club.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {events.map((e) => (
                <EventCard key={e.id} event={e} />
              ))}
            </div>
          )}
        </section>
      );

    case "achievements":
      if (!page.achievements?.length) return null;
      return (
        <section className={card}>
          <h2 className={heading}>{title}</h2>
          <AchievementList achievements={page.achievements} />
        </section>
      );

    case "team":
      if (!page.team?.length) return null;
      return (
        <section>
          <h2 className={heading}>{title}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {page.team.map((m) => (
              <Link key={m.user_id} href={`/people/${m.user_id}`} className={`${card} flex flex-col items-center text-center transition hover:opacity-90`}>
                <Avatar name={m.name} src={m.avatar_url} size={56} />
                <p className="mt-2 text-sm font-semibold text-text-primary">{m.name}</p>
                <p className="text-xs text-text-secondary">{m.position || (m.role === "lead" ? "Lead" : "Core team")}</p>
              </Link>
            ))}
          </div>
        </section>
      );

    case "gallery":
      if (items.length === 0) return null;
      return (
        <section>
          <h2 className={heading}>{title}</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {items.map((p, i) => (
              <figure key={i} className="overflow-hidden rounded-xl bg-surface-card">
                <img src={p.image_url} alt={p.label ?? ""} className="aspect-square w-full object-cover" loading="lazy" />
                {p.label && <figcaption className="px-2 py-1.5 text-xs text-text-secondary">{p.label}</figcaption>}
              </figure>
            ))}
          </div>
        </section>
      );

    case "sponsors":
      if (items.length === 0) return null;
      return (
        <section className={card}>
          <h2 className={heading}>{title}</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {items.map((s, i) => {
              const inner = (
                <>
                  {s.image_url ? (
                    <img src={s.image_url} alt={s.label ?? ""} className="h-12 w-full object-contain" />
                  ) : (
                    <span className="flex h-12 items-center justify-center text-base font-semibold text-text-primary">{s.label}</span>
                  )}
                  {s.image_url && <span className="mt-1 block text-xs text-text-secondary">{s.label}</span>}
                </>
              );
              return s.url ? (
                <a key={i} href={s.url} target="_blank" rel="noopener noreferrer sponsored" className="text-center transition hover:opacity-80">
                  {inner}
                </a>
              ) : (
                <div key={i} className="text-center">{inner}</div>
              );
            })}
          </div>
        </section>
      );

    case "links":
      if (items.length === 0) return null;
      return (
        <section className={card}>
          <h2 className={heading}>{title}</h2>
          <ul className="space-y-2">
            {items.map((l, i) => (
              <li key={i}>
                <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary">
                  <ExternalLink size={14} /> {l.label}
                </a>
              </li>
            ))}
          </ul>
        </section>
      );
  }
}
