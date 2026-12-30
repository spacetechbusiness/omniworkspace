/**
 * Inside view: you sit inside the ship and look out. A thin hull runs round the edge of the
 * screen (about 5 to 8 % of it, counting the top console), with small computing consoles in the
 * lower sill and running lights in the side pillars; everything else is the window onto space.
 * The board and every control are moved in by the hull's thickness (--hull, --hull-b on .shell),
 * so the hull never covers anything. "Outside view" (settings.ship = 'out') removes it all.
 * An original design. Pure decoration: no pointer events, hidden from screen readers.
 */
const BARS = [0, 1, 2, 3, 4, 5, 6];

export function ShipFrame() {
  return (
    <div className="shipframe" aria-hidden data-testid="ship-frame">
      <div className="sf-glass" />
      <div className="sf-side sf-left">
        <i className="sf-run" />
      </div>
      <div className="sf-side sf-right">
        <i className="sf-run" />
      </div>
      <div className="sf-sill">
        <span className="sf-console">
          <b>NAV</b> 042·7
        </span>
        <span className="sf-console sf-bars">
          {BARS.map((i) => (
            <i key={i} style={{ animationDelay: `${(i * 0.37) % 1.9}s` }} />
          ))}
        </span>
        <span className="sf-console">
          <b>DRIVE</b> CRUISE
        </span>
        <span className="sf-console sf-wide">
          <b>SHIELDS</b> 100%
        </span>
        <span className="sf-console sf-bars">
          {BARS.map((i) => (
            <i key={i} style={{ animationDelay: `${(i * 0.53) % 2.3}s` }} />
          ))}
        </span>
        <span className="sf-console sf-wide">
          <b>COMMS</b> OPEN
        </span>
      </div>
    </div>
  );
}
