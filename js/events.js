import { save, getProtocol, getStep, watchSaves } from './state.js';
import { render, renderTemplateGrid, renderStepDetail } from './render.js';
import {
  createProtocol, createStep, createContact, createResource, createTrigger,
  addProtocol, removeProtocol, duplicateProtocol, reorderStep, createFromTemplate
} from './protocols.js';
import { askTemplate, bindDialogs } from './dialogs.js';
import { backupAll, exportProtocol, importAny, importFromAddress } from './transfer.js';
import { bindRun } from './run.js';
import { reviewDue } from './review.js';
import { formatDate, nextStatus, toast } from './utils.js';

export function bindEvents(s) {
  bindDashboard(s);
  bindEditor(s);
  bindStepView(s);
  bindRunNav(s);
  bindRun(s);
  bindDialogs();
  watchSaves(ok => { document.getElementById('saveWarning').hidden = ok; });
  document.getElementById('saveWarningBtn').addEventListener('click', () => backup(s));
  window.addEventListener('hashchange', () => openAddress(s));
}

/** Offer to import the protocol in the address bar, if there is one. */
export async function openAddress(s) {
  if (await importFromAddress(s)) showImported(s);
}

function showImported(s) {
  const last = s.protocols[s.protocols.length - 1];
  navigate(s, 'dashboard', { protocolId: null });
  focusIn(`.protocol-card[data-id="${last.id}"] .card-open`);
}

const exportFailed = () => toast('Export failed, so no file or link was made', 6000);
const backup = s => backupAll(s).catch(exportFailed);

// ── Navigation helpers ──────────────────────────────────────

function navigate(s, view, opts = {}) {
  s.view = view;
  if (opts.protocolId !== undefined) s.activeProtocolId = opts.protocolId;
  if (opts.stepId !== undefined) s.activeStepId = opts.stepId;
  render(s);
  window.scrollTo(0, 0);
  document.getElementById(view + 'View').focus({ preventScroll: true });
}

// Lists are redrawn after each change, which drops focus. Put it back.
function focusIn(selector) {
  document.querySelector(selector)?.focus();
}

function backToDashboard(s) {
  const id = s.activeProtocolId;
  navigate(s, 'dashboard', { protocolId: null });
  focusIn(`.protocol-card[data-id="${id}"] .card-open`);
}

function backToEditor(s) {
  const id = s.activeStepId;
  navigate(s, 'editor', { stepId: null });
  focusIn(`.step-card[data-step-id="${id}"] .card-open`);
}

function updated(s) {
  const proto = getProtocol(s);
  if (proto) proto.updatedAt = new Date().toISOString();
  save(s);
}

// ── Dashboard ───────────────────────────────────────────────

function bindDashboard(s) {
  const grid = document.getElementById('protocolGrid');

  grid.addEventListener('click', e => {
    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
      e.stopPropagation();
      const id = actionBtn.dataset.id;
      if (actionBtn.dataset.action === 'run') {
        navigate(s, 'run', { protocolId: id });
      } else if (actionBtn.dataset.action === 'reviewed') {
        const proto = s.protocols.find(p => p.id === id);
        proto.reviewedAt = new Date().toISOString();
        const saved = save(s);
        render(s);
        focusIn(`.protocol-card[data-id="${id}"] .card-open`);
        if (saved) toast(`Marked as still correct. Next review ${formatDate(reviewDue(proto))}.`, 4000);
      } else if (actionBtn.dataset.action === 'duplicate') {
        duplicateProtocol(s, id);
        save(s);
        render(s);
        focusIn(`.protocol-card[data-id="${id}"] [data-action="duplicate"]`);
        toast('Protocol duplicated');
      } else if (actionBtn.dataset.action === 'delete') {
        if (confirm('Delete this protocol?')) {
          removeProtocol(s, id);
          save(s);
          render(s);
          document.getElementById('dashboardView').focus({ preventScroll: true });
          toast('Protocol deleted');
        }
      }
      return;
    }

    const card = e.target.closest('.protocol-card');
    if (card) {
      navigate(s, 'editor', { protocolId: card.dataset.id });
    }
  });

  document.getElementById('newProtocolBtn').addEventListener('click', () => newProtocol(s));
  document.getElementById('emptyNewBtn').addEventListener('click', () => newProtocol(s));
  document.getElementById('backupBtn').addEventListener('click', () => backup(s));
  document.getElementById('importBtn').addEventListener('click', async () => {
    if (await importAny(s)) showImported(s);
  });
}

