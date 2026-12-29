/**
 * The launch bay seen from the helm: the forward viewscreen (the live starfield shows through it),
 * the bulkheads and ceiling ribs around it, and the helm console below with its keys and gauges.
 * An original design, drawn in the theme's own colours. Pure decoration: no pointer events, hidden
 * from screen readers. "Punch it" (the .warping class on the launch bay) brings the engines up:
 * the readouts go to warp, the gauges fill, the hull shakes and the viewscreen flashes.
 */
const KEYS_L = Array.from({ length: 18 }, (_, i) => ({ x: 250 + (i % 6) * 34, y: 700 + Math.floor(i / 6) * 26, d: (i * 0.37) % 2.4 }));
const KEYS_R = Array.from({ length: 18 }, (_, i) => ({ x: 1180 + (i % 6) * 34, y: 700 + Math.floor(i / 6) * 26, d: (i * 0.53) % 2.4 }));
const TICKS = Array.from({ length: 24 }, (_, i) => i * 15);
// the forward window: a wide, faceted canopy
const WINDOW = 'M300 96 L1300 96 L1470 250 L1400 540 L200 540 L130 250 Z';

export function BridgeView({ warp }) {
  return (
    <div className={`bridge${warp ? ' engaged' : ''}`} aria-hidden data-testid="bridge-view">
      <svg className="bridge-hull" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="hullShade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--bg)', stopOpacity: 0.96 }} />
            <stop offset="0.6" style={{ stopColor: 'var(--panel)', stopOpacity: 0.9 }} />
            <stop offset="1" style={{ stopColor: 'var(--bg)', stopOpacity: 0.98 }} />
          </linearGradient>
          <linearGradient id="consoleShade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--panel-2)', stopOpacity: 0.95 }} />
            <stop offset="1" style={{ stopColor: 'var(--bg)', stopOpacity: 1 }} />
          </linearGradient>
          <radialGradient id="glass" cx="0.5" cy="0.45" r="0.6">
            <stop offset="0.7" style={{ stopColor: 'var(--accent)', stopOpacity: 0 }} />
            <stop offset="1" style={{ stopColor: 'var(--accent)', stopOpacity: 0.12 }} />
          </radialGradient>
        </defs>

        {/* bulkheads: everything but the window */}
        <path d={`M0 0 H1600 V900 H0 Z ${WINDOW}`} fillRule="evenodd" fill="url(#hullShade)" />
        <path d={WINDOW} fill="url(#glass)" />
        {/* ceiling ribs and wall seams */}
        <g className="hull-lines">
          <path d="M0 40 Q800 -30 1600 40" />
          <path d="M0 70 Q800 10 1600 70" />
          <path d="M60 0 L130 250 L60 620" />
          <path d="M1540 0 L1470 250 L1540 620" />
          <path d="M0 330 L130 250" />
          <path d="M1600 330 L1470 250" />
          <path d="M520 0 L560 96" />
          <path d="M1080 0 L1040 96" />
        </g>
        {/* window frame and struts */}
        <path className="window-frame" d={WINDOW} />
        <g className="struts">
          <path d="M620 96 L590 540" />
          <path d="M980 96 L1010 540" />
        </g>
        {/* targeting ring in the middle of the view */}
        <g className="reticle" transform="translate(800 318)">
          <circle r="120" />
          <circle r="78" className="dim" />
          {TICKS.map((a) => (
            <line key={a} x1="0" y1={a % 90 ? -128 : -140} x2="0" y2="-120" transform={`rotate(${a})`} />
          ))}
          <path d="M-170 0 H-136 M136 0 H170 M0 -170 V-150 M0 150 V170" />
        </g>
        {/* helm console */}
        <path className="console" d="M0 900 L0 760 L170 640 L1430 640 L1600 760 L1600 900 Z" fill="url(#consoleShade)" />
        <path className="console-edge" d="M0 760 L170 640 L1430 640 L1600 760" />
        <path className="console-edge dim" d="M60 900 L230 668 L1370 668 L1540 900" />
        <g className="keys">
          {KEYS_L.concat(KEYS_R).map((k, i) => (
            <rect key={i} x={k.x} y={k.y} width="24" height="14" rx="2" className={`key k${i % 4}`} style={{ animationDelay: `${k.d}s` }} />
          ))}
        </g>
        {/* gauges: power and speed, they fill on "punch it" */}
        <g className="gauges">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <rect key={`a${i}`} x={180 + i * 14} y="788" width="10" height="44" className="bar" style={{ transitionDelay: `${i * 0.06}s` }} />
          ))}
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <rect key={`b${i}`} x={1310 + i * 14} y="788" width="10" height="44" className="bar" style={{ transitionDelay: `${i * 0.06}s` }} />
          ))}
        </g>
      </svg>

      <div className="bridge-readout top-left">
        <span>HELM</span>
        <b>{warp ? 'WARP 9 · ENGAGED' : 'IMPULSE · STANDBY'}</b>
      </div>
      <div className="bridge-readout top-right">
        <span>HEADING</span>
        <b>042 MARK 7</b>
      </div>
      <div className="bridge-flash" />
    </div>
  );
}
