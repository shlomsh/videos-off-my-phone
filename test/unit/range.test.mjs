import { test, expect } from 'vitest';
import { rangeKeys, pageKeys, applyTicks, boxOf, lassoKeys } from '../../extension/ui/range.js';
import { GROUP } from '../../extension/ui/text.js';

// A page in screen order: A to F; C and E are faded (In Delete, Needs a look, Stays, Cannot be moved).
const page = [
  { key: 'A', can: true }, { key: 'B', can: true }, { key: 'C', can: false },
  { key: 'D', can: true }, { key: 'E', can: false }, { key: 'F', can: true },
];

test('Shift-click takes the range in screen order, both ways', () => {
  expect(rangeKeys(page, 'A', 'F')).toStrictEqual(['A', 'B', 'D', 'F']);
  expect(rangeKeys(page, 'F', 'A')).toStrictEqual(['A', 'B', 'D', 'F']);
  expect(rangeKeys(page, 'B', 'D')).toStrictEqual(['B', 'D']);
  expect(rangeKeys(page, 'D', 'B')).toStrictEqual(['B', 'D']);
  expect(rangeKeys(page, 'A', 'B')).toStrictEqual(['A', 'B']);
});

test('faded ones are skipped', () => {
  expect(rangeKeys(page, 'B', 'F')).toStrictEqual(['B', 'D', 'F']);
  expect(!rangeKeys(page, 'A', 'F').includes('C')).toBeTruthy();
  expect(!rangeKeys(page, 'A', 'F').includes('E')).toBeTruthy();
  // A faded one is never an end of a range.
  expect(rangeKeys(page, 'C', 'F')).toBe(null);
  expect(rangeKeys(page, 'A', 'E')).toBe(null);
  expect(pageKeys(page)).toStrictEqual(['A', 'B', 'D', 'F']);
});

test('no anchor, or the same one: a single click', () => {
  expect(rangeKeys(page, null, 'D')).toBe(null);
  expect(rangeKeys(page, undefined, 'D')).toBe(null);
  expect(rangeKeys(page, 'D', 'D')).toBe(null);
});

test('only on the page in view', () => {
  // The anchor was on another page: it is not in this list, so there is no range.
  expect(rangeKeys(page, 'Z', 'D')).toBe(null);
  expect(rangeKeys(page, 'A', 'Z')).toBe(null);
  expect(pageKeys([])).toStrictEqual([]);
});

test('every one in the range takes the state of the first', () => {
  // Ticked first: the range is ticked, whatever each was.
  const on = applyTicks(new Set(['A', 'X']), rangeKeys(page, 'A', 'F'), true);
  expect([...on].sort()).toStrictEqual(['A', 'B', 'D', 'F', 'X']);
  // Unticked first: the range is unticked; ticks outside it stay.
  const off = applyTicks(new Set(['B', 'D', 'X']), rangeKeys(page, 'A', 'D'), false);
  expect([...off].sort()).toStrictEqual(['X']);
  // The ticks given are not changed.
  const ticks = new Set(['A']);
  applyTicks(ticks, ['A', 'B'], true);
  expect([...ticks]).toStrictEqual(['A']);
});

test('step 3: ticks are filled in screen order while there is room', () => {
  const six = ['A', 'B', 'D', 'F', 'G', 'H'];
  // 2 ticked on another page: room for 4 more, the first 4 of this page.
  const next = applyTicks(new Set(['P', 'Q']), six, true, 4);
  expect([...next].sort()).toStrictEqual(['A', 'B', 'D', 'F', 'P', 'Q']);
  // Ones already ticked do not use up room.
  expect([...applyTicks(new Set(['A']), ['A', 'B'], true, 1)].sort()).toStrictEqual(['A', 'B']);
  // No room: nothing more is ticked; unticking needs no room.
  expect([...applyTicks(new Set(['A']), ['B'], true, 0)]).toStrictEqual(['A']);
  expect([...applyTicks(new Set(['A', 'B']), ['A', 'B'], false, 0)]).toStrictEqual([]);
});

test('the bar after a group tick: the count and the sizes of the first and the last', () => {
  expect(GROUP.range(7, true, 1_860_000_000, 455_000_000)).toBe('7 ticked, from 1.86 GB to 455 MB.');
  expect(GROUP.range(18, true, 3_920_000_000, 40_000_123)).toBe('18 ticked, from 3.92 GB to 40 MB.');
  expect(GROUP.range(2, false, 860_000_000, 1_310_000_000)).toBe('2 unticked, from 860 MB to 1.31 GB.');
  expect(GROUP.page(13, true)).toBe('13 ticked on this page.');
  expect(GROUP.page(13, false)).toBe('13 unticked on this page.');
});

test('the words of the tip and the page buttons', () => {
  expect(GROUP.tip).toBe('Tip: Shift-click to tick all between, or drag across them.');
  expect(GROUP.all(false)).toBe('Tick all on this page');
  expect(GROUP.all(true)).toBe('Untick all on this page');
  expect(GROUP.del(5, false)).toBe('Tick all 5');
  expect(GROUP.del(6, false)).toBe('Tick all 6');
  expect(GROUP.del(5, true)).toBe('Untick all');
});

test('the lasso: the rectangle between two points, whichever way the mouse went', () => {
  expect(boxOf({ x: 10, y: 20 }, { x: 110, y: 220 })).toStrictEqual({ left: 10, top: 20, right: 110, bottom: 220 });
  expect(boxOf({ x: 110, y: 220 }, { x: 10, y: 20 })).toStrictEqual({ left: 10, top: 20, right: 110, bottom: 220 });
  expect(boxOf({ x: 110, y: 20 }, { x: 10, y: 220 })).toStrictEqual({ left: 10, top: 20, right: 110, bottom: 220 });
});

test('the lasso ticks the tiles it touches that can be ticked, in screen order', () => {
  // Two rows of three, 100 wide and 100 high, 20 apart. B2 is faded.
  const tile = (key, col, row, can = true) => ({ key, can, left: col * 120, top: row * 120, right: col * 120 + 100, bottom: row * 120 + 100 });
  const tiles = [tile('A1', 0, 0), tile('B1', 1, 0), tile('C1', 2, 0), tile('A2', 0, 1), tile('B2', 1, 1, false), tile('C2', 2, 1)];
  // Across the first row only.
  expect(lassoKeys(boxOf({ x: 50, y: 50 }, { x: 250, y: 60 }), tiles)).toStrictEqual(['A1', 'B1', 'C1']);
  // Down and across both rows, drawn backwards: the faded one is skipped; screen order, not drag order.
  expect(lassoKeys(boxOf({ x: 250, y: 150 }, { x: 50, y: 50 }), tiles)).toStrictEqual(['A1', 'B1', 'C1', 'A2', 'C2']);
  // In a gap only: nothing.
  expect(lassoKeys(boxOf({ x: 102, y: 10 }, { x: 118, y: 230 }), tiles)).toStrictEqual([]);
  // Touching an edge counts.
  expect(lassoKeys(boxOf({ x: 100, y: 0 }, { x: 110, y: 10 }), tiles)).toStrictEqual(['A1']);
});
