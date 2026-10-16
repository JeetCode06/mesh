"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import {
  API_SCOPES,
  createApiKey,
  createWebhook,
  deleteWebhook,
  listApiKeys,
  listDeliveries,
  listWebhooks,
  pingWebhook,
  revokeApiKey,
  updateWebhook,
  WEBHOOK_EVENTS,
  type ApiKeyRow,
  type DeliveryRow,
  type WebhookRow,
} from "@/lib/api/integrations";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";
const field = "h-9 rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary";
const API_BASE = (() => {
  let base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000/api/v1";
  while (base.endsWith("/")) base = base.slice(0, -1);
  return base;
})();
const when = (d: string | null) =>
  d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "never";

/** Shown once after creating a key or webhook; copy it now or make a new one. */
function Secret({ label, value, onDone }: { label: string; value: string; onDone: () => void }) {
  const { toast } = useToast();
  return (
    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-2">
      <p className="text-xs font-semibold text-amber-900">{label}. Copy it now: Mesh won&apos;t show it again.</p>
      <div className="flex gap-2">
        <code className="flex-1 truncate rounded-lg bg-white px-2 py-1.5 text-xs">{value}</code>
        <button
          type="button"
          onClick={() => void navigator.clipboard.writeText(value).then(() => toast("Copied.", "success"), () => toast(value, "info"))}
          className="rounded-lg bg-primary px-3 text-xs font-semibold text-white"
        >
          Copy
        </button>
      </div>
      <button type="button" onClick={onDone} className="text-xs text-amber-900 underline">I&apos;ve saved it</button>
    </div>
  );
}

