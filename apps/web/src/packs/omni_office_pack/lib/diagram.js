/**
 * Drawing a { nodes, edges } diagram on a 2D canvas (the whiteboard's diagram layer). Node
 * coordinates are centres in diagram space; diagramFit maps them into the canvas with a margin.
 */

const SIZE = { box: [150, 54], process: [150, 54], decision: [130, 76], terminator: [140, 46], io: [150, 52], store: [140, 58], wide: [260, 54], component: [160, 60], interface: [120, 44], actor: [90, 78], lifeline: [120, 48], message: [150, 40], entity: [150, 70] };
const sizeOf = (n) => SIZE[n.shape] || SIZE.box;

export function diagramBounds(d) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const n of d.nodes) {
    const [w, h] = sizeOf(n);
    x0 = Math.min(x0, n.x - w / 2);
    x1 = Math.max(x1, n.x + w / 2);
    y0 = Math.min(y0, n.y - h / 2);
    y1 = Math.max(y1, n.y + h / 2);
  }
  return { x0, y0, x1, y1 };
}

/** { k, ox, oy }: canvas = diagram * k + offset, the whole diagram visible (never larger than 1:1). */
export function diagramFit(d, W, H, margin = 24) {
  const b = diagramBounds(d);
  const k = Math.min(1, (W - 2 * margin) / Math.max(1, b.x1 - b.x0), (H - 2 * margin) / Math.max(1, b.y1 - b.y0));
  return { k, ox: W / 2 - ((b.x0 + b.x1) / 2) * k, oy: H / 2 - ((b.y0 + b.y1) / 2) * k };
}

export function hitNode(d, fit, px, py) {
  for (let i = d.nodes.length - 1; i >= 0; i--) {
    const n = d.nodes[i];
    const [w, h] = sizeOf(n);
    const cx = n.x * fit.k + fit.ox;
    const cy = n.y * fit.k + fit.oy;
    if (Math.abs(px - cx) <= (w * fit.k) / 2 && Math.abs(py - cy) <= (h * fit.k) / 2) return n;
  }
  return null;
}

/** Where the segment from the centre towards (tx, ty) leaves the node's box (good enough for all shapes). */
function exitPoint(n, tx, ty) {
  const [w, h] = sizeOf(n);
  const dx = tx - n.x;
  const dy = ty - n.y;
  if (!dx && !dy) return [n.x, n.y];
  const s = Math.min(w / 2 / Math.abs(dx || 1e-9), h / 2 / Math.abs(dy || 1e-9));
  return [n.x + dx * s, n.y + dy * s];
}

function wrap(g, text, maxW) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (g.measureText(t).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

const FILL = { decision: '#fff4d6', terminator: '#dff7e8', io: '#e6f0ff', store: '#efe8ff', actor: '#ffffff', entity: '#fdeef4', component: '#e8f7ff', interface: '#f1f5f9', message: '#ffffff' };

export function drawDiagram(g, d, fit, { ink = '#1d2a4d', accent = '#1e88e5' } = {}) {
  g.save();
  g.translate(fit.ox, fit.oy);
  g.scale(fit.k, fit.k);
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  g.lineWidth = 1.6;
  g.font = '12px system-ui, sans-serif';
  // connectors first, under the shapes
  for (const e of d.edges) {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (!a || !b) continue;
    const [x0, y0] = exitPoint(a, b.x, b.y);
    const [x1, y1] = exitPoint(b, a.x, a.y);
    g.strokeStyle = accent;
    g.fillStyle = accent;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    const ang = Math.atan2(y1 - y0, x1 - x0);
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x1 - 10 * Math.cos(ang - 0.4), y1 - 10 * Math.sin(ang - 0.4));
    g.lineTo(x1 - 10 * Math.cos(ang + 0.4), y1 - 10 * Math.sin(ang + 0.4));
    g.closePath();
    g.fill();
    if (e.label) {
      const mx = (x0 + x1) / 2;
      const my = (y0 + y1) / 2;
      const tw = g.measureText(e.label).width + 8;
      g.fillStyle = '#ffffff';
      g.fillRect(mx - tw / 2, my - 9, tw, 18);
      g.fillStyle = accent;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(e.label, mx, my);
    }
  }
  for (const n of d.nodes) {
    const [w, h] = sizeOf(n);
    const x = n.x - w / 2;
    const y = n.y - h / 2;
    g.fillStyle = FILL[n.shape] || '#ffffff';
    g.strokeStyle = ink;
    g.beginPath();
    switch (n.shape) {
      case 'decision':
        g.moveTo(n.x, y);
        g.lineTo(x + w, n.y);
        g.lineTo(n.x, y + h);
        g.lineTo(x, n.y);
        g.closePath();
        break;
      case 'terminator':
        g.roundRect(x, y, w, h, h / 2);
        break;
      case 'io':
        g.moveTo(x + 14, y);
        g.lineTo(x + w, y);
        g.lineTo(x + w - 14, y + h);
        g.lineTo(x, y + h);
        g.closePath();
        break;
      case 'store':
        g.ellipse(n.x, y + 8, w / 2, 8, 0, 0, Math.PI * 2);
        g.moveTo(x, y + 8);
        g.lineTo(x, y + h - 8);
        g.ellipse(n.x, y + h - 8, w / 2, 8, 0, Math.PI, 0, true);
        g.lineTo(x + w, y + 8);
        break;
      case 'actor':
        g.arc(n.x, y + 12, 11, 0, Math.PI * 2);
        g.moveTo(n.x, y + 23);
        g.lineTo(n.x, y + h - 26);
        g.moveTo(n.x - 18, y + 32);
        g.lineTo(n.x + 18, y + 32);
        g.moveTo(n.x, y + h - 26);
        g.lineTo(n.x - 14, y + h - 12);
        g.moveTo(n.x, y + h - 26);
        g.lineTo(n.x + 14, y + h - 12);
        break;
      case 'message':
        g.moveTo(x, y + h - 4);
        g.lineTo(x + w, y + h - 4);
        break;
      default:
        g.roundRect(x, y, w, h, n.shape === 'process' || n.shape === 'box' ? 6 : 2);
    }
    if (n.shape !== 'actor' && n.shape !== 'message') g.fill();
    g.stroke();
    if (n.shape === 'component') {
      g.strokeRect(x - 6, y + 12, 12, 8);
      g.strokeRect(x - 6, y + 28, 12, 8);
    }
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const lines = wrap(g, n.label, w - 16);
    const ty = n.shape === 'actor' ? y + h + 8 : n.y - ((lines.length - 1) * 14) / 2;
    lines.forEach((l, i) => g.fillText(l, n.x, ty + i * 14));
  }
  g.restore();
}
