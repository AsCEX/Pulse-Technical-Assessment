import type { AvatarProfile } from "@/lib/avatar";
import type { PollResponse, SignalAction } from "@/lib/types";

export class SessionExpiredError extends Error {}

export async function join(lat: number, lng: number, profile: AvatarProfile): Promise<string> {
  const res = await fetch("/api/join", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lat, lng, profile }),
  });
  if (!res.ok) throw new Error(`join failed: ${res.status}`);
  const { token } = await res.json();
  return token;
}

export async function poll(token: string): Promise<PollResponse> {
  const res = await fetch("/api/poll", {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (res.status === 401) throw new SessionExpiredError();
  if (!res.ok) throw new Error(`poll failed: ${res.status}`);
  return res.json();
}

export async function sendSignal(token: string, toId: string, type: SignalAction, payload?: string): Promise<void> {
  const res = await fetch("/api/signal", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ toId, type, payload }),
    signal: type === "block" ? AbortSignal.timeout(8_000) : undefined,
  });
  if (!res.ok) throw new Error(`signal failed: ${res.status}`);
}

// Keepalive allows the authenticated request to continue when the tab closes.
export function leave(token: string): void {
  void fetch("/api/leave", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    keepalive: true,
  }).catch(() => {});
}
