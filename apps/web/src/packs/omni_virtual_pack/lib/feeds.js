/**
 * Feeds for the virtual lattice. Each feed: { id, label, live, note, step, dims?, startFor?,
 * start(onValue, {onError, url, file}) -> stop }. onValue(t, value, meta) with t in ms.
 *
 * Live feeds are public, read-only endpoints and start only when the person asks (a button or
 * "show iss live"). Nothing about the person is sent: plain GETs and public streams only.
 * 'sim' needs no network: a deterministic signal for tests and offline use.
 */

/** mulberry32: a small seeded generator. */
function rand(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Value number k of the simulated signal: a slow wave, a daily-like swell and seeded noise. Deterministic. */
export function simSignal(seed = 7) {
  const cache = [];
  const r = rand(seed);
  return (k) => {
    while (cache.length <= k) cache.push(r());
    return +(50 + 12 * Math.sin(k / 9) + 6 * Math.sin(k / 41) + (cache[k] - 0.5) * 4).toFixed(3);
  };
}

const iso = (t) => new Date(t).toISOString();

/** Parse "time,value" CSV (header optional; time as ms, seconds or ISO) or JSON ([{t|time|timestamp, value|v}] or [[t, v]]). O(n). */
export function parseSeries(text) {
  const s = String(text || '').trim();
  const toMs = (x) => {
    if (typeof x === 'number') return x < 1e11 ? x * 1000 : x;
    const n = Number(x);
    if (Number.isFinite(n)) return n < 1e11 ? n * 1000 : n;
    const d = Date.parse(x);
    return Number.isFinite(d) ? d : NaN;
  };
  let rows = [];
  if (s.startsWith('[') || s.startsWith('{')) {
    let j = JSON.parse(s);
    if (!Array.isArray(j)) j = j.data || j.values || j.items || [];
    rows = j.map((r) => (Array.isArray(r) ? [toMs(r[0]), Number(r[1])] : [toMs(r.t ?? r.time ?? r.timestamp ?? r.date), Number(r.value ?? r.v ?? r.y)]));
  } else {
    const lines = s.split(/\r?\n/);
    for (const line of lines) {
      const [a, b] = line.split(/[,;\t]/);
      const t = toMs(a?.trim());
      const v = Number(b);
      if (Number.isFinite(t) && Number.isFinite(v)) rows.push([t, v]);
    }
  }
  return rows.filter(([t, v]) => Number.isFinite(t) && Number.isFinite(v)).sort((p, q) => p[0] - q[0]);
}

/** Box step for a series: the median gap between times (at least 1 ms). O(n log n). */
export function inferStep(rows) {
  if (rows.length < 2) return 1000;
  const gaps = [];
  for (let i = 1; i < rows.length && gaps.length < 2000; i++) if (rows[i][0] > rows[i - 1][0]) gaps.push(rows[i][0] - rows[i - 1][0]);
  gaps.sort((a, b) => a - b);
  return Math.max(1, gaps[gaps.length >> 1] || 1000);
}

const failMsg = (what, e) => `${what} is not reachable right now (${e?.message || 'network'}). The simulated feed works offline.`;

function poll(url, every, handle, onError) {
  let stop = false;
  let timer = null;
  const tick = async () => {
    try {
      const r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      if (!stop) handle(await r.json());
    } catch (e) {
      if (!stop) onError?.(e);
    }
    if (!stop && every) timer = setTimeout(tick, every);
  };
  tick();
  return () => {
    stop = true;
    clearTimeout(timer);
  };
}

function socket(url, handle, onError) {
  let ws;
  try {
    ws = new WebSocket(url);
  } catch (e) {
    onError?.(e);
    return () => {};
  }
  ws.onmessage = (m) => {
    try {
      handle(JSON.parse(m.data));
    } catch {
      /* skip a bad frame */
    }
  };
  ws.onerror = () => onError?.(new Error('stream closed'));
  return () => {
    ws.onmessage = ws.onerror = null;
    try {
      ws.close();
    } catch {}
  };
}

export const COINS = ['btc', 'eth', 'bnb', 'sol', 'xrp', 'ada'];

export const FEEDS = {
  sim: {
    id: 'sim',
    label: 'Simulated',
    live: false,
    note: 'A seeded signal, four values a second. Works offline.',
    step: 250,
    start(onValue, { every = 250, seed = 7 } = {}) {
      const sig = simSignal(seed);
      let k = 0;
      const iv = setInterval(() => {
        onValue(Date.now(), sig(k), { k });
        k++;
      }, every);
      return () => clearInterval(iv);
    },
  },
  iss: {
    id: 'iss',
    label: 'Space station',
    live: true,
    note: 'ISS latitude, read every 5 s (wheretheiss.at).',
    step: 5000,
    start(onValue, { onError } = {}) {
      return poll('https://api.wheretheiss.at/v1/satellites/25544', 5000, (j) => onValue((j.timestamp || Date.now() / 1000) * 1000, +j.latitude, { lat: j.latitude, lon: j.longitude, alt: j.altitude }), (e) => onError?.(failMsg('The ISS feed', e)));
    },
  },
  quakes: {
    id: 'quakes',
    label: 'Earthquakes',
    live: true,
    note: 'Every earthquake of the last day, magnitude (USGS), refreshed each minute.',
    step: 1000,
    startFor: (now) => Math.floor((now - 86400000) / 1000) * 1000,
    start(onValue, { onError } = {}) {
      const seen = new Set();
      return poll(
        'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson',
        60000,
        (j) => {
          const fs = (j.features || []).filter((f) => !seen.has(f.id) && Number.isFinite(f.properties?.mag)).sort((a, b) => a.properties.time - b.properties.time);
          for (const f of fs) {
            seen.add(f.id);
            onValue(f.properties.time, f.properties.mag, { place: f.properties.place });
          }
        },
        (e) => onError?.(failMsg('The USGS feed', e)),
      );
    },
  },
  weather: {
    id: 'weather',
    label: 'Weather',
    live: true,
    note: 'Hourly temperature in London for the past 7 days (Open-Meteo, CC BY 4.0).',
    step: 3600000,
    startFor: (now) => Math.floor((now - 8 * 86400000) / 3600000) * 3600000,
    start(onValue, { onError } = {}) {
      return poll(
        'https://api.open-meteo.com/v1/forecast?latitude=51.5&longitude=-0.12&hourly=temperature_2m&past_days=7&forecast_days=1&timeformat=unixtime',
        0,
        (j) => {
          const ts = j.hourly?.time || [];
          const vs = j.hourly?.temperature_2m || [];
          for (let i = 0; i < ts.length; i++) if (vs[i] != null) onValue(ts[i] * 1000, vs[i], {});
        },
        (e) => onError?.(failMsg('Open-Meteo', e)),
      );
    },
  },
  coins: {
    id: 'coins',
    label: 'Six coins',
    live: true,
    note: 'Live trades of six coins in USDT (Binance public stream), one box per coin per second.',
    step: 1000,
    dims: [{ name: 'coin', size: COINS.length, step: 0 }],
    start(onValue, { onError } = {}) {
      const url = `wss://stream.binance.com:9443/stream?streams=${COINS.map((c) => `${c}usdt@trade`).join('/')}`;
      const lastAt = new Map();
      return socket(
        url,
        (m) => {
          const d = m.data || m;
          const c = COINS.indexOf(String(d.s || '').toLowerCase().replace(/usdt$/, ''));
          if (c < 0) return;
          const t = d.T || Date.now();
          if (t - (lastAt.get(c) || 0) < 250) return; // throttle: at most four per coin per second
          lastAt.set(c, t);
          onValue(t, +d.p, { coin: COINS[c], coords: [c] });
        },
        (e) => onError?.(failMsg('The coin stream', e)),
      );
    },
  },
  link: {
    id: 'link',
    label: 'Your link',
    live: true,
    note: 'Your own CSV / JSON link (time,value) or a wss:// stream of {t, value}.',
    step: null,
    start(onValue, { url, onError } = {}) {
      if (!url) {
        onError?.('Paste a link first.');
        return () => {};
      }
      if (/^wss?:\/\//i.test(url))
        return socket(
          url,
          (m) => {
            const t = Number(m.t ?? m.time ?? Date.now());
            onValue(t < 1e11 ? t * 1000 : t, Number(m.value ?? m.v ?? m), {});
          },
          (e) => onError?.(failMsg('That stream', e)),
        );
      let stop = false;
      fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' })
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((text) => {
          if (stop) return;
          const rows = parseSeries(text);
          const step = inferStep(rows);
          for (const [t, v] of rows) onValue(t, v, { step });
        })
        .catch((e) => !stop && onError?.(failMsg('That link', e)));
      return () => {
        stop = true;
      };
    },
  },
  file: {
    id: 'file',
    label: 'A file',
    live: false,
    note: 'A CSV or JSON file (time,value), up to 25 MB, read in this browser.',
    step: null,
    start(onValue, { file, onError } = {}) {
      if (!file) {
        onError?.('Pick a file first.');
        return () => {};
      }
      if (file.size > 25 * 1024 * 1024) {
        onError?.('That file is over 25 MB.');
        return () => {};
      }
      let stop = false;
      file
        .text()
        .then((text) => {
          if (stop) return;
          const rows = parseSeries(text);
          const step = inferStep(rows);
          for (const [t, v] of rows) onValue(t, v, { step });
        })
        .catch((e) => onError?.(`Could not read the file (${e.message}).`));
      return () => {
        stop = true;
      };
    },
  },
};

export const FEED_ORDER = ['sim', 'iss', 'quakes', 'weather', 'coins', 'link', 'file'];

/**
 * The last two minutes of values for "replay": a fixed ring buffer (O(1) push, O(cap) memory).
 */
export class ReplayRing {
  constructor(cap = 4096) {
    this.cap = cap;
    this.t = new Float64Array(cap);
    this.v = new Float64Array(cap);
    this.c = new Int16Array(cap);
    this.head = 0;
    this.size = 0;
  }
  push(t, v, coord = 0) {
    this.t[this.head] = t;
    this.v[this.head] = v;
    this.c[this.head] = coord;
    this.head = (this.head + 1) % this.cap;
    this.size = Math.min(this.cap, this.size + 1);
  }
  /** Values from the last `ms` (default two minutes), oldest first. O(size). */
  since(now, ms = 120000) {
    const out = [];
    for (let k = 0; k < this.size; k++) {
      const i = (this.head - this.size + k + this.cap) % this.cap;
      if (now - this.t[i] <= ms) out.push([this.t[i], this.v[i], this.c[i]]);
    }
    return out;
  }
  clear() {
    this.head = this.size = 0;
  }
}

export { iso };
