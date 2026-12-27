import { test } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
let full = false;
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { if (full) throw new Error('QuotaExceededError'); store.set(k, v); },
  removeItem: k => store.delete(k)
};

const { normalizeProtocol, normalizeProtocols, DEFAULT_ICON } = await import('../js/normalize.js');
const { createFromTemplate } = await import('../js/protocols.js');
const { encrypt, decrypt } = await import('../js/crypto.js');
const x = await import('../js/export.js');
const { isOverdue, mergeProtocols, reviewDue } = await import('../js/review.js');
const { countGaps, mailHref, telHref } = await import('../js/runsheet.js');
const st = await import('../js/state.js');
const { askExport, MIN_PASSWORD, passwordProblem } = await import('../js/dialogs.js');

const BASE = 'https://failsafe.neorgon.com/';
const legacyHash = data => '#p=' + btoa(encodeURIComponent(JSON.stringify(data)));

function sample() {
  const p = createFromTemplate('stranded');
  p.name = 'Viaje a Perú 🌎';
  p.steps[0].resources[0].value = 'hunter2-secret';
  return p;
}

test('hostile fields are replaced, and ids are regenerated', () => {
  const evil = '"><img src=x onerror=alert(1)>';
  const p = normalizeProtocol({
    id: evil, name: evil, icon: evil, status: evil,
    triggers: [{ id: evil, type: evil, description: 5 }, null, 'x'],
    steps: [{
      id: evil, title: {}, priority: 'constructor',
      contacts: [{ id: evil, phone: 911 }], resources: [{ id: evil, type: evil }]
    }]
  }, { freshIds: true });
  assert.equal(p.icon, DEFAULT_ICON);
  assert.equal(p.status, 'draft');
  assert.equal(p.triggers.length, 1);
  assert.equal(p.triggers[0].type, 'event');
  assert.equal(p.steps[0].priority, 'whenever');
  assert.equal(p.steps[0].title, '');
  assert.equal(p.steps[0].contacts[0].phone, '911');
  assert.equal(p.steps[0].resources[0].type, 'note');
  p.name = '';
  assert.ok(!JSON.stringify(p).includes('onerror'));
});

test('incomplete payloads get every field, and non-objects are refused', () => {
  const p = normalizeProtocol({ steps: [{}] });
  assert.deepEqual([p.triggers, p.steps[0].contacts, p.steps[0].resources], [[], [], []]);
  for (const bad of [null, 'x', 3, []]) assert.equal(normalizeProtocol(bad), null);
  assert.deepEqual(normalizeProtocols({ a: 1 }), []);
});

test('a protocol saved by the first version loads unchanged', () => {
  const old = sample();
  delete old.reviewEvery;
  delete old.reviewedAt;
  const { reviewEvery, reviewedAt, ...rest } = normalizeProtocols([old])[0];
  assert.deepEqual(rest, old);
  assert.deepEqual([reviewEvery, reviewedAt], [0, null]);
});

test('repeated ids in saved data are separated', () => {
  const [a, b] = normalizeProtocols([{ id: 'same', steps: [] }, { id: 'same', steps: [] }]);
  assert.equal(a.id, 'same');
  assert.notEqual(b.id, 'same');
});

test('links shared before this version still open', () => {
  const p = sample();
  const { protocol } = x.readHash(legacyHash(p));
  assert.equal(protocol.name, p.name);
  assert.equal(protocol.steps[0].resources[0].value, 'hunter2-secret');
  assert.notEqual(protocol.id, p.id);
});

test('an unencrypted link never carries a vault value', () => {
  const p = sample();
  const url = x.openLink(p, BASE);
  const raw = decodeURIComponent(atob(url.split('#p=')[1]));
  assert.ok(!raw.includes('hunter2'));
  assert.ok(raw.includes('Backup bank login'));
  assert.equal(p.steps[0].resources[0].value, 'hunter2-secret');
});

test('an encrypted link round trips, and a wrong password does not', async () => {
  const p = sample();
  const url = await x.encryptedLink(p, BASE, 'correct horse');
  assert.ok(url.length < x.MAX_LINK);
  const { envelope } = x.readHash(new URL(url).hash);
  assert.equal(await x.unlock(envelope, 'nope'), null);
  const { protocol } = await x.unlock(envelope, 'correct horse');
  assert.equal(protocol.steps[0].resources[0].value, 'hunter2-secret');
});

test('damaged links and files are refused without throwing', () => {
  for (const h of ['', '#p=', '#p=%%%', '#p=abc', '#e=a.b', '#x=1', legacyHash(null), legacyHash({ name: 'x' })]) {
    assert.equal(x.readHash(h), null, h);
  }
  for (const f of ['', 'null', '[]', '{}', '{"encrypted":true,"version":1}']) assert.equal(x.readFile(f), null, f);
});

test('files round trip: plain, encrypted and backup', async () => {
  const p = sample();
  assert.equal(x.readFile(x.plainFile(p)).protocol.name, p.name);
  const one = await x.unlock(x.readFile(await x.encryptedFile(p, 'pw')).envelope, 'pw');
  assert.equal(one.protocol.name, p.name);
  const all = await x.unlock(x.readFile(await x.backupFile([p, sample()], 'pw')).envelope, 'pw');
  assert.equal(all.backup.length, 2);
  assert.equal(all.backup[0].id, p.id);
});

