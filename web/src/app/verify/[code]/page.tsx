"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { verifyCertificate, type CertificateCheck } from "@/lib/api/certificates";
import { CircleCheck, CircleX } from "lucide-react";

export default function VerifyCodePage() {
  const { code } = useParams<{ code: string }>();
  const [result, setResult] = useState<CertificateCheck | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    verifyCertificate(decodeURIComponent(code)).then(setResult).catch(() => setFailed(true));
  }, [code]);

  const date = (iso?: string | null) =>
    iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "";

  return (
    <main className="flex flex-1 items-center justify-center px-5 py-12">
      <div className="w-full max-w-md rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-6 text-center">
        {!result && !failed && <p className="text-sm text-text-secondary">Checking…</p>}
        {failed && <p className="text-sm text-text-secondary">Could not check the code right now. Try again shortly.</p>}

        {result?.valid && (
          <>
            <CircleCheck size={44} strokeWidth={1.75} className="mx-auto text-emerald-600" aria-hidden />
            <h1 className="mt-2 text-xl font-bold text-emerald-700">Genuine certificate</h1>
            <p className="mt-4 text-lg font-semibold text-text-primary">{result.issued_to}</p>
            <p className="mt-1 text-sm text-text-secondary">
              {result.event}
              {result.club ? ` · ${result.club}` : ""}
            </p>
            <p className="mt-1 text-sm text-text-secondary">{date(result.event_date)}</p>
            <p className="mt-4 text-xs text-text-secondary">Code {result.code} · issued {date(result.issued_at)}</p>
          </>
        )}

        {result && !result.valid && (
          <>
            <CircleX size={44} strokeWidth={1.75} className="mx-auto text-red-600" aria-hidden />
            <h1 className="mt-2 text-xl font-bold text-red-600">
              {result.revoked ? "This certificate was withdrawn" : "No certificate has this code"}
            </h1>
            <p className="mt-2 text-sm text-text-secondary">
              {result.revoked
                ? "The organising club withdrew it. Ask them if you think this is a mistake."
                : `"${decodeURIComponent(code)}" did not match. Check for typos.`}
            </p>
          </>
        )}

        <Link href="/verify" className="mt-6 inline-block text-sm font-medium text-primary">Check another code</Link>
      </div>
    </main>
  );
}