async function newProtocol(s) {
  renderTemplateGrid();
  const key = await askTemplate();
  if (!key) return;
  const proto = createFromTemplate(key) || createProtocol({ name: 'New Protocol' });
  addProtocol(s, proto);
  save(s);
  navigate(s, 'editor', { protocolId: proto.id });
}

// ── Editor ──────────────────────────────────────────────────

function bindEditor(s) {
  document.getElementById('backToDashboard').addEventListener('click', () => backToDashboard(s));
  document.getElementById('openRunBtn').addEventListener('click', () => navigate(s, 'run'));

  document.getElementById('reviewEvery').addEventListener('change', e => {
    const proto = getProtocol(s);
    if (!proto) return;
    proto.reviewEvery = Number(e.target.value);
    proto.reviewedAt = proto.reviewedAt || new Date().toISOString();
    updated(s);
    render(s);
  });

  document.getElementById('protocolName').addEventListener('input', e => {
    const proto = getProtocol(s);
    if (proto) { proto.name = e.target.value; updated(s); }
  });

  document.getElementById('protocolDesc').addEventListener('input', e => {
    const proto = getProtocol(s);
    if (proto) { proto.description = e.target.value; updated(s); }
  });

  document.getElementById('statusToggle').addEventListener('click', () => {
    const proto = getProtocol(s);
    if (proto) {
      proto.status = nextStatus(proto.status);
      updated(s);
      render(s);
    }
  });

  // Triggers
  document.getElementById('triggerList').addEventListener('input', e => {
    const proto = getProtocol(s);
    if (!proto) return;
    const tid = e.target.dataset.triggerId;
    const trigger = proto.triggers.find(t => t.id === tid);
    if (!trigger) return;
    if (e.target.classList.contains('trigger-type-select')) trigger.type = e.target.value;
    if (e.target.classList.contains('trigger-desc-input')) trigger.description = e.target.value;
    updated(s);
  });

  document.getElementById('triggerList').addEventListener('change', e => {
    const proto = getProtocol(s);
    if (!proto) return;
    const tid = e.target.dataset.triggerId;
    const trigger = proto.triggers.find(t => t.id === tid);
    if (!trigger) return;
    if (e.target.classList.contains('trigger-type-select')) {
      trigger.type = e.target.value;
      updated(s);
    }
  });

  document.getElementById('triggerList').addEventListener('click', e => {
    const btn = e.target.closest('[data-action="remove-trigger"]');
    if (!btn) return;
    const proto = getProtocol(s);
    if (proto) {
      proto.triggers = proto.triggers.filter(t => t.id !== btn.dataset.triggerId);
      updated(s);
      render(s);
      focusIn('#addTriggerBtn');
    }
  });

  document.getElementById('addTriggerBtn').addEventListener('click', () => {
    const proto = getProtocol(s);
    if (proto) {
      proto.triggers.push(createTrigger());
      updated(s);
      render(s);
      focusIn('.trigger-item:last-child .trigger-desc-input');
    }
  });

  // Steps
  document.getElementById('stepList').addEventListener('click', e => {
    const moveBtn = e.target.closest('[data-action="move-up"], [data-action="move-down"]');
    if (moveBtn) {
      e.stopPropagation();
      const proto = getProtocol(s);
      if (proto) {
        const dir = moveBtn.dataset.action === 'move-up' ? -1 : 1;
        reorderStep(proto, moveBtn.dataset.stepId, dir);
        updated(s);
        render(s);
        // At either end the button just used is disabled, so take its pair.
        const row = `.step-card[data-step-id="${moveBtn.dataset.stepId}"]`;
        focusIn(`${row} [data-action="${moveBtn.dataset.action}"]:enabled, ${row} .btn-reorder:enabled`);
      }
      return;
    }

    const card = e.target.closest('.step-card');
    if (card) {
      navigate(s, 'step', { stepId: card.dataset.stepId });
    }
  });

  document.getElementById('addStepBtn').addEventListener('click', () => {
    const proto = getProtocol(s);
    if (proto) {
      const step = createStep({ order: proto.steps.length });
      proto.steps.push(step);
      updated(s);
      render(s);
      focusIn('.step-card:last-child .card-open');
    }
  });

  // Export / Delete
  document.getElementById('exportProtocolBtn').addEventListener('click', () => {
    const proto = getProtocol(s);
    if (proto) exportProtocol(proto).catch(exportFailed);
  });
  document.getElementById('deleteProtocolBtn').addEventListener('click', () => {
    if (confirm('Delete this protocol permanently?')) {
      removeProtocol(s, s.activeProtocolId);
      save(s);
      navigate(s, 'dashboard', { protocolId: null });
      toast('Protocol deleted');
    }
  });
}

