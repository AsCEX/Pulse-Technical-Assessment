export const AVATARS = {
  fox: { emoji: "🦊", name: "Fox" },
  bunny: { emoji: "🐰", name: "Bunny" },
  panda: { emoji: "🐼", name: "Panda" },
  cat: { emoji: "🐱", name: "Cat" },
  frog: { emoji: "🐸", name: "Frog" },
  bear: { emoji: "🐻", name: "Bear" },
  penguin: { emoji: "🐧", name: "Penguin" },
  octopus: { emoji: "🐙", name: "Octopus" },
} as const;

export const AVATAR_COLORS = {
  lavender: "#c2a4ff",
  rose: "#ff9fcb",
  peach: "#ffbd92",
  mint: "#96e9c7",
  sky: "#8ecfff",
  gold: "#f8dc88",
} as const;

export type AvatarProfile = {
  avatar: keyof typeof AVATARS;
  color: keyof typeof AVATAR_COLORS;
  statusNote: string;
};

export const DEFAULT_AVATAR_PROFILE: AvatarProfile = { avatar: "fox", color: "lavender", statusNote: "" };
export const STATUS_NOTE_LIMIT = 32;
const statusSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function limitStatusNote(note: string): string {
  let count = 0;
  for (const { index } of statusSegmenter.segment(note)) {
    if (count === STATUS_NOTE_LIMIT) return note.slice(0, index);
    count++;
  }
  return note;
}

export function parseAvatarProfile(value: unknown): AvatarProfile | null {
  if (value === undefined) return DEFAULT_AVATAR_PROFILE;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { avatar, color, statusNote } = value as Record<string, unknown>;
  if (
    typeof avatar !== "string" || !Object.hasOwn(AVATARS, avatar) ||
    typeof color !== "string" || !Object.hasOwn(AVATAR_COLORS, color) ||
    typeof statusNote !== "string" || limitStatusNote(statusNote) !== statusNote ||
    /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(statusNote)
  ) return null;

  return {
    avatar: avatar as AvatarProfile["avatar"],
    color: color as AvatarProfile["color"],
    statusNote: statusNote.trim(),
  };
}
