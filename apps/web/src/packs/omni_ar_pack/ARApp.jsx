import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { photoTo3D, fromRules, toGLB } from './lib/relief3d.js';
import { createViewer, mat4, chain } from './lib/glview.js';

/** Depth grid: the long side in samples (<= 160 keeps the mesh under 65,536 vertices). */
const GRID = 160;
/** Texture kept with the window: the long side in pixels, JPEG. */
const TEX = 512;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('that file is not an image this browser can read'));
    im.src = src;
  });
}

/** Image -> { grid ImageData (<= GRID), texture JPEG data URL (<= TEX) }, same aspect. */
function prepare(im, sw = im.naturalWidth || im.videoWidth || im.width, sh = im.naturalHeight || im.videoHeight || im.height) {
  const k = GRID / Math.max(sw, sh);
  const gw = Math.max(8, Math.round(sw * k));
  const gh = Math.max(8, Math.round(sh * k));
  const g = document.createElement('canvas');
  g.width = gw;
  g.height = gh;
  const gx = g.getContext('2d', { willReadFrequently: true });
  gx.drawImage(im, 0, 0, gw, gh);
  const grid = gx.getImageData(0, 0, gw, gh);
  const t = Math.min(1, TEX / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * t);
  c.height = Math.round(sh * t);
  const cx = c.getContext('2d');
  cx.fillStyle = '#ffffff'; // transparent parts: white, they are outside the mesh anyway
  cx.fillRect(0, 0, c.width, c.height);
  cx.drawImage(im, 0, 0, c.width, c.height);
  return { grid, tex: c.toDataURL('image/jpeg', 0.86) };
}

/** A sample object when there is no photo: a glossy gem on a plain background. */
function sampleImage() {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 320;
  const x = c.getContext('2d');
  x.fillStyle = '#eef1f4';
  x.fillRect(0, 0, 320, 320);
  const g = x.createRadialGradient(130, 120, 10, 160, 165, 130);
  g.addColorStop(0, '#fff6c8');
  g.addColorStop(0.35, '#ffb347');
  g.addColorStop(1, '#c2185b');
  x.fillStyle = g;
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 62 : 128;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    x.lineTo(160 + r * Math.cos(a), 168 + r * Math.sin(a));
  }
  x.closePath();
  x.fill();
  x.fillStyle = 'rgba(255,255,255,.55)';
  x.beginPath();
  x.arc(140, 140, 16, 0, Math.PI * 2);
  x.fill();
  return c;
}

const b64ToBytes = (dataUrl) => Uint8Array.from(atob(dataUrl.split(',')[1]), (ch) => ch.charCodeAt(0));

