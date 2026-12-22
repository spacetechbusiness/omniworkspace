import { useEffect, useRef } from 'react';
import { isBusy } from '../lib/busy.js';

/**
 * Space behind the board. Each theme is a different place to travel:
 *   universe    deep-blue field of drifting stars
 *   galaxy      a slow spiral of violet and rose arms
 *   multiverse  bubble universes drifting through the field
 *   omniverse   stars on a golden lattice of all lattices
 * "Punch it" (omni:warp) stretches the stars into warp streaks for a second.
 * Reduced-motion users get a still frame; the loop pauses when the tab is hidden.
 */
const PALETTES = {
  universe: { bg: ['#03050d', '#0a1330'], star: ['#ffffff', '#cfe3ff', '#9cc7ff'] },
  galaxy: { bg: ['#07030f', '#221038'], star: ['#ffe9ff', '#ffb3e6', '#c7a6ff'] },
  multiverse: { bg: ['#020a0c', '#0b2530'], star: ['#e6fffb', '#7ff3e0', '#ffd27f'] },
  omniverse: { bg: ['#070502', '#1f1708'], star: ['#fff6db', '#ffd166', '#7fe7ff'] },
};

export function Starfield({ theme }) {
  const cv = useRef(null);
  useEffect(() => {
    const pal = PALETTES[theme];
    const c = cv.current;
    if (!c || !pal) return;
    const g = c.getContext('2d');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const small = Math.min(innerWidth, innerHeight) < 700;
    const coarse = matchMedia('(pointer: coarse)').matches;
    const N = small ? 160 : 340;
    // Cheap by design (phones, iPads, battery): the backdrop gradient is static CSS, stars are drawn
    // at pixel ratio 1 on a transparent canvas, and the drift runs at 30 fps (20 on touch screens)
    // except during the warp. The board stays smooth because space is not repainted 60 times a second.
    const minGap = coarse ? 50 : 33;
    c.style.background = `radial-gradient(ellipse at center, ${pal.bg[1]} 0%, ${pal.bg[0]} 75%)`;
    let W = 0;
    let H = 0;
    const dpr = 1;
    const resize = () => {
      W = c.width = Math.floor(innerWidth * dpr);
      H = c.height = Math.floor(innerHeight * dpr);
      c.style.width = `${innerWidth}px`;
      c.style.height = `${innerHeight}px`;
    };
    resize();
    let seed = 42;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const stars = Array.from({ length: N }, () => ({ x: rnd() * 2 - 1, y: rnd() * 2 - 1, z: rnd() * 0.9 + 0.1, c: pal.star[Math.floor(rnd() * pal.star.length)], a: rnd() * Math.PI * 2, r: rnd() }));
    const bubbles = Array.from({ length: 7 }, () => ({ x: rnd(), y: rnd(), r: 40 + rnd() * 140, h: Math.floor(rnd() * 360), v: 0.00002 + rnd() * 0.00005 }));
    let warp = 0;
    const onWarp = () => (warp = 1);
    window.addEventListener('omni:warp', onWarp);
    window.addEventListener('resize', resize);
    let raf;
    let last = performance.now() - 100;
    const frame = (now) => {
      // between drift steps, and whenever the user is working (lib/busy.js), space holds still
      if (warp <= 0.05 && (now - last < minGap || isBusy())) {
        if (isBusy()) last = now;
        raf = requestAnimationFrame(frame);
        return;
      }
      const dt = Math.min(80, now - last);
      last = now;
      g.clearRect(0, 0, W, H);
      const cx = W / 2;
      const cy = H / 2;
      if (theme === 'omniverse') {
        // lattice of lattices: a slowly turning hex grid
        g.strokeStyle = 'rgba(255, 209, 102, 0.06)';
        g.lineWidth = dpr;
        const s = 90 * dpr;
        const off = (now * 0.004) % s;
        g.beginPath();
        for (let x = -s; x < W + s; x += s) {
          g.moveTo(x + off, 0);
          g.lineTo(x + off - H * 0.58, H);
          g.moveTo(x - off, 0);
          g.lineTo(x - off + H * 0.58, H);
        }
        g.stroke();
      }
      if (theme === 'multiverse') {
        for (const b of bubbles) {
          b.x = (b.x + b.v * dt) % 1.2;
          const x = (b.x - 0.1) * W;
          const y = b.y * H;
          const rg = g.createRadialGradient(x, y, b.r * 0.2 * dpr, x, y, b.r * dpr);
          rg.addColorStop(0, `hsla(${b.h}, 80%, 60%, 0.10)`);
          rg.addColorStop(0.85, `hsla(${b.h}, 80%, 60%, 0.05)`);
          rg.addColorStop(1, `hsla(${b.h}, 90%, 70%, 0.22)`);
          g.fillStyle = rg;
          g.beginPath();
          g.arc(x, y, b.r * dpr, 0, Math.PI * 2);
          g.fill();
        }
      }
      warp = Math.max(0, warp - dt / 1100);
      const speed = still ? 0 : 0.00004 * dt + warp * 0.03;
      for (const s of stars) {
        let x;
        let y;
        if (theme === 'galaxy') {
          // spiral arms: stars orbit, inner ones faster
          s.a += (still ? 0 : 0.00008 * dt) / (0.3 + s.r);
          const arm = Math.floor(s.r * 4) * (Math.PI / 2);
          const rad = s.r * Math.min(W, H) * 0.55;
          x = cx + Math.cos(s.a + arm + s.r * 4) * rad;
          y = cy + Math.sin(s.a + arm + s.r * 4) * rad * 0.55;
        } else {
          s.z -= speed;
          if (s.z <= 0.02) {
            s.z = 1;
            s.x = Math.random() * 2 - 1;
            s.y = Math.random() * 2 - 1;
          }
          x = cx + (s.x / s.z) * cx;
          y = cy + (s.y / s.z) * cy;
        }
        const size = Math.max(0.4, (1.2 - s.z) * 1.6) * dpr;
        g.globalAlpha = Math.min(1, 1.1 - s.z * 0.8);
        if (warp > 0.05 && theme !== 'galaxy') {
          const len = warp * 60 * dpr;
          const dx = x - cx;
          const dy = y - cy;
          const d = Math.hypot(dx, dy) || 1;
          g.strokeStyle = s.c;
          g.lineWidth = size;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x - (dx / d) * len, y - (dy / d) * len);
          g.stroke();
        } else {
          g.fillStyle = s.c;
          g.fillRect(x, y, size, size);
        }
      }
      g.globalAlpha = 1;
      if (!still || warp > 0) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const vis = () => {
      cancelAnimationFrame(raf);
      if (document.visibilityState === 'visible') {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    document.addEventListener('visibilitychange', vis);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('omni:warp', onWarp);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [theme]);
  if (!PALETTES[theme]) return null;
  return <canvas ref={cv} className="starfield" aria-hidden />;
}
