/**
 * Pages and screens. A page holds screens; a screen is its own board: its own windows and its own
 * view (camera). Only the current screen's windows live in state.windows, so every window command
 * works on what you see; the other screens keep theirs in screens[i].windows / .camera.
 * Switching is O(windows on the two screens).
 */
export const DEFAULT_PAGES = [{ id: 'p1', name: 'Page 1' }];
export const DEFAULT_SCREENS = [{ id: 's1', pageId: 'p1', name: 'Screen 1' }];
let sid = 0;
const newSid = (p) => `${p}${Date.now().toString(36)}${(sid++).toString(36)}`;

/** The current screen's windows and view written back into its record. */
export function stashScreen(s) {
  return s.screens.map((sc) => (sc.id === s.screenId ? { ...sc, windows: s.windows, camera: s.camera } : sc));
}

/** The screens as saved: the current one keeps only its view (its windows are the doc's windows). */
export function savedScreens(s) {
  return s.screens.map((sc) => (sc.id === s.screenId ? { id: sc.id, pageId: sc.pageId, name: sc.name, camera: s.camera } : sc));
}

/** Switch to screen id (its windows become state.windows). */
function enterScreen(s, screens, id, extraWindows = []) {
  const to = screens.find((sc) => sc.id === id) || screens[0];
  const windows = [...(to.windows || []), ...extraWindows];
  const camera = to.camera || { x: 0, y: 0, zoom: 1 };
  return {
    ...s,
    screens: screens.map((sc) => (sc.id === to.id ? { ...sc, windows: undefined } : sc)),
    screenId: to.id,
    windows,
    camera,
    focusId: null,
    fullscreenId: null,
    nextZ: windows.reduce((z, w) => Math.max(z, (w.z || 0) + 1), 1),
    history: [],
    future: [],
    animating: true,
  };
}

/** Every window on every screen (packs in use, exports). */
export function allWindows(s) {
  return [...s.windows, ...(s.screens || []).filter((sc) => sc.id !== s.screenId).flatMap((sc) => sc.windows || [])];
}

/** Where you are: {page, screen, pageIndex, screenIndex, pageScreens}. */
export function whereAmI(s) {
  const screen = s.screens.find((sc) => sc.id === s.screenId) || s.screens[0];
  const page = s.pages.find((p) => p.id === screen.pageId) || s.pages[0];
  const pageScreens = s.screens.filter((sc) => sc.pageId === page.id);
  return { page, screen, pageIndex: s.pages.indexOf(page), screenIndex: pageScreens.indexOf(screen), pageScreens };
}

/** Saved pages and screens, checked; a workspace without them is one page with one screen. */
export function cleanScreens(saved) {
  const pages = Array.isArray(saved.pages) ? saved.pages.filter((p) => p && typeof p.id === 'string').map((p) => ({ id: p.id, name: String(p.name || 'Page').slice(0, 40) })) : [];
  const screens = Array.isArray(saved.screens) ? saved.screens.filter((sc) => sc && typeof sc.id === 'string' && pages.some((p) => p.id === sc.pageId)).map((sc) => ({ id: sc.id, pageId: sc.pageId, name: String(sc.name || 'Screen').slice(0, 40), ...(Array.isArray(sc.windows) ? { windows: sc.windows } : {}), ...(sc.camera ? { camera: sc.camera } : {}) })) : [];
  if (!pages.length || !screens.length) return { pages: DEFAULT_PAGES, screens: DEFAULT_SCREENS, screenId: 's1' };
  const usable = pages.filter((p) => screens.some((sc) => sc.pageId === p.id));
  const screenId = screens.some((sc) => sc.id === saved.screenId) ? saved.screenId : screens[0].id;
  return { pages: usable, screens: screens.map((sc) => (sc.id === screenId ? { ...sc, windows: undefined } : sc)), screenId };
}

