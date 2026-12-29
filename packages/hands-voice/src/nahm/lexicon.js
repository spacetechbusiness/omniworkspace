/**
 * NAHM lexicon: the expected-intent grammar of Omni Workspace.
 *
 * Every action the app can take is one class here. A class lists the ways people ask for it:
 * verb synonyms, object synonyms, sentence forms and slot examples (people, days, times, notes).
 * expandLexicon() multiplies them out, with polite openings and closings, into tens of thousands
 * of phrases: the training set of the neural intent model (model.js) and a test set for the rule
 * parser. Each class also has one canonical sentence that parseCommand (commands.js) reads to
 * exactly that intent, so a phrase the model recognises can be rewritten into a form the rule
 * parser fills the slots of.
 *
 * Generation is lazy (a generator) and each class is sampled with a coprime stride over its
 * whole combination space, so any cap still covers every verb, object and form evenly.
 */

export const SLOTS = {
  person: ['Priya', 'Sam', 'Alex', 'John', 'the team', 'Maria', 'Ken', 'Ravi', 'my manager', 'the client'],
  day: ['tomorrow', 'today', 'on friday', 'next monday', 'on the 28th', 'on December 30', 'day after tomorrow', 'this evening', 'on tuesday', 'next week'],
  time: ['at 3 pm', 'at half past 10', 'at 9 am', 'at noon', 'at 4:30 pm', 'at 3 pm IST', 'at 10 London time', 'at quarter to 5', 'at 11 am', 'at 2 pm'],
  topic: ['the budget', 'the launch', 'hiring', 'the roadmap', 'q3 plans', 'the design review', 'pricing'],
  text: ['buy milk', 'the vendor called', 'call the bank', 'send the slides to John', 'pay rent', 'book flights', 'review the contract', 'water the plants', 'renew the passport', 'email the invoice'],
  n: ['2', '5', '10', '15', '30', '3', '20'],
  pack: ['office', 'ai', 'ar', 'assist', 'virtual'],
  feed: ['iss', 'earthquakes', 'weather', 'bitcoin prices', 'the space station', 'crypto'],
  lesson: ['calendar', 'gestures', 'packs', 'screens', 'tasks', 'the whiteboard'],
  column: ['revenue', 'price', 'units', 'temperature'],
};

/** Polite openings and closings that carry no meaning (people say them anyway). */
export const OPENINGS = ['', 'please ', 'can you ', 'could you ', 'hey omni ', 'i want to ', 'would you ', 'okay ', 'i would like to ', 'go ahead and '];
export const CLOSINGS = ['', ' please', ' now', ' for me', ' thanks'];

const OPEN_VERBS = ['open', 'show', 'launch', 'bring up', 'pop open', 'start', 'give me', 'get me', 'fire up', 'pull up'];
const NEW_VERBS = ['new', 'open', 'create', 'start', 'make', 'give me', 'pop open', 'bring up'];

/** Shorthand for "open an app" classes. */
const openApp = (kind, objects, canonical, verbs = OPEN_VERBS) => ({ id: `open:${kind}`, match: { intent: 'open', kind }, canonical, prefix: 'open ', verbs, objects, forms: ['{v} {o}', '{v} the {o}', '{v} my {o}', '{v} {o} app', '{v} up {o}'] });
/** Shorthand for slot-free commands said in a handful of fixed ways. */
const fixed = (id, match, canonical, phrases) => ({ id, match, canonical, prefix: '', fixed: phrases });

/**
 * The grammar. Fields:
 *   id         class label (unique)
 *   match      the fields parseCommand must return for this class
 *   canonical  one sentence parseCommand reads as `match` (slots filled from SLOTS[...][0])
 *   prefix     what to put in front of the rest of a sentence so the rule parser can fill the slots
 *   verbs / objects / forms   the combinations; forms use {v}, {o} and {slot} tokens
 *   fixed      for slot-free classes: the phrases themselves
 */
