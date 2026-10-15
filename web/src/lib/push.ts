import { apiClient } from "./api/client";
import type { ApiEnvelope } from "./api/types";

/**
 * Browser notifications for inbox notes. The service worker in public/sw.js
 * shows them; the server sends one for every inbox note.
 */

export type PushState =
  | "unsupported" // this browser can't do it (e.g. iOS Safari outside the home screen)
  | "off" // the server has no push keys configured
  | "blocked" // the user denied permission in the browser
  | "disabled"
  | "enabled";

const SW_URL = "/sw.js";

function supported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function publicKey(): Promise<string | null> {
  const res = await apiClient.get<ApiEnvelope<{ public_key: string | null }>>("/push/key");
  return res.data.data.public_key;
}

/** The base64url key the server gives, as the bytes the browser wants. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration(SW_URL);
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function getPushState(): Promise<PushState> {
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (!(await publicKey())) return "off";
  return (await currentSubscription()) ? "enabled" : "disabled";
}

/** Asks for permission, subscribes this browser and tells the server. */
export async function enablePush(): Promise<PushState> {
  if (!supported()) return "unsupported";
  const key = await publicKey();
  if (!key) return "off";
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "disabled";

  const registration = await navigator.serviceWorker.register(SW_URL);
  await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
  await apiClient.post("/push/subscriptions", subscription.toJSON());
  return "enabled";
}

/** Stops notifications on this browser. Safe to call when signed out of push. */
export async function disablePush(): Promise<void> {
  if (!supported()) return;
  const subscription = await currentSubscription();
  if (!subscription) return;
  await apiClient.delete("/push/subscriptions", { data: { endpoint: subscription.endpoint } }).catch(() => {});
  await subscription.unsubscribe();
}
