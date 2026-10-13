"use client";

import type { ReactNode } from "react";
import { apiClient, extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import type { ApiEnvelope } from "@/lib/api/types";

/**
 * Opens a private file (form uploads, signed scans). A plain link can't carry
 * the sign-in token, so this asks for a short-lived link first.
 */
export function PrivateFileLink({ url, children, className }: { url: string; children: ReactNode; className?: string }) {
  const { toast } = useToast();

  async function open() {
    // Open the tab now so the browser doesn't treat it as an unwanted pop-up.
    const tab = window.open("about:blank", "_blank");
    try {
      const res = await apiClient.get<ApiEnvelope<{ url: string }>>(url, { params: { link: 1 } });
      if (tab) tab.location.href = res.data.data.url;
      else window.location.href = res.data.data.url;
    } catch (err) {
      tab?.close();
      toast(extractErrorMessage(err), "error");
    }
  }

  return (
    <button type="button" onClick={() => void open()} className={className ?? "text-primary hover:underline"}>
      {children}
    </button>
  );
}
