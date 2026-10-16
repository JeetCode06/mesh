"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { downloadCertificate, getMyCertificates, type MyCertificate } from "@/lib/api/certificates";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";

/** The signed-in user's certificates, with their codes and downloads. */
export function MyCertificatesCard() {
  const { toast } = useToast();
  const [certs, setCerts] = useState<MyCertificate[] | null>(null);

  useEffect(() => {
    getMyCertificates().then(setCerts).catch(() => setCerts([]));
  }, []);

  if (!certs || certs.length === 0) return null;

  return (
    <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] overflow-hidden">
      <p className="px-4 pt-4 pb-3 border-b border-divider text-xs font-semibold text-text-secondary uppercase tracking-wider">
        Certificates
      </p>
      <ul className="divide-y divide-divider">
        {certs.map((c) => {
          const title = c.registration?.event?.title ?? "A past event";
          return (
          <li key={c.id} className="flex items-center gap-3 px-4 py-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-text-primary truncate">{title}</p>
              {c.verification_code && (
                <Link href={`/verify/${c.verification_code}`} className="text-xs text-text-secondary hover:text-primary">
                  {c.verification_code}
                </Link>
              )}
              {c.revoked && <span className="ml-2 text-xs text-red-600">Withdrawn</span>}
            </div>
            <button
              type="button"
              onClick={() =>
                void downloadCertificate(c.id, title).catch((err) => toast(extractErrorMessage(err), "error"))
              }
              className="text-xs font-semibold text-primary"
            >
              Download
            </button>
          </li>
          );
        })}
      </ul>
    </div>
  );
}
