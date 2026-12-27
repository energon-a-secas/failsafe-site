// Native <dialog> elements supply the focus trap, Escape and focus return.
// Each question resolves to a string: the data-result of the button pressed,
// or '' when the person closed the dialog without choosing.
import { escHtml, plural } from './utils.js';
import { countGaps } from './runsheet.js';

/** Applies to passwords being set. Opening something older takes any password. */
export const MIN_PASSWORD = 12;

const $ = id => document.getElementById(id);

async function ask(dialog) {
  if (dialog.open) {
    // Wait for the old question's own close event. A timer can fire first, and
    // that event would then answer the new question.
    const closed = new Promise(r => dialog.addEventListener('close', r, { once: true }));
    dialog.close('');
    await closed;
  }
  dialog.returnValue = '';
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true });
    dialog.showModal();
  });
}

export const askTemplate = () => ask($('templateDialog'));
export const askExport = () => ask($('exportDialog'));

/** What is wrong with a typed password, as { field, message }, or null. */
export function passwordProblem(password, repeat, setting) {
  if (!password) return { field: 'passwordInput', message: 'Type a password.' };
  if (setting && [...password].length < MIN_PASSWORD) {
    return { field: 'passwordInput', message: `Use at least ${MIN_PASSWORD} characters.` };
  }
  if (setting && password !== repeat) {
    return { field: 'passwordConfirm', message: 'The two passwords do not match.' };
  }
  return null;
}

export function askPassword({ title, hint = '', confirm = false, error = '' }) {
  $('passwordTitle').textContent = title;
  const text = confirm ? `${hint} Use at least ${MIN_PASSWORD} characters.`.trim() : hint;
  $('passwordHint').textContent = text;
  $('passwordHint').hidden = !text;
  $('passwordInput').value = '';
  $('passwordConfirm').value = '';
  $('passwordConfirmRow').hidden = !confirm;
  $('passwordError').textContent = error;
  const answer = ask($('passwordDialog'));
  $('passwordInput').focus();
  return answer.then(result => {
    const password = $('passwordInput').value;
    $('passwordInput').value = '';
    $('passwordConfirm').value = '';
    return result === 'ok' ? password : '';
  });
}

/** Resolves to { file } or { link }, or null. */
export function askImport() {
  const dialog = $('importDialog');
  $('importUrlInput').value = '';
  $('importUrlError').textContent = '';
  dialog.droppedFile = null;
  return ask(dialog).then(result => {
    if (result === 'file' && dialog.droppedFile) return { file: dialog.droppedFile };
    if (result === 'link') return { link: $('importUrlInput').value.trim() };
    return null;
  });
}

export function confirmProtocol(proto) {
  const contacts = proto.steps.reduce((n, st) => n + st.contacts.length, 0);
  const values = proto.steps.reduce((n, st) => n + st.resources.filter(r => r.value).length, 0);
  $('previewBody').innerHTML = `
    <p class="preview-name">${escHtml(proto.name || 'Untitled')}</p>
    ${proto.description ? `<p class="modal-hint">${escHtml(proto.description)}</p>` : ''}
    <p class="preview-counts">${plural(proto.steps.length, 'step')}, ${plural(contacts, 'contact')}, ${plural(values, 'vault value')}, ${plural(countGaps(proto).total, 'gap')}</p>
    <ol class="preview-steps">${proto.steps.map(st => `<li>${escHtml(st.title || 'Untitled step')}</li>`).join('')}</ol>`;
  return ask($('previewDialog')).then(r => r === 'import');
}

/** Resolves to 'merge', 'replace' or ''. */
export function askRestore(backup, existing) {
  $('restoreSummary').textContent = `This backup holds ${plural(backup.length, 'protocol')}.`;
  $('restoreList').innerHTML = backup.map(p => `<li>${escHtml(p.name || 'Untitled')}</li>`).join('');
  $('restoreReplace').hidden = existing === 0;
  $('restoreReplaceDesc').textContent =
    `Deletes the ${plural(existing, 'protocol')} on this device first`;
  return ask($('restoreDialog'));
}

export function showLink(url, note, copied) {
  $('shareLink').value = url;
  $('shareNote').textContent = note;
  const shown = ask($('shareDialog'));
  $('shareLink').focus();
  $('shareLink').select();
  reportCopy(copied);
  return shown;
}

function reportCopy(ok) {
  $('shareStatus').textContent = ok
    ? 'Copied to the clipboard.'
    : 'The browser did not allow copying. The link is selected: copy it by hand.';
}

export async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function bindDialogs() {
  document.querySelectorAll('dialog.modal').forEach(dialog => {
    dialog.addEventListener('click', e => {
      const btn = e.target.closest('[data-result]');
      if (btn) dialog.close(btn.dataset.result);
      else if (e.target === dialog) dialog.close(''); // the backdrop
    });
  });

  $('passwordForm').addEventListener('submit', e => {
    e.preventDefault();
    const problem = passwordProblem(
      $('passwordInput').value, $('passwordConfirm').value, !$('passwordConfirmRow').hidden
    );
    if (problem) {
      $('passwordError').textContent = problem.message;
      $(problem.field).focus();
    } else {
      $('passwordDialog').close('ok');
    }
  });

  $('importForm').addEventListener('submit', e => {
    e.preventDefault();
    if ($('importUrlInput').value.trim()) {
      $('importDialog').close('link');
    } else {
      $('importUrlError').textContent = 'Paste a link first.';
      $('importUrlInput').focus();
    }
  });

  const pickFile = file => {
    if (!file) return;
    $('importDialog').droppedFile = file;
    $('importDialog').close('file');
  };
  $('importFileInput').addEventListener('change', e => {
    const file = e.target.files[0];
    e.target.value = '';
    pickFile(file);
  });
  const dropzone = $('importDropzone');
  dropzone.addEventListener('dragover', e => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', e => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    pickFile(e.dataTransfer.files[0]);
  });

  $('shareCopyBtn').addEventListener('click', async () => {
    const ok = await writeClipboard($('shareLink').value);
    if (!ok) { $('shareLink').focus(); $('shareLink').select(); }
    reportCopy(ok);
  });
}