// ── Step detail ─────────────────────────────────────────────

function bindStepView(s) {
  document.getElementById('backToEditor').addEventListener('click', () => backToEditor(s));

  document.getElementById('stepTitle').addEventListener('input', e => {
    const st = getStep(s);
    if (st) { st.title = e.target.value; updated(s); }
  });

  document.getElementById('stepInstructions').addEventListener('input', e => {
    const st = getStep(s);
    if (st) { st.instructions = e.target.value; updated(s); }
  });

  document.getElementById('priorityOptions').addEventListener('click', e => {
    const btn = e.target.closest('.priority-btn');
    if (!btn) return;
    const st = getStep(s);
    if (st) {
      st.priority = btn.dataset.priority;
      updated(s);
      renderStepDetail(s);
    }
  });

  document.getElementById('deleteStepBtn').addEventListener('click', () => {
    const proto = getProtocol(s);
    if (proto) {
      proto.steps = proto.steps.filter(st => st.id !== s.activeStepId);
      proto.steps.forEach((st, i) => { st.order = i; });
      updated(s);
      navigate(s, 'editor', { stepId: null });
      toast('Step deleted');
    }
  });

  // Contacts
  document.getElementById('contactList').addEventListener('input', e => {
    const st = getStep(s);
    if (!st) return;
    const cid = e.target.dataset.contactId;
    const field = e.target.dataset.field;
    const contact = st.contacts.find(c => c.id === cid);
    if (contact && field) { contact[field] = e.target.value; updated(s); }
  });

  document.getElementById('contactList').addEventListener('click', e => {
    const btn = e.target.closest('[data-action="remove-contact"]');
    if (!btn) return;
    const st = getStep(s);
    if (st) {
      st.contacts = st.contacts.filter(c => c.id !== btn.dataset.contactId);
      updated(s);
      renderStepDetail(s);
      focusIn('#addContactBtn');
    }
  });

  document.getElementById('addContactBtn').addEventListener('click', () => {
    const st = getStep(s);
    if (st) {
      st.contacts.push(createContact());
      updated(s);
      renderStepDetail(s);
      focusIn('.contact-item:last-child .contact-input');
    }
  });

  // Resources
  document.getElementById('resourceList').addEventListener('input', e => {
    const st = getStep(s);
    if (!st) return;
    const rid = e.target.dataset.resourceId;
    const field = e.target.dataset.field;
    const resource = st.resources.find(r => r.id === rid);
    if (resource && field) { resource[field] = e.target.value; updated(s); }
  });

  document.getElementById('resourceList').addEventListener('change', e => {
    const st = getStep(s);
    if (!st) return;
    if (e.target.classList.contains('resource-type-select')) {
      const rid = e.target.dataset.resourceId;
      const resource = st.resources.find(r => r.id === rid);
      if (resource) { resource.type = e.target.value; updated(s); }
    }
  });

  document.getElementById('resourceList').addEventListener('click', e => {
    const revealBtn = e.target.closest('[data-action="reveal"]');
    if (revealBtn) {
      const input = revealBtn.closest('.resource-value-wrap').querySelector('.resource-value');
      input.type = input.type === 'password' ? 'text' : 'password';
      revealBtn.setAttribute('aria-pressed', String(input.type === 'text'));
      return;
    }
    const removeBtn = e.target.closest('[data-action="remove-resource"]');
    if (removeBtn) {
      const st = getStep(s);
      if (st) {
        st.resources = st.resources.filter(r => r.id !== removeBtn.dataset.resourceId);
        updated(s);
        renderStepDetail(s);
        focusIn('#addResourceBtn');
      }
    }
  });

  document.getElementById('addResourceBtn').addEventListener('click', () => {
    const st = getStep(s);
    if (st) {
      st.resources.push(createResource());
      updated(s);
      renderStepDetail(s);
      focusIn('.resource-item:last-child .resource-input');
    }
  });
}

// ── Run sheet ───────────────────────────────────────────────

function bindRunNav(s) {
  document.getElementById('runBack').addEventListener('click', () => backToDashboard(s));
  document.getElementById('runEditBtn').addEventListener('click', () => navigate(s, 'editor'));
}
