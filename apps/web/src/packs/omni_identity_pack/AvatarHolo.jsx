import { useEffect, useRef } from 'react';
import { fromB64 } from './lib/fractal.js';

/**
 * The AR avatar: the LifePass picture as a turning 3D point cloud (each of the 24 x 24 grey
 * pixels lifted by its depth). O(w·h) per frame (576 points), drawn on one small canvas.
 * Stops turning under prefers-reduced-motion.
 */
export function AvatarHolo({ avatar, size = 160, spin = true, testid = 'lp-avatar' }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !avatar) return;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    c.width = c.height = Math.round(size * dpr);
    const g = c.getContext('2d');
    const gray = fromB64(avatar.gray);
    const depth = fromB64(avatar.depth);
    const { w, h } = avatar;
    const pts = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) pts.push({ x: x / (w - 1) - 0.5, y: y / (h - 1) - 0.5, z: (depth[y * w + x] / 255) * 0.35, v: gray[y * w + x] });
    const still = !spin || matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const draw = (t) => {
      const a = still ? 0.35 : Math.sin(t / 1800) * 0.6;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const S = c.width;
      g.clearRect(0, 0, S, S);
      const r = Math.max(1.2, (S / w) * 0.42);
      for (const p of pts) {
        const x = p.x * ca + p.z * sa;
        const z = -p.x * sa + p.z * ca;
        const k = 1 / (1.6 - z);
        const px = S / 2 + x * S * 0.9 * k;
        const py = S / 2 + p.y * S * 0.9 * k;
        const l = 40 + (p.v / 255) * 60;
        g.fillStyle = `hsla(185, 90%, ${l}%, ${0.35 + z * 1.6})`;
        g.fillRect(px - r / 2, py - r / 2, r, r);
      }
      if (!still) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [avatar, size, spin]);
  if (!avatar) return <div className="lp-holo empty" style={{ width: size, height: size }} data-testid={testid} aria-label="No avatar yet" />;
  return <canvas ref={ref} className="lp-holo" style={{ width: size, height: size }} data-testid={testid} aria-label="Your AR avatar" />;
}
