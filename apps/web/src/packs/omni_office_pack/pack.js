/** omni_office_pack: documents, sheets, slides, whiteboard, templates, lattice boxes and data tools. */
export default {
  id: 'office',
  name: 'omni_office_pack',
  label: 'Office pack',
  icon: 'W',
  blurb: 'Docs, Sheets, Slides with Word / Excel / PowerPoint export, whiteboard, 107 templates, lattice boxes, data import, charts and analysis.',
  apps: {
    doc: { label: 'Docs', icon: 'W', group: 'office', load: () => import('./DocsApp.jsx').then((m) => m.DocsApp) },
    sheet: { label: 'Sheets', icon: 'X', group: 'office', load: () => import('./SheetApp.jsx').then((m) => m.SheetApp) },
    slides: { label: 'Slides', icon: 'P', group: 'office', load: () => import('./SlidesApp.jsx').then((m) => m.SlidesApp) },
    whiteboard: { label: 'Whiteboard', icon: '◩', group: 'create', load: () => import('./WhiteboardApp.jsx').then((m) => m.WhiteboardApp) },
    templates: { label: 'Templates', icon: '❏', group: 'office', load: () => import('./TemplatesApp.jsx').then((m) => m.TemplatesApp) },
    lattice: { label: 'Lattice box', icon: '⬢', group: 'create', load: () => import('./LatticeApp.jsx').then((m) => m.LatticeApp) },
    import: { label: 'Import', icon: '⇪', group: 'data', load: () => import('./ImportApp.jsx').then((m) => m.ImportApp) },
    chart: { label: 'Chart', icon: '◠', group: 'data', load: () => import('./ChartApp.jsx').then((m) => m.ChartApp) },
    analysis: { label: 'Analysis', icon: 'Σ', group: 'data', load: () => import('./AnalysisApp.jsx').then((m) => m.AnalysisApp) },
  },
  // voice intents that need this pack (besides opening its apps)
  intents: ['template', 'lattice', 'lock', 'unlock', 'export', 'demo', 'virtual', 'stat', 'describe', 'histogram', 'trend', 'chart', 'forecast', 'correlate', 'groupby', 'find', 'compress', 'clearink'],
};
