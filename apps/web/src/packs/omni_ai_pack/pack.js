/** omni_ai_pack: bring-your-own-key AI chat and agent, AI Studio (keys, MCP, components) and Kaggle. */
export default {
  id: 'ai',
  name: 'omni_ai_pack',
  label: 'AI pack',
  icon: '✺',
  blurb: 'AI chat and agent powered by Omnistack (your model on Kaggle), Voice mode (talk; it answers with text, pictures, speech and video), Live view (the camera, on glasses or a phone, and Omnistack’s eyes: “what am I looking at”, “read this”), Sign talk (hand signs become messages and create / update / delete actions), AI Studio (the Omnistack connection, MCP servers, components) and Kaggle.',
  apps: {
    ai: { label: 'AI chat', icon: '✺', group: 'ai', load: () => import('./AIChatApp.jsx').then((m) => m.AIChatApp) },
    voicemode: { label: 'Voice mode', icon: '◉', group: 'ai', load: () => import('./VoiceModeApp.jsx').then((m) => m.VoiceModeApp) },
    liveview: { label: 'Live view', icon: '👁', group: 'ai', load: () => import('./LiveViewApp.jsx').then((m) => m.LiveViewApp) },
    signtalk: { label: 'Sign talk', icon: '✋', group: 'ai', load: () => import('./SignTalkApp.jsx').then((m) => m.SignTalkApp) },
    aistudio: { label: 'AI Studio', icon: '⚙', group: 'ai', load: () => import('./AIStudioApp.jsx').then((m) => m.AIStudioApp) },
    kaggle: { label: 'Kaggle', icon: 'K', group: 'data', load: () => import('./KaggleApp.jsx').then((m) => m.KaggleApp) },
  },
  intents: ['ask', 'aidiagram', 'kaggle', 'look', 'aiautonomy'],
};
