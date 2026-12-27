// Turning protocols into files and links, and reading them back. No DOM and
// no state here: transfer.js asks the questions and applies the result.
import { encrypt, decrypt, isEncrypted } from './crypto.js';
import { looksLikeProtocol, normalizeProtocol, normalizeProtocols } from './normalize.js';

export const MAX_LINK = 8000;

// ── Files ───────────────────────────────────────────────────

const toFile = data => JSON.stringify(data, null, 2);

export function plainFile(protocol) {
  return toFile({ version: 1, encrypted: false, protocol });
}

export async function encryptedFile(protocol, password) {
  return toFile(await encrypt(protocol, password));
}

/** Every protocol in one file. The envelope is the one single exports use. */
export async function backupFile(protocols, password) {
  return toFile(await encrypt({ kind: 'failsafe-backup', protocols }, password));
}

export function fileName(name) {
  const slug = (name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  return (slug || 'protocol') + '.failsafe.json';
}

/** Parsed file contents: { envelope } to unlock, { protocol }, or null. */
export function readFile(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  if (isEncrypted(data)) return { envelope: data };
  return readPayload(data?.protocol ?? data);
}

/** Null means the password is wrong or the data is damaged; they look the same. */
export async function unlock(envelope, password) {
  let data;
  try {
    data = await decrypt(envelope, password);
  } catch {
    return null;
  }
  return readPayload(data) || {};
}

function readPayload(data) {
  if (data?.kind === 'failsafe-backup') {
    const backup = normalizeProtocols(data.protocols);
    return backup.length ? { backup } : null;
  }
  return looksLikeProtocol(data)
    ? { protocol: normalizeProtocol(data, { freshIds: true }) }
    : null;
}

// ── Links ───────────────────────────────────────────────────
// #e=<salt>.<iv>.<data>  encrypted, the same envelope in url-safe base64
// #p=<base64>            readable by anyone; also the only format old links use

const urlSafe = b64 => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromUrlSafe = str => str.replace(/-/g, '+').replace(/_/g, '/');

/** A copy without vault values, which is all an unencrypted link may carry. */
export function withoutValues(protocol) {
  const copy = JSON.parse(JSON.stringify(protocol));
  copy.steps.forEach(st => st.resources.forEach(r => { r.value = ''; }));
  return copy;
}

export function openLink(protocol, base) {
  const json = JSON.stringify(withoutValues(protocol));
  return base + '#p=' + btoa(encodeURIComponent(json));
}

export async function encryptedLink(protocol, base, password) {
  const e = await encrypt(protocol, password);
  return base + '#e=' + [e.salt, e.iv, e.data].map(urlSafe).join('.');
}

export const isProtocolHash = hash => /^#[pe]=/.test(hash);

/** Read a location hash: { envelope } to unlock, { protocol }, or null. */
export function readHash(hash) {
  try {
    const body = decodeURIComponent(hash.slice(3));
    if (hash.startsWith('#e=')) {
      const [salt, iv, data] = body.split('.').map(fromUrlSafe);
      const envelope = { version: 1, encrypted: true, salt, iv, data };
      return isEncrypted(envelope) ? { envelope } : null;
    }
    if (!hash.startsWith('#p=')) return null;
    const data = JSON.parse(decodeURIComponent(atob(fromUrlSafe(body))));
    return looksLikeProtocol(data)
      ? { protocol: normalizeProtocol(data, { freshIds: true }) }
      : null;
  } catch {
    return null;
  }
}