export const INTENT_GRAMMAR = [
  // ---- core apps
  openApp('note', ['notepad', 'notes', 'note pad', 'notes app', 'jotter', 'scratch pad'], 'open notepad'),
  openApp('sticky', ['sticky note', 'sticky', 'post-it', 'stickies', 'sticky notes'], 'new sticky note', NEW_VERBS),
  openApp('tasks', ['tasks', 'task list', 'to do list', 'todo list', 'checklist', 'to dos'], 'open tasks'),
  openApp('calendar', ['calendar', 'calendar app', 'diary', 'planner', 'meeting calendar', 'calender'], 'open calendar'),
  // ---- office pack apps
  openApp('doc', ['document', 'doc', 'word document', 'report', 'docs', 'letter'], 'new document', NEW_VERBS),
  openApp('sheet', ['spreadsheet', 'sheet', 'excel sheet', 'table', 'workbook', 'excel'], 'new sheet', NEW_VERBS),
  openApp('slides', ['presentation', 'slides', 'deck', 'slide deck', 'powerpoint'], 'new presentation', NEW_VERBS),
  openApp('whiteboard', ['whiteboard', 'canvas', 'sketchpad', 'white board', 'sketch'], 'new whiteboard', NEW_VERBS),
  openApp('chart', ['chart', 'graph', 'plot'], 'new chart', NEW_VERBS),
  openApp('templates', ['templates', 'template library', 'business templates', 'product templates'], 'open templates'),
  openApp('assistant', ['assistant', 'guide', 'helper'], 'open assistant'),
  openApp('vlattice', ['virtual lattice', 'live lattice', 'virtual omni'], 'open virtual lattice'),
  openApp('aistudio', ['ai studio', 'ai settings', 'api keys', 'mcp servers'], 'open ai studio', ['open', 'show', 'bring up', 'pull up', 'go to']),
  openApp('liveview', ['live view', 'live camera', 'camera view', 'vision mode'], 'open live view', ['open', 'start', 'show', 'launch']),
  openApp('signtalk', ['sign talk', 'sign language', 'sign mode', 'hand talk', 'gesture talk'], 'open sign talk', ['open', 'start', 'begin', 'launch', 'enter']),
  openApp('voicemode', ['voice mode', 'voice chat', 'voice conversation', 'talk mode', 'conversation mode'], 'voice mode', ['open', 'start', 'begin', 'launch', 'enter']),
  { id: 'open:twin', match: { intent: 'open', kind: 'twin' }, canonical: 'open my twin', prefix: 'open ', verbs: ['open', 'show', 'start', 'bring up', 'pull up', 'wake up'], objects: ['twin', 'digital twin', 'avatar', 'digital double', 'digital me'], forms: ['{v} my {o}', '{v} the {o}', '{v} {o}'] },
  { id: 'open:ar3d', match: { intent: 'open', kind: 'ar3d' }, canonical: 'open ar studio', prefix: '', verbs: ['open', 'show', 'start', 'launch'], objects: ['ar studio', '3d studio', 'hologram', 'ar', 'augmented reality'], forms: ['{v} {o}', '{v} the {o}', 'photo to 3d', 'make a photo into 3d', 'turn my photo into a hologram'] },
  { id: 'kaggle', match: { intent: 'kaggle' }, canonical: 'open kaggle', prefix: '', verbs: ['open', 'show', 'browse'], objects: ['kaggle', 'my kaggle', 'kaggle notebooks', 'kaggle competitions', 'kaggle datasets'], forms: ['{v} {o}'] },
  { id: 'open:import', match: { intent: 'open', kind: 'import' }, canonical: 'open import', prefix: '', verbs: ['open', 'show', 'start'], objects: ['import', 'data import', 'csv import', 'file upload'], forms: ['{v} {o}', 'import a csv', 'upload a file', 'load a csv file'] },

  // ---- calendar
  {
    id: 'schedule',
    match: { intent: 'schedule' },
    canonical: 'schedule a meeting with {person} {day} {time}',
    prefix: 'schedule ',
    verbs: ['schedule', 'book', 'set up', 'plan', 'arrange', 'organise', 'line up', 'fix', 'put in'],
    objects: ['a meeting', 'a call', 'a sync', 'a review', 'an appointment', 'a catch up', 'an interview', 'a standup', 'a one on one'],
    forms: ['{v} {o} with {person} {day} {time}', '{v} {o} {day} {time}', '{v} {o} about {topic} {day}', '{v} {o} with {person} about {topic} {time}', 'i have {o} with {person} {day} {time}', '{v} {o} with {person} {time} {day}'],
  },
  { id: 'agenda', match: { intent: 'agenda' }, canonical: 'my agenda {day}', prefix: 'my agenda ', verbs: ['show', 'read', 'tell me', 'what is', 'check'], objects: ['my agenda', 'my schedule', 'my calendar', 'my day'], forms: ['{v} {o} {day}', '{v} {o}', 'whats on {day}', 'what is on {day}', 'next meeting', 'upcoming meetings'] },
  { id: 'freeslot', match: { intent: 'freeslot' }, canonical: 'find a free slot {day}', prefix: 'find a free slot ', verbs: ['find', 'look for', 'get', 'search for', 'show me'], objects: ['a free slot', 'free time', 'a free time slot', 'an available slot'], forms: ['{v} {o} {day}', '{v} {o} {day} for {n} minutes', 'when am i free {day}'] },
  { id: 'unschedule', match: { intent: 'unschedule' }, canonical: 'cancel the meeting with {person}', prefix: 'cancel the meeting ', verbs: ['cancel', 'delete', 'remove'], objects: ['the meeting', 'the call', 'the event', 'meeting', 'call'], forms: ['{v} {o} with {person}', '{v} {o} about {topic}', '{v} {o}'] },
  fixed('meetapprove', { intent: 'meetapprove' }, 'approve meeting', ['approve meeting', 'approve the meeting', 'confirm the meeting', 'book it', 'yes book it', 'book that meeting', 'yes book that', 'book the meeting', 'yes book that meeting', 'go ahead and book it', 'that is fine book it', 'looks good book it', 'approve the booking', 'accept the appointment', 'confirm the booking', 'ok the meeting', 'approve all meetings', 'confirm that meeting', 'yes confirm the call']),
  fixed('meetreject', { intent: 'meetreject' }, 'reject the meeting', ['reject the meeting', 'decline the meeting', 'discard the booking', 'dont book it', 'do not book that', 'drop the meeting', 'reject that booking', 'decline the call', 'discard the pending meeting']),

  // ---- tasks
  { id: 'task', match: { intent: 'task' }, canonical: 'add task {text}', prefix: 'add task ', verbs: ['add task', 'new task', 'add a task', 'create a task', 'remind me to', 'add to my to do list', 'put on my list', 'add a to do', 'todo'], objects: [''], forms: ['{v} {text}', '{v} {text} {day}', '{v} {text} by {day}', 'i need to {text}', 'dont forget to {text}', 'i have to {text} {day}'] },
  { id: 'taskdone', match: { intent: 'taskdone' }, canonical: 'complete task {n}', prefix: 'complete task ', verbs: ['complete', 'finish', 'tick off', 'check off', 'mark'], objects: ['task'], forms: ['{v} {o} {n}', '{v} {o} number {n}', 'mark {o} {n} as done', '{v} {o} {n} as done'] },
  { id: 'taskdelete', match: { intent: 'taskdelete' }, canonical: 'delete task {n}', prefix: 'delete task ', verbs: ['delete', 'remove', 'drop', 'erase'], objects: ['task', 'the task'], forms: ['{v} {o} {n}', '{v} {o} number {n}', '{v} {o} {text}'] },
  fixed('taskclear', { intent: 'taskclear' }, 'clear completed tasks', ['clear completed tasks', 'remove done tasks', 'delete finished tasks', 'clear done tasks', 'remove completed tasks', 'delete completed tasks', 'clear finished tasks']),

  // ---- notes with words
  { id: 'note', match: { intent: 'note', kind: 'note' }, canonical: 'take a note {text}', prefix: 'take a note ', verbs: ['take a note', 'note down', 'jot down', 'jot this down', 'write down', 'make a note', 'note that', 'write in my notes', 'add to my notes', 'remember this', 'note'], objects: [''], forms: ['{v} {text}', '{v}: {text}', '{v} that {text}'] },
  { id: 'note:sticky', match: { intent: 'note', kind: 'sticky' }, canonical: 'sticky note saying {text}', prefix: 'sticky note saying ', verbs: ['sticky note saying', 'put up a sticky saying', 'add a sticky note saying', 'post-it saying', 'new sticky note with', 'stick a note saying', 'sticky'], objects: [''], forms: ['{v} {text}'] },

  // ---- time
  { id: 'timer', match: { intent: 'timer' }, canonical: 'set a timer for {n} minutes', prefix: 'set a timer for ', verbs: ['set a timer for', 'start a timer for', 'timer for', 'countdown for', 'set a countdown for'], objects: ['minutes', 'mins', 'seconds', 'hours'], forms: ['{v} {n} {o}', 'remind me in {n} minutes to {text}'] },
  fixed('time', { intent: 'time' }, 'what time is it', ['what time is it', 'whats the time', 'tell me the time', 'current time', 'what is the time', 'time now', 'the time', 'do you have the time', 'what time is it right now', 'how late is it', 'whats the time now']),
  fixed('time:date', { intent: 'time', date: true }, 'what is the date today', ['what is the date today', 'whats the date', 'what day is it', 'todays date', 'what is the date', 'which day is it today', 'tell me the date']),

  // ---- packs
  { id: 'pack:on', match: { intent: 'pack', on: true }, canonical: 'add {pack} pack', prefix: 'add ', verbs: ['add', 'enable', 'turn on', 'switch on', 'install', 'activate', 'load', 'give me'], objects: ['pack'], forms: ['{v} {pack} {o}', '{v} the {pack} {o}', '{v} my {pack} {o}'] },
  { id: 'pack:off', match: { intent: 'pack', on: false }, canonical: 'remove the {pack} pack', prefix: 'remove ', verbs: ['remove', 'disable', 'turn off', 'switch off', 'uninstall', 'hide', 'drop'], objects: ['pack'], forms: ['{v} {pack} {o}', '{v} the {pack} {o}', '{v} my {pack} {o}'] },
  fixed('pack:list', { intent: 'pack', list: true }, 'show packs', ['show packs', 'list packs', 'manage packs', 'show my packs', 'show all packs', 'what packs', 'see the packs', 'packs', 'open packs', 'show feature packs']),
  fixed('pack:all', { intent: 'pack', all: true }, 'enable all packs', ['enable all packs', 'add all packs', 'turn on all packs', 'install every pack', 'activate all packs', 'full mode', 'everything mode', 'all features mode']),
  fixed('pack:none', { intent: 'pack', none: true }, 'minimal mode', ['minimal mode', 'core only', 'basic mode', 'simple mode', 'minimum setup', 'disable all packs', 'remove all packs', 'turn off all packs', 'core mode']),

  // ---- pages and screens
  fixed('screen:add', { intent: 'screen', op: 'add', level: 'screen' }, 'add new screen', ['add new screen', 'add a new screen', 'new screen', 'create a screen', 'make a new screen', 'another screen', 'add screen', 'give me a new screen', 'i need another screen', 'open a new screen']),
  fixed('page:add', { intent: 'screen', op: 'add', level: 'page' }, 'add new page', ['add new page', 'add a new page', 'new page', 'create a page', 'make a new page', 'another page', 'add page', 'give me a new page', 'start a new page', 'open a new page']),
  fixed('screen:next', { intent: 'screen', op: 'next', level: 'screen' }, 'next screen', ['next screen', 'go to the next screen', 'switch to the next screen', 'show the next screen', 'screen after this', 'move to next screen']),
  fixed('screen:prev', { intent: 'screen', op: 'prev', level: 'screen' }, 'previous screen', ['previous screen', 'go to the previous screen', 'last screen', 'go back a screen', 'screen before this', 'back to previous screen']),
  fixed('page:next', { intent: 'screen', op: 'next', level: 'page' }, 'next page', ['next page', 'go to the next page', 'switch to the next page', 'show the next page', 'move to next page']),
  fixed('page:prev', { intent: 'screen', op: 'prev', level: 'page' }, 'previous page', ['previous page', 'go to the previous page', 'last page', 'go back a page', 'back to previous page']),

  // ---- virtual lattice, companion, learning
  { id: 'vfeed', match: { intent: 'vfeed' }, canonical: 'show iss live', prefix: 'show ', verbs: ['show', 'stream', 'watch', 'track', 'feed', 'load'], objects: ['live', 'feed', 'data', ''], forms: ['{v} {feed} {o}', '{v} me the {feed} {o}', '{v} the {feed}'] },
  fixed('companion:summon', { intent: 'companion', action: 'summon' }, 'companion come here', ['companion come here', 'companion come', 'summon my companion', 'call my companion', 'hologram come here', 'my companion come here', 'holo come here', 'call the companion']),
  fixed('companion:follow', { intent: 'companion', action: 'follow' }, 'companion follow me', ['companion follow me', 'my hologram follow me', 'companion follow', 'holo follow me', 'avatar follow me', 'my companion follow me']),
  fixed('companion:stay', { intent: 'companion', action: 'stay' }, 'companion stay', ['companion stay', 'companion stop', 'companion wait', 'hologram stay', 'my companion stay', 'holo wait']),
  fixed('companion:hide', { intent: 'companion', action: 'hide' }, 'hide companion', ['hide companion', 'dismiss companion', 'hide my companion', 'companion go away', 'dismiss the hologram', 'companion hide']),
  fixed('tour', { intent: 'tour' }, 'start the tour', ['start the tour', 'tour', 'app tour', 'take the tour', 'show me around', 'begin the tour', 'replay the tour', 'getting started', 'how does this app work', 'onboarding']),
  { id: 'learn', match: { intent: 'learn' }, canonical: 'learn about {lesson}', prefix: 'learn about ', verbs: ['learn about', 'teach me', 'explain', 'how do i use', 'tutorial on', 'show me how to use', 'how to use'], objects: [''], forms: ['{v} {lesson}', '{v} the {lesson}'] },
  fixed('mindgym', { intent: 'mindgym' }, 'mind gym', ['mind gym', 'brain exercise', 'brain training', 'start the mind gym', 'open mind gym', 'memory game', 'gesture exercises', 'brain game', 'focus exercise', 'start a brain exercise']),

  // ---- shell and board
  fixed('dock:open', { intent: 'dock', open: true }, 'show apps', ['show apps', 'open the apps', 'show the sidebar', 'unfold', 'show the dock', 'open the menu', 'show the launcher', 'reveal apps', 'apps', 'show all apps', 'open app drawer']),
  fixed('dock:close', { intent: 'dock', open: false }, 'hide apps', ['hide apps', 'fold', 'close the sidebar', 'hide the dock', 'collapse the menu', 'fold up', 'hide the launcher', 'close the apps menu']),
  { id: 'theme', match: { intent: 'theme' }, canonical: 'galaxy theme', prefix: '', verbs: ['switch to', 'use', 'set', 'go to', 'change to'], objects: ['galaxy theme', 'multiverse theme', 'universe theme', 'omniverse theme', 'dark mode', 'light mode'], forms: ['{v} {o}', '{o}'] },
  fixed('zoom:in', { intent: 'zoom', dir: 'in' }, 'zoom in', ['zoom in', 'closer', 'bigger', 'zoom in please', 'zoom in a bit', 'make it bigger']),
  fixed('zoom:out', { intent: 'zoom', dir: 'out' }, 'zoom out', ['zoom out', 'farther', 'smaller', 'zoom out a bit', 'make it smaller']),
  fixed('zoom:fit', { intent: 'zoom', dir: 'fit' }, 'show all', ['show all', 'fit', 'overview', 'fit everything', 'reset view', 'reset zoom', 'fit to screen', 'home']),
  { id: 'arrange', match: { intent: 'arrange' }, canonical: 'arrange in a grid', prefix: 'arrange in a ', verbs: ['arrange', 'organise', 'organize', 'tidy', 'lay out'], objects: ['grid', 'ring', 'circle', 'stack', 'row', 'spiral'], forms: ['{v} in a {o}', '{v} the windows in a {o}', '{v} windows as a {o}', '{v} everything'] },
  fixed('undo', { intent: 'undo' }, 'undo', ['undo', 'undo that', 'undo the last change', 'go back one step', 'undo it', 'undo last']),
  fixed('redo', { intent: 'redo' }, 'redo', ['redo', 'redo that', 'redo it', 'redo the last change']),
  fixed('share', { intent: 'share' }, 'share', ['share', 'share this', 'share the board', 'share a link', 'share qr code', 'make a share link', 'publish', 'share my workspace link']),
  fixed('exportws', { intent: 'exportws' }, 'export workspace', ['export workspace', 'export everything', 'download workspace', 'backup workspace', 'back up everything', 'save the whole app', 'export the workspace file']),
  fixed('export:docx', { intent: 'export', format: 'docx' }, 'export as word', ['export as word', 'export to word', 'download as docx', 'save as word', 'export a word file', 'export docx']),
  fixed('export:xlsx', { intent: 'export', format: 'xlsx' }, 'export to excel', ['export to excel', 'export as excel', 'download xlsx', 'save as excel', 'export spreadsheet', 'export xlsx']),
  fixed('help', { intent: 'help' }, 'help', ['help', 'what can i say', 'commands', 'help me', 'help please', 'commands list']),
  { id: 'twinassign', match: { intent: 'twinassign' }, canonical: 'assign {text} to my twin', prefix: 'assign ', verbs: ['assign', 'give', 'delegate', 'hand over', 'send'], objects: ['my twin', 'my digital twin', 'my avatar', 'the twin'], forms: ['{v} {text} to {o}', '{v} the task {text} to {o}', '{v} all tasks to {o}'] },
  fixed('twinapprove', { intent: 'twinapprove' }, 'approve all', ['approve all', 'approve the twin', 'accept the twin work', 'approve my twin', 'allow the twin', 'approve everything']),
  { id: 'stat:mean', match: { intent: 'stat', op: 'mean' }, canonical: 'average of {column}', prefix: 'average of ', verbs: ['average of', 'mean of', 'avg of', 'what is the average', 'calculate the mean of', 'give me the average'], objects: [''], forms: ['{v} {column}', '{v} the {column}'] },
  { id: 'stat:sum', match: { intent: 'stat', op: 'sum' }, canonical: 'sum of {column}', prefix: 'sum of ', verbs: ['sum of', 'total of', 'total', 'add up', 'what is the total'], objects: [''], forms: ['{v} {column}', '{v} the {column}'] },
  { id: 'ask', match: { intent: 'ask' }, canonical: 'ask ai {text}', prefix: 'ask ai ', verbs: ['ask ai', 'ask the ai', 'ask the agent', 'hey omni', 'computer,', 'ask omnistack'], objects: [''], forms: ['{v} {text}', '{v} how to {text}', '{v} to plan {topic}'] },
  fixed('closeall', { intent: 'closeall' }, 'clear everything', ['clear everything', 'close all windows', 'close everything', 'clear the board', 'clean up the workspace', 'close all apps', 'clear all', 'empty the board']),
  fixed('close', { intent: 'close' }, 'close this window', ['close this window', 'close the window', 'close this app', 'close it', 'close', 'remove this window']),
  fixed('fullscreen', { intent: 'fullscreen', on: true }, 'full screen', ['full screen', 'fullscreen', 'make it full screen', 'go full screen', 'full screen this']),
  fixed('minimize', { intent: 'minimize' }, 'minimize', ['minimize', 'minimise', 'minimize this', 'minimize the window', 'minimize all']),
  fixed('maximize', { intent: 'maximize' }, 'maximize', ['maximize', 'maximise', 'maximize this', 'maximize the window']),
  fixed('focus:next', { intent: 'focus', dir: 'next' }, 'next window', ['next window', 'focus next', 'go to the next window', 'switch to the next window']),
  fixed('focus:prev', { intent: 'focus', dir: 'prev' }, 'previous window', ['previous window', 'last window', 'go to the previous window', 'switch to the previous window', 'back to the last window']),
  fixed('hands:on', { intent: 'hands', on: true }, 'hands on', ['hands on', 'turn on hands', 'enable gestures', 'start the camera', 'camera on', 'gestures on', 'enable hand gestures', 'turn on the camera']),
  fixed('hands:off', { intent: 'hands', on: false }, 'hands off', ['hands off', 'turn off hands', 'disable gestures', 'stop the camera', 'camera off', 'gestures off', 'turn off the camera']),
  fixed('voice:on', { intent: 'voice', on: true }, 'always listen', ['always listen', 'voice on', 'keep listening', 'microphone on', 'start listening', 'turn on the microphone', 'mic on']),
  fixed('voice:off', { intent: 'voice', on: false }, 'stop listening', ['stop listening', 'voice off', 'microphone off', 'mic off', 'turn off the microphone', 'listening off']),
  fixed('demo', { intent: 'demo' }, 'load demo data', ['load demo data', 'load the demo', 'sample data', 'demo dataset', 'load example data', 'load sample sales']),
  fixed('layout:stack', { intent: 'layout', mode: 'stack' }, 'stack view', ['stack view', 'vertical view', 'list view', 'stack mode', 'switch to stack view', 'one column', 'linear stack']),
  fixed('layout:board', { intent: 'layout', mode: 'board' }, 'board view', ['board view', 'canvas view', 'back to the board', 'switch to board view', 'infinite board view', 'exit stack view', 'unstack']),
  fixed('save', { intent: 'save' }, 'save', ['save', 'save it', 'save the board', 'save my work', 'sync', 'store it']),
  fixed('launch', { intent: 'launch' }, 'punch it', ['punch it', 'engage', 'launch', 'warp', 'go to warp', 'start the engines']),
];

