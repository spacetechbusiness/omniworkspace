/**
 * Meetings stay sorted by start: drop the old copy (O(n)), binary-search the slot (O(log n)) and
 * splice it in, instead of re-sorting the whole list (O(n log n)) on every change.
 */
export function upsertSorted(list, m) {
  const out = list.filter((x) => x.id !== m.id);
  let lo = 0;
  let hi = out.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (out[mid].start <= m.start) lo = mid + 1;
    else hi = mid;
  }
  out.splice(lo, 0, m);
  return out;
}