test('a long protocol encrypts', async () => {
  const data = { notes: 'ñ'.repeat(400000) };
  assert.deepEqual(await decrypt(await encrypt(data, 'pw'), 'pw'), data);
});

test('merge adds, updates with the newer copy, and keeps the rest', () => {
  const at = (id, day, extra) => ({ id, updatedAt: `2026-01-0${day}T00:00:00Z`, ...extra });
  const r = mergeProtocols(
    [at('a', 1), at('b', 5), at('c', 1)],
    [at('a', 3), at('b', 2), at('c', 1, { reviewedAt: '2026-01-09T00:00:00Z' }), at('d', 1)]
  );
  assert.deepEqual([r.added, r.updated, r.kept], [1, 2, 1]);
  assert.deepEqual(r.list.map(p => p.updatedAt.slice(9, 10)), ['3', '5', '1', '1']);
});

test('merge never trades a newer edit for an older copy that was reviewed later', () => {
  const edited = { id: 'a', name: 'edited', updatedAt: '2026-03-05T00:00:00Z', reviewedAt: null };
  const reviewed = { id: 'a', name: 'old', updatedAt: '2026-01-01T00:00:00Z', reviewedAt: '2026-03-10T00:00:00Z' };
  const kept = mergeProtocols([edited], [reviewed]);
  assert.deepEqual([kept.list[0].name, kept.kept, kept.updated], ['edited', 1, 0]);
  const taken = mergeProtocols([reviewed], [edited]);
  assert.deepEqual([taken.list[0].name, taken.updated], ['edited', 1]);
});

test('a new question waits for the old one to finish closing', async () => {
  // Chromium can deliver close after a zero timeout, so this dialog is late too.
  const dialog = new EventTarget();
  Object.assign(dialog, {
    open: false,
    showModal() { this.open = true; },
    close(v) {
      this.open = false;
      this.returnValue = v;
      setTimeout(() => this.dispatchEvent(new Event('close')), 20);
    }
  });
  globalThis.document = { getElementById: () => dialog };
  try {
    const first = askExport();
    const second = askExport();
    assert.equal(await first, '');
    await new Promise(r => setTimeout(r, 40));
    assert.equal(dialog.open, true);
    dialog.close('plain');
    assert.equal(await second, 'plain');
  } finally {
    delete globalThis.document;
  }
});

test('a new password needs the minimum length, and an old one still opens', () => {
  const short = 'x'.repeat(MIN_PASSWORD - 1);
  const long = short + 'x';
  assert.match(passwordProblem(short, short, true).message, /at least 12/);
  assert.equal(passwordProblem('🌎'.repeat(6), '🌎'.repeat(6), true).field, 'passwordInput');
  assert.equal(passwordProblem(long, short, true).field, 'passwordConfirm');
  assert.equal(passwordProblem(long, long, true), null);
  assert.equal(passwordProblem('a', '', false), null);
  assert.equal(passwordProblem('', '', false).message, 'Type a password.');
});

test('reviews are off by default and fall due after the interval', () => {
  assert.equal(reviewDue(sample()), null);
  const p = { ...sample(), reviewEvery: 30, reviewedAt: '2026-01-01T00:00:00.000Z' };
  assert.equal(reviewDue(p).toISOString().slice(0, 10), '2026-01-31');
  assert.equal(isOverdue(p, Date.parse('2026-01-30')), false);
  assert.equal(isOverdue(p, Date.parse('2026-02-01')), true);
});

test('only an unmistakable phone number becomes a tel link', () => {
  assert.equal(telHref('+56 (0)9 1234-5678'), 'tel:+56912345678');
  assert.equal(telHref('(212) 555 1234 ext. 9'), 'tel:2125551234;ext=9');
  assert.equal(telHref('*123#'), 'tel:*123%23');
  assert.equal(telHref('112'), 'tel:112');
  for (const t of ['555 1234 / 555 9999', 'ask Ana', 'javascript:1', '12', '', '+1 555 +2 444']) assert.equal(telHref(t), null, t);
});

test('email links cannot smuggle headers', () => {
  assert.equal(mailHref('ana+sos@example.com'), 'mailto:ana%2Bsos@example.com');
  assert.equal(mailHref('a@b.com?bcc=x@y.z'), null);
  assert.equal(mailHref('ana'), null);
});

test('gaps count what a reader would find blank', () => {
  const g = countGaps(sample());
  assert.deepEqual(g, { contacts: 4, resources: 5, steps: 0, total: 9 });
});

test('a refused write is reported until a later one succeeds', () => {
  const seen = [];
  st.watchSaves(ok => seen.push(ok));
  const s = { protocols: [sample()], progress: new Map() };
  full = true;
  assert.equal(st.save(s), false);
  full = false;
  st.saveChecks(s);           // another store saving is not enough
  st.save(s);
  assert.deepEqual(seen, [false, false, true]);
});

test('checkmarks are kept apart from the protocol and pruned with their step', () => {
  const p = sample();
  const s = { protocols: [p], progress: new Map([[p.steps[0].id, new Date().toISOString()], ['gone', new Date().toISOString()]]) };
  st.saveChecks(s);
  st.save(s);
  const loaded = { ...st.state };
  st.loadSaved(loaded);
  assert.deepEqual([...loaded.progress.keys()], [p.steps[0].id]);
  assert.deepEqual(loaded.protocols, [p]);
});
