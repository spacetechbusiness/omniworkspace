import { useEffect, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { apiBase } from '../../lib/api.js';
import { getKey, setKey, loadSecrets, mask } from '../../ai/keys.js';
import { kaggleCreds, keysInfo, checkKaggle, findOmnistack, mintOmniKey, createToken, tokenInfo, revokeToken, autoSetup } from '../../ai/omnikeys.js';

/**
 * Key setup, in order: 1. the Kaggle key, 2. the Omnistack keys (URL found through Kaggle or pasted;
 * an omni_… key pasted, or made with the Omnistack admin key), 3. one secret Omni token sealed by the
 * Omni API that holds them all. Keys stay in this browser; the admin key is used once, never kept.
 */
export function KeySetup({ onSaved }) {
  const { state } = useStore();
  const base = apiBase(state.settings);
  const remember = loadSecrets().remember;
  const [info, setInfo] = useState(null);
  const [user, setUser] = useState(getKey('kaggleUser'));
  const [secret, setSecret] = useState('');
  const [kaggleOk, setKaggleOk] = useState(null);
  const [notebook, setNotebook] = useState('');
  const [url, setUrl] = useState(getKey('omnistackUrl'));
  const [omniKey, setOmniKey] = useState('');
  const [adminKey, setAdminKey] = useState('');
  const [name, setName] = useState('my devices');
  const [days, setDays] = useState(30);
  const [made, setMade] = useState(null);
  const [current, setCurrent] = useState(null);
  const [busy, setBusy] = useState('');
  const [steps, setSteps] = useState(null);
  const [msg, setMsg] = useState({});
  const say = (step, text, bad = false) => setMsg((m) => ({ ...m, [step]: { text, bad } }));

  const savedKaggle = () => {
    const token = getKey('kaggle');
    const key = getKey('kaggleKey');
    const username = getKey('kaggleUser');
    return token ? { username, token } : key ? { username, key } : null;
  };
  const kaggle = () => (secret.trim() ? kaggleCreds({ username: user, secret }) : savedKaggle());

  useEffect(() => {
    if (!base) return;
    keysInfo(base).then(setInfo, () => setInfo(null));
    const t = getKey('omniToken');
    if (t) tokenInfo(base, t).then(setCurrent, () => setCurrent({ error: 'the saved token no longer works (expired, revoked, or the server secret changed)' }));
  }, [base]);

  const run = async (step, fn) => {
    setBusy(step);
    try {
      await fn();
    } catch (e) {
      say(step, e.message, true);
    } finally {
      setBusy('');
    }
  };

  const step1 = () =>
    run('kaggle', async () => {
      const k = kaggle();
      if (!k || !(k.token || k.key)) throw new Error('Paste your Kaggle API token (kaggle.com → Settings → API → Create new token), or the whole kaggle.json.');
      if (!k.username) throw new Error('Type your Kaggle username too.');
      say('kaggle', 'Checking with Kaggle…');
      const r = await checkKaggle(base, k);
      setKey('kaggleUser', k.username, remember);
      if (k.token) setKey('kaggle', k.token, remember);
      if (k.key) setKey('kaggleKey', k.key, remember);
      setUser(k.username);
      setSecret('');
      setKaggleOk(r);
      if (r.omnistack[0] && !notebook) setNotebook(r.omnistack.find((n) => /rest-api/.test(n.ref))?.ref || r.omnistack[0].ref);
      say('kaggle', `Kaggle key works for ${r.username}: ${r.notebooks} notebooks, ${r.omnistack.length} Omnistack (${r.omnistack.map((n) => n.ref).join(', ') || 'none'}). Saved in this browser.`);
    });

  const find = () =>
    run('omni', async () => {
      const k = savedKaggle() || kaggle();
      if (!k) throw new Error('Do step 1 first: the Kaggle key.');
      say('omni', 'Looking at the notebook\'s output on Kaggle…');
      const r = await findOmnistack(base, k, notebook || undefined);
      if (!r.url) return say('omni', `${r.notebook}${r.status ? ` (${r.status})` : ''}: ${r.hint}`, true);
      setUrl(r.url);
      say('omni', `Found ${r.url} in ${r.foundIn} of ${r.notebook}. ${r.health?.status === 'ok' ? `It answers: tiers ${(r.health.tiers || []).join(', ')}.` : `It does not answer now (${r.health?.error || 'no health'}): start the notebook, then find again.`}`, r.health?.status !== 'ok');
    });

  const mint = () =>
    run('omni', async () => {
      if (!url.trim()) throw new Error('Find or paste the Omnistack URL first.');
      if (!adminKey.trim()) throw new Error('Paste the Omnistack admin key (the notebook prints it); it is used once and not kept.');
      say('omni', 'Asking Omnistack for a new key…');
      const r = await mintOmniKey(base, { url: url.trim(), adminKey: adminKey.trim(), name });
      setAdminKey('');
      setOmniKey(r.key);
      say('omni', `New key ${r.masked} made. Save it in step 3 (it is shown only now).`);
    });

  const save = () =>
    run('token', async () => {
      const u = url.trim().replace(/\/+$/, '');
      const ok = omniKey.trim() || getKey('omnistack');
      const k = savedKaggle();
      if (!k && !u && !ok) throw new Error('Nothing to save yet: do steps 1 and 2.');
      if (u) setKey('omnistackUrl', u, remember);
      if (omniKey.trim()) setKey('omnistack', omniKey.trim(), remember);
      const nb = notebook.includes('/') ? notebook : undefined;
      const r = await createToken(base, { kaggle: k || undefined, omnistack: { url: u || undefined, key: ok || undefined, notebook: nb }, name, days: Number(days) });
      setKey('omniToken', r.token, remember);
      setOmniKey('');
      setMade(r);
      setCurrent({ id: r.id, name: r.name, scopes: r.scopes, expiresAt: r.expiresAt, holds: r.holds });
      say('token', `Saved. Every Omnistack and Kaggle call from this app now sends this token; the server opens it.${r.persistent ? '' : ' Note: this server has no OMNI_TOKEN_SECRET, so the token stops working when it restarts.'}`);
      onSaved?.();
    });

  /** One click: Kaggle key (+ admin key or omni key) -> URL found, key made, token sealed and saved. */
  const auto = () =>
    run('auto', async () => {
      const k = kaggle();
      if (!k || !(k.token || k.key) || !k.username) throw new Error('Type your Kaggle username and paste its API token (or kaggle.json) in step 1 first.');
      say('auto', 'Setting up: Kaggle → Omnistack URL → key → token…');
      const r = await autoSetup(base, { kaggle: k, notebook: notebook.includes('/') ? notebook : undefined, url: url.trim() || undefined, omnistack: omniKey.trim() || getKey('omnistack') ? { key: omniKey.trim() || getKey('omnistack') } : undefined, adminKey: adminKey.trim() || undefined, name, days: Number(days) });
      // autosave: everything goes into this browser's key store; Omnistack calls send the token
      setKey('kaggleUser', k.username, remember);
      if (k.token) setKey('kaggle', k.token, remember);
      if (k.key) setKey('kaggleKey', k.key, remember);
      if (r.holds?.omnistack?.url) {
        setKey('omnistackUrl', r.holds.omnistack.url, remember);
        setUrl(r.holds.omnistack.url);
      }
      if (r.holds?.omnistack?.notebook) setNotebook(r.holds.omnistack.notebook);
      setKey('omniToken', r.token, remember);
      setSecret('');
      setAdminKey('');
      setOmniKey('');
      setMade(r);
      setCurrent({ id: r.id, name: r.name, scopes: r.scopes, expiresAt: r.expiresAt, holds: r.holds });
      setSteps(r.steps);
      say('auto', r.ready ? 'Done and saved: every Omnistack call from this app now uses this token. If Kaggle gives the notebook a new tunnel URL, the server finds it again by itself.' : 'Saved, but not ready yet: see the steps marked ✗ (usually the omni_… key: paste it, or the admin key, and run again).', !r.ready);
      onSaved?.();
    });

  const revoke = () =>
    run('token', async () => {
      const t = getKey('omniToken');
      if (t) await revokeToken(base, t).catch(() => {});
      setKey('omniToken', '');
      setCurrent(null);
      setMade(null);
      say('token', 'Token revoked and removed from this browser. Your Kaggle and Omnistack keys stay saved here.');
    });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(made.token);
      say('token', 'Token copied. Use it as Authorization: Bearer <token> from other apps (curl, Postman).');
    } catch {
      say('token', 'Copy failed: select the token and copy it by hand.', true);
    }
  };

  const line = (step) => msg[step] && <p className={`statusline small${msg[step].bad ? ' error' : ''}`} role="status" data-testid={`ks-${step}-msg`}>{msg[step].text}</p>;
  const k = savedKaggle();

  if (!base) return <p className="muted small">Key setup needs the Omni API (the server edition, or an API URL in settings).</p>;
  return (
    <section className="key-setup" data-testid="key-setup">
      <h4>Key setup</h4>
      <p className="muted small">
        Three steps: your Kaggle key, then your Omnistack keys, then one secret token that holds them. The Omni API seals the token{info?.tokens ? (info.tokens.persistent ? ' with its own secret, so it keeps working after restarts' : ', but this server has no OMNI_TOKEN_SECRET yet, so tokens end when it restarts') : ''}. Keys stay in this browser and are never exported.
      </p>

      <div className="ks-auto row" data-testid="ks-auto">
        <button className="btn" onClick={auto} disabled={busy === 'auto'} data-testid="ks-auto-run">{busy === 'auto' ? 'Setting up…' : 'Auto setup: generate & save all keys'}</button>
        <span className="muted small">Fill in step 1 (and the admin key or an omni_… key in step 2); the rest is found, generated and saved for you.</span>
      </div>
      {steps && (
        <ol className="ks-steps small" data-testid="ks-steps">
          {steps.map((s) => (
            <li key={s.step} className={s.ok ? 'ok' : 'bad'}>
              {s.ok ? '✓' : '✗'} <b>{s.step}</b>: {s.detail}
            </li>
          ))}
        </ol>
      )}
      {line('auto')}

      <fieldset className="ks-step" data-testid="ks-kaggle">
        <legend>1 · Kaggle key {k && <span className="pill small ok">saved {mask(k.token || k.key)}</span>}</legend>
        <div className="row">
          <input className="grow" placeholder="Kaggle username" value={user} onChange={(e) => setUser(e.target.value)} aria-label="Kaggle username" data-testid="ks-user" autoComplete="off" />
          <input className="grow" type="password" autoComplete="off" placeholder={k ? 'saved (paste to replace)' : 'API token, key, or the whole kaggle.json'} value={secret} onChange={(e) => setSecret(e.target.value)} aria-label="Kaggle API token" data-testid="ks-kaggle-key" />
          <button className="btn" onClick={step1} disabled={busy === 'kaggle'} data-testid="ks-kaggle-check">{busy === 'kaggle' ? 'Checking…' : 'Check & save'}</button>
        </div>
        <p className="muted small">Make one at kaggle.com → Settings → API → Create new token.</p>
        {line('kaggle')}
      </fieldset>

      <fieldset className="ks-step" data-testid="ks-omni">
        <legend>2 · Omnistack keys {getKey('omnistack') && <span className="pill small ok">key {mask(getKey('omnistack'))}</span>}</legend>
        <div className="row">
          <input className="grow" list="ks-notebooks" placeholder={`${user || 'you'}/omnistack-2-rest-api`} value={notebook} onChange={(e) => setNotebook(e.target.value)} aria-label="Omnistack notebook" data-testid="ks-notebook" />
          <datalist id="ks-notebooks">{(kaggleOk?.omnistack || []).map((n) => <option key={n.ref} value={n.ref}>{n.title}</option>)}</datalist>
          <button className="tool" onClick={find} disabled={busy === 'omni'} data-testid="ks-find">Find URL on Kaggle</button>
        </div>
        <div className="row">
          <input className="grow" type="url" placeholder="https://….trycloudflare.com (tunnel URL)" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Omnistack URL" data-testid="ks-url" />
        </div>
        <div className="row">
          <input className="grow" type="password" autoComplete="off" placeholder={getKey('omnistack') ? `saved ${mask(getKey('omnistack'))} (paste to replace)` : 'omni_… API key'} value={omniKey} onChange={(e) => setOmniKey(e.target.value)} aria-label="Omnistack API key" data-testid="ks-omni-key" />
        </div>
        <details className="small">
          <summary>No omni_… key yet? Make one with the admin key</summary>
          <div className="row">
            <input className="grow" type="password" autoComplete="off" placeholder="Omnistack admin key (used once, not kept)" value={adminKey} onChange={(e) => setAdminKey(e.target.value)} aria-label="Omnistack admin key" data-testid="ks-admin" />
            <button className="tool" onClick={mint} disabled={busy === 'omni'} data-testid="ks-mint">Generate key</button>
          </div>
        </details>
        {line('omni')}
      </fieldset>

      <fieldset className="ks-step" data-testid="ks-token">
        <legend>3 · Save as a secret token {current && !current.error && <span className="pill small ok">{current.name} · until {current.expiresAt?.slice(0, 10)}</span>}</legend>
        <div className="row">
          <input className="grow" placeholder="name (e.g. my phone)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Token name" data-testid="ks-name" />
          <select value={days} onChange={(e) => setDays(e.target.value)} aria-label="Valid for" data-testid="ks-days">
            {[1, 7, 30, 90, 365].map((d) => <option key={d} value={d}>{d} day{d > 1 ? 's' : ''}</option>)}
          </select>
          <button className="btn" onClick={save} disabled={busy === 'token'} data-testid="ks-save">{busy === 'token' ? 'Sealing…' : 'Generate & save token'}</button>
        </div>
        {made && (
          <div className="ks-made" data-testid="ks-made">
            <p className="small">Your secret token (shown once here; it is saved in this browser). Anyone with it can use these keys through this server: keep it private.</p>
            <div className="row">
              <input className="grow mono" readOnly value={made.token} onFocus={(e) => e.target.select()} aria-label="Omni token" data-testid="ks-token-value" />
              <button className="tool" onClick={copy} data-testid="ks-copy">Copy</button>
            </div>
          </div>
        )}
        {current && (
          <p className="small muted" data-testid="ks-current">
            {current.error ? current.error : `Holds: ${current.holds?.kaggle ? `Kaggle ${current.holds.kaggle.username || ''} ${current.holds.kaggle.token || current.holds.kaggle.key || ''}` : 'no Kaggle key'} · ${current.holds?.omnistack ? `Omnistack ${current.holds.omnistack.url || '(URL found through Kaggle)'} ${current.holds.omnistack.key || ''}` : 'no Omnistack'}`}{' '}
            <button className="tool danger" onClick={revoke} data-testid="ks-revoke">Revoke</button>
          </p>
        )}
        {line('token')}
      </fieldset>
    </section>
  );
}
