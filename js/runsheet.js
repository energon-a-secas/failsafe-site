// The parts of the run sheet that need no DOM: links, gaps, saved checkmarks.
import { safeGetJSON, safeSetJSON } from './neorgon-persist.js';
import { isoDate } from './normalize.js';

const PROGRESS_KEY = 'failsafe-progress-v1';

/**
 * A tel: link, or null when the text is not clearly one phone number.
 * A wrong number dialled in an emergency is worse than plain text.
 */
export function telHref(phone) {
  const m = phone.trim().match(/^([+\d\s().*#-]+?)(?:[\s,;]*(?:ext\.?|extension|x)\s*(\d+))?$/i);
  if (!m) return null;
  let main = m[1];
  if (main.startsWith('+')) main = main.replace('(0)', '');
  const dial = main.replace(/[^\d+*#]/g, '');
  const digits = dial.replace(/\D/g, '').length;
  if (digits < 3 || digits > 15 || dial.lastIndexOf('+') > 0) return null;
  return 'tel:' + dial.replace(/#/g, '%23') + (m[2] ? ';ext=' + m[2] : '');
}

export function mailHref(email) {
  const m = email.trim().match(/^([^\s@<>,;]+)@([a-z0-9.-]+)$/i);
  return m ? `mailto:${encodeURIComponent(m[1])}@${m[2]}` : null;
}

export function contactGap(c) {
  if (c.phone.trim() || c.email.trim()) return '';
  return c.name.trim() ? 'No phone or email' : 'Name, phone and email missing';
}

export const resourceGap = r => (r.value.trim() ? '' : 'Value missing');
export const stepGap = st => (st.instructions.trim() ? '' : 'No instructions');

/** How much of the protocol a person following it would find blank. */
export function countGaps(proto) {
  const gaps = { contacts: 0, resources: 0, steps: 0, total: 0 };
  proto.steps.forEach(st => {
    if (stepGap(st)) gaps.steps++;
    gaps.contacts += st.contacts.filter(contactGap).length;
    gaps.resources += st.resources.filter(resourceGap).length;
  });
  gaps.total = gaps.contacts + gaps.resources + gaps.steps;
  return gaps;
}

// Checkmarks live outside the protocol, so ticking a step never changes the
// plan and never travels in an export. Map of step id to ISO time.
export function loadProgress() {
  const raw = safeGetJSON(PROGRESS_KEY, {});
  return new Map(Object.entries(raw || {}).filter(([, at]) => isoDate(at)));
}

/** Save the checkmarks, dropping those whose step no longer exists. */
export function saveProgress(progress, protocols) {
  const live = new Set(protocols.flatMap(p => p.steps.map(st => st.id)));
  [...progress.keys()].forEach(id => { if (!live.has(id)) progress.delete(id); });
  return safeSetJSON(PROGRESS_KEY, Object.fromEntries(progress));
}
