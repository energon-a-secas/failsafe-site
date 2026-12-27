// Raw localStorage throws in private browsing, where the object exists but
// every access raises. These wrappers return a fallback instead. Storage
// keys and formats are unchanged, so existing saved data still loads.
import { safeGetJSON, safeSetJSON } from './neorgon-persist.js';
import { normalizeProtocols } from './normalize.js';
import { loadProgress, saveProgress } from './runsheet.js';

const STORAGE_KEY = 'failsafe-v1';

export const state = {
  protocols: [],
  progress: new Map(),
  activeProtocolId: null,
  activeStepId: null,
  view: 'dashboard'
};

// Which of the two stores failed its last write. The page shows a warning
// while either one is behind, and takes it down once both are saved again.
const unsaved = new Set();
let onSaveResult = () => {};

export function watchSaves(fn) {
  onSaveResult = fn;
}

function report(store, ok) {
  if (ok) unsaved.delete(store);
  else unsaved.add(store);
  onSaveResult(unsaved.size === 0);
  return ok;
}

export function loadSaved(s) {
  s.protocols = normalizeProtocols(safeGetJSON(STORAGE_KEY)?.protocols);
  s.progress = loadProgress();
}

/** Returns false when the browser refused the write. */
export function save(s) {
  return report('protocols', safeSetJSON(STORAGE_KEY, { protocols: s.protocols }));
}

export function saveChecks(s) {
  return report('progress', saveProgress(s.progress, s.protocols));
}

export function getProtocol(s) {
  return s.protocols.find(p => p.id === s.activeProtocolId) || null;
}

export function getStep(s) {
  const proto = getProtocol(s);
  if (!proto) return null;
  return proto.steps.find(st => st.id === s.activeStepId) || null;
}
