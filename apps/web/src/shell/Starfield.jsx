import { useEffect, useRef } from 'react';
import { isBusy } from '../lib/busy.js';

/**
 * Space behind the board. Each theme is a different place to travel:
 *   universe    deep-blue field of drifting stars
 *   galaxy      a slow spiral of violet and rose arms
 *   multiverse  bubble universes drifting through the field
 *   omniverse   stars on a golden lattice of all lattices
 *   nebula      glowing clouds of pink and teal gas
 *   aurora      green and violet curtains that sway over the stars
 *   blackhole   an accretion disk turning around a dark centre
 *   pulsar      a spinning neutron star sweeping two beams
 *   deepfield   thousands of faint far galaxies, almost still
 *   solar       a warm corona that breathes at the edge of the sun
 *   cosmicweb   filaments joining clusters across the dark
 *   comet       comets with long tails crossing the stars
 * "Punch it" (omni:warp) stretches the stars into warp streaks for a second.
 *
 * Performance: the backdrop has two canvases. The still part (clouds, far galaxies, filaments)
 * is painted once per resize: O(W·H) once, nothing per frame. The moving part draws N stars
 * plus a few shapes: O(N) per frame, at 30 fps (20 on touch screens), paused while the person
 * works (lib/busy.js) and when the tab is hidden. Reduced motion gets one still frame.
 */
const PALETTES = {
  universe: { bg: ['#03050d', '#0a1330'], star: ['#ffffff', '#cfe3ff', '#9cc7ff'] },
  galaxy: { bg: ['#07030f', '#221038'], star: ['#ffe9ff', '#ffb3e6', '#c7a6ff'] },
  multiverse: { bg: ['#020a0c', '#0b2530'], star: ['#e6fffb', '#7ff3e0', '#ffd27f'] },
  omniverse: { bg: ['#070502', '#1f1708'], star: ['#fff6db', '#ffd166', '#7fe7ff'] },
  nebula: { bg: ['#06030c', '#1a0a26'], star: ['#ffffff', '#ffc4ec', '#9ff0ff'] },
  aurora: { bg: ['#010608', '#04161a'], star: ['#ffffff', '#d6fff0', '#b9c8ff'] },
  blackhole: { bg: ['#000000', '#0d0805'], star: ['#ffffff', '#ffd9a8', '#ffb36b'] },
  pulsar: { bg: ['#02030a', '#0b1028'], star: ['#ffffff', '#c8d8ff', '#a0f0ff'] },
  deepfield: { bg: ['#010104', '#07081a'], star: ['#ffffff', '#ffe6c8', '#c8dcff'] },
  solar: { bg: ['#0a0300', '#2a0d02'], star: ['#fff4d6', '#ffcf7a', '#ff9a4d'] },
  cosmicweb: { bg: ['#02030a', '#0a0f22'], star: ['#e8f0ff', '#9fb8ff', '#d7a8ff'] },
  comet: { bg: ['#020509', '#081a2a'], star: ['#ffffff', '#d4ecff', '#a6d8ff'] },
};
const ORBITING = new Set(['galaxy', 'blackhole']);

