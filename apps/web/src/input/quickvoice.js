/**
 * Fast voice: which live (not yet final) words are already a whole command.
 *
 * Browsers mark a phrase final 0.5 to 1 s after the speaker stops. Short commands that cannot
 * grow into something else run as soon as their live words hold still (VoiceController waits
 * about 220 ms): "punch it", "open notes", "close calendar", "show apps", "undo", "zoom in",
 * "next screen", "voice off". Anything that takes content (a note, a task, a meeting, "new
 * document called …", "add new screen called …") waits for the final words, so nothing runs
 * twice or half-heard. Pure functions: unit-tested in test/quickvoice.test.js.
 */
import { parseCommand } from '@omni/hands-voice';

const QUICK = new Set(['launch', 'ship', 'window', 'dock', 'undo', 'redo', 'zoom', 'focus', 'arrange', 'voice', 'hands', 'help', 'tour']);
const MAX_WORDS = 5;

/** The command these live words already are, or null (wait for the final words). */
export function quickCommand(words) {
  const text = String(words || '').trim();
  if (!text || text.split(/\s+/).length > MAX_WORDS) return null;
  let r;
  try {
    r = parseCommand(text);
  } catch {
    return null;
  }
  if (!r || (r.confidence ?? 0) < 0.85) return null;
  if (QUICK.has(r.intent)) return r;
  // opening an app that is already a whole command ("open notes"), not making a new, named one
  if (r.intent === 'open' && r.reuse && r.kind) return r;
  // moving between screens and pages; adding one may still get a name ("add a screen called …")
  if (r.intent === 'screen' && (r.op === 'next' || r.op === 'prev')) return r;
  return null;
}

/** Is the final phrase the same command the live words already ran? Then it is not run again. */
export function sameCommand(early, finalText) {
  let r;
  try {
    r = parseCommand(String(finalText || '').trim());
  } catch {
    return false;
  }
  if (!r || r.intent !== early.intent) return false;
  for (const k of ['kind', 'op', 'dir', 'open', 'on', 'level', 'mode']) if ((r[k] ?? null) !== (early[k] ?? null)) return false;
  return true;
}
