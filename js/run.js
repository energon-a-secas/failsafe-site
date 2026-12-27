// The run sheet: a protocol as the person carrying it out reads it.
import { escHtml, formatDate, formatDateTime, PRIORITY_LABELS, toast } from './utils.js';
import { copyText } from './neorgon-dom.js';
import { safeIcon } from './normalize.js';
import { contactGap, countGaps, mailHref, resourceGap, stepGap, telHref } from './runsheet.js';
import { getProtocol, saveChecks } from './state.js';

const MASK = '••••••••';
const $ = id => document.getElementById(id);
const gap = text => (text ? `<span class="gap">${text}</span>` : '');

export function renderRun(s) {
  const proto = getProtocol(s);
  if (!proto) return;
  $('printValues').checked = false;
  $('runHeader').innerHTML = `
    <div class="run-title-row">
      <h2 class="view-title"><span aria-hidden="true">${safeIcon(proto.icon)}</span> ${escHtml(proto.name || 'Untitled')}</h2>
      <span class="status-badge status-${proto.status}">&gt; ${proto.status.toUpperCase()}</span>
    </div>
    ${proto.description ? `<p class="run-desc">${escHtml(proto.description)}</p>` : ''}
    <p class="run-meta">Last changed ${formatDate(proto.updatedAt)}${proto.reviewedAt ? `, last reviewed ${formatDate(proto.reviewedAt)}` : ''}</p>
    ${proto.status === 'active' ? '' : `<p class="run-note">This protocol is marked ${proto.status}. Check that it is the version you should follow.</p>`}`;

  const gaps = countGaps(proto);
  $('runGaps').hidden = gaps.total === 0;
  $('runGapsText').textContent = gapSummary(gaps);

  $('runTriggers').innerHTML = proto.triggers.length
    ? proto.triggers.map(t => `
      <li><span class="run-trigger-type">${t.type}</span> ${t.description.trim() ? escHtml(t.description) : gap('No description')}</li>`).join('')
    : `<li>${gap('No triggers defined')}</li>`;

  $('runSteps').innerHTML = proto.steps.length
    ? proto.steps.map((st, i) => stepHtml(st, i, s.progress.get(st.id))).join('')
    : '<li class="empty-hint">No steps added yet</li>';
  renderPrintValues(proto);
  renderProgress(s, proto);
}

function gapSummary({ steps, contacts, resources }) {
  const parts = [
    steps && `steps without instructions: ${steps}`,
    contacts && `contacts to complete: ${contacts}`,
    resources && `vault values missing: ${resources}`
  ].filter(Boolean).join(', ');
  return parts && `Unfinished. ${parts[0].toUpperCase()}${parts.slice(1)}.`;
}

function stepHtml(st, i, doneAt) {
  const title = escHtml(st.title || 'Untitled step');
  return `
    <li class="run-step ${doneAt ? 'is-done' : ''}" data-step-id="${st.id}">
      <div class="run-step-top">
        <h4 class="run-step-title"><span class="step-number">${String(i + 1).padStart(2, '0')}</span> ${title}</h4>
        <span class="priority-tag priority-${st.priority}">${PRIORITY_LABELS[st.priority]}</span>
      </div>
      <p class="run-instructions">${st.instructions.trim() ? escHtml(st.instructions) : gap(stepGap(st))}</p>
      ${st.contacts.length ? `<ul class="run-list" aria-label="Contacts">${st.contacts.map(contactHtml).join('')}</ul>` : ''}
      ${st.resources.length ? `<ul class="run-list" aria-label="Vault">${st.resources.map(resourceHtml).join('')}</ul>` : ''}
      <label class="run-done">
        <input type="checkbox" data-done="${st.id}" ${doneAt ? 'checked' : ''} aria-label="Done: ${title}">
        <span>Done</span> <span class="run-done-at">${doneAt ? formatDateTime(doneAt) : ''}</span>
      </label>
    </li>`;
}

