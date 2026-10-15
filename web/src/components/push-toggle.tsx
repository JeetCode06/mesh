"use client";

import { useEffect, useState } from "react";
import { disablePush, enablePush, getPushState, type PushState } from "@/lib/push";

/** "Notify me on this device", shown on the inbox page. */
export function PushToggle() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getPushState()
      .then(setState)
      .catch(() => setState("off"));
  }, []);

  if (state === null || state === "off") return null;

  async function toggle() {
    setBusy(true);
    try {
      if (state === "enabled") {
        await disablePush();
        setState("disabled");
      } else {
        setState(await enablePush());
      }
    } catch {
      setState(await getPushState().catch(() => "disabled" as const));
    } finally {
      setBusy(false);
    }
  }

  const message: Record<Exclude<PushState, "off">, string> = {
    enabled: "Notifications are on for this device.",
    disabled: "Get a notification on this device when something lands in your inbox.",
    blocked: "Notifications are blocked for this site. Allow them in your browser's site settings.",
    unsupported: "This browser can't show notifications. On an iPhone, add Mesh to your home screen first.",
  };

  return (
    <div className="mb-4 flex items-center gap-3 rounded-2xl bg-surface-card px-4 py-3 shadow-[0px_0px_24px_rgba(0,0,0,0.05)]">
      <p className="flex-1 text-sm text-text-secondary">{message[state]}</p>
      {(state === "enabled" || state === "disabled") && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void toggle()}
          className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold transition disabled:opacity-50 ${
            state === "enabled" ? "border border-divider text-text-primary" : "bg-primary text-white"
          }`}
        >
          {state === "enabled" ? "Turn off" : "Turn on"}
        </button>
      )}
    </div>
  );
}
