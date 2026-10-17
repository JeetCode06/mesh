"use client";

import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { deleteMyAccount, exportMyData } from "@/lib/api/users";
import { extractErrorMessage } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/auth-context";
import { useToast } from "@/components/toast";

const CONFIRM_WORD = "delete";

/** Downloading a copy of your data, and deleting your account. */
export function YourDataCard() {
  const { logout } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState<"export" | "delete" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");

  async function download() {
    setBusy("export");
    try {
      const data = await exportMyData();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `mesh-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("delete");
    try {
      await deleteMyAccount();
      await logout();
      toast("Your account is deleted.", "success");
      router.replace("/login");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
      setBusy(null);
    }
  }

  return (
    <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] overflow-hidden divide-y divide-divider">
      <div className="px-4 py-3">
        <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Your data</p>
      </div>
      <div className="flex items-center justify-between gap-3 px-4 py-3.5">
        <div>
          <p className="text-sm font-medium text-text-primary">Download your data</p>
          <p className="text-xs text-text-secondary">Everything Mesh holds about you, as a JSON file.</p>
        </div>
        <button
          type="button"
          onClick={() => void download()}
          disabled={busy !== null}
          className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-primary hover:opacity-70 disabled:opacity-50"
        >
          <Download size={14} /> {busy === "export" ? "Preparing…" : "Download"}
        </button>
      </div>
      <div className="px-4 py-3.5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-text-primary">Delete your account</p>
            <p className="text-xs text-text-secondary">
              Your name, email, phone and answers are erased and you are signed out everywhere. Clubs keep attendance and payment records, with
              no name on them. This can&apos;t be undone.
            </p>
          </div>
          {!confirming && (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-red-600 hover:opacity-70"
            >
              <Trash2 size={14} /> Delete
            </button>
          )}
        </div>
        {confirming && (
          <div className="space-y-2 rounded-xl bg-red-50 p-3">
            <label htmlFor="confirm-delete" className="block text-xs text-red-700">
              Type <strong>{CONFIRM_WORD}</strong> to confirm.
            </label>
            <input
              id="confirm-delete"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              className="h-10 w-full rounded-lg border border-red-200 bg-surface-card px-3 text-sm outline-none focus:border-red-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirming(false);
                  setTyped("");
                }}
                className="rounded-lg border border-divider px-3 py-1.5 text-xs font-semibold text-text-primary"
              >
                Keep my account
              </button>
              <button
                type="button"
                disabled={typed.trim().toLowerCase() !== CONFIRM_WORD || busy !== null}
                onClick={() => void remove()}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                {busy === "delete" ? "Deleting…" : "Delete my account"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
