"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { deleteInboxItem, getInbox, markRead, type InboxItem } from "@/lib/api/inbox";
import { PushToggle } from "@/components/push-toggle";
import {
  AlarmClock,
  Award,
  Bell,
  CalendarPlus,
  CircleCheck,
  CircleX,
  Clock,
  FileSignature,
  Flag,
  HandHelping,
  Handshake,
  Mail,
  Megaphone,
  PartyPopper,
  Receipt,
  Star,
  Ticket,
  Trophy,
  TriangleAlert,
  Undo2,
  UserPlus,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";

// One icon per kind of note; anything new falls back to the bell.
const ICONS: Record<string, LucideIcon> = {
  connection_request: UserPlus,
  connection_accepted: Handshake,
  registration_approved: Ticket,
  registration_rejected: Mail,
  club_role: Star,
  claim_confirmed: CircleCheck,
  claim_rejected: CircleX,
  event_changed: Clock,
  announcement: Megaphone,
  certificate_ready: Award,
  event_reported: Flag,
  event_reminder: AlarmClock,
  club_new_event: CalendarPlus,
  application_accepted: PartyPopper,
  application_rejected: Mail,
  cohost_invite: Handshake,
  cohost_accepted: Handshake,
  paperwork_assigned: FileSignature,
  paperwork_reminder: FileSignature,
  payment_confirmed: Wallet,
  payment_not_found: TriangleAlert,
  payment_to_check: Wallet,
  refund_due: Undo2,
  payment_refunded: Undo2,
  reimbursement_requested: Receipt,
  achievement: Trophy,
  fest_invite: Handshake,
  fest_partner: Handshake,
  team_invite: Users,
  team_joined: Users,
  volunteer_assigned: HandHelping,
  waitlist_promoted: Ticket,
  webhook_paused: TriangleAlert,
};

function when(iso: string) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function KindIcon({ kind }: { kind: string }) {
  const Icon = ICONS[kind] ?? Bell;
  return (
    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden>
      <Icon size={16} strokeWidth={2} />
    </span>
  );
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
                <KindIcon kind={item.kind} />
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
                  <X size={16} />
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