/** For a club's developers: API keys for the public API, and webhooks. Leads only. */
export default function DevelopersPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { id: clubId } = useParams<{ id: string }>();
  const { toast } = useToast();

  const [keys, setKeys] = useState<ApiKeyRow[] | null>(null);
  const [hooks, setHooks] = useState<WebhookRow[] | null>(null);
  const [denied, setDenied] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [keyName, setKeyName] = useState("");
  const [scopes, setScopes] = useState<string[]>(["events:read"]);
  const [hookUrl, setHookUrl] = useState("");
  const [hookEvents, setHookEvents] = useState<string[]>(["event.published"]);
  const [open, setOpen] = useState<string | null>(null);
  const [log, setLog] = useState<DeliveryRow[]>([]);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    listApiKeys(clubId).then(setKeys).catch((err) => setDenied(extractErrorMessage(err)));
    listWebhooks(clubId).then(setHooks).catch(() => {});
  }, [state.status, clubId]);

  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  async function addKey(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      const k = await createApiKey(clubId, keyName.trim(), scopes);
      setNewKey(k.key);
      setKeys((prev) => [k, ...(prev ?? [])]);
      setKeyName("");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function revoke(k: ApiKeyRow) {
    if (!confirm(`Revoke "${k.name}"? Anything using it stops working.`)) return;
    try {
      await revokeApiKey(k.id);
      setKeys((prev) => prev?.map((x) => (x.id === k.id ? { ...x, revoked_at: new Date().toISOString() } : x)) ?? null);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function addHook(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      const h = await createWebhook(clubId, hookUrl.trim(), hookEvents);
      setNewSecret(h.secret);
      setHooks((prev) => [h, ...(prev ?? [])]);
      setHookUrl("");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function showLog(h: WebhookRow) {
    if (open === h.id) return setOpen(null);
    setOpen(h.id);
    setLog(await listDeliveries(h.id).catch(() => []));
  }

  async function ping(h: WebhookRow) {
    try {
      await pingWebhook(h.id);
      toast("Ping sent. Check your receiver, then the delivery log.", "success");
      setTimeout(() => void listDeliveries(h.id).then((d) => open === h.id && setLog(d)).catch(() => {}), 2500);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function setActive(h: WebhookRow, active: boolean) {
    try {
      const u = await updateWebhook(h.id, { active });
      setHooks((prev) => prev?.map((x) => (x.id === h.id ? u : x)) ?? null);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function remove(h: WebhookRow) {
    if (!confirm(`Delete the webhook to ${h.url}?`)) return;
    try {
      await deleteWebhook(h.id);
      setHooks((prev) => prev?.filter((x) => x.id !== h.id) ?? null);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  return (
    <main className="flex-1">
      <div className="mx-auto max-w-3xl px-5 py-8 flex flex-col gap-6">
        <div>
          <Link href={`/manage/clubs/${clubId}/settings`} className="text-xs font-medium text-text-secondary hover:text-primary">&larr; Club settings</Link>
          <h1 className="mt-2 text-2xl font-bold text-text-primary">Developers</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Build your club&apos;s own website, bot or dashboard on Mesh. Public event and club data needs no key:{" "}
            <code className="text-xs">{API_BASE}/public/events</code>. Keys unlock your club&apos;s own records; webhooks tell
            your server when things happen. The full guide is in the Mesh repository under docs/api.md.
          </p>
        </div>

        {denied && <p className="text-sm text-red-600">{denied}</p>}

        {keys && (
          <section className="space-y-3">
            <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-wider">API keys</h2>
            {newKey && <Secret label="Your new API key" value={newKey} onDone={() => setNewKey(null)} />}
            <form onSubmit={addKey} className={`${card} p-4 space-y-2`}>
              <input value={keyName} onChange={(e) => setKeyName(e.target.value)} placeholder="What it's for, e.g. Club website" maxLength={80} className={`${field} w-full`} />
              <div className="flex flex-col gap-1">
                {API_SCOPES.map((s) => (
                  <label key={s.value} className="flex items-start gap-2 text-sm text-text-primary">
                    <input type="checkbox" className="mt-1" checked={scopes.includes(s.value)} onChange={() => setScopes(toggle(scopes, s.value))} />
                    <span>
                      {s.label} <span className="text-xs text-text-secondary">· {s.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
              <button type="submit" disabled={!keyName.trim()} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                Create key
              </button>
            </form>
            {keys.length > 0 && (
              <div className={`${card} divide-y divide-divider`}>
                {keys.map((k) => (
                  <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                    <div className="min-w-0">
                      <p className={k.revoked_at ? "text-text-secondary line-through" : "text-text-primary"}>
                        {k.name} <code className="text-xs text-text-secondary">{k.prefix}…</code>
                      </p>
                      <p className="text-xs text-text-secondary">
                        {k.scopes.join(", ") || "public data only"} · last used {when(k.last_used_at)}
                      </p>
                    </div>
                    {!k.revoked_at && (
                      <button type="button" onClick={() => void revoke(k)} className="text-xs text-red-600">Revoke</button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {hooks && (
          <section className="space-y-3">
            <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Webhooks</h2>
            {newSecret && <Secret label="Your webhook signing secret" value={newSecret} onDone={() => setNewSecret(null)} />}
            <form onSubmit={addHook} className={`${card} p-4 space-y-2`}>
              <input value={hookUrl} onChange={(e) => setHookUrl(e.target.value)} placeholder="https://your-server.example/mesh-webhook" maxLength={500} className={`${field} w-full`} />
              <div className="flex flex-col gap-1">
                {WEBHOOK_EVENTS.map((ev) => (
                  <label key={ev.value} className="flex items-center gap-2 text-sm text-text-primary">
                    <input type="checkbox" checked={hookEvents.includes(ev.value)} onChange={() => setHookEvents(toggle(hookEvents, ev.value))} />
                    {ev.label} <code className="text-xs text-text-secondary">{ev.value}</code>
                  </label>
                ))}
              </div>
              <button type="submit" disabled={!hookUrl.trim() || hookEvents.length === 0} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                Add webhook
              </button>
            </form>
            {hooks.map((h) => (
              <div key={h.id} className={`${card} p-4 space-y-2 text-sm`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-text-primary">{h.url}</p>
                    <p className="text-xs text-text-secondary">
                      {h.events.join(", ")} · {h.active ? "on" : "paused"}
                      {h.last_status !== null && ` · last answer ${h.last_status}`}
                      {h.failures > 0 && ` · ${h.failures} failed in a row`}
                    </p>
                  </div>
                  <div className="flex gap-3 text-xs">
                    <button type="button" onClick={() => void ping(h)} className="font-medium text-primary">Send a ping</button>
                    <button type="button" onClick={() => void showLog(h)} className="text-text-secondary">{open === h.id ? "Hide log" : "Delivery log"}</button>
                    <button type="button" onClick={() => void setActive(h, !h.active)} className="text-text-secondary">{h.active ? "Pause" : "Turn on"}</button>
                    <button type="button" onClick={() => void remove(h)} className="text-red-600">Delete</button>
                  </div>
                </div>
                {open === h.id && (
                  <div className="rounded-xl bg-surface-base p-2 text-xs">
                    {log.length === 0 ? (
                      <p className="p-1 text-text-secondary">No deliveries yet.</p>
                    ) : (
                      log.map((d) => (
                        <p key={`${d.id}-${d.attempt}`} className="px-1 py-0.5 text-text-secondary">
                          <span className={d.ok ? "text-emerald-700" : "text-red-600"}>{d.ok ? "✓" : "✗"}</span> {when(d.created_at)} · {d.event}
                          {d.attempt > 1 && ` · attempt ${d.attempt}`} · {d.status_code ?? d.error}
                          {d.duration_ms !== null && ` · ${d.duration_ms} ms`}
                        </p>
                      ))
                    )}
                  </div>
                )}
              </div>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
