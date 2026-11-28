import { credentials, isGuestId, isLive, json, lockGuests, ownsSession, readJson, unauthorized } from "@/lib/guest-session";
import { STALE_MS, SIGNAL_TTL_MS } from "@/lib/presence";
import { prisma } from "@/lib/prisma";
import type { SignalAction } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES = new Set<string>(["request", "accept", "decline", "cancel", "offer", "answer", "ice", "end", "block"]);
const INVITATION_MS = 30_000;
const INVITE_INTERVAL_MS = 3_000;
const MAX_MAILBOX = 96;

function validPayload(type: SignalAction, payload: unknown) {
  if (type !== "offer" && type !== "answer" && type !== "ice") return payload === undefined;
  if (typeof payload !== "string" || Buffer.byteLength(payload) > (type === "ice" ? 2048 : 32768)) return false;
  try {
    const data = JSON.parse(payload);
    if (!data || typeof data !== "object" || Array.isArray(data)) return false;
    if (type !== "ice") return data.type === type && typeof data.sdp === "string" && data.sdp.startsWith("v=0");
    return typeof data.candidate === "string" && data.candidate.startsWith("candidate:") &&
      (typeof data.sdpMid === "string" || Number.isInteger(data.sdpMLineIndex));
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const auth = credentials(request);
  if (!auth) return unauthorized();

  const input = await readJson(request, 72 * 1024);
  if (input.response) return input.response;
  const { toId, type, payload } = input.body;
  if ("fromId" in input.body || !isGuestId(toId) || toId === auth.id) {
    return json({ error: "invalid signal recipient" }, 400);
  }
  if (typeof type !== "string" || !TYPES.has(type)) {
    return json({ error: "invalid signal type" }, 400);
  }
  const signal = type as SignalAction;
  if (!validPayload(signal, payload)) return json({ error: "invalid signal payload" }, 400);

  return prisma.$transaction(async (tx) => {
    const guests = await lockGuests(tx, auth, toId);
    const from = guests.get(auth.id);
    const to = guests.get(toId);
    const now = Date.now();
    const cutoff = new Date(now - STALE_MS);
    if (!ownsSession(from, auth, cutoff)) return unauthorized();
    if (!isLive(to, cutoff)) {
      return signal === "block" ? json({ ok: true }) : json({ error: "peer unavailable" }, 409);
    }

    const activePair = from.connectedTo === to.id && to.connectedTo === from.id;
    const incoming = to.pendingTo === from.id && (to.pendingAt?.getTime() ?? 0) > now - INVITATION_MS;

    if (signal === "block") {
      await tx.sessionBlock.upsert({
        where: { blockerId_blockedId: { blockerId: from.id, blockedId: to.id } },
        create: { blockerId: from.id, blockedId: to.id },
        update: {},
      });
      const pendingTogether = from.pendingTo === to.id || to.pendingTo === from.id;
      if (!activePair && !pendingTogether) return json({ ok: true });
      if (pendingTogether) {
        await tx.presence.updateMany({
          where: { OR: [{ id: from.id, pendingTo: to.id }, { id: to.id, pendingTo: from.id }] },
          data: { pendingTo: null, pendingAt: null },
        });
      }
    } else if (signal === "request" || signal === "accept") {
      const block = await tx.sessionBlock.findFirst({
        where: {
          OR: [
            { blockerId: from.id, blockedId: to.id },
            { blockerId: to.id, blockedId: from.id },
          ],
        },
        select: { blockerId: true },
      });
      if (block) return json({ error: "peer unavailable" }, 409);
    }

    if (signal === "end" || signal === "block") {
      if (signal === "end" && !activePair) return json({ error: "no active connection" }, 409);
      // End must work even if the conversation filled the recipient's mailbox.
      await tx.signal.deleteMany({
        where: { OR: [{ fromId: from.id, toId: to.id }, { fromId: to.id, toId: from.id }] },
      });
      if (activePair) {
        await tx.presence.updateMany({
          where: { id: { in: [from.id, to.id] } },
          data: { busy: false, connectedTo: null },
        });
      }
    } else {
      const mailboxSize = await tx.signal.count({
        where: { toId: to.id, createdAt: { gte: new Date(now - SIGNAL_TTL_MS) } },
      });
      if (mailboxSize >= MAX_MAILBOX - 1) {
        return json({ error: "peer mailbox full" }, 429, { "Retry-After": "1" });
      }
    }

    switch (signal) {
      case "request":
        if (from.connectedTo || to.connectedTo || (from.pendingAt?.getTime() ?? 0) > now - INVITATION_MS) {
          return json({ error: "peer or session unavailable" }, 409);
        }
        if ((from.lastInviteAt?.getTime() ?? 0) > now - INVITE_INTERVAL_MS) {
          return json({ error: "invitations sent too quickly" }, 429, { "Retry-After": "3" });
        }
        await tx.presence.update({
          where: { id: from.id },
          data: { pendingTo: to.id, pendingAt: new Date(now), lastInviteAt: new Date(now) },
        });
        break;
      case "accept":
        if (!incoming || from.connectedTo || to.connectedTo) return json({ error: "no available invitation" }, 409);
        await tx.presence.update({
          where: { id: from.id },
          data: { busy: true, connectedTo: to.id, pendingAt: null, pendingTo: null },
        });
        await tx.presence.update({
          where: { id: to.id },
          data: { busy: true, connectedTo: from.id, pendingAt: null, pendingTo: null },
        });
        break;
      case "decline":
        if (!incoming) return json({ error: "no incoming invitation" }, 409);
        await tx.presence.update({ where: { id: to.id }, data: { pendingAt: null, pendingTo: null } });
        break;
      case "cancel":
        if (from.pendingTo !== to.id) return json({ error: "no outgoing invitation" }, 409);
        await tx.presence.update({ where: { id: from.id }, data: { pendingAt: null, pendingTo: null } });
        break;
      case "offer":
      case "answer":
      case "ice":
        if (!activePair) return json({ error: "no active connection" }, 409);
        break;
    }

    await tx.signal.create({
      data: { fromId: from.id, toId: to.id, type: signal === "block" ? "end" : signal, payload: typeof payload === "string" ? payload : null },
    });
    return json({ ok: true });
  });
}
