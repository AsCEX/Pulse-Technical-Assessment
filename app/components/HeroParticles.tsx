"use client";

import { useEffect, useRef } from "react";
import styles from "./EntryGate.module.css";

const PARTICLE_COUNT = 64;
const COLORS = ["#d8c1ff", "#ae82ff", "#f2e6ff"];

export default function HeroParticles() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const particles = Array.from({ length: PARTICLE_COUNT }, (_, index) => ({
      angle: index * 2.39996,
      orbit: 0.36 + Math.random() * 0.22,
      speed: 0.018 + Math.random() * 0.035,
      size: 0.65 + Math.random() * 1.35,
      opacity: 0.26 + Math.random() * 0.6,
      color: COLORS[index % COLORS.length],
    }));
    let width = 0;
    let height = 0;
    let frame = 0;
    let lastTime = 0;
    let elapsed = 0;
    let pointer: { x: number; y: number } | null = null;
    let driftX = 0;
    let driftY = 0;

    function draw() {
      if (!context) return;
      context.clearRect(0, 0, width, height);
      const unit = Math.min(width, height);
      const centerX = width / 2;
      const centerY = height / 2;
      const reach = unit * 0.2;

      for (const particle of particles) {
        const angle = particle.angle + elapsed * particle.speed;
        const radius = particle.orbit * unit;
        let x = centerX + Math.cos(angle) * radius + driftX;
        let y = centerY + Math.sin(angle) * radius + driftY;
        let glow = 0;

        if (pointer && reach > 0) {
          const dx = x - pointer.x;
          const dy = y - pointer.y;
          const distance = Math.hypot(dx, dy);
          glow = Math.max(0, 1 - distance / reach);
          const push = glow * 20 / Math.max(distance, 1);
          x += dx * push;
          y += dy * push;
        }

        context.globalAlpha = Math.min(1, particle.opacity + glow * 0.45);
        context.fillStyle = particle.color;
        context.beginPath();
        context.arc(x, y, particle.size + glow * 1.1, 0, Math.PI * 2);
        context.fill();
      }
    }

    function resize() {
      if (!canvas || !context) return;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      draw();
    }

    function trackPointer(event: PointerEvent) {
      if (!canvas || motion.matches || event.pointerType === "touch") return;
      const bounds = canvas.getBoundingClientRect();
      pointer = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    }

    function clearPointer() {
      pointer = null;
    }

    function animate(now: number) {
      const delta = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0;
      lastTime = now;
      elapsed += delta;
      const targetX = pointer ? Math.max(-12, Math.min(12, (pointer.x - width / 2) * 0.045)) : 0;
      const targetY = pointer ? Math.max(-12, Math.min(12, (pointer.y - height / 2) * 0.045)) : 0;
      const easing = 1 - Math.exp(-delta * 5);
      driftX += (targetX - driftX) * easing;
      driftY += (targetY - driftY) * easing;
      draw();
      frame = requestAnimationFrame(animate);
    }

    function updateMotion() {
      cancelAnimationFrame(frame);
      lastTime = 0;
      if (motion.matches) {
        clearPointer();
        driftX = 0;
        driftY = 0;
        draw();
      } else {
        frame = requestAnimationFrame(animate);
      }
    }

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    updateMotion();
    motion.addEventListener("change", updateMotion);
    window.addEventListener("pointermove", trackPointer, { passive: true });
    document.documentElement.addEventListener("pointerleave", clearPointer);
    window.addEventListener("blur", clearPointer);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      motion.removeEventListener("change", updateMotion);
      window.removeEventListener("pointermove", trackPointer);
      document.documentElement.removeEventListener("pointerleave", clearPointer);
      window.removeEventListener("blur", clearPointer);
    };
  }, []);

  return <canvas ref={canvasRef} className={styles.particles} aria-hidden="true" />;
}
