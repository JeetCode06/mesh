"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useMeta } from "@/lib/meta/meta-context";

/** Who runs this Mesh and how to reach them, from the server's settings. */
export function useOperator() {
  const meta = useMeta();
  return {
    name: meta?.operator?.name || "the people who run this Mesh",
    email: meta?.operator?.contact_email || null,
    version: meta?.terms_version ?? null,
  };
}

/** How to reach the operators, as a sentence part. */
export function ContactLine() {
  const { email } = useOperator();
  return email ? (
    <a href={`mailto:${email}`} className="font-medium text-primary">
      {email}
    </a>
  ) : (
    <span>the contact address shown on this page once the operators set it</span>
  );
}

/** A long, plain-language page: the privacy policy or the terms. */
export function LegalPage({ title, intro, children }: { title: string; intro: ReactNode; children: ReactNode }) {
  const { version } = useOperator();
  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-8 pb-6">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-[26px] font-bold leading-tight tracking-tight text-white">{title}</h1>
          {version && <p className="mt-1 text-sm text-white/50">Version of {new Date(version).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</p>}
        </div>
      </div>
      <article className="mx-auto max-w-2xl space-y-6 px-5 py-8 text-sm leading-relaxed text-text-secondary [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-text-primary [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:space-y-1">
        <div className="text-[15px] text-text-primary">{intro}</div>
        {children}
        <p className="border-t border-divider pt-6 text-xs">
          See also the <Link href="/terms" className="text-primary">terms</Link> and the{" "}
          <Link href="/privacy" className="text-primary">privacy policy</Link>.
        </p>
      </article>
    </main>
  );
}
