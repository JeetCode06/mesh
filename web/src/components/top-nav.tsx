"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { useMeta } from "@/lib/meta/meta-context";
import { InboxBell } from "@/components/inbox-bell";

const NAV_LINKS = [
  { href: "/events", label: "Events" },
  { href: "/calendar", label: "Calendar" },
  { href: "/library", label: "Library" },
  { href: "/tickets", label: "Tickets" },
  { href: "/clubs", label: "Clubs" },
  { href: "/people", label: "People" },
  { href: "/manage/events", label: "Manage" },
  { href: "/profile", label: "Profile" },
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
            {NAV_LINKS.map(({ href, label }) => (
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
