// Everything that enters the app from outside (a link, a file, localStorage)
// passes through here first. The rest of the code may then assume a complete
// protocol whose enums are known and whose ids are safe in an attribute.
import { TEMPLATES } from './protocols.js';
import { uid, PRIORITY_LABELS, RESOURCE_TYPES, STATUSES, TRIGGER_TYPES } from './utils.js';
import { REVIEW_INTERVALS } from './review.js';

export const DEFAULT_ICON = '&#9888;';
const ICONS = new Set([DEFAULT_ICON, ...TEMPLATES.map(t => t.icon)]);
const PRIORITIES = Object.keys(PRIORITY_LABELS);
const ID = /^[\w-]{1,64}$/;

/** Icons are stored as HTML entities, so only the known ones may reach markup. */
export function safeIcon(icon) {
  return ICONS.has(icon) ? icon : DEFAULT_ICON;
}

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const objects = v => (Array.isArray(v) ? v.filter(isObject) : []);
const oneOf = (list, v, fallback) => (list.includes(v) ? v : fallback);

function text(v) {
  if (typeof v === 'string') return v;
  return typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
}

export function isoDate(v) {
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** True when the value has enough of a protocol's shape to be worth importing. */
export function looksLikeProtocol(raw) {
  return isObject(raw) && Array.isArray(raw.steps);
}

/**
 * Return a complete, safe protocol, or null when raw is not an object.
 * freshIds gives every part a new id: use it for anything another person sent.
 */
export function normalizeProtocol(raw, { freshIds = false } = {}) {
  if (!isObject(raw)) return null;
  const used = new Set();
  const id = v => {
    const keep = !freshIds && typeof v === 'string' && ID.test(v) && !used.has(v);
    const out = keep ? v : uid();
    used.add(out);
    return out;
  };
  const now = new Date().toISOString();
  return {
    id: id(raw.id),
    name: text(raw.name),
    description: text(raw.description),
    icon: safeIcon(raw.icon),
    status: oneOf(STATUSES, raw.status, 'draft'),
    triggers: objects(raw.triggers).map(t => ({
      id: id(t.id),
      type: oneOf(TRIGGER_TYPES, t.type, 'event'),
      description: text(t.description)
    })),
    steps: objects(raw.steps).map((st, order) => ({
      id: id(st.id),
      title: text(st.title),
      instructions: text(st.instructions),
      priority: oneOf(PRIORITIES, st.priority, 'whenever'),
      contacts: objects(st.contacts).map(c => ({
        id: id(c.id),
        name: text(c.name),
        phone: text(c.phone),
        email: text(c.email),
        role: text(c.role)
      })),
      resources: objects(st.resources).map(r => ({
        id: id(r.id),
        label: text(r.label),
        value: text(r.value),
        type: oneOf(RESOURCE_TYPES, r.type, 'note')
      })),
      order
    })),
    createdAt: isoDate(raw.createdAt) || now,
    updatedAt: isoDate(raw.updatedAt) || now,
    reviewEvery: oneOf(REVIEW_INTERVALS, raw.reviewEvery, 0),
    reviewedAt: isoDate(raw.reviewedAt)
  };
}

/** Normalize a list, dropping what is not a protocol and re-keying repeated ids. */
export function normalizeProtocols(list) {
  const seen = new Set();
  return objects(list).map(raw => {
    const proto = normalizeProtocol(raw);
    if (seen.has(proto.id)) proto.id = uid();
    seen.add(proto.id);
    return proto;
  });
}
