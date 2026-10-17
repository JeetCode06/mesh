"use client";

import Link from "next/link";
import { useMeta } from "@/lib/meta/meta-context";

export function SiteFooter() {
  const meta = useMeta();

  return (
    <footer className="border-t border-divider px-5 py-4 text-xs text-text-secondary">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2">
        <span>
          Mesh
          {meta?.college && (
            <>
              {" for "}
              <Link href={`/c/${meta.college.slug}`} className="hover:text-primary">
                {meta.college.short_name}
              </Link>
            </>
          )}{" "}
          · free software under the AGPL-3.0
        </span>
        <span className="flex items-center gap-4">
          <Link href="/terms" className="hover:text-primary">Terms</Link>
          <Link href="/privacy" className="hover:text-primary">Privacy</Link>
        {meta?.source_code_url && (
          <a
            href={meta.source_code_url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-primary hover:opacity-70 transition"
          >
            Source code
          </a>
        )}
        </span>
      </div>
    </footer>
  );
}
