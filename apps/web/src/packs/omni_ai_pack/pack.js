/** omni_ai_pack: bring-your-own-key AI chat and agent, AI Studio (keys, MCP, components) and Kaggle. */
export default {
  id: 'ai',
  name: 'omni_ai_pack',
  label: 'AI pack',
  icon: '✺',
  blurb: 'AI chat and agent with your own Claude / OpenAI / Grok / Gemini key, AI Studio (keys, MCP servers, components) and Kaggle.',
  apps: {
    ai: { label: 'AI chat', icon: '✺', group: 'ai', load: () => import('./AIChatApp.jsx').then((m) => m.AIChatApp) },
    aistudio: { label: 'AI Studio', icon: '⚙', group: 'ai', load: () => import('./AIStudioApp.jsx').then((m) => m.AIStudioApp) },
    kaggle: { label: 'Kaggle', icon: 'K', group: 'data', load: () => import('./KaggleApp.jsx').then((m) => m.KaggleApp) },
  },
  intents: ['ask', 'aidiagram', 'kaggle'],
};
