import { parseAvatarProfile } from "@/lib/avatar";
import { prisma } from "@/lib/prisma";
import { isValidLatLng } from "@/lib/geo";
import { createGuest, json, purgeExpired, readJson } from "@/lib/guest-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The browser sends only the privacy-offset coordinates.
export async function POST(request: Request) {
  const input = await readJson(request, 1024);
  if (input.response) return input.response;
  const { lat, lng } = input.body;
  if (!isValidLatLng(lat, lng)) return json({ error: "invalid coordinates" }, 400);

  const profile = parseAvatarProfile(input.body.profile);
  if (!profile) return json({ error: "invalid avatar profile" }, 400);

  const { id, tokenHash, token } = createGuest();
  const now = Date.now();
  await purgeExpired(now);
  await prisma.presence.create({
    data: { id, tokenHash, lat: lat as number, lng: lng as number, lastSeen: new Date(now), ...profile },
  });
  return json({ token });
}
