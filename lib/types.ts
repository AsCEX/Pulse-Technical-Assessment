// Shared types across client + API.
import type { AvatarProfile } from "./avatar";

// Signal mailbox message types.
export type SignalType =
  | "request" // connection request (tap a dot)
  | "accept" // recipient accepted
  | "cancel" // requester withdrew an invitation
  | "decline" // recipient declined (or auto-declined while busy)
  | "offer" // WebRTC SDP offer
  | "answer" // WebRTC SDP answer
  | "ice" // WebRTC ICE candidate
  | "end"; // hang up / leave the connection

export type SignalAction = SignalType | "block";

export interface MapPresence {
  lat: number;
  lng: number;
  profile: AvatarProfile;
}

export interface PeerDot extends MapPresence {
  id: string;
  busy: boolean;
}

export interface SignalMsg {
  id: string;
  fromId: string;
  toId: string;
  type: SignalType;
  payload: string | null;
  createdAt: string;
}

export interface PollResponse {
  peers: PeerDot[];
  signals: SignalMsg[];
}
