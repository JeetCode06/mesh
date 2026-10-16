"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { useMeta } from "@/lib/meta/meta-context";
import { InboxBell } from "@/components/inbox-bell";
import { useAccess, type AccessLevel } from "@/lib/auth/access-context";

// Who sees each link; see lib/auth/access-context.tsx.
const NAV_LINKS: Array<{ href: string; label: string; level: AccessLevel }> = [
  { href: "/events", label: "Events", level: "member" },
  { href: "/calendar", label: "Calendar", level: "member" },
  { href: "/tickets", label: "Tickets", level: "member" },
  { href: "/clubs", label: "Clubs", level: "member" },
  { href: "/people", label: "People", level: "member" },
  { href: "/manage/events", label: "Manage", level: "organiser" },
  { href: "/library", label: "Library", level: "organiser" },
  { href: "/operators", label: "Operators", level: "operator" },
  { href: "/profile", label: "Profile", level: "member" },
];

function NavLink({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Link
      href={href}
      className={`relative h-full flex items-center text-sm font-medium transition whitespace-nowrap
        after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:rounded-full after:transition-all
        ${active
          ? "text-primary after:bg-primary"
          : "text-white/60 hover:text-white after:bg-transparent"
        }`}
    >
      {label}
    </Link>
  );
}

export function TopNav() {
  const { state } = useAuth();
  const meta = useMeta();
  const pathname = usePathname();
  const access = useAccess();
  const isAuth = state.status === "authenticated";

  return (
    <header className="h-14 bg-navy flex items-center px-5 shrink-0 gap-8">
      <Link
        href={isAuth ? "/events" : "/"}
        className="text-white font-semibold text-lg tracking-tight shrink-0"
      >
        Mesh
      </Link>

      {isAuth && (
        <>
          <nav className="flex items-center h-full gap-6 overflow-x-auto flex-1">
            {NAV_LINKS.filter((l) => access.can(l.level)).map(({ href, label }) => (
              <NavLink key={href} href={href} label={label} active={pathname.startsWith(href)} />
            ))}
          </nav>
          <nav className="flex items-center h-full gap-5 shrink-0">
            {meta?.activity_points && (
              <NavLink href="/activity-points" label="Points" active={pathname.startsWith("/activity-points")} />
            )}
            <InboxBell />
          </nav>
        </>
      )}
    </header>
  );
}
