import { AVATAR_COLORS, type AvatarProfile } from "./avatar";

export const STAR_COLUMNS = 7;
export const STAR_ROWS = 5;
export const STAR_LIMIT = 12;
export const DRAW_TIME_MS = 30_000;
const INVITE_TIME_MS = 20_000;
export const FINISH_GRACE_MS = 8_000;

type Color = AvatarProfile["color"];
export type ConstellationMove = { id: string } & (
  | { kind: "invite" | "accept"; color: Color }
  | { kind: "dismiss" }
  | { kind: "star"; cell: number; turn: number }
  | { kind: "finish"; count: number }
);

type Invitation = {
  id: string;
  phase: "inviting";
  host: boolean;
  hostColor: Color;
  endsAt: number;
};

type Drawing = Omit<Invitation, "phase"> & {
  phase: "drawing" | "finished";
  guestColor: Color;
  stars: number[];
  provisional?: boolean;
};

export type Constellation = Invitation | Drawing;

export function parseConstellationMove(value: unknown): ConstellationMove | null {
  if (!value || typeof value !== "object") return null;
  const { id, kind, color, cell, turn, count } = value as Record<string, unknown>;
  if (typeof id !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) return null;

  if ((kind === "invite" || kind === "accept") && typeof color === "string" && Object.hasOwn(AVATAR_COLORS, color)) {
    return { id, kind, color: color as Color };
  }
  if (kind === "dismiss") return { id, kind };
  if (kind === "star" && inRange(cell, STAR_COLUMNS * STAR_ROWS - 1) && inRange(turn, STAR_LIMIT - 1)) {
    return { id, kind, cell, turn };
  }
  if (kind === "finish" && inRange(count, STAR_LIMIT)) return { id, kind, count };
  return null;
}

function inRange(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;
}

export function applyConstellationMove(
  current: Constellation | null,
  move: ConstellationMove,
  mine: boolean,
  now: number,
): Constellation | null {
  if (move.kind === "invite") {
    // Crossed invitations converge on one ID, then still require acceptance.
    const crossed = current?.phase === "inviting" && current.host && !mine && move.id < current.id;
    if (current && !crossed) return current;
    return { id: move.id, phase: "inviting", host: mine, hostColor: move.color, endsAt: now + INVITE_TIME_MS };
  }

  if (!current || current.id !== move.id) return current;

  if (current.phase === "inviting") {
    if (move.kind === "dismiss") return null;
    if (move.kind === "accept" && mine !== current.host) {
      return { ...current, phase: "drawing", guestColor: move.color, stars: [], endsAt: now + DRAW_TIME_MS };
    }
    return current;
  }

  if (current.phase === "finished" && !current.provisional) return current;

  if (move.kind === "finish" && mine === current.host && move.count <= current.stars.length) {
    return { ...current, phase: "finished", provisional: false, stars: current.stars.slice(0, move.count) };
  }

  if (move.kind === "star" &&
      move.turn === current.stars.length &&
      mine === (current.host === (move.turn % 2 === 0)) &&
      !current.stars.includes(move.cell) &&
      (now < current.endsAt || (!mine && !current.host))) {
    return { ...current, stars: [...current.stars, move.cell] };
  }

  return current;
}
