/**
 * Media handling for Omnistack, all in Node (no Python): what a file is (from its bytes, not only
 * its name), and, with ffmpeg (the ffmpeg-static package, or FFMPEG_PATH), video -> still frames
 * with timestamps + the sound track, audio -> mp3, and any picture -> a JPEG the vision models read.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const TEXT_MIME = /^(text\/|application\/(json|xml|x-ndjson|csv|x-yaml|yaml|javascript))/;
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/ogg': 'ogg', 'audio/flac': 'flac', 'audio/mp4': 'm4a', 'audio/webm': 'webm', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/x-msvideo': 'avi', 'application/pdf': 'pdf' };

/** Pictures every vision model takes as they are. */
export const VISION_MIME = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
/** Sound formats the speech-to-text services take as they are. */
export const SPEECH_MIME = new Set(['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/flac', 'audio/mp4', 'audio/webm']);

const at = (b, i, s) => b.length >= i + s.length && b.toString('latin1', i, i + s.length) === s;

/** Type from the first bytes: { kind: image|audio|video|pdf|text|other, mime } or null. */
export function magic(b) {
  if (!b?.length) return null;
  if (b[0] === 0x89 && at(b, 1, 'PNG')) return { kind: 'image', mime: 'image/png' };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { kind: 'image', mime: 'image/jpeg' };
  if (at(b, 0, 'GIF8')) return { kind: 'image', mime: 'image/gif' };
  if (at(b, 0, 'RIFF') && at(b, 8, 'WEBP')) return { kind: 'image', mime: 'image/webp' };
  if (at(b, 0, 'RIFF') && at(b, 8, 'WAVE')) return { kind: 'audio', mime: 'audio/wav' };
  if (at(b, 0, 'RIFF') && at(b, 8, 'AVI ')) return { kind: 'video', mime: 'video/x-msvideo' };
  if (at(b, 0, 'BM')) return { kind: 'image', mime: 'image/bmp' };
  if (at(b, 0, 'II*\0') || at(b, 0, 'MM\0*')) return { kind: 'image', mime: 'image/tiff' };
  if (at(b, 0, '%PDF')) return { kind: 'pdf', mime: 'application/pdf' };
  if (at(b, 0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return { kind: 'audio', mime: 'audio/mpeg' };
  if (at(b, 0, 'OggS')) return { kind: 'audio', mime: 'audio/ogg' };
  if (at(b, 0, 'fLaC')) return { kind: 'audio', mime: 'audio/flac' };
  if (at(b, 4, 'ftyp')) {
    const brand = b.toString('latin1', 8, 12);
    if (/^(heic|heix|mif1|msf1|avif)/.test(brand)) return { kind: 'image', mime: brand === 'avif' ? 'image/avif' : 'image/heic' };
    if (/^M4[AB] /.test(brand)) return { kind: 'audio', mime: 'audio/mp4' };
    if (brand === 'qt  ') return { kind: 'video', mime: 'video/quicktime' };
    return { kind: 'video', mime: 'video/mp4' };
  }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { kind: 'video', mime: 'video/webm' };
  return null;
}

/** What a file is: the declared type when it is specific, else its bytes, else its name. */
export function sniff(buf, declared = '', name = '') {
  const mime = String(declared || '').toLowerCase().split(';')[0].trim();
  const m = magic(buf);
  if (mime === 'application/pdf') return { kind: 'pdf', mime };
  if (/^(image|audio|video)\//.test(mime)) {
    // trust the family, but let the bytes correct the exact type (a .jpg that is really a PNG)
    const fam = mime.split('/')[0];
    if (m && m.kind === fam) return m;
    if (m && fam === 'audio' && m.kind === 'video') return { kind: 'audio', mime: m.mime.replace('video/', 'audio/') };
    return { kind: fam, mime };
  }
  if (TEXT_MIME.test(mime)) return { kind: 'text', mime };
  if (m) return m;
  if (/\.(txt|md|csv|json|xml|ya?ml|log|html?)$/i.test(name) || looksLikeText(buf)) return { kind: 'text', mime: 'text/plain' };
  return { kind: 'other', mime: mime || 'application/octet-stream' };
}

function looksLikeText(b) {
  if (!b?.length) return false;
  const s = b.subarray(0, 4096);
  let bad = 0;
  for (const c of s) if (c === 0 || (c < 9 && c !== 7)) bad++;
  return bad === 0;
}

// ------------------------------------------------------------------ ffmpeg

let cached;
/** The ffmpeg binary, or null when there is none (video and conversions are then skipped). */
export async function findFfmpeg() {
  if (cached !== undefined) return cached;
  const fromEnv = process.env.FFMPEG_PATH;
  if (fromEnv && existsSync(fromEnv)) return (cached = fromEnv);
  try {
    const p = (await import('ffmpeg-static')).default;
    if (p && existsSync(p)) return (cached = p);
  } catch {}
  return (cached = null);
}

function run(bin, args, timeoutMs = 120_000) {
  return new Promise((resolve) => {
    const p = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let err = '';
    const t = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.stderr.on('data', (d) => {
      if (err.length < 20_000) err += d;
    });
    p.on('error', (e) => {
      clearTimeout(t);
      resolve({ code: -1, err: e.message });
    });
    p.on('close', (code) => {
      clearTimeout(t);
      resolve({ code, err });
    });
  });
}

async function withTemp(buf, mime, fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'omnistack-'));
  try {
    const inp = path.join(dir, `in.${EXT[mime] || 'bin'}`);
    await writeFile(inp, buf);
    return await fn(dir, inp);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Length in seconds (from ffmpeg's own report), or null. */
export async function duration(bin, inp) {
  const { err } = await run(bin, ['-hide_banner', '-i', inp], 30_000);
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(err);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

/**
 * Video -> { frames: [{ data: jpeg Buffer, at: seconds }], audio: mp3 Buffer | null, seconds }.
 * Frames are spread evenly over the clip (at most `max`), up to `width` px wide.
 */
export async function splitVideo(bin, buf, mime, { max = 8, width = 1024 } = {}) {
  return withTemp(buf, mime, async (dir, inp) => {
    const seconds = await duration(bin, inp);
    const every = seconds ? Math.max(0.5, seconds / max) : 2;
    const vf = `fps=1/${every.toFixed(3)},scale='min(${width},iw)':-2`;
    await run(bin, ['-hide_banner', '-loglevel', 'error', '-i', inp, '-vf', vf, '-frames:v', String(max), '-q:v', '4', path.join(dir, 'f_%03d.jpg')]);
    const names = (await readdir(dir)).filter((n) => /^f_\d+\.jpg$/.test(n)).sort();
    const frames = [];
    for (const [i, n] of names.entries()) frames.push({ data: await readFile(path.join(dir, n)), at: Math.round(i * every * 10) / 10 });
    const out = path.join(dir, 'sound.mp3');
    const a = await run(bin, ['-hide_banner', '-loglevel', 'error', '-i', inp, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', '-f', 'mp3', out]);
    const audio = a.code === 0 && existsSync(out) ? await readFile(out) : null;
    return { frames, audio: audio?.length > 1000 ? audio : null, seconds };
  });
}

/** Any sound file -> 16 kHz mono mp3 (for speech-to-text), or null. */
export async function toMp3(bin, buf, mime) {
  return withTemp(buf, mime, async (dir, inp) => {
    const out = path.join(dir, 'out.mp3');
    const r = await run(bin, ['-hide_banner', '-loglevel', 'error', '-i', inp, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', '-f', 'mp3', out]);
    return r.code === 0 && existsSync(out) ? readFile(out) : null;
  });
}

/** Any picture (HEIC, TIFF, BMP, huge PNG...) -> a JPEG at most `width` px wide, or null. */
export async function toJpeg(bin, buf, mime, { width = 1568 } = {}) {
  return withTemp(buf, mime, async (dir, inp) => {
    const out = path.join(dir, 'out.jpg');
    const r = await run(bin, ['-hide_banner', '-loglevel', 'error', '-i', inp, '-vf', `scale='min(${width},iw)':-2`, '-frames:v', '1', '-q:v', '3', out]);
    return r.code === 0 && existsSync(out) ? readFile(out) : null;
  });
}
