import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Prisma, type Presence } from "@prisma/client";
import { STALE_MS, SIGNAL_TTL_MS } from "./presence";
import { prisma } from "./prisma";

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

type Credentials = { id: string; tokenHash: string };

export function isGuestId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function hash(secret: string) {
  return createHash("sha256").update(secret).digest("hex");
}

export function createGuest() {
  const id = randomUUID();
  const secret = randomBytes(32).toString("base64url");
  return { id, tokenHash: hash(secret), token: `${id}.${secret}` };
}

export function credentials(request: Request): Credentials | null {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer ([a-f0-9-]{36})\.([A-Za-z0-9_-]{43})$/i.exec(header);
  if (!match || !isGuestId(match[1])) return null;
  return { id: match[1], tokenHash: hash(match[2]) };
}

export function isLive(presence: Presence | undefined, cutoff: Date): presence is Presence {
  return Boolean(presence?.tokenHash && presence.lastSeen >= cutoff);
}

export function ownsSession(
  presence: Presence | undefined,
  auth: Credentials,
  cutoff: Date,
): presence is Presence {
  return isLive(presence, cutoff) && presence.tokenHash === auth.tokenHash;
}

// All writers lock presence rows before touching mailboxes. A consistent order
// also serializes simultaneous requests involving either member of a pair.
export async function lockGuests(tx: Prisma.TransactionClient, auth: Credentials, ...ids: string[]) {
  const records = await tx.$queryRaw<Presence[]>`
    SELECT * FROM "Presence"
    WHERE "id" IN (${Prisma.join([auth.id, ...ids])})
      AND EXISTS (
        SELECT 1 FROM "Presence" WHERE "id" = ${auth.id} AND "tokenHash" = ${auth.tokenHash}
      )
    ORDER BY "id"
    FOR UPDATE
  `;
  return new Map(records.map((record) => [record.id, record]));
}

export function json(body: unknown, status = 200, extraHeaders?: Record<string, string>) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...extraHeaders },
  });
}

export function unauthorized() {
  return json({ error: "valid guest session required" }, 401, { "WWW-Authenticate": "Bearer" });
}

export async function readJson(request: Request, maxBytes: number) {
  const mediaType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (mediaType !== "application/json") {
    return { response: json({ error: "expected application/json" }, 415) } as const;
  }
  if (Number(request.headers.get("content-length")) > maxBytes) {
    return { response: json({ error: "body too large" }, 413) } as const;
  }

  const reader = request.body?.getReader();
  if (!reader) return { response: json({ error: "invalid body" }, 400) } as const;
  const bytes = new Uint8Array(maxBytes);
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (length + value.length > maxBytes) {
        void reader.cancel().catch(() => {});
        return { response: json({ error: "body too large" }, 413) } as const;
      }
      bytes.set(value, length);
      length += value.length;
    }
    const body: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length)));
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return { response: json({ error: "invalid body" }, 400) } as const;
    }
    return { body: body as Record<string, unknown> } as const;
  } catch {
    return { response: json({ error: "invalid body" }, 400) } as const;
  } finally {
    reader.releaseLock();
  }
}

export async function purgeExpired(now: number) {
  const stale = new Date(now - STALE_MS);
  const expired = new Date(now - SIGNAL_TTL_MS);
  await prisma.$executeRaw`
    DELETE FROM "Presence" WHERE "id" IN (
      SELECT "id" FROM "Presence" WHERE "lastSeen" < ${stale}
      ORDER BY "lastSeen" LIMIT 50 FOR UPDATE SKIP LOCKED
    )
  `;
  await prisma.$executeRaw`
    DELETE FROM "Signal" WHERE "id" IN (
      SELECT "id" FROM "Signal" WHERE "createdAt" < ${expired}
      ORDER BY "createdAt" LIMIT 100 FOR UPDATE SKIP LOCKED
    )
  `;
}
