import Link from "next/link";
import type { ReactNode } from "react";

/** The top of a club management page: a way back, the title, an optional action and intro. */
export function ManageHeader({
  backHref,
  backLabel,
  title,
  action,
  children,
}: {
  backHref: string;
  backLabel: string;
  title: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div>
      <Link href={backHref} className="text-xs font-medium text-text-secondary hover:text-primary">
        &larr; {backLabel}
      </Link>
      <div className="mt-2 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-text-primary">{title}</h1>
        {action}
      </div>
      {children && <div className="mt-1 text-sm text-text-secondary">{children}</div>}
    </div>
  );
}
