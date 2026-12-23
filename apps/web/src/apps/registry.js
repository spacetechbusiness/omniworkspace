/**
 * App windows by kind. Each app is its own lazily loaded chunk, so an edition only downloads the
 * apps it offers (the lite build never fetches the data engine, AI or camera code).
 */
import { lazy } from 'react';

const pick = (load, name) => lazy(() => load().then((m) => ({ default: m[name] })));

export const APPS = {
  sheet: pick(() => import('./SheetApp.jsx'), 'SheetApp'),
  chart: pick(() => import('./ChartApp.jsx'), 'ChartApp'),
  analysis: pick(() => import('./AnalysisApp.jsx'), 'AnalysisApp'),
  note: pick(() => import('./NoteApp.jsx'), 'NoteApp'),
  import: pick(() => import('./ImportApp.jsx'), 'ImportApp'),
  assistant: pick(() => import('./AssistantApp.jsx'), 'AssistantApp'),
  doc: pick(() => import('./DocsApp.jsx'), 'DocsApp'),
  slides: pick(() => import('./SlidesApp.jsx'), 'SlidesApp'),
  calendar: pick(() => import('./CalendarApp.jsx'), 'CalendarApp'),
  tasks: pick(() => import('./TasksApp.jsx'), 'TasksApp'),
  whiteboard: pick(() => import('./WhiteboardApp.jsx'), 'WhiteboardApp'),
  sticky: pick(() => import('./StickyApp.jsx'), 'StickyApp'),
  lattice: pick(() => import('./LatticeApp.jsx'), 'LatticeApp'),
  ai: pick(() => import('./AIChatApp.jsx'), 'AIChatApp'),
  aistudio: pick(() => import('./AIStudioApp.jsx'), 'AIStudioApp'),
  twin: pick(() => import('./TwinApp.jsx'), 'TwinApp'),
  ar3d: pick(() => import('./ARApp.jsx'), 'ARApp'),
  templates: pick(() => import('./TemplatesApp.jsx'), 'TemplatesApp'),
  kaggle: pick(() => import('./KaggleApp.jsx'), 'KaggleApp'),
};
