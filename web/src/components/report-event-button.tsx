"use client";

import { useState } from "react";
import { reportEvent } from "@/lib/api/inbox";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";

/** A quiet "Report" link that asks why, and tells the people running Mesh. */
export function ReportEventButton({ eventId }: { eventId: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);

  async function send() {
    setSending(true);
    try {
      await reportEvent(eventId, reason.trim());
      toast("Thanks. The people running Mesh here will look at it.", "success");
      setOpen(false);
      setReason("");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSending(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs text-text-secondary hover:text-red-600">
        Report this event
      </button>
    );
  }

  return (
    <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 space-y-2">
      <label htmlFor="report-reason" className="text-sm font-medium text-text-primary">What is wrong with this event?</label>
      <textarea
        id="report-reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={3}
        maxLength={1000}
        className="w-full rounded-xl border border-divider bg-surface-card px-3 py-2 text-sm outline-none focus:border-primary"
      />
      <div className="flex gap-2 justify-end">
        <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
        <Button onClick={() => void send()} loading={sending} disabled={reason.trim().length < 5}>Send report</Button>
      </div>
    </div>
  );
}
