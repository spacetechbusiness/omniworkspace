/** omni_assist_pack: the digital twin (works through tasks while you are away) and the guide. */
export default {
  id: 'assist',
  name: 'omni_assist_pack',
  label: 'Assist pack',
  icon: '◉',
  blurb: 'Digital twin: a hologram that works through your tasks while you are away, with or without your approval. The Assistant: every voice command and gesture.',
  apps: {
    twin: { label: 'Digital twin', icon: '◉', group: 'ai', load: () => import('./TwinApp.jsx').then((m) => m.TwinApp) },
    assistant: { label: 'Assistant', icon: '✦', group: 'help', load: () => import('./AssistantApp.jsx').then((m) => m.AssistantApp) },
  },
  intents: ['twinassign', 'twinapprove', 'twinmode', 'twinstatus'],
};