function download(bytes, name, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * AR studio: a photo becomes a 3D element (cut out, inflated, relief from its light, closed solid),
 * kept on the board as depth rules plus one small JPEG. Turn it by drag or hand pinch, view it as a
 * hologram, place it over the live camera, or in the room with WebXR where the device has it, and
 * export it as .glb for any 3D or AR viewer.
 */
export function ARApp({ win }) {
  const { dispatch } = useStore();
  const p = win.props;
  const stage = useRef(null);
  const canvas = useRef(null);
  const video = useRef(null);
  const viewer = useRef(null);
  const meshRef = useRef(null);
  const dragging = useRef(false);
  const pointers = useRef(new Map());
  const gridRef = useRef(null);
  const version = useRef(0); // bumps when the mesh or texture changes (redraw)
  const view = useRef({ yaw: -0.5, pitch: 0.18, dist: 3.4, pan: [0, 0], scale: 1 });
  const [glOk, setGlOk] = useState(true);
  const [stats, setStats] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [xrOk, setXrOk] = useState(false);
  const [xrOn, setXrOn] = useState(false);
  const [yawShown, setYawShown] = useState(view.current.yaw);
  const mode = p.mode || 'view'; // 'view' | 'ar'
  const depth = p.depth ?? 0.42;
  const holo = !!p.holo;
  const spin = p.spin ?? true;
  const drag = p.drag || 'turn'; // AR: 'turn' | 'move'
  const set = useCallback((props) => dispatch({ type: 'props', id: win.id, props }), [dispatch, win.id]);
  const live = useRef({});
  live.current = { depth, holo, spin, mode };

  // ---- viewer
  useEffect(() => {
    let v = null;
    try {
      v = createViewer(canvas.current, { xr: true });
    } catch (e) {
      setErr(`3D view unavailable: ${e.message}`);
    }
    if (!v) setGlOk(false);
    viewer.current = v;
    return () => {
      v?.dispose();
      viewer.current = null;
    };
  }, []);

  useEffect(() => {
    if (navigator.xr?.isSessionSupported) navigator.xr.isSessionSupported('immersive-ar').then(setXrOk, () => setXrOk(false));
  }, []);

  /** Put a built mesh (and the texture) into the viewer. */
  const show = useCallback(async (mesh, texSrc) => {
    meshRef.current = mesh;
    const v = viewer.current;
    if (!v) return;
    v.setMesh(mesh);
    if (texSrc) v.setTexture(await loadImage(texSrc));
    version.current++;
  }, []);

  /** Run the pipeline on a grid image; store rules + texture with the window. */
  const build = useCallback(
    async (grid, tex, cut = p.cut || 'auto') => {
      setBusy(true);
      setErr('');
      try {
        await new Promise((r) => setTimeout(r, 0)); // let the "building" state paint
        const t0 = performance.now();
        const out = photoTo3D(grid, { minCover: cut === 'card' ? 2 : 0.03 });
        const ms = Math.round(performance.now() - t0);
        gridRef.current = grid;
        await show(out.mesh, tex);
        const s = { ...out.rules.stats, vertices: out.mesh.vertexCount, triangles: out.mesh.triangleCount, cut: out.mode, ms };
        setStats(s);
        set({ src: tex, gw: grid.width, gh: grid.height, rules: { payload: out.rules.payload, max: out.rules.max }, cut, made: { cut: out.mode, ms, triangles: s.triangles } });
      } catch (e) {
        setErr(e.message);
      } finally {
        setBusy(false);
      }
    },
    [p.cut, set, show],
  );

  // ---- restore from the stored rules (no image processing on reload)
  useEffect(() => {
    if (!p.src || !p.rules || meshRef.current) return;
    try {
      const t0 = performance.now();
      const { mesh } = fromRules(p.rules, p.gw, p.gh);
      show(mesh, p.src).then(() => setStats({ vertices: mesh.vertexCount, triangles: mesh.triangleCount, cut: p.made?.cut, ms: Math.round(performance.now() - t0), restored: true }));
    } catch (e) {
      setErr(`could not restore the element: ${e.message}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.src]);

  const fromImage = useCallback(
    async (src, w, h) => {
      const { grid, tex } = prepare(src, w, h);
      await build(grid, tex);
    },
    [build],
  );

  const onFile = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return setErr('choose an image (a photo, a PNG with transparency works best)');
    const url = URL.createObjectURL(file);
    try {
      await fromImage(await loadImage(url));
    } catch (e) {
      setErr(e.message);
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  // ---- camera (rear camera on phones): passthrough AR, and taking a photo of an object
  useEffect(() => {
    if (mode !== 'ar' && !p.capture) return;
    let alive = true;
    let s = null;
    (async () => {
      try {
        s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        if (!alive) return s.getTracks().forEach((t) => t.stop());
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => {});
        }
      } catch (e) {
        setErr(`camera unavailable: ${e.message}`);
        set({ mode: 'view', capture: false });
      }
    })();
    return () => {
      alive = false;
      s?.getTracks().forEach((t) => t.stop());
    };
  }, [mode, p.capture, set]);

  const takePhoto = async () => {
    const vd = video.current;
    if (!vd?.videoWidth) return setErr('the camera is not ready yet');
    // the centre square of the frame: where the object is
    const side = Math.min(vd.videoWidth, vd.videoHeight);
    const c = document.createElement('canvas');
    c.width = side;
    c.height = side;
    c.getContext('2d').drawImage(vd, (vd.videoWidth - side) / 2, (vd.videoHeight - side) / 2, side, side, 0, 0, side, side);
    set({ capture: false });
    await fromImage(c, side, side);
  };

  // ---- render loop (paused while a WebXR session draws)
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let sig = '';
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const v = viewer.current;
      const cv = canvas.current;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!v || !cv || xrOn || document.hidden || !meshRef.current) return;
      const r = stage.current.getBoundingClientRect();
      const dpr = Math.min(1.5, window.devicePixelRatio || 1); // sharp enough, and a third of 3x's pixels
      const W = Math.max(1, Math.round(r.width * dpr));
      const H = Math.max(1, Math.round(r.height * dpr));
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      }
      const L = live.current;
      if (L.spin && !dragging.current) view.current.yaw += dt * 0.5;
      const o = view.current;
      // draw only when something changed (the hologram's scan lines and the turntable always do)
      const now_sig = `${W}x${H} ${o.yaw.toFixed(4)} ${o.pitch.toFixed(4)} ${o.dist.toFixed(3)} ${o.pan} ${o.scale.toFixed(3)} ${L.depth} ${L.mode} ${meshRef.current.vertexCount} ${version.current}`;
      if (!L.holo && now_sig === sig) return;
      sig = now_sig;
      v.drawOrbit({ width: W, height: H, yaw: o.yaw, pitch: o.pitch, dist: o.dist, pan: o.pan, scale: o.scale, zScale: L.depth / 0.42, holo: L.holo, time: now / 1000, shadowStrength: L.mode === 'ar' ? 0.5 : 0.32 });
    };
    raf = requestAnimationFrame(frame);
    const tick = setInterval(() => setYawShown(view.current.yaw), 250);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(tick);
    };
  }, [xrOn]);

  // ---- turn / move / zoom: mouse, touch (two fingers zoom), hand pinch ([data-hand-own])
  const down = (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragging.current = true;
    const start = { ...view.current, pan: [...view.current.pan], x: e.clientX, y: e.clientY };
    let pinch0 = null;
    const move = (ev) => {
      if (!pointers.current.has(ev.pointerId)) return;
      pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const pts = [...pointers.current.values()];
      if (pts.length >= 2) {
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (!pinch0) pinch0 = { d, dist: view.current.dist, scale: view.current.scale };
        if (live.current.mode === 'ar') view.current.scale = Math.min(3, Math.max(0.25, (pinch0.scale * d) / pinch0.d));
        else view.current.dist = Math.min(9, Math.max(1.6, (pinch0.dist * pinch0.d) / d));
        return;
      }
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      if (live.current.mode === 'ar' && drag === 'move') {
        const r = stage.current.getBoundingClientRect();
        const k = (2 * Math.tan(0.375) * view.current.dist) / r.height; // screen px -> scene units at the model
        view.current.pan = [start.pan[0] + dx * k, start.pan[1] - dy * k];
      } else {
        view.current.yaw = start.yaw + dx * 0.01;
        view.current.pitch = Math.min(1.2, Math.max(-1.2, start.pitch + dy * 0.008));
      }
    };
    const up = (ev) => {
      pointers.current.delete(ev.pointerId);
      if (pointers.current.size) return;
      dragging.current = false;
      setYawShown(view.current.yaw);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    if (pointers.current.size === 1) {
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    }
  };
  useEffect(() => {
    const el = canvas.current;
    const wheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const k = Math.exp(e.deltaY * 0.0015);
      if (live.current.mode === 'ar') view.current.scale = Math.min(3, Math.max(0.25, view.current.scale / k));
      else view.current.dist = Math.min(9, Math.max(1.6, view.current.dist * k));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  // ---- outputs
  const exportGLB = useCallback(() => {
    const mesh = meshRef.current;
    if (!mesh) return setErr('make an element first: upload a photo, take one, or try the sample');
    const zs = live.current.depth / 0.42;
    const scaled = { ...mesh, positions: Float32Array.from(mesh.positions, (v, i) => (i % 3 === 2 ? v * zs : v)), bounds: { min: [mesh.bounds.min[0], mesh.bounds.min[1], mesh.bounds.min[2] * zs], max: [mesh.bounds.max[0], mesh.bounds.max[1], mesh.bounds.max[2] * zs] } };
    const glb = toGLB(scaled, { jpeg: p.src ? b64ToBytes(p.src) : null });
    download(glb, `${(win.title || 'omni-3d').replace(/[^\w-]+/g, '-').toLowerCase()}.glb`, 'model/gltf-binary');
    dispatch({ type: 'toast', text: `3D model saved (.glb, ${Math.round(glb.length / 1024)} KB)` });
  }, [dispatch, p.src, win.title]);

  const snapshot = () => {
    const cv = canvas.current;
    const out = document.createElement('canvas');
    out.width = cv.width;
    out.height = cv.height;
    const x = out.getContext('2d');
    const vd = video.current;
    if (mode === 'ar' && vd?.videoWidth) {
      const k = Math.max(out.width / vd.videoWidth, out.height / vd.videoHeight);
      x.drawImage(vd, (out.width - vd.videoWidth * k) / 2, (out.height - vd.videoHeight * k) / 2, vd.videoWidth * k, vd.videoHeight * k);
    } else {
      x.fillStyle = '#05070d';
      x.fillRect(0, 0, out.width, out.height);
    }
    x.drawImage(cv, 0, 0);
    out.toBlob((b) => b && b.arrayBuffer().then((buf) => download(new Uint8Array(buf), 'omni-ar-snapshot.png', 'image/png')), 'image/png');
  };

  // ---- WebXR: place the element on a real surface (Android Chrome and other WebXR AR browsers)
  const startXR = async () => {
    const v = viewer.current;
    if (!v || !meshRef.current) return setErr('make an element first');
    try {
      const overlay = stage.current.closest('.ar-app');
      const session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'local'], optionalFeatures: ['dom-overlay'], domOverlay: { root: overlay } });
      const gl = v.gl;
      if (gl.makeXRCompatible) await gl.makeXRCompatible();
      // eslint-disable-next-line no-undef
      session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl) });
      const ref = await session.requestReferenceSpace('local');
      const hit = await session.requestHitTestSource({ space: await session.requestReferenceSpace('viewer') });
      let reticle = null;
      let placed = null;
      session.addEventListener('select', () => {
        if (reticle) placed = reticle;
      });
      setXrOn(true);
      session.addEventListener('end', () => setXrOn(false));
      const metres = 0.15; // a 30 cm element; pinch-scale in passthrough mode changes this too
      const onFrame = (t, frame) => {
        session.requestAnimationFrame(onFrame);
        const pose = frame.getViewerPose(ref);
        const layer = session.renderState.baseLayer;
        gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (!pose) return;
        const hits = frame.getHitTestResults(hit);
        if (hits.length) reticle = hits[0].getPose(ref).transform.matrix;
        const at = placed || reticle;
        if (!at) return;
        const s = metres * view.current.scale;
        const b = v.bounds;
        const model = chain(new Float32Array(at), mat4.translate(0, -b.min[1] * s, 0), mat4.scale(s), mat4.rotY(view.current.yaw));
        for (const vw of pose.views) {
          const vp = layer.getViewport(vw);
          gl.viewport(vp.x, vp.y, vp.width, vp.height);
          const e = vw.transform.position;
          v.draw({ proj: vw.projectionMatrix, view: vw.transform.inverse.matrix, model, eye: [e.x, e.y, e.z], zScale: live.current.depth / 0.42, holo: live.current.holo, time: t / 1000, alpha: placed ? 1 : 0.6, shadowStrength: 0.5, clear: false });
        }
      };
      session.requestAnimationFrame(onFrame);
    } catch (e) {
      setErr(`room AR could not start: ${e.message}`);
      setXrOn(false);
    }
  };

  // voice: "place it in my room" / "export the 3D model"
  useEffect(() => {
    const on = (e) => {
      if (e.detail.action === 'export') exportGLB();
      if (e.detail.action === 'ar') set({ mode: 'ar' });
    };
    window.addEventListener('omni:ar3d', on);
    return () => window.removeEventListener('omni:ar3d', on);
  }, [exportGLB, set]);

  const onDrop = (e) => {
    e.preventDefault();
    onFile(e.dataTransfer?.files?.[0]);
  };

  const has = !!meshRef.current || !!p.src;
  return (
    <div className="app ar-app" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <div className="toolbar">
        <label className="tool file" data-air>
          Photo… <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files[0])} data-testid="ar-upload" hidden />
        </label>
        <button className="tool" onClick={() => set({ capture: !p.capture })} data-testid="ar-capture">{p.capture ? 'Cancel' : 'Camera'}</button>
        <button className="tool" onClick={() => fromImage(sampleImage(), 320, 320)} data-testid="ar-sample">Sample</button>
        <span className="sep" />
        <button className={`tool${mode === 'ar' ? ' on' : ''}`} aria-pressed={mode === 'ar'} onClick={() => set({ mode: mode === 'ar' ? 'view' : 'ar', capture: false })} data-testid="ar-mode">{mode === 'ar' ? 'Exit AR' : 'AR'}</button>
        {xrOk && <button className="tool" onClick={startXR} data-testid="ar-xr">In my room</button>}
        <button className={`tool${holo ? ' on' : ''}`} aria-pressed={holo} onClick={() => set({ holo: !holo })} data-testid="ar-holo">Hologram</button>
        <button className={`tool${spin ? ' on' : ''}`} aria-pressed={spin} onClick={() => set({ spin: !spin })} data-testid="ar-spin">Spin</button>
        <span className="grow" />
        <button className="tool" onClick={snapshot} disabled={!has}>Snapshot</button>
        <button className="btn" onClick={exportGLB} disabled={!has} data-testid="ar-export">Export .glb</button>
      </div>
      <div className="row ar-controls small">
        <label className="row" title="How far the element stands out">
          Depth <input type="range" min="0.1" max="1.2" step="0.02" value={depth} onChange={(e) => set({ depth: Number(e.target.value) })} data-testid="ar-depth" />
        </label>
        <label className="row" title="Object: cut out from its background · Card: the whole photo in relief">
          Cut
          <select value={p.cut || 'auto'} onChange={(e) => (gridRef.current ? build(gridRef.current, p.src, e.target.value) : set({ cut: e.target.value }))} data-testid="ar-cut">
            <option value="auto">object</option>
            <option value="card">photo card</option>
          </select>
        </label>
        {mode === 'ar' && (
          <span className="seg" role="radiogroup" aria-label="Drag">
            <button role="radio" aria-checked={drag === 'turn'} className={drag === 'turn' ? 'on' : ''} onClick={() => set({ drag: 'turn' })}>Turn</button>
            <button role="radio" aria-checked={drag === 'move'} className={drag === 'move' ? 'on' : ''} onClick={() => set({ drag: 'move' })} data-testid="ar-drag-move">Move</button>
          </span>
        )}
        <span className="grow" />
        {stats && (
          <span className="muted" data-testid="ar-stats" data-vertices={stats.vertices} data-cut={stats.cut}>
            {stats.triangles.toLocaleString()} triangles · {stats.cut === 'card' ? 'photo card' : 'cut out'}
            {stats.ratio ? ` · depth as ${stats.segments} rules (${stats.ratio.toFixed(1)}× smaller)` : ''} · {stats.restored ? 'restored from rules' : 'built'} in {stats.ms} ms
          </span>
        )}
      </div>
      <div ref={stage} className={`ar-stage${mode === 'ar' ? ' passthrough' : ''}${holo ? ' holo' : ''}`} data-testid="ar-stage">
        {(mode === 'ar' || p.capture) && <video ref={video} className="ar-video" playsInline muted autoPlay />}
        <canvas ref={canvas} className="ar-canvas" data-hand-own data-testid="ar-canvas" data-yaw={yawShown.toFixed(2)} onPointerDown={down} onDoubleClick={() => Object.assign(view.current, { yaw: -0.5, pitch: 0.18, dist: 3.4, pan: [0, 0], scale: 1 })} />
        {p.capture && (
          <div className="ar-capture">
            <span className="ar-frame" aria-hidden />
            <button className="btn" onClick={takePhoto} data-testid="ar-shoot">Take photo</button>
          </div>
        )}
        {!has && !busy && !p.capture && (
          <div className="ar-empty">
            <strong>Photo → 3D element</strong>
            <span>Drop a photo here, take one with the camera, or try the sample. An object on a plain background (or a PNG with transparency) is cut out and rounded into a solid; any other photo becomes a relief card.</span>
          </div>
        )}
        {busy && <div className="ar-empty">building the 3D element…</div>}
        {!glOk && <div className="ar-empty">This device has no WebGL, so the element cannot be shown here; it can still be built and exported as .glb.</div>}
      </div>
      {err && <p className="error small" data-testid="ar-error">{err}</p>}
    </div>
  );
}
