"use client";

import { useState } from "react";
import { uploadDocument } from "@/lib/api/paperwork";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Check } from "lucide-react";

/** Pieces the ledger and claim forms share. */

export const field = "h-9 rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary";

const MAX_BYTES = 10 * 1024 * 1024;

/** Uploads a bill or receipt as a private document and hands back its URL. */
export function ReceiptPicker({
  attached,
  label,
  attachedLabel,
  onUploaded,
  onBusy,
}: {
  attached: boolean;
  label: string;
  attachedLabel: string;
  onUploaded: (url: string) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const { toast } = useToast();
  const [uploading, setUploading] = useState(false);

  async function attach(file: File) {
    if (file.size > MAX_BYTES) return toast("Files can be up to 10 MB.", "error");
    setUploading(true);
    onBusy?.(true);
    try {
      onUploaded(await uploadDocument(file));
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setUploading(false);
      onBusy?.(false);
    }
  }

  return (
    <label className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-primary">
      {attached && !uploading && <Check size={13} aria-hidden />}
      {uploading ? "Uploading…" : attached ? attachedLabel : label}
      <input
        type="file"
        accept="application/pdf,image/*"
        className="hidden"
        disabled={uploading}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void attach(file);
        }}
      />
    </label>
  );
}

/** Which event, if any, money was for. */
export function EventPicker({
  events,
  value,
  onChange,
}: {
  events: Array<{ id: string; title: string }>;
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={field} aria-label="Event">
      <option value="">Not for a particular event</option>
      {events.map((ev) => (
        <option key={ev.id} value={ev.id}>
          {ev.title}
        </option>
      ))}
    </select>
  );
}
