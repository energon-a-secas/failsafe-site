// Export, sharing, backup and import: the questions, and what happens after.
import {
  backupFile, encryptedFile, encryptedLink, fileName, isProtocolHash, MAX_LINK,
  openLink, plainFile, readFile, readHash, unlock
} from './export.js';
import {
  askExport, askImport, askPassword, askRestore, confirmProtocol, showLink, writeClipboard
} from './dialogs.js';
import { downloadText } from './neorgon-dom.js';
import { addProtocol } from './protocols.js';
import { mergeProtocols } from './review.js';
import { save, saveChecks } from './state.js';
import { plural, toast } from './utils.js';

const LONG = 6000;
const download = (json, name) => downloadText(json, name, 'application/json');

// ── Out ─────────────────────────────────────────────────────

export async function exportProtocol(proto) {
  const choice = await askExport();
  if (choice === 'plain') {
    download(plainFile(proto), fileName(proto.name));
    toast('Protocol exported');
  }
  if (choice === 'encrypted') {
    const password = await askPassword({
      title: 'Set Encryption Password',
      hint: 'The file cannot be opened without it, and it cannot be recovered.',
      confirm: true
    });
    if (!password) return;
    download(await encryptedFile(proto, password), fileName(proto.name));
    toast('Encrypted protocol exported');
  }
  if (choice === 'link') {
    const password = await askPassword({
      title: 'Set Link Password',
      hint: 'Use a long one, and send it another way: not in the same message as the link.',
      confirm: true
    });
    if (!password) return;
    await shareLink(await encryptedLink(proto, pageUrl(), password),
      'Opens only with the password you set. Send the password separately.');
  }
  if (choice === 'open-link') {
    await shareLink(openLink(proto, pageUrl()),
      'Anyone with this link can read the names, phone numbers and instructions. Vault values are left out.');
  }
}

const pageUrl = () => location.origin + location.pathname;

async function shareLink(url, note) {
  if (url.length > MAX_LINK) {
    toast('This protocol is too large for a link. Export a file instead.', LONG);
    return;
  }
  await showLink(url, note, await writeClipboard(url));
}

export async function backupAll(s) {
  const password = await askPassword({
    title: 'Set Backup Password',
    hint: `One encrypted file with ${plural(s.protocols.length, 'protocol')}. It cannot be opened without this password.`,
    confirm: true
  });
  if (!password) return;
  const day = new Date().toISOString().slice(0, 10);
  download(await backupFile(s.protocols, password), fileName('failsafe-backup-' + day));
  toast('Encrypted backup exported');
}

// ── In ──────────────────────────────────────────────────────
// Each import resolves to true when the protocols changed.

export async function importAny(s) {
  const source = await askImport();
  if (!source) return false;
  if (source.link) {
    const at = source.link.indexOf('#');
    return importLink(s, readHash(at < 0 ? '' : source.link.slice(at)));
  }
  const found = await openEnvelope(readFile(await source.file.text()), 'file');
  if (!found) return false;
  if (found.backup) return restore(s, found.backup);
  if (found.protocol) return insert(s, found.protocol);
  toast('This is not a Failsafe file', LONG);
  return false;
}

/** A link in the address bar. It is cleared once answered, so a reload does not ask again. */
export async function importFromAddress(s) {
  if (!isProtocolHash(location.hash)) return false;
  const imported = await importLink(s, readHash(location.hash));
  history.replaceState(null, '', location.pathname + location.search);
  return imported;
}

async function importLink(s, read) {
  const found = await openEnvelope(read, 'link');
  if (!found) return false;
  if (!found.protocol) {
    toast('This link does not hold a readable protocol. It may have been cut short.', LONG);
    return false;
  }
  return (await confirmProtocol(found.protocol)) && insert(s, found.protocol);
}

/** Ask for the password until it works. Null when the person gave up. */
async function openEnvelope(read, what) {
  if (!read?.envelope) return read || {};
  let error = '';
  for (;;) {
    const password = await askPassword({
      title: 'Enter Password',
      hint: `This ${what} is encrypted. Ask the person who sent it for the password.`,
      error
    });
    if (!password) return null;
    const found = await unlock(read.envelope, password);
    if (found) return found;
    error = `Wrong password, or the ${what} is damaged.`;
  }
}

function insert(s, proto) {
  addProtocol(s, { ...proto, updatedAt: new Date().toISOString() });
  if (save(s)) toast('Protocol imported');
  return true;
}

async function restore(s, backup) {
  const choice = await askRestore(backup, s.protocols.length);
  if (!choice) return false;
  if (choice === 'replace' && !confirm('Delete everything on this device and use the backup instead?')) return false;
  let message = plural(backup.length, 'protocol') + ' restored';
  if (choice === 'replace') {
    s.protocols = backup;
  } else {
    const merged = mergeProtocols(s.protocols, backup);
    s.protocols = merged.list;
    message = `${merged.added} added, ${merged.updated} updated, ${merged.kept} already current`;
  }
  const saved = save(s);
  saveChecks(s);
  if (saved) toast(message, LONG);
  return true;
}
