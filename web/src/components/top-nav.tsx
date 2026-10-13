"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";

const STUDENT_NAV_LINKS = [
  { href: "/events", label: "Events" },
  { href: "/tickets", label: "Tickets" },
  { href: "/clubs", label: "Clubs" },
  { href: "/profile", label: "Profile" },
];

const STUDENT_NAV_RIGHT = [
  { href: "/activity-points", label: "Points" },
];

const FA_NAV_LINKS = [
  { href: "/fa/dashboard", label: "Disputes" },
  { href: "/events", label: "Events" },
  { href: "/profile", label: "Profile" },
];

const ADMIN_NAV_LINKS = [
  { href: "/events", label: "Events" },
  { href: "/clubs", label: "Clubs" },
  { href: "/manage/events", label: "Manage" },
  { href: "/profile", label: "Profile" },
];

export function TopNav() {
  const { state } = useAuth();
  const pathname = usePathname();
  const isAuth = state.status === "authenticated";

  const role = isAuth ? (state as { status: "authenticated"; user: { role: string } }).user.role : null;
  const navLinks =
    role === "FACULTY_ADVISOR"
      ? FA_NAV_LINKS
      : role === "ADMIN" || role === "SUPERADMIN"
        ? ADMIN_NAV_LINKS
        : STUDENT_NAV_LINKS;

  const rightLinks = role === "STUDENT" ? STUDENT_NAV_RIGHT : [];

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
            {navLinks.map(({ href, label }) => {
              const active = pathname.startsWith(href);
              return (
                <Link
                  key={href}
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
            })}
          </nav>
          {rightLinks.length > 0 && (
            <nav className="flex items-center h-full gap-4 shrink-0">
              {rightLinks.map(({ href, label }) => {
                const active = pathname.startsWith(href);
                return (
                  <Link
                    key={href}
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
              })}
            </nav>
          )}
        </>
      )}
    </header>
  );
}
