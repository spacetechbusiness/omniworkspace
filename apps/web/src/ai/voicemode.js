/**
 * Voice mode, the parts with no screen: which outputs a spoken turn asks Omnistack for, the prompt
 * for one turn of the conversation, and the phrases that end the conversation.
 *
 *   outputsFor('draw me a red rocket', {speak: true})  -> ['text', 'audio', 'image']
 *   turnPrompt(history, 'and a blue one?')             -> '[System]…[Conversation]…[Request]\nand a blue one?'
 */

/** Words that ask for a picture or a video (said in the turn itself). */
const IMAGE_WORDS = /\b(?:draw|drawing|sketch|paint|painting|illustrat\w*|picture|image|photo|poster|logo|diagram|show me (?:a|an|what|how)|what does .+ look like)\b/i;
const VIDEO_WORDS = /\b(?:video|clip|animation|animate|animated|movie|film)\b/i;

/** Phrases that end voice mode instead of going to Omnistack. */
export const STOP_PHRASE = /^(?:(?:please\s+)?(?:stop|end|exit|leave|close|quit)\s+(?:the\s+)?(?:voice mode|conversation|talking|chat)|(?:good ?bye|bye)(?:\s+omnistack)?|that'?s all(?: for now)?)[.!]?$/i;

/**
 * The outputs for one turn. prefs: {speak (audio reply, default on), image: 'auto'|'always'|'never',
 * video: 'auto'|'always'|'never'}. Text always comes back: it is the transcript.
 */
export function outputsFor(text, { speak = true, image = 'auto', video = 'auto' } = {}) {
  const out = ['text'];
  if (speak) out.push('audio');
  const t = String(text || '');
  if (image === 'always' || (image === 'auto' && IMAGE_WORDS.test(t) && !VIDEO_WORDS.test(t))) out.push('image');
  if (video === 'always' || (video === 'auto' && VIDEO_WORDS.test(t))) out.push('video');
  return out;
}

const SYSTEM = 'You are Omnistack, talking with the user in a live voice conversation. Answer the latest request naturally and briefly (two to four short sentences) so it sounds good read aloud: no lists, no markdown, no code unless asked. If a picture or video is being made, describe in one sentence what it shows.';

/**
 * The text Omnistack gets for one turn: the last few turns (newest last, at most maxChars of them)
 * and the request. history: [{role: 'user'|'ai', text}].
 */
export function turnPrompt(history, text, { maxTurns = 8, maxChars = 4000 } = {}) {
  const lines = [];
  let used = 0;
  for (const m of [...history].reverse().slice(0, maxTurns)) {
    if (!m?.text || (m.role !== 'user' && m.role !== 'ai')) continue;
    const line = `${m.role === 'user' ? 'User' : 'Omnistack'}: ${String(m.text).replace(/\s+/g, ' ').trim()}`;
    if (used + line.length > maxChars) break;
    used += line.length;
    lines.unshift(line);
  }
  return [`[System]\n${SYSTEM}`, lines.length ? `[Conversation]\n${lines.join('\n')}` : '', `[Request]\n${String(text).trim()}`].filter(Boolean).join('\n\n');
}
