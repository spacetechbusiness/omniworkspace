/**
 * What the AI knows about this app, built from the app itself every time: the lessons (one per
 * feature, with what to say and what to show with your hands), the gesture guide, the voice command
 * list and the agent's own tools. Nothing here is written twice: a feature added to the lessons or a
 * phrase added to COMMAND_HELP is known to every agent on its next run.
 *
 *   capabilitySummary({tools})  a compact overview that goes into every agent's instructions
 *   appGuide(topic)             the full lesson for one feature (or the list of topics), for the
 *                               read-only tool app_guide
 */
import { COMMAND_HELP } from '@omni/hands-voice';
import { LESSONS, GESTURE_GUIDE, lessonFor } from '../learn/content.js';

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** One short line per feature: "calendar (Calendar …): say "…", "…"". */
export function capabilitySummary({ tools = [] } = {}) {
  const features = LESSONS.map((l) => `- ${l.id}: ${l.title}. Say: ${(l.say || []).slice(0, 3).map((s) => `"${s}"`).join(', ')}${l.hands?.length ? `. Hands: ${clip(l.hands[0], 70)}` : ''}`);
  const gestures = GESTURE_GUIDE.map(([g, w]) => `${g} = ${w}`).join('; ');
  const toolLine = tools.length ? `\nYour tools: ${tools.map((t) => t.name).join(', ')}.` : '';
  return `What this app can do (${LESSONS.length} features; call app_guide with a feature id for its full steps):
${features.join('\n')}
Hand gestures: ${gestures}.
Anything a person can say, you can do with run_command (same words, e.g. "new document", "schedule a meeting with Alex tomorrow at 3pm", "export to excel"). Voice owns meaning, hands own space: you act through commands, never by imitating gestures.${toolLine}`;
}

/** The full guide for a topic (a feature id, a word, or "" for the index). */
export function appGuide(topic = '') {
  const t = String(topic || '').trim().toLowerCase();
  if (!t || /^(all|index|list|features|everything|help)$/.test(t)) {
    return `Features: ${LESSONS.map((l) => `${l.id} (${l.title})`).join(', ')}.\nAlso: "gestures" for every hand gesture, "voice" for every voice command.`;
  }
  if (/^(voice|commands|voice commands|say)$/.test(t)) return `Voice commands (say or type; run_command takes the same words):\n${COMMAND_HELP.map(([say, what]) => `- ${say}: ${what}`).join('\n')}`;
  if (/^(gestures?|hands?|hand gestures)$/.test(t)) return `Hand gestures (the person's camera; you cannot make them, but you can tell the person):\n${GESTURE_GUIDE.map(([g, w]) => `- ${g}: ${w}`).join('\n')}`;
  const id = LESSONS.some((l) => l.id === t) ? t : lessonFor(t);
  const l = LESSONS.find((x) => x.id === id);
  if (!l) {
    const hits = COMMAND_HELP.filter(([say, what]) => `${say} ${what}`.toLowerCase().includes(t)).slice(0, 8);
    return hits.length ? `No feature called "${topic}". Voice commands that mention it:\n${hits.map(([s, w]) => `- ${s}: ${w}`).join('\n')}` : `No feature called "${topic}". ${appGuide('')}`;
  }
  return [
    `${l.title} (${l.id}, ${l.pack} pack)`,
    l.what,
    l.steps?.length && `Steps:\n${l.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`,
    l.say?.length && `Say:\n${l.say.map((s) => `- "${s}"`).join('\n')}`,
    l.hands?.length && `Hands:\n${l.hands.map((s) => `- ${s}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * Commands that remove, reset or reject: even a fully autonomous agent asks before these, as voice
 * to action does ("anything that removes or rejects still needs you to say it").
 */
export const DESTRUCTIVE = /\b(delete|remove|reset|wipe|erase|clear (?:everything|all|completed)|close (?:all|everything|others)|reject|revoke|forget)\b/i;
/** Does this tool call need the person even in autonomous mode? */
export function needsPerson(call, tool) {
  if (tool?.consent) return true;
  const text = JSON.stringify(call?.input || {});
  return Boolean(tool?.mutates) && DESTRUCTIVE.test(text);
}

/** Added to an agent's instructions in autonomous mode. */
export const AUTONOMY_NOTE = 'You are fully autonomous: plan the whole job, then carry it out step by step with your tools without asking the person to confirm, checking the board (get_workspace) after each change, until the outcome is met. Only removing, resetting or rejecting things, and connecting new servers, wait for the person.';
