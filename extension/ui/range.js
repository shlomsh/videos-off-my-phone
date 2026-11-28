// Choosing many at once (v57, canvas version 60, boards E58 to E61): Shift-click and "Tick all on this page".
// Pure: the page in view goes in as a list in screen order, [{ key, can }], `can` false for a faded one.

/**
 * Shift-click from `from` (the last tick clicked on this page) to `to`: the keys that can be ticked
 * between them, both included, in screen order, whichever way the click went.
 * Null when there is no range: no anchor, the anchor or the clicked one is not on this page or cannot
 * be ticked, or both are the same. Then the click is a single click.
 */
export function rangeKeys(list, from, to) {
  if (!from || from === to) return null;
  const a = list.findIndex((x) => x.key === from);
  const b = list.findIndex((x) => x.key === to);
  if (a < 0 || b < 0 || !list[a].can || !list[b].can) return null;
  return list.slice(Math.min(a, b), Math.max(a, b) + 1).filter((x) => x.can).map((x) => x.key);
}

/** The keys on this page that can be ticked, in screen order. */
export const pageKeys = (list) => list.filter((x) => x.can).map((x) => x.key);

/**
 * The ticks after a group tick: every key in `keys` takes the state `on`. `room` is how many more can be
 * ticked in all (step 3 holds up to 6), filled in screen order; the rest stay as they are.
 */
export function applyTicks(ticks, keys, on, room = Infinity) {
  const next = new Set(ticks);
  let left = room;
  for (const k of keys) {
    if (!on) next.delete(k);
    else if (!next.has(k) && left > 0) { next.add(k); left -= 1; }
  }
  return next;
}
