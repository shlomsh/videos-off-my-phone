import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rangeKeys, pageKeys, applyTicks, boxOf, lassoKeys } from '../extension/ui/range.js';
import { GROUP } from '../extension/ui/text.js';

// A page in screen order: A to F; C and E are faded (In Delete, Needs a look, Stays, Cannot be moved).
const page = [
  { key: 'A', can: true }, { key: 'B', can: true }, { key: 'C', can: false },
  { key: 'D', can: true }, { key: 'E', can: false }, { key: 'F', can: true },
];

test('Shift-click takes the range in screen order, both ways', () => {
  assert.deepEqual(rangeKeys(page, 'A', 'F'), ['A', 'B', 'D', 'F']);
  assert.deepEqual(rangeKeys(page, 'F', 'A'), ['A', 'B', 'D', 'F']);
  assert.deepEqual(rangeKeys(page, 'B', 'D'), ['B', 'D']);
  assert.deepEqual(rangeKeys(page, 'D', 'B'), ['B', 'D']);
  assert.deepEqual(rangeKeys(page, 'A', 'B'), ['A', 'B']);
});

test('faded ones are skipped', () => {
  assert.deepEqual(rangeKeys(page, 'B', 'F'), ['B', 'D', 'F']);
  assert.ok(!rangeKeys(page, 'A', 'F').includes('C'));
  assert.ok(!rangeKeys(page, 'A', 'F').includes('E'));
  // A faded one is never an end of a range.
  assert.equal(rangeKeys(page, 'C', 'F'), null);
  assert.equal(rangeKeys(page, 'A', 'E'), null);
  assert.deepEqual(pageKeys(page), ['A', 'B', 'D', 'F']);
});

test('no anchor, or the same one: a single click', () => {
  assert.equal(rangeKeys(page, null, 'D'), null);
  assert.equal(rangeKeys(page, undefined, 'D'), null);
  assert.equal(rangeKeys(page, 'D', 'D'), null);
});

test('only on the page in view', () => {
  // The anchor was on another page: it is not in this list, so there is no range.
  assert.equal(rangeKeys(page, 'Z', 'D'), null);
  assert.equal(rangeKeys(page, 'A', 'Z'), null);
  assert.deepEqual(pageKeys([]), []);
});

test('every one in the range takes the state of the first', () => {
  // Ticked first: the range is ticked, whatever each was.
  const on = applyTicks(new Set(['A', 'X']), rangeKeys(page, 'A', 'F'), true);
  assert.deepEqual([...on].sort(), ['A', 'B', 'D', 'F', 'X']);
  // Unticked first: the range is unticked; ticks outside it stay.
  const off = applyTicks(new Set(['B', 'D', 'X']), rangeKeys(page, 'A', 'D'), false);
  assert.deepEqual([...off].sort(), ['X']);
  // The ticks given are not changed.
  const ticks = new Set(['A']);
  applyTicks(ticks, ['A', 'B'], true);
  assert.deepEqual([...ticks], ['A']);
});

test('step 3: ticks are filled in screen order while there is room', () => {
  const six = ['A', 'B', 'D', 'F', 'G', 'H'];
  // 2 ticked on another page: room for 4 more, the first 4 of this page.
  const next = applyTicks(new Set(['P', 'Q']), six, true, 4);
  assert.deepEqual([...next].sort(), ['A', 'B', 'D', 'F', 'P', 'Q']);
  // Ones already ticked do not use up room.
  assert.deepEqual([...applyTicks(new Set(['A']), ['A', 'B'], true, 1)].sort(), ['A', 'B']);
  // No room: nothing more is ticked; unticking needs no room.
  assert.deepEqual([...applyTicks(new Set(['A']), ['B'], true, 0)], ['A']);
  assert.deepEqual([...applyTicks(new Set(['A', 'B']), ['A', 'B'], false, 0)], []);
});

test('the bar after a group tick: the count and the sizes of the first and the last', () => {
  assert.equal(GROUP.range(7, true, 1_860_000_000, 455_000_000), '7 ticked, from 1.86 GB to 455 MB.');
  assert.equal(GROUP.range(18, true, 3_920_000_000, 40_000_123), '18 ticked, from 3.92 GB to 40 MB.');
  assert.equal(GROUP.range(2, false, 860_000_000, 1_310_000_000), '2 unticked, from 860 MB to 1.31 GB.');
  assert.equal(GROUP.page(13, true), '13 ticked on this page.');
  assert.equal(GROUP.page(13, false), '13 unticked on this page.');
});

test('the words of the tip and the page buttons', () => {
  assert.equal(GROUP.tip, 'Tip: Shift-click to tick all between, or drag across them.');
  assert.equal(GROUP.all(false), 'Tick all on this page');
  assert.equal(GROUP.all(true), 'Untick all on this page');
  assert.equal(GROUP.del(5, false), 'Tick all 5');
  assert.equal(GROUP.del(6, false), 'Tick all 6');
  assert.equal(GROUP.del(5, true), 'Untick all');
});

test('the lasso: the rectangle between two points, whichever way the mouse went', () => {
  assert.deepEqual(boxOf({ x: 10, y: 20 }, { x: 110, y: 220 }), { left: 10, top: 20, right: 110, bottom: 220 });
  assert.deepEqual(boxOf({ x: 110, y: 220 }, { x: 10, y: 20 }), { left: 10, top: 20, right: 110, bottom: 220 });
  assert.deepEqual(boxOf({ x: 110, y: 20 }, { x: 10, y: 220 }), { left: 10, top: 20, right: 110, bottom: 220 });
});

test('the lasso ticks the tiles it touches that can be ticked, in screen order', () => {
  // Two rows of three, 100 wide and 100 high, 20 apart. B2 is faded.
  const tile = (key, col, row, can = true) => ({ key, can, left: col * 120, top: row * 120, right: col * 120 + 100, bottom: row * 120 + 100 });
  const tiles = [tile('A1', 0, 0), tile('B1', 1, 0), tile('C1', 2, 0), tile('A2', 0, 1), tile('B2', 1, 1, false), tile('C2', 2, 1)];
  // Across the first row only.
  assert.deepEqual(lassoKeys(boxOf({ x: 50, y: 50 }, { x: 250, y: 60 }), tiles), ['A1', 'B1', 'C1']);
  // Down and across both rows, drawn backwards: the faded one is skipped; screen order, not drag order.
  assert.deepEqual(lassoKeys(boxOf({ x: 250, y: 150 }, { x: 50, y: 50 }), tiles), ['A1', 'B1', 'C1', 'A2', 'C2']);
  // In a gap only: nothing.
  assert.deepEqual(lassoKeys(boxOf({ x: 102, y: 10 }, { x: 118, y: 230 }), tiles), []);
  // Touching an edge counts.
  assert.deepEqual(lassoKeys(boxOf({ x: 100, y: 0 }, { x: 110, y: 10 }), tiles), ['A1']);
});
