import { DEFAULT_AVATAR_PROFILE, limitStatusNote, parseAvatarProfile } from "@/lib/avatar";
import { credentials, isLive, json, lockGuests, ownsSession, purgeExpired, unauthorized } from "@/lib/guest-session";
import { MIN_POLL_INTERVAL_MS, STALE_MS, SIGNAL_TTL_MS } from "@/lib/presence";
import { prisma } from "@/lib/prisma";
import type { PollResponse, SignalType } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = credentials(request);
  if (!auth) return unauthorized();

  const result = await prisma.$transaction(async (tx) => {
    const guest = (await lockGuests(tx, auth)).get(auth.id);
    const now = Date.now();
    const cutoff = new Date(now - STALE_MS);
    if (!ownsSession(guest, auth, cutoff)) return unauthorized();
    if (now - guest.lastSeen.getTime() < MIN_POLL_INTERVAL_MS) {
      return json({ error: "polling too quickly" }, 429, { "Retry-After": "1" });
    }

    let lostPeer: string | null = null;
    if (guest.connectedTo) {
      const partner = await tx.presence.findUnique({ where: { id: guest.connectedTo } });
      if (!isLive(partner ?? undefined, cutoff) || partner?.connectedTo !== guest.id) {
        lostPeer = guest.connectedTo;
      }
    }
    await tx.presence.update({
      where: { id: guest.id },
      data: { lastSeen: new Date(now), ...(lostPeer ? { busy: false, connectedTo: null } : {}) },
    });

    const peers = await tx.presence.findMany({
      where: {
        id: { not: guest.id },
        tokenHash: { not: null },
        lastSeen: { gte: cutoff },
        blockedBy: { none: { blockerId: guest.id } },
      },
      select: { id: true, lat: true, lng: true, busy: true, avatar: true, color: true, statusNote: true },
      orderBy: [{ lastSeen: "desc" }, { id: "asc" }],
      take: 100,
    });
    const inbox = await tx.signal.findMany({
      where: { toId: guest.id, createdAt: { gte: new Date(now - SIGNAL_TTL_MS) } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 96,
    });
    if (inbox.length) {
      await tx.signal.deleteMany({ where: { id: { in: inbox.map((signal) => signal.id) } } });
    }

    const response: PollResponse = {
      peers: peers.map(({ avatar, color, statusNote, ...peer }) => ({
        ...peer,
        profile: parseAvatarProfile({ avatar, color, statusNote: limitStatusNote(statusNote) }) ?? DEFAULT_AVATAR_PROFILE,
      })),
      signals: inbox.map((signal) => ({
        id: signal.id,
        fromId: signal.fromId,
        toId: signal.toId,
        type: signal.type as SignalType,
        payload: signal.payload,
        createdAt: signal.createdAt.toISOString(),
      })),
    };
    if (lostPeer && !response.signals.some((signal) => signal.type === "end" && signal.fromId === lostPeer)) {
      response.signals.push({
        id: `offline:${lostPeer}`, fromId: lostPeer, toId: guest.id,
        type: "end", payload: null, createdAt: new Date(now).toISOString(),
      });
    }
    return json(response);
  });

  if (result.ok) {
    await purgeExpired(Date.now()).catch(() => console.error("Expired session cleanup failed"));
  }
  return result;
}
