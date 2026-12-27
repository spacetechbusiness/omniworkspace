import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { connection } from '../../ai/omnistack.js';
import { mask } from '../../ai/keys.js';
import { ENDPOINTS, ENDPOINT_BY_ID, exampleBody, buildRequest, redact, mediaOf, toCurl, toPowerShell, toFetch } from '../../ai/restconsole.js';

const SNIPPETS = { curl: ['curl (bash)', toCurl], ps: ['PowerShell', toPowerShell], fetch: ['JavaScript (fetch)', toFetch] };
const TIMEOUT_MS = 120_000;

/**
 * AI Studio → REST API: send any Omnistack route of the Omni API and read the answer, as an outside
 * program would. The request goes to this app's API (which forwards to the Kaggle Omnistack server),
 * with the saved URL and key as headers when "use my saved connection" is on. Nothing here is saved.
 */
export function ApiConsole() {
  const { state } = useStore();
  const conn = connection(state.settings);
  const [epId, setEpId] = useState('info');
  const ep = ENDPOINT_BY_ID[epId];
  const [bodyText, setBodyText] = useState('');
  const [jobId, setJobId] = useState('');
  const [vault, setVault] = useState('');
  const [useSaved, setUseSaved] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState(null);
  const [kind, setKind] = useState('curl');
  const [copied, setCopied] = useState('');
  const urls = useRef([]);

  useEffect(() => setBodyText(exampleBody(ep)), [epId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  let req = null;
  let reqErr = '';
  try {
    req = buildRequest(ep, { base: conn.base, bodyText, jobId, vault, conn, useSaved });
  } catch (e) {
    reqErr = e.message;
  }

  const send = async () => {
    if (!req) return setErr(reqErr);
    setBusy(true);
    setErr('');
    setRes(null);
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    const t0 = performance.now();
    try {
      const r = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body, signal: ctrl.signal });
      const text = await r.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {}
      const media = mediaOf(json).map((m) => {
        const bin = atob(m.data);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const src = URL.createObjectURL(new Blob([bytes], { type: m.mime }));
        urls.current.push(src);
        return { ...m, src };
      });
      setRes({ status: r.status, ok: r.ok, ms: Math.round(performance.now() - t0), retry: r.headers.get('retry-after'), type: r.headers.get('content-type') || '', json, text, media });
      if (r.status === 202 && json?.job_id) setJobId(json.job_id);
      if (epId === 'vault-put' && json?.token) setVault(json.token);
      if (epId === 'vault-delete' && r.status === 204) setVault('');
    } catch (e) {
      setErr(e.name === 'AbortError' ? `No answer after ${TIMEOUT_MS / 1000} s.` : `Could not reach the Omni API (${e.message}).`);
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!req) return;
    try {
      await navigator.clipboard.writeText(SNIPPETS[kind][1](req));
      setCopied('Copied. Set OMNISTACK_URL and OMNISTACK_KEY in your shell first (see docs/omnistack-api.md).');
    } catch {
      setCopied('Copy is blocked here: select the text and copy it.');
    }
  };

  if (!conn.base) return <p className="muted" data-testid="api-console">The REST API console needs the Omni API (the server edition, or an API URL in settings).</p>;

  const shown = (h) => Object.entries(h).map(([k, v]) => [k, k === 'x-omnistack-key' ? mask(v) : k === 'x-omni-vault' ? `${v.slice(0, 8)}…` : k === 'authorization' ? `${v.slice(0, 14)}…` : v]);
  return (
    <div className="api-console" data-testid="api-console">
      <p className="muted small">
        Try every Omnistack route of the Omni API, as an outside program would. Requests go to <code>{conn.base}</code>, which forwards them to your Kaggle Omnistack server. The full reference with request and response bodies is in <b>docs/omnistack-api.md</b>.
      </p>
      <div className="row">
        <select className="grow" value={epId} onChange={(e) => { setEpId(e.target.value); setRes(null); setErr(''); }} aria-label="Endpoint" data-testid="api-endpoint">
          {ENDPOINTS.map((e) => (
            <option key={e.id} value={e.id}>{e.method} {e.path} · {e.label}</option>
          ))}
        </select>
      </div>
      {ep.path.includes('{job_id}') && (
        <div className="row">
          <input className="grow" placeholder="job_id from a 202 answer" value={jobId} onChange={(e) => setJobId(e.target.value)} aria-label="Job id" data-testid="api-job" />
        </div>
      )}
      {ep.method === 'POST' && (
        <textarea className="api-body" spellCheck={false} rows={Math.min(12, Math.max(4, bodyText.split('\n').length + 1))} value={bodyText} onChange={(e) => setBodyText(e.target.value)} aria-label="Request body (JSON)" data-testid="api-body" />
      )}
      <div className="row small">
        <label title="Send the Omnistack URL and key saved on the Omnistack tab as x-omnistack-url / x-omnistack-key">
          <input type="checkbox" checked={useSaved} onChange={(e) => setUseSaved(e.target.checked)} data-testid="api-saved" /> Use my saved connection {conn.key ? `(${mask(conn.key)})` : conn.url ? '(URL only)' : '(none saved: the server’s own)'}
        </label>
        <input className="grow" placeholder="x-omni-vault token (optional)" value={vault} onChange={(e) => setVault(e.target.value)} aria-label="Vault token" data-testid="api-vault" />
        <button className="btn" onClick={send} disabled={busy || !req} data-testid="api-send">{busy ? 'Sending…' : 'Send'}</button>
      </div>
      {req ? (
        <pre className="api-req small" data-testid="api-request">{`${req.method} ${req.url}\n${shown(req.headers).map(([k, v]) => `${k}: ${v}`).join('\n')}`}</pre>
      ) : (
        <p className="error small">{reqErr}</p>
      )}
      {err && <p className="error small" role="alert" data-testid="api-error">{err}</p>}
      {res && (
        <section className="api-res" data-testid="api-response">
          <div className="row small">
            <span className={`pill ${res.ok ? 'ok' : res.status === 202 ? 'warn' : 'bad'}`} data-testid="api-status">{res.status}</span>
            <span className="muted">{res.ms} ms{res.type ? ` · ${res.type.split(';')[0]}` : ''}{res.retry ? ` · Retry-After ${res.retry} s` : ''}</span>
            {res.status === 202 && res.json?.job_id && (
              <button className="tool" onClick={() => { setEpId('job'); setRes(null); }} data-testid="api-poll">Poll this job</button>
            )}
          </div>
          {res.media.length > 0 && (
            <div className="api-media" data-testid="api-media">
              {res.media.map((m) => (m.kind === 'image' ? <img key={m.src} src={m.src} alt="Omnistack picture" /> : m.kind === 'audio' ? <audio key={m.src} src={m.src} controls /> : <video key={m.src} src={m.src} controls playsInline />))}
            </div>
          )}
          <pre className="api-json" data-own-wheel data-testid="api-json">{res.json ? JSON.stringify(redact(res.json), null, 2) : res.text || '(no body)'}</pre>
        </section>
      )}
      <section className="api-snippets">
        <div className="row small">
          <b>Test it from outside</b>
          <select value={kind} onChange={(e) => { setKind(e.target.value); setCopied(''); }} aria-label="Snippet language" data-testid="api-snippet-kind">
            {Object.entries(SNIPPETS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <button className="tool" onClick={copy} disabled={!req} data-testid="api-copy">Copy</button>
        </div>
        {req && <pre className="api-snippet small" data-testid="api-snippet">{SNIPPETS[kind][1](req)}</pre>}
        {copied && <p className="muted small">{copied}</p>}
      </section>
    </div>
  );
}