/** Paint the still layer of a theme once. */
function paintStill(theme, g, W, H, rnd) {
  g.clearRect(0, 0, W, H);
  const cloud = (x, y, r, color, a) => {
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, color.replace('A', a));
    rg.addColorStop(1, color.replace('A', 0));
    g.fillStyle = rg;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  if (theme === 'nebula') {
    const hues = ['rgba(255,80,180,A)', 'rgba(80,220,255,A)', 'rgba(150,90,255,A)', 'rgba(255,150,90,A)'];
    for (let i = 0; i < 26; i++) cloud(rnd() * W, H * (0.2 + rnd() * 0.6), 80 + rnd() * Math.max(W, H) * 0.25, hues[i % hues.length], 0.05 + rnd() * 0.07);
  } else if (theme === 'deepfield') {
    // far galaxies: tiny tilted ellipses in warm and cool colours
    for (let i = 0; i < Math.min(2600, (W * H) / 500); i++) {
      const x = rnd() * W;
      const y = rnd() * H;
      const r = 0.6 + rnd() ** 3 * 5;
      g.save();
      g.translate(x, y);
      g.rotate(rnd() * Math.PI);
      g.fillStyle = rnd() < 0.5 ? `rgba(255, ${200 + rnd() * 50}, ${150 + rnd() * 60}, ${0.25 + rnd() * 0.5})` : `rgba(${160 + rnd() * 60}, ${190 + rnd() * 40}, 255, ${0.25 + rnd() * 0.5})`;
      g.beginPath();
      g.ellipse(0, 0, r, r * (0.3 + rnd() * 0.6), 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  } else if (theme === 'cosmicweb') {
    // clusters joined to their nearest neighbours: the web
    const nodes = Array.from({ length: 70 }, () => ({ x: rnd() * W, y: rnd() * H }));
    g.lineWidth = 1;
    for (const a of nodes) {
      const near = nodes.map((b) => [b, (a.x - b.x) ** 2 + (a.y - b.y) ** 2]).sort((p, q) => p[1] - q[1]).slice(1, 4);
      for (const [b] of near) {
        const lg = g.createLinearGradient(a.x, a.y, b.x, b.y);
        lg.addColorStop(0, 'rgba(160,140,255,0.16)');
        lg.addColorStop(0.5, 'rgba(120,170,255,0.05)');
        lg.addColorStop(1, 'rgba(215,168,255,0.16)');
        g.strokeStyle = lg;
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.stroke();
      }
    }
    for (const n of nodes) cloud(n.x, n.y, 18 + rnd() * 30, 'rgba(190,170,255,A)', 0.18);
  } else if (theme === 'blackhole') {
    cloud(W / 2, H / 2, Math.min(W, H) * 0.42, 'rgba(255,140,40,A)', 0.12);
  } else if (theme === 'solar') {
    cloud(W * 0.5, H * 1.25, Math.max(W, H) * 0.75, 'rgba(255,120,30,A)', 0.35);
  } else if (theme === 'aurora') {
    cloud(W * 0.5, H * 1.1, Math.max(W, H) * 0.6, 'rgba(20,120,90,A)', 0.18);
  }
}

export function Starfield({ theme }) {
  const cv = useRef(null);
  const still = useRef(null);
  useEffect(() => {
    const pal = PALETTES[theme];
    const c = cv.current;
    const sc = still.current;
    if (!c || !pal) return;
    const g = c.getContext('2d');
    const sg = sc.getContext('2d');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const small = Math.min(innerWidth, innerHeight) < 700;
    const coarse = matchMedia('(pointer: coarse)').matches;
    const N = theme === 'deepfield' ? (small ? 60 : 120) : small ? 160 : 340;
    // Cheap by design (phones, iPads, battery): the backdrop gradient is static CSS, stars are drawn
    // at pixel ratio 1 on a transparent canvas, and the drift runs at 30 fps (20 on touch screens)
    // except during the warp. The board stays smooth because space is not repainted 60 times a second.
    const minGap = coarse ? 50 : 33;
    sc.style.background = `radial-gradient(ellipse at center, ${pal.bg[1]} 0%, ${pal.bg[0]} 75%)`;
    let W = 0;
    let H = 0;
    let seed = 42;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const resize = () => {
      W = c.width = sc.width = Math.floor(innerWidth);
      H = c.height = sc.height = Math.floor(innerHeight);
      for (const el of [c, sc]) {
        el.style.width = `${innerWidth}px`;
        el.style.height = `${innerHeight}px`;
      }
      seed = 7;
      paintStill(theme, sg, W, H, rnd);
    };
    resize();
    seed = 42;
    const stars = Array.from({ length: N }, () => ({ x: rnd() * 2 - 1, y: rnd() * 2 - 1, z: rnd() * 0.9 + 0.1, c: pal.star[Math.floor(rnd() * pal.star.length)], a: rnd() * Math.PI * 2, r: rnd() }));
    const bubbles = Array.from({ length: 7 }, () => ({ x: rnd(), y: rnd(), r: 40 + rnd() * 140, h: Math.floor(rnd() * 360), v: 0.00002 + rnd() * 0.00005 }));
    const comets = Array.from({ length: 3 }, (_, i) => ({ t: i / 3, y: 0.15 + rnd() * 0.6, v: 0.00004 + rnd() * 0.00004, len: 120 + rnd() * 180, tilt: 0.15 + rnd() * 0.25 }));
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
        g.lineWidth = 1;
        const s = 90;
        const off = (now * 0.004) % s;
        g.beginPath();
        for (let x = -s; x < W + s; x += s) {
          g.moveTo(x + off, 0);
          g.lineTo(x + off - H * 0.58, H);
          g.moveTo(x - off, 0);
          g.lineTo(x - off + H * 0.58, H);
        }
        g.stroke();
      } else if (theme === 'multiverse') {
        for (const b of bubbles) {
          b.x = (b.x + b.v * dt) % 1.2;
          const x = (b.x - 0.1) * W;
          const y = b.y * H;
          const rg = g.createRadialGradient(x, y, b.r * 0.2, x, y, b.r);
          rg.addColorStop(0, `hsla(${b.h}, 80%, 60%, 0.10)`);
          rg.addColorStop(0.85, `hsla(${b.h}, 80%, 60%, 0.05)`);
          rg.addColorStop(1, `hsla(${b.h}, 90%, 70%, 0.22)`);
          g.fillStyle = rg;
          g.beginPath();
          g.arc(x, y, b.r, 0, Math.PI * 2);
          g.fill();
        }
      } else if (theme === 'aurora') {
        // three curtains: a sine ribbon each, drawn as thin vertical strokes (O(W/6) per curtain)
        for (let k = 0; k < 3; k++) {
          const base = H * (0.25 + k * 0.12);
          for (let x = 0; x < W; x += 6) {
            const y = base + Math.sin(x * 0.006 + now * 0.0004 * (k + 1)) * 40 + Math.sin(x * 0.017 + now * 0.0007) * 14;
            const h = 90 + 60 * Math.sin(x * 0.01 + now * 0.0005 + k);
            const lg = g.createLinearGradient(x, y, x, y + h);
            lg.addColorStop(0, k === 1 ? 'rgba(170,110,255,0)' : 'rgba(80,255,170,0)');
            lg.addColorStop(0.5, k === 1 ? 'rgba(170,110,255,0.10)' : 'rgba(80,255,170,0.13)');
            lg.addColorStop(1, 'rgba(80,255,170,0)');
            g.fillStyle = lg;
            g.fillRect(x, y, 5, h);
          }
        }
      } else if (theme === 'pulsar') {
        const ang = now * 0.0012;
        const R = Math.hypot(W, H);
        for (const side of [0, Math.PI]) {
          const a = ang + side;
          const lg = g.createLinearGradient(cx, cy, cx + Math.cos(a) * R * 0.5, cy + Math.sin(a) * R * 0.5);
          lg.addColorStop(0, 'rgba(160,230,255,0.35)');
          lg.addColorStop(1, 'rgba(160,230,255,0)');
          g.fillStyle = lg;
          g.beginPath();
          g.moveTo(cx, cy);
          g.arc(cx, cy, R, a - 0.05, a + 0.05);
          g.closePath();
          g.fill();
        }
        const pulse = 0.6 + 0.4 * Math.sin(now * 0.012);
        g.fillStyle = `rgba(220,240,255,${pulse})`;
        g.beginPath();
        g.arc(cx, cy, 3 + pulse * 2, 0, Math.PI * 2);
        g.fill();
      } else if (theme === 'blackhole') {
        const r0 = Math.min(W, H) * 0.09;
        g.fillStyle = '#000';
        g.beginPath();
        g.arc(cx, cy, r0, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgba(255,200,120,0.55)';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(cx, cy, r0 * 1.06, 0, Math.PI * 2);
        g.stroke();
      } else if (theme === 'solar') {
        const breathe = 0.5 + 0.5 * Math.sin(now * 0.0008);
        const rg = g.createRadialGradient(cx, H * 1.25, Math.max(W, H) * 0.5, cx, H * 1.25, Math.max(W, H) * (0.62 + breathe * 0.04));
        rg.addColorStop(0, 'rgba(255,190,90,0.25)');
        rg.addColorStop(1, 'rgba(255,120,40,0)');
        g.fillStyle = rg;
        g.fillRect(0, 0, W, H);
      } else if (theme === 'comet') {
        for (const k of comets) {
          k.t = (k.t + k.v * dt) % 1.3;
          const x = (k.t - 0.15) * W;
          const y = k.y * H + x * k.tilt;
          const lg = g.createLinearGradient(x, y, x - k.len, y - k.len * k.tilt);
          lg.addColorStop(0, 'rgba(220,240,255,0.9)');
          lg.addColorStop(1, 'rgba(120,190,255,0)');
          g.strokeStyle = lg;
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x - k.len, y - k.len * k.tilt);
          g.stroke();
        }
      }
      warp = Math.max(0, warp - dt / 1100);
      // cruising: the stars stream past steadily, so it feels like travelling through space
      const speed = reduced ? 0 : (theme === 'deepfield' ? 0.000012 : 0.00007) * dt + warp * 0.03;
      for (const s of stars) {
        let x;
        let y;
        if (ORBITING.has(theme)) {
          // spiral arms (galaxy) or the accretion disk (black hole): inner ones orbit faster
          s.a += (reduced ? 0 : 0.00008 * dt) / (0.3 + s.r) * (theme === 'blackhole' ? 3 : 1);
          if (theme === 'galaxy') {
            const arm = Math.floor(s.r * 4) * (Math.PI / 2);
            const rad = s.r * Math.min(W, H) * 0.55;
            x = cx + Math.cos(s.a + arm + s.r * 4) * rad;
            y = cy + Math.sin(s.a + arm + s.r * 4) * rad * 0.55;
          } else {
            const rad = Math.min(W, H) * (0.1 + s.r * 0.3);
            x = cx + Math.cos(s.a) * rad;
            y = cy + Math.sin(s.a) * rad * 0.22;
          }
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
        const size = Math.max(0.4, (1.2 - s.z) * 1.6);
        g.globalAlpha = Math.min(1, 1.1 - s.z * 0.8);
        if (warp > 0.05 && !ORBITING.has(theme)) {
          const len = warp * 60;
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
      if (!reduced || warp > 0) raf = requestAnimationFrame(frame);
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
  return (
    <>
      <canvas ref={still} className="starfield still" aria-hidden />
      <canvas ref={cv} className="starfield" aria-hidden />
    </>
  );
}
