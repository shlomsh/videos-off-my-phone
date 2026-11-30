// Words that follow a count (ui/text.js): the delete question's sentences about copies, the done page's it or them
// and the iPhone's question, and the channel letter. The fixed words are checked where they are seen, in test/dom/.
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { copiesStay, onlyCopies, phoneWords, doneWords, initial, NOCOPY } from '../../extension/ui/text.js';

// ---- the delete question: c of n have a YouTube copy

for (const [c, n, words] of [
  [1, 1, 'The YouTube copy stays. '],
  [2, 2, 'The YouTube copies stay. '],
  [6, 6, 'The YouTube copies stay. '],
  [1, 2, '1 has a YouTube copy, which stays. '],
  [1, 6, '1 has a YouTube copy, which stays. '],
  [2, 3, '2 have YouTube copies, which stay. '],
  [5, 6, '5 have YouTube copies, which stay. '],
  [0, 1, ''],
  [0, 4, ''],
]) {
  test(`${c} of ${n} with a YouTube copy: "${words}"`, () => {
    expect(copiesStay(c, n)).toBe(words);
  });
}

for (const [n, words] of [
  [1, '1 has no YouTube copy, so this is its only copy. '],
  [2, '2 have no YouTube copy, so these are their only copies. '],
  [6, '6 have no YouTube copy, so these are their only copies. '],
  [0, ''],
]) {
  test(`${n} with no YouTube copy: "${words}"`, () => {
    expect(onlyCopies(n)).toBe(words);
  });
}

// ---- the done page: one count for it or them, also in the iPhone picture

for (const [n, words] of [
  [1, { it: 'it', ask: 'Allow “Google Photos” to delete this video?', sub: 'It will be in Recently Deleted for 30 days.', head: 'Now remove it from your iPhone' }],
  [2, { it: 'them', ask: 'Allow “Google Photos” to delete 2 videos?', sub: 'They will be in Recently Deleted for 30 days.', head: 'Now remove them from your iPhone' }],
  [6, { it: 'them', ask: 'Allow “Google Photos” to delete 6 videos?', sub: 'They will be in Recently Deleted for 30 days.', head: 'Now remove them from your iPhone' }],
]) {
  test(`the iPhone steps for ${n} deleted`, () => {
    expect(phoneWords(n)).toStrictEqual(words);
  });
}

const A = { fileName: 'IMG_4101.MOV', size: 2_000_000_000 };
const B = { fileName: 'IMG_4102.MOV', size: 750_000_000 };
for (const [what, list, title, facts, size] of [
  ['one', [A], 'It is in the Google Photos trash.', 'IMG_4101.MOV, 2.00 GB.', 2_000_000_000],
  ['two single deletes in one visit', [A, B], '2 are in the Google Photos trash.', '2 videos, 2.75 GB.', 2_750_000_000],
  ['two, one with no size', [A, { fileName: 'IMG_4103.MOV' }], '2 are in the Google Photos trash.', '2 videos, 2.00 GB.', 2_000_000_000],
]) {
  test(`the done page's heading, facts and size: ${what}`, () => {
    const w = doneWords(list);
    expect([w.title, w.facts, w.size]).toStrictEqual([title, facts, size]);
  });
}

test('the done page for two deletes in one visit says them, as for two at once', () => {
  expect(doneWords([A, B])).toMatchObject({ it: 'them', head: 'Now remove them from your iPhone', ask: 'Allow “Google Photos” to delete 2 videos?' });
});

test('the done page with nothing listed still speaks of one', () => {
  expect(doneWords([]).title).toBe('It is in the Google Photos trash.');
});

// ---- the channel letter in the phone picture

for (const [title, letter] of [
  ['Harbor Lane Home Videos', 'H'],
  ['maple street', 'M'],
  ['  ölund', 'Ö'],
  ['😀 fun', '😀'],
  ['', ''],
  [undefined, ''],
  [null, ''],
  [42, ''],
]) {
  test(`the channel "${title}" shows "${letter}"`, () => {
    expect(initial(title)).toBe(letter);
  });
}

// ---- the store listing

test('the manifest description fits the Web Store limit of 132 characters', () => {
  const m = JSON.parse(readFileSync(new URL('../../extension/manifest.json', import.meta.url), 'utf8'));
  expect(m.description.length).toBeLessThanOrEqual(132);
});

// ---- step 3's footer chips and Undo (0.16.1, approved 30 Nov): the label says this one or these N

test('step 3 counts: "x of n ticked:", the chips, and Undo\'s label for one and for many', () => {
  expect([NOCOPY.count(6, 6), NOCOPY.yt(2), NOCOPY.nc(4)]).toEqual(['6 of 6 ticked:', '2 on YouTube', '4 with no copy']);
  expect([NOCOPY.undoLabel(1), NOCOPY.undoLabel(4)]).toEqual(['Undo no copy for this one', 'Undo no copy for these 4']);
  expect([NOCOPY.status, NOCOPY.undo, NOCOPY.player]).toEqual(['No copy, your choice', 'Undo', 'Undo no copy']);
  expect(NOCOPY.label).toBe('no copy, your choice'); // the step-3 tick's label ends as the tile's status says it
});
