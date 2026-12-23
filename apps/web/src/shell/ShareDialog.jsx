import { useEffect, useMemo, useState } from 'react';
import { encode } from 'uqr';
import { QR_MAX } from '../lib/sharelink.js';

/**
 * Share: a link, its QR code, copy, the phone's share sheet and a QR picture to download.
 *
 *   Lifetime   the workspace is inside the link: it never expires, nothing is stored anywhere
 *   Cloud      a short link to the saved cloud copy: it always opens the latest save, and lasts
 *              as long as the API server keeps its data
 *
 * Opened by the `share` command (voice: "share", "share QR code", "share cloud link").
 */

/** QR modules -> one SVG path (dark squares), with the quiet zone. */
function qrPath(text) {
  if (!text || text.length > QR_MAX) return null;
  try {
    const qr = encode(text, { ecc: text.length < 1200 ? 'M' : 'L', border: 0 });
    let d = '';
    qr.data.forEach((row, y) => row.forEach((on, x) => on && (d += `M${x + 4} ${y + 4}h1v1h-1z`)));
    return { d, size: qr.size + 8, version: qr.version };
  } catch {
    return null; // longer than a QR code can hold
  }
}

async function qrPng(qr, px = 1024) {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, px, px);
  g.fillStyle = '#000';
  g.scale(px / qr.size, px / qr.size);
  g.fill(new Path2D(qr.d));
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}

export function ShareDialog({ lifetime, cloud: cloudAtOpen, mode: initial, tooLong, getCloud, onClose }) {
  const [mode, setMode] = useState(initial === 'cloud' || !lifetime ? 'cloud' : 'lifetime');
  const [cloud, setCloud] = useState(cloudAtOpen);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = mode === 'cloud' ? cloud : lifetime;
  const qr = useMemo(() => qrPath(url), [url]);
  const canCloud = !!(cloud || getCloud);

  // the cloud tab saves first, so its link opens what is on screen now
  const pickCloud = async () => {
    setMode('cloud');
    if (!getCloud || saving) return;
    setSaving(true);
    try {
      setCloud((await getCloud()) || cloud);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  useEffect(() => setCopied(false), [url]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      document.querySelector('[data-testid="share-url"]')?.select();
    }
  };
  const nativeShare = () => navigator.share?.({ title: 'Omni Workspace', text: 'Open my Omni Workspace board', url }).catch(() => {});
  const download = async () => {
    const blob = await qrPng(qr);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `omni-workspace-${mode}-qr.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  return (
    <div className="palette-backdrop" onPointerDown={onClose}>
      <div className="share" role="dialog" aria-label="Share this workspace" data-testid="share-dialog" data-mode={mode} onPointerDown={(e) => e.stopPropagation()}>
        <div className="share-head">
          <strong>Share this workspace</strong>
          <button className="tool" data-testid="share-close" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
        {lifetime && canCloud && (
          <div className="seg" role="tablist">
            <button className={`tool${mode === 'lifetime' ? ' on' : ''}`} data-testid="share-mode-lifetime" onClick={() => setMode('lifetime')}>
              Lifetime link
            </button>
            <button className={`tool${mode === 'cloud' ? ' on' : ''}`} data-testid="share-mode-cloud" onClick={pickCloud}>
              Cloud link
            </button>
          </div>
        )}
        <div className="share-qr">
          {qr ? (
            <svg data-testid="share-qr" data-version={qr.version} viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="QR code of the link" shapeRendering="crispEdges">
              <rect width={qr.size} height={qr.size} fill="#fff" />
              <path d={qr.d} fill="#000" />
            </svg>
          ) : (
            <p className="muted small" data-testid="share-qr-none">
              {saving ? 'Saving to the cloud…' : url ? 'This board holds too much for a QR code. The link works the same: copy it or send it.' : 'No cloud link: the cloud save did not finish.'}
              {!saving && url && mode === 'lifetime' && canCloud ? ' The cloud link fits in a QR code.' : ''}
            </p>
          )}
        </div>
        <input className="share-url" data-testid="share-url" readOnly value={url || ''} onFocus={(e) => e.target.select()} />
        <div className="share-actions">
          <button className="btn" data-testid="share-copy" disabled={!url} onClick={copy}>
            {copied ? 'Copied ✓' : 'Copy link'}
          </button>
          {typeof navigator !== 'undefined' && navigator.share && (
            <button className="tool" data-testid="share-native" disabled={!url} onClick={nativeShare}>
              Share…
            </button>
          )}
          <button className="tool" data-testid="share-qr-download" disabled={!qr} onClick={download}>
            Download QR
          </button>
        </div>
        <p className="muted small" data-testid="share-note">
          {mode === 'lifetime'
            ? 'Lifetime link: the board travels inside the link, so it never expires and is not stored on any server. Anyone with the link or QR code opens their own copy.'
            : 'Cloud link: opens the latest cloud save of this board. It works for as long as the API server keeps its data.'}
          {tooLong && mode !== 'lifetime' ? ' This board is too large for a lifetime link; export a .omniws file to keep a copy that never expires.' : ''}
        </p>
      </div>
    </div>
  );
}
