/**
 * Live view, the parts with no camera: how big a frame to send, whether the scene changed enough
 * to look again, and what to ask Omnistack. Kept small so a look is fast:
 *   - frames are scaled to at most 768 px on the long side and sent as JPEG (about 40-80 kB)
 *   - live mode compares 32×24 grey thumbnails and sends only when the view really changed
 *   - one request at a time; a new look while one is out waits (never queues up)
 */
export const SEND_MAX = 768;
export const JPEG_QUALITY = 0.72;
export const THUMB = { w: 32, h: 24 };
export const CHANGE = 0.12; // mean absolute difference (0..1) that counts as a new scene

/** Scale (w, h) so the long side is at most max, keeping the shape. */
export function fitSize(w, h, max = SEND_MAX) {
  if (!w || !h) return { w: 0, h: 0 };
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

/** RGBA pixels -> grey 0..1 values (one per pixel). */
export function toGrey(rgba) {
  const out = new Float32Array(rgba.length / 4);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j++) out[j] = (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) / 255;
  return out;
}

/** Mean absolute difference of two grey thumbnails (1 when there is nothing to compare). */
export function frameDiff(a, b) {
  if (!a || !b || a.length !== b.length || !a.length) return 1;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
}

/** What a spoken question asks for: read text, translate, identify, or describe. */
export function lookKind(q) {
  const t = String(q || '').toLowerCase();
  if (/\b(read|what does (?:it|this|that) say|text)\b/.test(t)) return 'read';
  if (/\btranslat/.test(t)) return 'translate';
  if (/\b(what (?:is|are) (?:this|that|these|those)|identify|which|who)\b/.test(t)) return 'identify';
  return 'describe';
}

const ASK = {
  read: 'Read out the text you can see in this picture, exactly, in reading order. If there is no text, say so in one line.',
  translate: 'Read the text in this picture and translate it into English. Give the translation only.',
  identify: 'Say what the main thing in this picture is, in one or two short sentences.',
  describe: 'Describe what is in view in two short sentences, the most useful things first.',
  live: 'This is a live camera view. In one short sentence, say what is in view now. If nothing important, reply: nothing new.',
};

/** The text sent with a frame. The question as said comes first, then what to do. */
export function lookPrompt(question, kind = lookKind(question)) {
  const q = String(question || '').trim();
  return [
    '[System]',
    `You are the eyes of someone wearing smart glasses or holding a phone camera. ${ASK[kind] || ASK.describe} Speak naturally; no lists, no markdown.`,
    '',
    '[Request]',
    q || (kind === 'live' ? 'What is in view now?' : 'What am I looking at?'),
  ].join('\n');
}

/** "nothing new" answers in live mode are not spoken. */
export const isQuiet = (text) => /^\s*nothing new\.?\s*$/i.test(String(text || ''));
