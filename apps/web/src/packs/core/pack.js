/** Core: always on. The minimal workspace: notes, sticky notes, tasks and the calendar. */
export default {
  id: 'core',
  name: 'omni_core',
  label: 'Core',
  icon: '◈',
  blurb: 'Notepad, sticky notes, tasks and calendar. Always on.',
  always: true,
  apps: {
    note: { label: 'Notepad', icon: '✎', group: 'office', load: () => import('./NoteApp.jsx').then((m) => m.NoteApp) },
    sticky: { label: 'Sticky', icon: '▤', group: 'create', load: () => import('./StickyApp.jsx').then((m) => m.StickyApp) },
    tasks: { label: 'Tasks', icon: '✓', group: 'office', load: () => import('./TasksApp.jsx').then((m) => m.TasksApp) },
    calendar: { label: 'Calendar', icon: '▦', group: 'office', load: () => import('./CalendarApp.jsx').then((m) => m.CalendarApp) },
  },
  intents: [],
};
