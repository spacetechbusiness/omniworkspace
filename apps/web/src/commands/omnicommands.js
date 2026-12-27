/**
 * Voice to action through Omnistack: a sentence the exact rules could not split into actions goes
 * to Omnistack with the commands this app understands; Omnistack answers one command per line, and
 * every line goes back through the app's own parser (parseCommand), so Omnistack can only ask for
 * things a person could have said. Lines that do not parse, or that would remove or reject
 * something, are not run from a model's reading.
 */
import { parseCommand } from '@omni/hands-voice';

/** The commands Omnistack may answer with (forms the parser reads exactly). */
export const COMMAND_FORMS = [
  'add task <what to do>',
  'take a note <text>',
  'sticky note saying <text>',
  'schedule a meeting with <name> <day> at <time>',
  'set a timer for <n> minutes',
  'remind me to <what> <day> at <time>',
  'show my agenda',
  'mark task <n> done',
  'open calendar',
  'open tasks',
  'open notepad',
  'new document',
  'new spreadsheet',
  'new slides',
  'new whiteboard',
  'what time is it',
  'arrange windows',
  'learn about <feature>',
  '<theme name> theme (universe, galaxy, nebula, aurora, black hole, light)',
];

/** The prompt for one sentence. The mock and the real Omnistack both see "Sentence: "…"" last. */
export function actionPrompt(sentence, { now = new Date() } = {}) {
  return [
    'You turn one spoken sentence into commands for Omni Workspace (a board with notes, tasks, a calendar and office apps).',
    'Reply with the commands only, one per line, each written exactly in one of these forms, in the order they should happen. No numbering, no quotes, no explanation. If no command fits, reply NONE.',
    ...COMMAND_FORMS.map((f) => `- ${f}`),
    `Today is ${now.toDateString()}.`,
    `Sentence: "${String(sentence).replace(/"/g, "'").trim()}"`,
  ].join('\n');
}

/** Omnistack's reply -> command lines (bullets, numbers and quotes stripped; at most 6). */
export function readCommands(reply) {
  return String(reply || '')
    .split('\n')
    .map((l) => l.trim().replace(/^(?:[-*•]|\d+[.)])\s*/, '').replace(/^["'`]+|["'`.]+$/g, '').trim())
    .filter((l) => l && !/^none$/i.test(l) && l.length < 200)
    .slice(0, 6);
}

/**
 * Lines -> actions the batch runner takes ({clause, intent}), plus what was dropped and why.
 * risky: intents that remove or reject (never run from a model's reading).
 */
export function toActions(lines, { columns = [], risky = new Set() } = {}) {
  const actions = [];
  const dropped = [];
  for (const clause of lines) {
    const intent = parseCommand(clause, { columns });
    if (!intent || ['none', 'dictate', 'ask', 'clarify'].includes(intent.intent)) dropped.push({ clause, why: 'not a command' });
    else if (risky.has(intent.intent)) dropped.push({ clause, why: 'removes or rejects something: say it yourself' });
    else actions.push({ clause, intent });
  }
  return { actions, dropped };
}
