import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useStore, restoreSaved, savedText } from './state/store.jsx';
import { appLocked, setAppLocked, onLockChange, vaultSetUp, loadVault } from './security/lockstate.js';
import { createExecutor, warmNahm } from './commands/execute.js';
import { Board } from './board/Board.jsx';
import { FullscreenView } from './board/Window.jsx';
import { StackView } from './board/StackView.jsx';
import { Launch } from './shell/Launch.jsx';
import { Starfield } from './shell/Starfield.jsx';
import { TopBar } from './shell/TopBar.jsx';
import { Orb } from './shell/Orb.jsx';
import { HandRail } from './shell/HandRail.jsx';
import { Toasts } from './shell/Toasts.jsx';
import { CommandPalette } from './shell/CommandPalette.jsx';
import { VoiceController, ear, hearSentence } from './input/VoiceController.jsx';
import { SnapController } from './input/SnapController.jsx';
import { packOn } from './packs/index.js';
import { PacksDialog } from './shell/PacksDialog.jsx';
import { Suggest } from './shell/Suggest.jsx';
import { getOwner, loadSealedOwner } from './security/owner.js'; // already in the main chunk (executor, hands)
import { Tour } from './shell/Tour.jsx';
import { parseOmniws } from './lib/omniws.js';
import { hydrateDatasets } from './state/datasets.js';
import { api, apiBase, warmApi } from './lib/api.js';
import { EDITION, FEATURES } from './features.js';
import { isShareFragment, decodeFragment, saveShareBackup } from './lib/sharelink.js';

const HandsController = lazy(() => import('./input/HandsController.jsx').then((m) => ({ default: m.HandsController })));
const ShareDialog = lazy(() => import('./shell/ShareDialog.jsx').then((m) => ({ default: m.ShareDialog })));
// pack parts that run outside a window load only when their pack is on
const loadTwin = () => import('./packs/omni_assist_pack/TwinRunner.jsx');
const TwinRunner = lazy(() => loadTwin().then((m) => ({ default: m.TwinRunner })));
const LockScreen = lazy(() => import('./packs/omni_identity_pack/LockScreen.jsx').then((m) => ({ default: m.LockScreen })));
const Companion = lazy(() => import('./packs/omni_ar_pack/Companion.jsx').then((m) => ({ default: m.Companion })));