export const CLASS_IDS = INTENT_GRAMMAR.map((g) => g.id);
export const GRAMMAR_BY_ID = new Map(INTENT_GRAMMAR.map((g) => [g.id, g]));

/** Fill {slot} tokens with the first example of each slot (for the canonical sentence). O(len). */
export function fillCanonical(template) {
  return template.replace(/\{(\w+)\}/g, (_, k) => SLOTS[k]?.[0] ?? '').replace(/\s+/g, ' ').trim();
}

/** The base phrases of one class (before openings and closings), slots rotated. O(forms·verbs·objects). */
function basePhrases(g) {
  if (g.fixed) return g.fixed;
  const out = [];
  let c = 0;
  for (const form of g.forms) {
    const verbs = form.includes('{v}') ? g.verbs : [''];
    const objs = form.includes('{o}') ? g.objects : [''];
    for (const v of verbs) {
      for (const o of objs) {
        let k = 0;
        // each slot token takes a different example on each combination (rotation, not product)
        const s = form
          .replace('{v}', v)
          .replace('{o}', o)
          .replace(/\{(\w+)\}/g, (_, name) => {
            const pool = SLOTS[name] || [''];
            return pool[(c + 3 * k++) % pool.length];
          });
        out.push(s.replace(/\s+/g, ' ').replace(/\s+([:,])/g, '$1').trim());
        c++;
      }
    }
  }
  return [...new Set(out)];
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/** A step through 0..n-1 that visits every index once (coprime with n), spread widely. */
function coprimeStep(n) {
  let s = Math.max(1, Math.floor(n * 0.618034));
  while (gcd(s, n) !== 1) s++;
  return s;
}

/**
 * Every phrase of every class: {text, intent (class id), canonical}. Lazy: yields one at a time,
 * O(1) extra memory per class beyond its base phrases. perClass caps each class (sampled evenly
 * over the class's whole space of base phrase × opening × closing).
 */
export function* expandLexicon({ perClass = 700, limit = Infinity, classes = null } = {}) {
  let n = 0;
  for (const g of INTENT_GRAMMAR) {
    if (classes && !classes.includes(g.id)) continue;
    const base = basePhrases(g);
    const total = base.length * OPENINGS.length * CLOSINGS.length;
    const take = Math.min(perClass, total);
    const step = coprimeStep(total);
    const canonical = fillCanonical(g.canonical);
    let idx = 0;
    for (let i = 0; i < take; i++) {
      const b = idx % base.length;
      const o = Math.floor(idx / base.length) % OPENINGS.length;
      const c = Math.floor(idx / (base.length * OPENINGS.length));
      idx = (idx + step) % total;
      yield { text: `${OPENINGS[o]}${base[b]}${CLOSINGS[c]}`.trim(), intent: g.id, canonical };
      if (++n >= limit) return;
    }
  }
}

let stats = null;
/** Size of the lexicon (computed on first read: one pass, O(total phrases)). */
export const LEXICON_STATS = {
  get classes() {
    return INTENT_GRAMMAR.length;
  },
  get intents() {
    return new Set(INTENT_GRAMMAR.map((g) => g.match.intent)).size;
  },
  get phrases() {
    return computeStats().phrases;
  },
  get combinations() {
    return computeStats().combinations;
  },
  get perClass() {
    return computeStats().perClass;
  },
};

function computeStats() {
  if (stats) return stats;
  const perClass = {};
  let phrases = 0;
  let combinations = 0;
  for (const g of INTENT_GRAMMAR) {
    const base = basePhrases(g).length;
    combinations += base * OPENINGS.length * CLOSINGS.length;
  }
  const seen = new Set();
  for (const p of expandLexicon()) {
    if (seen.has(p.text)) continue;
    seen.add(p.text);
    perClass[p.intent] = (perClass[p.intent] || 0) + 1;
    phrases++;
  }
  stats = { phrases, combinations, perClass };
  return stats;
}
