"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { deleteInboxItem, getInbox, markRead, type InboxItem } from "@/lib/api/inbox";
import { PushToggle } from "@/components/push-toggle";

const ICONS: Record<string, string> = {
  connection_request: "👋",
  connection_accepted: "🤝",
  registration_approved: "🎟️",
  registration_rejected: "✉️",
  club_role: "⭐",
  claim_confirmed: "✅",
  claim_rejected: "✖️",
  event_changed: "🕒",
  announcement: "📣",
  certificate_ready: "🏅",
  event_reported: "🚩",
  event_reminder: "⏰",
  club_new_event: "📅",
  application_accepted: "🎉",
  application_rejected: "✉️",
  cohost_invite: "🤝",
  cohost_accepted: "🤝",
  paperwork_assigned: "📝",
  paperwork_reminder: "📝",
  payment_confirmed: "💸",
  payment_not_found: "⚠️",
  payment_to_check: "💸",
  refund_due: "💸",
  payment_refunded: "💸",
  reimbursement_requested: "🧾",
  team_invite: "👥",
  team_joined: "👥",
  volunteer_assigned: "🙋",
  waitlist_promoted: "🎟️",
  webhook_paused: "⚠️",
};

function when(iso: string) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export default function InboxPage() {
  const { state } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getInbox(page)
      .then((r) => {
        setItems((prev) => (page === 1 ? r.data : [...(prev ?? []), ...r.data]));
        setTotalPages(r.totalPages);
      })
      .catch(() => setItems([]));
  }, [state.status, page]);

  async function open(item: InboxItem) {
    if (!item.read_at) {
      setItems((prev) => prev?.map((i) => (i.id === item.id ? { ...i, read_at: new Date().toISOString() } : i)) ?? null);
      void markRead([item.id]);
    }
    if (item.link) router.push(item.link);
  }

  async function readAll() {
    await markRead();
    setItems((prev) => prev?.map((i) => ({ ...i, read_at: i.read_at ?? new Date().toISOString() })) ?? null);
  }

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-5">
        <div className="mx-auto max-w-2xl flex items-end justify-between">
          <h1 className="text-[26px] font-bold text-white leading-tight tracking-tight">Inbox</h1>
          {items?.some((i) => !i.read_at) && (
            <button type="button" onClick={() => void readAll()} className="text-sm font-medium text-white/70 hover:text-white">
              Mark all read
            </button>
          )}
        </div>
      </div>
      <div className="mx-auto max-w-2xl px-5 py-6">
        {state.status === "authenticated" && <PushToggle />}
        {items === null ? (
          <div className="rounded-2xl bg-surface-card h-40 animate-pulse" />
        ) : items.length === 0 ? (
          <p className="py-16 text-center text-sm text-text-secondary">Nothing here yet.</p>
        ) : (
          <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] divide-y divide-divider overflow-hidden">
            {items.map((item) => (
              <div key={item.id} className={`flex items-start gap-3 px-4 py-3.5 ${item.read_at ? "" : "bg-primary/5"}`}>
                <span className="text-lg leading-none mt-0.5" aria-hidden>{ICONS[item.kind] ?? "•"}</span>
                <button type="button" onClick={() => void open(item)} className="flex-1 min-w-0 text-left">
                  <p className={`text-sm text-text-primary ${item.read_at ? "" : "font-semibold"}`}>{item.title}</p>
                  {item.body && <p className="mt-0.5 text-xs text-text-secondary line-clamp-2">{item.body}</p>}
                  <p className="mt-1 text-[11px] text-text-secondary">{when(item.created_at)}</p>
                </button>
                <button
                  type="button"
                  aria-label="Remove"
                  onClick={() => {
                    setItems((prev) => prev?.filter((i) => i.id !== item.id) ?? null);
                    void deleteInboxItem(item.id);
                  }}
                  className="text-xs text-text-secondary hover:text-red-600"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
        {page < totalPages && (
          <button type="button" onClick={() => setPage((p) => p + 1)} className="mt-4 w-full text-sm font-semibold text-primary">
            Show older
          </button>
        )}
      </div>
    </main>
  );
}