export function App() {
  const { state, dispatch, getState } = useStore();
  // always the latest state, even between renders (commands that run back to back)
  const ref = useMemo(() => ({ get current() { return getState(); } }), [getState]);
  const executor = useMemo(() => createExecutor(() => ref.current, dispatch), [dispatch]);
  const [palette, setPalette] = useState(false);
  const fileRef = useRef(null);
  const { theme, launched, hands, snap } = state.settings;
  const [locked, setLocked] = useState(appLocked);

  // the one-person lock: locked at start when set up; "lock the app" seals and locks again
  useEffect(() => onLockChange(setLocked), []);
  useEffect(() => {
    const onLock = async () => {
      if (!vaultSetUp()) {
        executor.run({ intent: 'open', kind: 'lifepass' }).then(() => {
          const w = ref.current.windows.find((x) => x.kind === 'lifepass');
          if (w) dispatch({ type: 'props', id: w.id, props: { tab: 'lock' } });
        });
        dispatch({ type: 'toast', kind: 'info', text: 'Set up the one-person lock first (LifePass → Lock).' });
        return;
      }
      const v = await loadVault();
      if (v.isUnlocked()) await v.sealWorkspace(savedText(ref.current)).catch(() => {});
      v.lock();
      setAppLocked(true);
    };
    const onSetup = async () => {
      const v = await loadVault();
      await v.sealWorkspace(savedText(ref.current)).catch(() => {});
      await v.sealOwner(getOwner()).catch(() => {});
      loadSealedOwner(getOwner()); // profiles now live only in the vault
      setAppLocked(false);
    };
    const onDisabled = (e) => {
      try {
        if (e.detail?.workspace) localStorage.setItem('omni.workspace.v1', e.detail.workspace);
      } catch {}
      setAppLocked(false);
    };
    window.addEventListener('omni:lock', onLock);
    window.addEventListener('omni:vault-setup', onSetup);
    window.addEventListener('omni:vault-disabled', onDisabled);
    return () => {
      window.removeEventListener('omni:lock', onLock);
      window.removeEventListener('omni:vault-setup', onSetup);
      window.removeEventListener('omni:vault-disabled', onDisabled);
    };
  }, [executor, dispatch]);
  const unlocked = ({ workspace }) => {
    if (workspace) {
      try {
        dispatch({ type: 'hydrate', state: restoreSaved(JSON.parse(workspace)) });
      } catch (e) {
        console.warn('could not open the sealed workspace', e);
      }
    }
    setAppLocked(false);
  };

  // a LifePass link (#lp=…): open it in LifePass, which asks for its passphrase
  useEffect(() => {
    if (!launched || !location.hash.startsWith('#lp=')) return;
    const open = location.hash;
    history.replaceState(null, '', location.pathname + location.search);
    executor.run({ intent: 'open', kind: 'lifepass' }).then(() => {
      const w = ref.current.windows.find((x) => x.kind === 'lifepass');
      if (w) dispatch({ type: 'props', id: w.id, props: { tab: 'profile', open } });
    });
  }, [launched, executor, dispatch]);

  // NAHM: train the intent model when the browser is idle after launch (no pause on the first unusual sentence)
  useEffect(() => {
    if (launched) warmNahm();
  }, [launched]);

  // theme + edition + device classes on <html>
  useEffect(() => {
    const el = document.documentElement;
    el.className = `theme-${theme} edition-${EDITION}${matchMedia('(pointer: coarse)').matches ? ' touch' : ''}${el.classList.contains('busy') ? ' busy' : ''}`;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#eef2f8' : '#05070f');
  }, [theme]);

  // keyboard: Ctrl/⌘+K palette, Esc leaves full screen, Ctrl+Z / Ctrl+Shift+Z undo / redo
  useEffect(() => {
    const onKey = (e) => {
      const typing = e.target.closest?.('input, textarea, select, [contenteditable="true"]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (e.key === 'Escape') {
        if (palette) setPalette(false);
        else if (ref.current.fullscreenId) dispatch({ type: 'fullscreen', on: false });
      } else if (!typing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' });
        window.dispatchEvent(new CustomEvent('omni:undo'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [palette, dispatch]);

  // .omniws import
  useEffect(() => {
    const pick = () => fileRef.current?.click();
    window.addEventListener('omni:importws', pick);
    return () => window.removeEventListener('omni:importws', pick);
  }, []);
  const onFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const ws = parseOmniws(await f.text());
      dispatch({ type: 'importws', ws });
      dispatch({ type: 'toast', kind: 'success', text: `Imported ${f.name}: ${ws.windows.length} windows.` });
      setTimeout(() => dispatch({ type: 'fit' }), 60);
    } catch (err) {
      dispatch({ type: 'toast', kind: 'error', text: `Could not import ${f.name}: ${err.message}` });
    }
  };

  // wake a sleeping API service before the first save or relay call (server edition)
  useEffect(() => {
    if (FEATURES.cloud) warmApi(apiBase(ref.current.settings));
  }, []);

  // #w=…: a lifetime link (the board is inside the link; every edition opens it)
  useEffect(() => {
    if (!isShareFragment(location.hash)) return;
    const hash = location.hash;
    // the board now lives in this browser: drop it from the address bar so a reload keeps edits
    history.replaceState(null, '', `${location.pathname}${location.search}`);
    decodeFragment(hash)
      .then((ws) => {
        const kept = saveShareBackup(ref.current);
        dispatch({ type: 'importws', ws });
        dispatch({ type: 'toast', kind: 'success', text: `Opened the shared board: ${ws.windows.length} windows, your own copy.${kept ? ' Say “restore previous workspace” to go back to yours.' : ''}` });
        setTimeout(() => dispatch({ type: 'fit' }), 60);
      })
      .catch((e) => dispatch({ type: 'toast', kind: 'error', text: `Could not open the shared link: ${e.message}` }));
  }, [dispatch]);

  // share dialog (link + QR code), opened by the `share` command
  const [share, setShare] = useState(null);
  useEffect(() => {
    const on = (e) => setShare(e.detail);
    window.addEventListener('omni:share', on);
    return () => window.removeEventListener('omni:share', on);
  }, []);

  // ?ws=<id>: open a shared cloud workspace (server edition)
  useEffect(() => {
    const id = new URLSearchParams(location.search).get('ws');
    const base = apiBase(ref.current.settings);
    if (!id || !FEATURES.cloud || !base) return;
    api
      .getWorkspace(base, id)
      .then((r) => {
        const doc = r.doc || {};
        saveShareBackup(ref.current);
        const metas = hydrateDatasets(doc.datasets || {});
        dispatch({ type: 'hydrate', state: { windows: doc.windows || [], camera: doc.camera || ref.current.camera, meetings: doc.meetings || [], tasks: doc.tasks || [], datasets: Object.fromEntries(metas.map((m) => [m.id, m])), cloud: { id, version: r.version } } });
        dispatch({ type: 'toast', kind: 'success', text: 'Opened the shared workspace (read-only copy; save makes your own).' });
      })
      .catch((e) => dispatch({ type: 'toast', kind: 'error', text: `Could not open shared workspace: ${e.message}` }));
  }, [dispatch]);

  // test and automation hooks (also handy from the devtools console)
  useEffect(() => {
    window.__omni = {
      run: (text, source = 'keyboard') => executor.runText(text, source),
      // voice as the microphone would hear it; opts.voice = 'owner' | 'other' | 'far' (with ?fakevoice)
      say: (text, opts = {}) => {
        if (opts.voice) ear.speak(opts.voice);
        return hearSentence(executor, getState, dispatch, text);
      },
      ear,
      snap: () => executor.run({ intent: 'dock', toggle: true }),
      state: () => ref.current,
      dispatch,
      presence: (v) =>
        loadTwin().then((m) => {
          m.presence.force = v; // 'here' | 'away' | null
        }),
      edition: EDITION,
      executor,
    };
  }, [executor, dispatch, getState]);

  const stacked = state.settings.layout === 'stack';
  return (
    <>
      <Starfield theme={theme} />
      {!launched && <Launch executor={executor} />}
      {launched && (
        <div className={`shell${stacked ? ' stacked' : ''} dock-at-${state.settings.dockSide || 'left'}${state.settings.dock ? ' dock-shown' : ''}${hands && FEATURES.hands ? ' hands-on' : ''}`} data-testid="shell">
          <TopBar executor={executor} onPalette={() => setPalette(true)} />
          {stacked ? <StackView executor={executor} /> : <Board executor={executor} />}
          {hands && FEATURES.hands && <HandRail executor={executor} />}
          <Orb executor={executor} />
          <Suggest executor={executor} />
          <FullscreenView executor={executor} />
        </div>
      )}
      {hands && FEATURES.hands && (
        <Suspense fallback={null}>
          <HandsController executor={executor} palette={palette} closePalette={() => setPalette(false)} />
        </Suspense>
      )}
      <VoiceController executor={executor} />
      {snap && <SnapController executor={executor} />}
      {packOn(state.settings, 'assist') && (
        <Suspense fallback={null}>
          <TwinRunner executor={executor} />
        </Suspense>
      )}
      {launched && packOn(state.settings, 'ar') && state.settings.companion?.on && (
        <Suspense fallback={null}>
          <Companion />
        </Suspense>
      )}
      <PacksDialog executor={executor} />
      <Tour />
      {palette && <CommandPalette executor={executor} onClose={() => setPalette(false)} />}
      {share && (
        <Suspense fallback={null}>
          <ShareDialog {...share} onClose={() => setShare(null)} />
        </Suspense>
      )}
      {locked && (
        <Suspense fallback={<div className="lockscreen-wait" />}>
          <LockScreen onUnlock={unlocked} />
        </Suspense>
      )}
      <Toasts />
      <input ref={fileRef} type="file" accept=".omniws,application/json" hidden onChange={onFile} data-testid="omniws-input" />
    </>
  );
}
