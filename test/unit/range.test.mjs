// Choosing many at once (ui/range.js): Shift-click, "Tick all on this page" and the lasso, and the words
// the bar and the buttons say after it (ui/text.js GROUP).
import { test, expect } from 'vitest';
import { rangeKeys, pageKeys, applyTicks, boxOf, lassoKeys } from '../../extension/ui/range.js';
import { GROUP } from '../../extension/ui/text.js';

// A page in screen order: A to F; C and E are faded (In Delete, Needs a look, Stays, Cannot be moved).
const page = [
  { key: 'A', can: true }, { key: 'B', can: true }, { key: 'C', can: false },
  { key: 'D', can: true }, { key: 'E', can: false }, { key: 'F', can: true },
];

// ---- Shift-click

for (const [why, from, to, expected] of [
  ['first to last: the faded ones are skipped', 'A', 'F', ['A', 'B', 'D', 'F']],
  ['last to first: still in screen order', 'F', 'A', ['A', 'B', 'D', 'F']],
  ['across one faded one', 'B', 'D', ['B', 'D']],
  ['across one faded one, backwards', 'D', 'B', ['B', 'D']],
  ['two side by side', 'A', 'B', ['A', 'B']],
  ['from the middle to the end', 'B', 'F', ['B', 'D', 'F']],
]) {
  test(`Shift-click takes the range: ${why}`, () => {
    expect(rangeKeys(page, from, to)).toStrictEqual(expected);
  });
}

for (const [why, from, to] of [
  ['no anchor', null, 'D'],
  ['no anchor given', undefined, 'D'],
  ['the same one again', 'D', 'D'],
  ['from a faded one', 'C', 'F'],
  ['to a faded one', 'A', 'E'],
  ['the anchor is on another page', 'Z', 'D'],
  ['the clicked one is not on this page', 'A', 'Z'],
]) {
  test(`Shift-click is a single click: ${why}`, () => {
    expect(rangeKeys(page, from, to)).toBe(null);
  });
}

for (const [why, list, expected] of [
  ['the ones that can be ticked, in screen order', page, ['A', 'B', 'D', 'F']],
  ['an empty page: none', [], []],
]) {
  test(`Tick all on this page: ${why}`, () => {
    expect(pageKeys(list)).toStrictEqual(expected);
  });
}

// ---- every one in the range takes the state of the first

for (const [why, ticks, keys, on, room, expected] of [
  ['ticked: the range is ticked, whatever each was', ['A', 'X'], ['A', 'B', 'D', 'F'], true, Infinity, ['A', 'B', 'D', 'F', 'X']],
  ['unticked: the range is unticked, ticks outside it stay', ['B', 'D', 'X'], ['A', 'B', 'D'], false, Infinity, ['X']],
  // Step 3: ticks are filled in screen order while there is room.
  ['room for 4: the first 4 of the page', ['P', 'Q'], ['A', 'B', 'D', 'F', 'G', 'H'], true, 4, ['A', 'B', 'D', 'F', 'P', 'Q']],
  ['ones already ticked use no room', ['A'], ['A', 'B'], true, 1, ['A', 'B']],
  ['no room: nothing more is ticked', ['A'], ['B'], true, 0, ['A']],
  ['unticking needs no room', ['A', 'B'], ['A', 'B'], false, 0, []],
]) {
  test(`group tick: ${why}`, () => {
    expect([...applyTicks(new Set(ticks), keys, on, room)].sort()).toStrictEqual(expected);
  });
}

test('group tick: the ticks given are not changed', () => {
  const ticks = new Set(['A']);
  applyTicks(ticks, ['A', 'B'], true);
  expect([...ticks]).toStrictEqual(['A']);
});

// ---- the words after a group tick, and on the buttons

for (const [said, expected] of [
  [GROUP.range(7, true, 1_860_000_000, 455_000_000), '7 ticked, from 1.86 GB to 455 MB.'],
  [GROUP.range(18, true, 3_920_000_000, 40_000_123), '18 ticked, from 3.92 GB to 40 MB.'],
  [GROUP.range(2, false, 860_000_000, 1_310_000_000), '2 unticked, from 860 MB to 1.31 GB.'],
  [GROUP.page(13, true), '13 ticked on this page.'],
  [GROUP.page(13, false), '13 unticked on this page.'],
  [GROUP.all(false), 'Tick all on this page'],
  [GROUP.all(true), 'Untick all on this page'],
  [GROUP.del(5, false), 'Tick all 5'],
  [GROUP.del(5, true), 'Untick all'],
]) {
  test(`the words: "${expected}"`, () => {
    expect(said).toBe(expected);
  });
}

// ---- the lasso

for (const [why, a, b] of [
  ['down and right', { x: 10, y: 20 }, { x: 110, y: 220 }],
  ['up and left', { x: 110, y: 220 }, { x: 10, y: 20 }],
  ['down and left', { x: 110, y: 20 }, { x: 10, y: 220 }],
]) {
  test(`the lasso is the rectangle between two points, whichever way the mouse went: ${why}`, () => {
    expect(boxOf(a, b)).toStrictEqual({ left: 10, top: 20, right: 110, bottom: 220 });
  });
}

// Two rows of three, 100 wide and 100 high, 20 apart. B2 is faded.
const at = (key, col, row, can = true) => ({ key, can, left: col * 120, top: row * 120, right: col * 120 + 100, bottom: row * 120 + 100 });
const tiles = [at('A1', 0, 0), at('B1', 1, 0), at('C1', 2, 0), at('A2', 0, 1), at('B2', 1, 1, false), at('C2', 2, 1)];
for (const [why, a, b, expected] of [
  ['across the first row only', { x: 50, y: 50 }, { x: 250, y: 60 }, ['A1', 'B1', 'C1']],
  ['across both rows, drawn backwards: the faded one skipped, in screen order', { x: 250, y: 150 }, { x: 50, y: 50 }, ['A1', 'B1', 'C1', 'A2', 'C2']],
  ['in a gap only: nothing', { x: 102, y: 10 }, { x: 118, y: 230 }, []],
  ['touching a right edge counts', { x: 100, y: 0 }, { x: 110, y: 10 }, ['A1']],
  ['touching a left edge counts', { x: 110, y: 0 }, { x: 120, y: 10 }, ['B1']],
  ['touching a bottom edge counts', { x: 10, y: 220 }, { x: 20, y: 240 }, ['A2']],
]) {
  test(`the lasso ticks the tiles it touches that can be ticked: ${why}`, () => {
    expect(lassoKeys(boxOf(a, b), tiles)).toStrictEqual(expected);
  });
}
