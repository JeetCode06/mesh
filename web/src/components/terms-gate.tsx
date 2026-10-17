"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { useMeta } from "@/lib/meta/meta-context";
import { acceptTerms } from "@/lib/api/users";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";

// The pages people need to read before agreeing, and the judges' page
// (judges need no account).
const OPEN = ["/terms", "/privacy", "/judge"];

/**
 * Asks signed-in people to agree to the terms and privacy policy when they
 * haven't agreed to the current version: those who joined with Google,
 * before the terms existed, or before the last change.
 */
export function TermsGate() {
  const { state, logout, refreshUser } = useAuth();
  const meta = useMeta();
  const pathname = usePathname();
  const { toast } = useToast();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);

  const version = meta?.terms_version;
  if (state.status !== "authenticated" || !version || state.user.terms_version === version) return null;
  if (OPEN.some((p) => pathname.startsWith(p))) return null;
  const changed = !!state.user.terms_version;

  async function agree() {
    setBusy(true);
    try {
      await acceptTerms(version!);
      await refreshUser();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="terms-title">
      <div className="w-full max-w-md space-y-4 rounded-2xl bg-surface-card p-6 shadow-xl">
        <h2 id="terms-title" className="text-lg font-semibold text-text-primary">
          {changed ? "The terms have changed" : "Before you carry on"}
        </h2>
        <p className="text-sm text-text-secondary">
          {changed
            ? "Please read the new terms and privacy policy and agree to keep using Mesh."
            : "Please read how Mesh works and what it keeps about you, and agree to use it."}
        </p>
        <label className="flex items-start gap-2.5 text-sm text-text-secondary">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            I agree to the{" "}
            <Link href="/terms" target="_blank" className="font-medium text-primary">terms</Link> and the{" "}
            <Link href="/privacy" target="_blank" className="font-medium text-primary">privacy policy</Link>.
          </span>
        </label>
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={() => void logout()} className="text-sm font-medium text-text-secondary hover:text-text-primary">
            Sign out
          </button>
          <button
            type="button"
            disabled={!agreed || busy}
            onClick={() => void agree()}
            className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Saving…" : "Agree and continue"}
          </button>
        </div>
      </div>
    </div>
  );
}
