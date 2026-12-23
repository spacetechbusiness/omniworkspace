/**
 * The omnistack model on Kaggle, loaded with the caller's own Kaggle key: its model card (title,
 * description, the instance's overview and usage) and its file list. The card becomes Omnistack's
 * instructions, so what the model owner writes on Kaggle shapes every answer. Kaggle hosts the
 * model; the answering is done by the caller's AI provider.
 *
 * Calls (kagglesdk, POST https://api.kaggle.com/v1/<service>/<Method>):
 *   models.ModelApiService/GetModel                       {ownerSlug, modelSlug} -> instances too
 *   models.ModelApiService/ListModelInstanceVersionFiles  {..., framework, instanceSlug, versionNumber}
 */
import { createHash } from 'node:crypto';

export const KAGGLE_API = 'https://api.kaggle.com/v1';
export const DEFAULT_MODEL = process.env.OMNISTACK_KAGGLE_MODEL || 'kumarandatascientist/omnistack/other/v1';
const CACHE_MS = 10 * 60_000;
const SLUG = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;

/** owner/model/framework/instance[/version], or a kaggle.com/models/... URL. */
export function parseModelRef(ref) {
  let s = String(ref || '').trim();
  const url = /^https?:\/\/(?:www\.)?kaggle\.com\/models\/(.+)$/i.exec(s);
  if (url) s = url[1];
  const p = s.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/');
  if (p.length < 2 || p.length > 5 || !p.slice(0, 4).every((x) => SLUG.test(x))) return null;
  const [owner, model, framework = null, instance = null, version = null] = p;
  if (version !== null && !/^\d{1,6}$/.test(version)) return null;
  return { owner, model, framework, instance, version: version ? Number(version) : null, ref: p.join('/') };
}

/** 'other' / 'tensorFlow2' (as in Kaggle URLs) -> MODEL_FRAMEWORK_OTHER / MODEL_FRAMEWORK_TENSOR_FLOW_2 */
export const frameworkEnum = (f) => (String(f).startsWith('MODEL_FRAMEWORK_') ? f : `MODEL_FRAMEWORK_${String(f).replace(/([a-z])([A-Z0-9])/g, '$1_$2').toUpperCase()}`);

export function kaggleAuth({ token, username, key } = {}) {
  if (token) return `Bearer ${token}`;
  if (username && key) return `Basic ${Buffer.from(`${username}:${key}`).toString('base64')}`;
  return null;
}

const cache = new Map();
const clip = (s, n) => (typeof s === 'string' ? (s.length > n ? `${s.slice(0, n)}…` : s) : '');

async function call(fetchImpl, auth, method, body) {
  const r = await fetchImpl(`${KAGGLE_API}/models.ModelApiService/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: auth, 'user-agent': 'omni-workspace' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error?.message || `Kaggle ${r.status}`), { status: r.status });
  return j;
}

/**
 * { loaded: true, ref, title, subtitle, url, framework, instance, version, files, card } or
 * { loaded: false, ref, note } when there is no key or Kaggle refuses.
 */
export async function loadModelCard(refText, creds, { fetchImpl = (...a) => fetch(...a), now = () => Date.now() } = {}) {
  const ref = parseModelRef(refText || DEFAULT_MODEL);
  if (!ref) return { loaded: false, ref: String(refText || ''), note: 'not a Kaggle model reference (owner/model/framework/instance)' };
  const auth = kaggleAuth(creds || {});
  if (!auth) return { loaded: false, ref: ref.ref, note: 'send your Kaggle API token (x-kaggle-token, or put it in the vault) to load the omnistack model card' };
  const ck = `${ref.ref}|${createHash('sha256').update(auth).digest('base64url')}`;
  const hit = cache.get(ck);
  if (hit && hit.until > now()) return hit.value;
  let value;
  try {
    const m = await call(fetchImpl, auth, 'GetModel', { ownerSlug: ref.owner, modelSlug: ref.model });
    const fw = ref.framework ? frameworkEnum(ref.framework) : null;
    const inst = (m.instances || []).find((i) => (!fw || i.framework === fw) && (!ref.instance || i.slug === ref.instance)) || (m.instances || [])[0] || null;
    let files = [];
    if (inst) {
      try {
        const f = await call(fetchImpl, auth, 'ListModelInstanceVersionFiles', { ownerSlug: ref.owner, modelSlug: ref.model, framework: inst.framework, instanceSlug: inst.slug, versionNumber: ref.version || inst.versionNumber || 1, pageSize: 100 });
        files = (f.files || []).map((x) => ({ name: x.name, size: Number(x.size) || 0 }));
      } catch {}
    }
    const card = [
      `Model: ${m.title || ref.model}${m.subtitle ? ` — ${m.subtitle}` : ''}`,
      m.description ? `Description:\n${clip(m.description, 12_000)}` : '',
      inst?.overview ? `Instance ${inst.slug} overview:\n${clip(inst.overview, 6000)}` : '',
      inst?.usage ? `Usage:\n${clip(inst.usage, 6000)}` : '',
      files.length ? `Files: ${files.map((x) => x.name).join(', ')}` : '',
    ].filter(Boolean).join('\n\n');
    value = { loaded: true, ref: ref.ref, title: m.title || ref.model, subtitle: m.subtitle || '', url: m.url || `https://www.kaggle.com/models/${ref.owner}/${ref.model}`, framework: inst?.framework || fw, instance: inst?.slug || ref.instance, version: ref.version || inst?.versionNumber || null, files, card };
  } catch (e) {
    const why = e.status === 401 ? 'Kaggle rejected the key (401)' : e.status === 403 || e.status === 404 ? `Kaggle refused (${e.status}): the model is private to another account, not published yet, or the key cannot see it` : `Kaggle unreachable: ${e.message}`;
    value = { loaded: false, ref: ref.ref, note: why };
  }
  cache.set(ck, { value, until: now() + (value.loaded ? CACHE_MS : 60_000) });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return value;
}

export const _clearCache = () => cache.clear();
