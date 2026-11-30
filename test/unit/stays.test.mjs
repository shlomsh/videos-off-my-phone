// Moved videos that stay in Google Photos (v55, canvas v56, boards E50 to E54), the way on from step 2, and the
// shared-album words (v58, owner 28 Nov: a shared album is no reason to stay; deleting takes it out for everyone).
import { test, expect } from 'vitest';
import { stayWords, nextWords, sharedWords, SHARED_DEL } from '../../extension/ui/text.js';

// ---- stayWords: the step-2 heading, the reason, and the footer's note

const BROKE_1 = 'The upload broke off, so it was never checked from start to end.';
const BROKE_N = 'The uploads broke off, so they were never checked from start to end.';
for (const [what, counts, words] of [
  ['nothing of this move stays', { went: 2 }, null],
  ['nothing at all', {}, null],
  ['a shared album is no reason to stay', { shared: 2 }, null],
  ['a shared album beside another reason counts for nothing', { shared: 1, broke: 1 }, { head: 'It is on YouTube. Google Photos keeps it.', sub: BROKE_1, note: 'Nothing more to do for this one.' }],
  ['one broke off', { broke: 1 }, { head: 'It is on YouTube. Google Photos keeps it.', sub: BROKE_1, note: 'Nothing more to do for this one.' }],
  ['two broke off', { broke: 2 }, { head: 'Both are on YouTube. Google Photos keeps them.', sub: BROKE_N, note: 'Nothing more to do for these 2.' }],
  ['five broke off', { broke: 5 }, { head: 'All 5 are on YouTube. Google Photos keeps them.', sub: BROKE_N, note: 'Nothing more to do for these 5.' }],
  ['one on another channel: the reason says what to do', { channel: 1 }, { head: 'It is on YouTube. Google Photos keeps it.', sub: 'It is on another YouTube channel. Switch channel to check it.', note: '' }],
  ['two on another channel', { channel: 2 }, { head: 'Both are on YouTube. Google Photos keeps them.', sub: 'They are on another YouTube channel. Switch channel to check them.', note: '' }],
  ['another reason with no sentence of its own', { other: 1 }, { head: 'It is on YouTube. Google Photos keeps it.', sub: '', note: 'Nothing more to do for this one.' }],
  ['both reasons, one each (E54)', { broke: 1, channel: 1 }, { head: 'Both are on YouTube. Google Photos keeps them.', sub: '1 was never checked from start to end, because its upload broke off. 1 is on another YouTube channel.', note: '' }],
  ['both reasons, two each', { broke: 2, channel: 2 }, { head: 'All 4 are on YouTube. Google Photos keeps them.', sub: '2 were never checked from start to end, because their uploads broke off. 2 are on another YouTube channel.', note: '' }],
  ['broke off and another reason', { broke: 1, other: 1 }, { head: 'Both are on YouTube. Google Photos keeps them.', sub: '1 was never checked from start to end, because its upload broke off.', note: 'Nothing more to do for these 2.' }],
  ['some went on to Delete, one stays (E51)', { went: 1, broke: 1 }, { head: '1 went on to Delete. 1 stays in Google Photos.', sub: BROKE_1, note: '' }],
  ['some went on to Delete, two stay', { went: 3, broke: 2 }, { head: '3 went on to Delete. 2 stay in Google Photos.', sub: BROKE_N, note: '' }],
]) {
  test(`stay words: ${what}`, () => {
    expect(stayWords(counts)).toStrictEqual(words);
  });
}

// ---- nextWords: the main button never counts videos from earlier moves

for (const [what, o, words] of [
  ['E50: none of this move in Delete, 4 from before', { mine: 0, total: 4, stays: true }, { main: 'choose', text: 'Continue choosing', quiet: 'Proceed with Delete: 4 from before', note: '' }],
  ['nothing anywhere: no quiet button', { mine: 0, total: 0 }, { main: 'choose', text: 'Continue choosing', quiet: null, note: '' }],
  ['no move in this visit: everything is from before', { total: 3 }, { main: 'choose', text: 'Continue choosing', quiet: 'Proceed with Delete: 3 from before', note: '' }],
  ['E51: some stay, 1 of this move and 4 from before', { mine: 1, total: 5, stays: true }, { main: 'delete', text: 'Proceed with Delete', quiet: null, note: 'Delete now has the 1 from this move and 4 from before.' }],
  ['some stay, only this move in Delete', { mine: 1, total: 1, stays: true }, { main: 'delete', text: 'Proceed with Delete', quiet: null, note: 'Delete now has the 1 from this move.' }],
  ['none stays, only this move in Delete: its count', { mine: 2, total: 2 }, { main: 'delete', text: 'Next: delete 2', quiet: null, note: '' }],
  ['none stays, earlier ones too: no number', { mine: 2, total: 6 }, { main: 'delete', text: 'Proceed with Delete', quiet: null, note: 'Delete now has the 2 from this move and 4 from before.' }],
]) {
  test(`the way on from step 2: ${what}`, () => {
    expect(nextWords(o)).toStrictEqual(words);
  });
}

// ---- the Move dialog's line about shared albums (v58: they no longer stay)

for (const [n, line] of [
  [1, '1 is in a shared album. If you delete it later, it leaves that album for everyone.'],
  [2, '2 are in a shared album. If you delete them later, they leave that album for everyone.'],
  [6, '6 are in a shared album. If you delete them later, they leave that album for everyone.'],
  [0, null],
]) {
  test(`the Move dialog line for ${n} in a shared album`, () => {
    expect(sharedWords(n)).toBe(line);
  });
}

// ---- step 3: the words around the shared album's name (v60), and the yes question

for (const [kind, more, words] of [
  ['tile', 0, ['In the shared album ', '. Deleting this video takes it out of the album for everyone.']],
  ['tile', 2, ['In the shared albums ', ' and 2 more. Deleting this video takes it out of them for everyone.']],
  ['ask', 0, ['It is in the shared album ', ', so deleting it also takes it out of that album for everyone in it.']],
  ['ask', 1, ['It is in the shared albums ', ' and 1 more, so deleting it also takes it out of those albums for everyone in them.']],
]) {
  test(`the ${kind} words around the album name, with ${more} more`, () => {
    expect(SHARED_DEL.named(kind, more)).toStrictEqual(words);
  });
}

for (const [n, of, line] of [
  [1, 1, 'It is in a shared album, so deleting it also takes it out of that album for everyone in it.'],
  [1, undefined, 'It is in a shared album, so deleting it also takes it out of that album for everyone in it.'],
  [1, 3, '1 of them is in a shared album, so deleting it also takes it out of that album for everyone in it.'],
  [2, 2, '2 of them are in a shared album, so deleting them also takes them out of that album for everyone in it.'],
  [4, 6, '4 of them are in a shared album, so deleting them also takes them out of that album for everyone in it.'],
  [0, 6, ''],
]) {
  test(`the yes question for ${n} of ${of} in a shared album`, () => {
    expect(SHARED_DEL.ask(n, of)).toBe(line);
  });
}