/** The page and screen actions; null when the action is not one of them. */
export function screenReducer(s, a) {
  switch (a.type) {
    case 'screenAdd': {
      // a new, empty screen on this page (or on a.pageId), and go there
      const pageId = a.pageId || whereAmI(s).page.id;
      const n = s.screens.filter((sc) => sc.pageId === pageId).length + 1;
      const id = a.id || newSid('s');
      const screens = [...stashScreen(s), { id, pageId, name: a.name || `Screen ${n}`, windows: [], camera: { x: s.viewport.w / 2, y: s.viewport.h / 2, zoom: 1 } }];
      return enterScreen(s, screens, id);
    }
    case 'pageAdd': {
      // a new page with its first screen, and go there
      const pid = a.id || newSid('p');
      const id = newSid('s');
      const pages = [...s.pages, { id: pid, name: a.name || `Page ${s.pages.length + 1}` }];
      const screens = [...stashScreen(s), { id, pageId: pid, name: 'Screen 1', windows: [], camera: { x: s.viewport.w / 2, y: s.viewport.h / 2, zoom: 1 } }];
      return enterScreen({ ...s, pages }, screens, id);
    }
    case 'screenGo': {
      if (a.id === s.screenId || !s.screens.some((sc) => sc.id === a.id)) return s;
      return enterScreen(s, stashScreen(s), a.id);
    }
    case 'screenRename':
      return { ...s, screens: s.screens.map((sc) => (sc.id === (a.id || s.screenId) ? { ...sc, name: String(a.name).slice(0, 40) } : sc)) };
    case 'pageRename':
      return { ...s, pages: s.pages.map((p) => (p.id === (a.id || whereAmI(s).page.id) ? { ...p, name: String(a.name).slice(0, 40) } : p)) };
    case 'screenRemove': {
      // nothing is lost: the screen's windows move to the screen next to it
      const id = a.id || s.screenId;
      const gone = s.screens.find((sc) => sc.id === id);
      if (!gone || s.screens.length < 2) return s;
      const stashed = stashScreen(s);
      const moving = id === s.screenId ? s.windows : gone.windows || [];
      // the screen before it on the same page, else the one after, else the screen before it anywhere
      const order = s.screens.map((sc) => sc.id);
      const i = order.indexOf(id);
      const same = stashed.filter((sc) => sc.pageId === gone.pageId && sc.id !== id);
      const before = same.filter((sc) => order.indexOf(sc.id) < i);
      const others = stashed.filter((sc) => sc.id !== id);
      const near = before[before.length - 1] || same[0] || others[Math.max(0, i - 1)];
      let screens = stashed.filter((sc) => sc.id !== id);
      const pages = s.pages.filter((p) => screens.some((sc) => sc.pageId === p.id));
      if (id !== s.screenId) {
        screens = screens.map((sc) => (sc.id === near.id ? (sc.id === s.screenId ? sc : { ...sc, windows: [...(sc.windows || []), ...moving] }) : sc));
        const merged = near.id === s.screenId ? { ...s, windows: [...s.windows, ...moving] } : s;
        return { ...merged, screens, pages };
      }
      return enterScreen({ ...s, pages }, screens, near.id, moving);
    }
    case 'pageRemove': {
      // nothing is lost: every window of the page moves to the first screen of the page next to it
      const pid = a.id || whereAmI(s).page.id;
      if (s.pages.length < 2) return s;
      const stashed = stashScreen(s);
      const moving = stashed.filter((sc) => sc.pageId === pid).flatMap((sc) => (sc.id === s.screenId ? s.windows : sc.windows || []));
      const pi = s.pages.findIndex((p) => p.id === pid);
      const pages = s.pages.filter((p) => p.id !== pid);
      const nextPage = pages[Math.max(0, pi - 1)];
      const screens = stashed.filter((sc) => sc.pageId !== pid);
      const target = screens.find((sc) => sc.pageId === nextPage.id);
      if (whereAmI(s).page.id !== pid) {
        const merged = target.id === s.screenId ? { ...s, windows: [...s.windows, ...moving] } : s;
        return { ...merged, pages, screens: screens.map((sc) => (sc.id === target.id && sc.id !== s.screenId ? { ...sc, windows: [...(sc.windows || []), ...moving] } : sc)) };
      }
      return enterScreen({ ...s, pages }, screens, target.id, moving);
    }
    default:
      return null;
  }
}
