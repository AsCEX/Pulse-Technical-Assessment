import { credentials, json, lockGuests, unauthorized } from "@/lib/guest-session";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = credentials(request);
  if (!auth) return unauthorized();

  return prisma.$transaction(async (tx) => {
    const guest = (await lockGuests(tx, auth)).get(auth.id);
    if (!guest || guest.tokenHash !== auth.tokenHash) return unauthorized();

    await tx.signal.deleteMany({ where: { OR: [{ toId: auth.id }, { fromId: auth.id }] } });
    await tx.presence.delete({ where: { id: auth.id } });
    return json({ ok: true });
  });
}
