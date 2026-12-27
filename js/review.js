// Review dates and backup merging. Nothing here runs in the background: a due
// review is only visible while the site is open.
const DAY = 86400000;

export const REVIEW_INTERVALS = [0, 30, 90, 180, 365];

/** When the protocol should next be checked, as a Date, or null when reviews are off. */
export function reviewDue(proto) {
  if (!proto.reviewEvery) return null;
  const last = Date.parse(proto.reviewedAt || proto.updatedAt);
  return new Date(last + proto.reviewEvery * DAY);
}

export function isOverdue(proto, now = Date.now()) {
  const due = reviewDue(proto);
  return due !== null && due.getTime() <= now;
}

const changedAt = p => Math.max(Date.parse(p.updatedAt) || 0, Date.parse(p.reviewedAt) || 0);

/**
 * Combine a backup with what is on this device. Protocols are matched by id;
 * when both sides have one, the more recently changed copy wins.
 */
export function mergeProtocols(current, incoming) {
  const list = [...current];
  const counts = { added: 0, updated: 0, kept: 0 };
  incoming.forEach(p => {
    const at = list.findIndex(x => x.id === p.id);
    if (at < 0) {
      list.push(p);
      counts.added++;
    } else if (changedAt(p) > changedAt(list[at])) {
      list[at] = p;
      counts.updated++;
    } else {
      counts.kept++;
    }
  });
  return { list, ...counts };
}