const link = (href, text) => (href
  ? `<a class="run-link" href="${escHtml(href)}">${escHtml(text)}</a>`
  : `<span>${escHtml(text)}</span>`);

function contactHtml(c) {
  const who = [c.name, c.role].filter(v => v.trim()).map(escHtml);
  return `
    <li class="run-item">
      <span class="run-item-label"><strong>${who[0] || 'Contact'}</strong>${who[1] ? `, ${who[1]}` : ''}</span>
      ${c.phone.trim() ? link(telHref(c.phone), c.phone) : ''}
      ${c.email.trim() ? link(mailHref(c.email), c.email) : ''}
      ${gap(contactGap(c))}
    </li>`;
}

function resourceHtml(r) {
  const label = escHtml(r.label || 'Untitled resource');
  const missing = resourceGap(r);
  return `
    <li class="run-item" data-resource-id="${r.id}">
      <span class="run-item-label"><strong>${label}</strong>, ${r.type}</span>
      ${missing ? gap(missing) : `
        <span class="run-value">${MASK}</span>
        <span class="run-value-print"></span>
        <span class="run-item-actions">
          <button class="btn btn-xs" data-action="show" aria-label="Show ${label}">Show</button>
          <button class="btn btn-xs" data-action="copy" aria-label="Copy ${label}">Copy</button>
        </span>`}
    </li>`;
}

function renderProgress(s, proto) {
  const done = proto.steps.filter(st => s.progress.has(st.id)).length;
  $('runProgress').textContent = `${done} of ${proto.steps.length} steps done`;
  $('clearChecksBtn').disabled = done === 0;
}

// What the paper shows is separate from the screen, so a value revealed on
// screen is still left off the page unless the box is ticked.
function renderPrintValues(proto) {
  const include = $('printValues').checked;
  document.querySelectorAll('#runSteps .run-value-print').forEach(el => {
    el.textContent = include ? findResource(proto, el).value : 'Left out of this copy';
  });
}

function findResource(proto, el) {
  const id = el.closest('[data-resource-id]').dataset.resourceId;
  return proto.steps.flatMap(st => st.resources).find(r => r.id === id);
}

function setRevealed(item, value) {
  item.querySelector('.run-value').textContent = value ?? MASK;
  const btn = item.querySelector('[data-action="show"]');
  btn.textContent = value === null ? 'Show' : 'Hide';
  btn.setAttribute('aria-label', btn.textContent + btn.getAttribute('aria-label').slice(4));
}

export function bindRun(s) {
  $('runSteps').addEventListener('change', e => {
    const id = e.target.dataset.done;
    if (!id) return;
    if (e.target.checked) s.progress.set(id, new Date().toISOString());
    else s.progress.delete(id);
    saveChecks(s);
    const at = s.progress.get(id);
    const step = e.target.closest('.run-step');
    step.classList.toggle('is-done', Boolean(at));
    step.querySelector('.run-done-at').textContent = at ? formatDateTime(at) : '';
    renderProgress(s, getProtocol(s));
  });

  $('runSteps').addEventListener('click', async e => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const item = btn.closest('[data-resource-id]');
    const { value } = findResource(getProtocol(s), item);
    if (btn.dataset.action === 'show') {
      setRevealed(item, btn.textContent === 'Show' ? value : null);
    } else if (await copyText(value)) {
      toast('Copied');
    } else {
      setRevealed(item, value);
      toast('The browser did not allow copying. The value is shown instead.', 6000);
    }
  });

  $('printValues').addEventListener('change', () => renderPrintValues(getProtocol(s)));
  $('printBtn').addEventListener('click', () => window.print());
  $('clearChecksBtn').addEventListener('click', () => {
    if (!confirm('Clear every done mark on this protocol?')) return;
    getProtocol(s).steps.forEach(st => s.progress.delete(st.id));
    saveChecks(s);
    renderRun(s);
    $('runView').focus();
  });
}
