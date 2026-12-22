/**
 * Demo datasets. The sales table is ~2.6 MB of CSV: most columns follow rules (dates repeat per
 * day, regions/channels/products cycle, prices are fixed per product, promotions are exceptions),
 * and one sensor column is noisy on purpose so the compression report stays honest.
 */
const REGIONS = ['North', 'South', 'East', 'West'];
const CHANNELS = ['online', 'store'];
const PRODUCTS = ['Atlas', 'Beacon', 'Comet', 'Delta', 'Echo', 'Flux', 'Gamma', 'Halo'];
const PRICES = [12.5, 19.99, 7.25, 49, 3.5, 24.75, 99.9, 15];

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function salesCSV(days = 900) {
  const r = rng(2026);
  const lines = ['order_id,date,region,channel,product,units,unit_price,revenue,temperature'];
  const start = Date.UTC(2025, 0, 1);
  let id = 100001;
  for (let d = 0; d < days; d++) {
    const date = new Date(start + d * 86400000).toISOString().slice(0, 10);
    const promo = d % 97 === 13;
    const temp = 18 + 9 * Math.sin((2 * Math.PI * d) / 365);
    for (let g = 0; g < REGIONS.length; g++) {
      for (let c = 0; c < CHANNELS.length; c++) {
        for (let p = 0; p < PRODUCTS.length; p++) {
          const units = 10 + p * 2 + c * 5 + (promo && p === 3 ? 40 : 0);
          const price = PRICES[p];
          const revenue = (Math.round(units * price * 100) / 100).toFixed(2);
          const t = (temp + (r() - 0.5) * 2 + g).toFixed(1);
          lines.push(`${id++},${date},${REGIONS[g]},${CHANNELS[c]},${PRODUCTS[p]},${units},${price},${revenue},${t}`);
        }
      }
    }
  }
  return lines.join('\n') + '\n';
}

/** A small sensor log with quadratic warm-up, a plateau and glitches (exceptions). */
export function sensorCSV(n = 5000) {
  const lines = ['tick,phase,reading'];
  for (let i = 0; i < n; i++) {
    let v;
    if (i < 1000) v = (i * i) / 100;
    else if (i < 3000) v = 10000;
    else v = 10000 - (i - 3000) * 3;
    if (i % 733 === 400) v = -1;
    lines.push(`${i},${i < 1000 ? 'warmup' : i < 3000 ? 'steady' : 'cooldown'},${v}`);
  }
  return lines.join('\n') + '\n';
}

export const VIRTUAL_PRESETS = [
  { label: 'AP · 10¹² rows', spec: 'AP 5 3 1e12' },
  { label: 'Cycle · 10⁹ rows', spec: 'CYC 3,1,4,1,5,9,2,6 1e9' },
  { label: 'Triangular · 10⁶', spec: 'POLY 0,1,1 1e6' },
  { label: 'Harmonic · 10⁹', spec: 'HP 1 1 1e9' },
];
