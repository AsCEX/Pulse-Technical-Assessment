"use client";

import { useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import { AVATAR_COLORS, AVATARS, limitStatusNote, parseAvatarProfile, STATUS_NOTE_LIMIT, type AvatarProfile } from "@/lib/avatar";
import Brand from "./Brand";
import HeroParticles from "./HeroParticles";
import styles from "./EntryGate.module.css";

export default function EntryGate({
  onReady,
  notice,
  initialProfile,
}: {
  notice: string;
  initialProfile: AvatarProfile;
  onReady: (lat: number, lng: number, profile: AvatarProfile) => Promise<void>;
}) {
  const [status, setStatus] = useState<"idle" | "locating" | "joining">("idle");
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [profile, setProfile] = useState(() => ({
    ...initialProfile,
    statusNote: limitStatusNote(initialProfile.statusNote),
  }));

  function enter() {
    setError("");
    const selectedProfile = parseAvatarProfile(profile);
    if (!selectedProfile) {
      setError("Use a short, single-line status note and try again.");
      return;
    }
    if (!navigator.geolocation) {
      setError("Your browser doesn’t support location access.");
      return;
    }
    setStatus("locating");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        setStatus("joining");
        try {
          await onReady(coords.latitude, coords.longitude, selectedProfile);
        } catch {
          setError("Pulse couldn’t bring you online. Try again in a moment.");
          setStatus("idle");
        }
      },
      (err) => {
        setStatus("idle");
        setError(
          err.code === err.PERMISSION_DENIED
            ? "Allow location access in your browser settings, then try again."
            : "We couldn’t get your location. Please try again.",
        );
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  }

  return (
    <main className={`gate ${styles.home}`}>
      <div className={styles.galaxy} aria-hidden="true">
        <Image src="/pulse-galaxy.webp" alt="" fill unoptimized preload />
      </div>
      <header className="gate-header">
        <Brand />
      </header>
      <section className="gate-hero" aria-labelledby="gate-title">
        <div className="hero-copy">
          <p className="eyebrow"><span /> Anonymous by design</p>
          <h1 id="gate-title">Meet someone<br /><em>somewhere.</em></h1>
          <p className="hero-description">
            A live globe of people open to a conversation. Find an avatar, say hello,
            and see where it takes you.
          </p>
          <button
            type="button"
            className="action action-primary enter-button"
            aria-haspopup="dialog"
            onClick={() => {
              setError("");
              dialogRef.current?.showModal();
            }}
          >
            Enter the globe
            <span className="button-orbit" aria-hidden="true">◎</span>
          </button>
          {notice && <p className="entry-error" role="status">{notice}</p>}
          <p className="permission-note">Requires location access · No account needed</p>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-orbit orbit-outer" />
          <div className="hero-orbit orbit-inner" />
          <div className={styles.globe} />
          <HeroParticles />
          <span className="orbit-point point-one" />
          <span className="orbit-point point-two" />
        </div>
      </section>
      <dialog
        ref={dialogRef}
        className={styles.setupDialog}
        aria-labelledby="avatar-setup-title"
        onCancel={(event) => {
          if (status !== "idle") event.preventDefault();
        }}
      >
        <form onSubmit={(event) => {
          event.preventDefault();
          if (status === "idle") enter();
        }}>
          <header className={styles.setupHeader}>
            <h2 id="avatar-setup-title">Your map avatar</h2>
            <span
              className={styles.avatarPreview}
              style={{ "--avatar-border": AVATAR_COLORS[profile.color] } as CSSProperties}
              aria-hidden="true"
            >
              {AVATARS[profile.avatar].emoji}
            </span>
          </header>
          <fieldset className={styles.profile} disabled={status !== "idle"}>
            <legend className="sr-only">Avatar settings</legend>
            <div className={styles.options} role="group" aria-label="Animal">
              {Object.entries(AVATARS).map(([id, avatar]) => (
                <label className={styles.avatarOption} key={id} title={avatar.name}>
                  <input
                    className="sr-only"
                    type="radio"
                    name="avatar"
                    aria-label={avatar.name}
                    checked={profile.avatar === id}
                    onChange={() => setProfile({ ...profile, avatar: id as AvatarProfile["avatar"] })}
                  />
                  <span aria-hidden="true">{avatar.emoji}</span>
                </label>
              ))}
            </div>
            <fieldset className={styles.colors}>
              <legend>Border color</legend>
              <div className={styles.options}>
                {Object.entries(AVATAR_COLORS).map(([id, color]) => (
                  <label className={styles.colorOption} key={id} title={id}>
                    <input
                      className="sr-only"
                      type="radio"
                      name="avatar-color"
                      aria-label={id}
                      checked={profile.color === id}
                      onChange={() => setProfile({ ...profile, color: id as AvatarProfile["color"] })}
                    />
                    <span style={{ "--swatch": color } as CSSProperties} aria-hidden="true" />
                  </label>
                ))}
              </div>
            </fieldset>
            <label className={styles.statusField}>
              <span>Status note <small>· Public · {STATUS_NOTE_LIMIT} characters max</small></span>
              <input
                type="text"
                placeholder="Up for a quick hello"
                value={profile.statusNote}
                onChange={(event) => setProfile({ ...profile, statusNote: limitStatusNote(event.target.value) })}
              />
            </label>
          </fieldset>
          {error && <p className="entry-error" role="alert">{error}</p>}
          <div className={styles.setupActions}>
            <button
              type="button"
              className="action action-secondary"
              onClick={() => dialogRef.current?.close()}
              disabled={status !== "idle"}
            >
              Back
            </button>
            <button type="submit" className="action action-primary" disabled={status !== "idle"}>
              {status === "locating" ? "Finding your location…" : status === "joining" ? "Joining the globe…" : "Go live"}
            </button>
          </div>
          {status !== "idle" && (
            <span className="sr-only" role="status">
              {status === "locating" ? "Finding your location…" : "Joining the globe…"}
            </span>
          )}
        </form>
      </dialog>
      <footer className="gate-footer">
        <span><i aria-hidden="true" /> Your avatar is placed 1–3 km from your actual location.</span>
        <span>Chats are peer-to-peer and never stored by Pulse.</span>
      </footer>
    </main>
  );
}
