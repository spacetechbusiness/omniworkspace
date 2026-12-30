/**
 * The launch bay seen from the helm of a sleek, modern ship: a panoramic viewscreen that fills
 * almost the whole screen (the live starfield streams past through it), a thin curved canopy above,
 * slim light pillars at the sides and a low glass console below with its computing panels, keys
 * and gauges. Most of the screen is space; the ship is a thin frame round it. An original design,
 * drawn in the theme's own colours. Pure decoration: no pointer events, hidden from screen readers.
 * "Punch it" (the .warping class on the launch bay) brings the engines up: the readouts go to
 * warp, the gauges fill, the frame glows, the view surges forward and flashes.
 */
const KEYS_L = Array.from({ length: 12 }, (_, i) => ({ x: 236 + (i % 6) * 26, y: 858 + Math.floor(i / 6) * 16, d: (i * 0.37) % 2.4 }));
const KEYS_R = Array.from({ length: 12 }, (_, i) => ({ x: 1210 + (i % 6) * 26, y: 858 + Math.floor(i / 6) * 16, d: (i * 0.53) % 2.4 }));
const TICKS = Array.from({ length: 24 }, (_, i) => i * 15);
// the canopy's lower edge and the console's upper edge: long, shallow curves
const CANOPY = 'M0 64 C360 34 1240 34 1600 64';
const SILL = 'M0 846 C360 820 1240 820 1600 846';

export function BridgeView({ warp }) {
  return (
    <div className={`bridge${warp ? ' engaged' : ''}`} aria-hidden data-testid="bridge-view">
      <svg className="bridge-hull" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="hullShade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--panel-2)', stopOpacity: 0.98 }} />
            <stop offset="1" style={{ stopColor: 'var(--bg)', stopOpacity: 0.96 }} />
          </linearGradient>
          <linearGradient id="consoleShade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--panel)', stopOpacity: 0.94 }} />
            <stop offset="1" style={{ stopColor: 'var(--bg)', stopOpacity: 1 }} />
          </linearGradient>
          <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0.35" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.035" />
            <stop offset="0.62" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="pillarLight" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--accent)', stopOpacity: 0 }} />
            <stop offset="0.5" style={{ stopColor: 'var(--accent)', stopOpacity: 0.9 }} />
            <stop offset="1" style={{ stopColor: 'var(--accent)', stopOpacity: 0 }} />
          </linearGradient>
        </defs>

        {/* the glass: a faint reflection across the viewscreen */}
        <rect className="sheen" x="0" y="0" width="1600" height="900" fill="url(#sheen)" />

        {/* the canopy above and the slim pillars at the sides */}
        <path d={`M0 0 H1600 V64 C1240 34 360 34 0 64 Z`} fill="url(#hullShade)" />
        <path d="M0 60 L40 56 L26 900 L0 900 Z" fill="url(#hullShade)" />
        <path d="M1600 60 L1560 56 L1574 900 L1600 900 Z" fill="url(#hullShade)" />
        <path className="window-frame" d={CANOPY} />
        <path className="window-frame dim" d="M0 78 C360 50 1240 50 1600 78" />
        <path className="pillar-light" d="M30 110 L20 800" stroke="url(#pillarLight)" />
        <path className="pillar-light" d="M1570 110 L1580 800" stroke="url(#pillarLight)" />

        {/* a quiet targeting ring in the middle of the view */}
        <g className="reticle" transform="translate(800 400)">
          <circle r="120" />
          <circle r="78" className="dim" />
          {TICKS.map((a) => (
            <line key={a} x1="0" y1={a % 90 ? -128 : -140} x2="0" y2="-120" transform={`rotate(${a})`} />
          ))}
          <path d="M-170 0 H-136 M136 0 H170 M0 -170 V-150 M0 150 V170" />
        </g>

        {/* the low glass console with its computing panels */}
        <path className="console" d={`M0 900 V846 C360 820 1240 820 1600 846 V900 Z`} fill="url(#consoleShade)" />
        <path className="console-edge" d={SILL} />
        <rect className="panel" x="220" y="850" width="176" height="40" rx="6" />
        <rect className="panel" x="1194" y="850" width="176" height="40" rx="6" />
        <g className="keys">
          {KEYS_L.concat(KEYS_R).map((k, i) => (
            <rect key={i} x={k.x} y={k.y} width="18" height="9" rx="2" className={`key k${i % 4}`} style={{ animationDelay: `${k.d}s` }} />
          ))}
        </g>
        {/* gauges: power and speed, they fill on "punch it" */}
        <g className="gauges">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <rect key={`a${i}`} x={640 + i * 12} y="856" width="8" height="28" rx="1" className="gauge-bar" style={{ transitionDelay: `${i * 0.06}s` }} />
          ))}
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <rect key={`b${i}`} x={868 + i * 12} y="856" width="8" height="28" rx="1" className="gauge-bar" style={{ transitionDelay: `${i * 0.06}s` }} />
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
