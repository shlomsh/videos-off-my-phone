// v55 (canvas v56, boards E50 to E52): moved videos that stay in Google Photos.
// v58 (owner, 28 Nov): a shared album is no reason to stay. Such a video goes to Delete with a comment,
// and its yes question says deleting it takes it out of that album for everyone.
import { test, expect } from 'vitest';
import { stayWords, nextWords, sharedWords, STAYS, SHARED_DEL } from '../../extension/ui/text.js';

test('v58: a shared album is no reason to stay any more', () => {
  // Nothing else holds them: no stay words at all, so step 2 has nothing to do.
  expect(stayWords({ went: 0, shared: 2 })).toBe(null);
  expect(stayWords({ went: 2, shared: 2 })).toBe(null);
  expect(stayWords({ shared: 1 })).toBe(null);
  // With another reason, only that reason counts; nothing says a shared album keeps it.
  expect(stayWords({ shared: 1, broke: 1 })).toStrictEqual(stayWords({ broke: 1 }));
  for (const o of [{ broke: 1 }, { broke: 2 }, { channel: 1 }, { broke: 1, channel: 1 }, { went: 1, broke: 1 }, { other: 1 }]) {
    const w = stayWords(o);
    expect(!/shared|album/i.test(`${w.head} ${w.sub} ${w.note}`), JSON.stringify(o)).toBeTruthy();
  }
});

test('E51: some of this move went on to Delete, some stay', () => {
  expect(stayWords({ went: 1, broke: 1 })).toStrictEqual({
    head: '1 went on to Delete. 1 stays in Google Photos.',
    sub: 'The upload broke off, so it was never checked from start to end.',
    note: '',
  });
  const w = stayWords({ went: 3, broke: 2 });
  expect(w.head).toBe('3 went on to Delete. 2 stay in Google Photos.');
  expect(w.sub).toBe('The uploads broke off, so they were never checked from start to end.');
});

test('the other reasons to stay: the upload broke off, another channel', () => {
  expect(stayWords({ broke: 1 }).sub).toBe('The upload broke off, so it was never checked from start to end.');
  expect(stayWords({ broke: 2 }).sub).toBe('The uploads broke off, so they were never checked from start to end.');
  expect(stayWords({ broke: 2 }).head).toBe('Both are on YouTube. Google Photos keeps them.');
  expect(stayWords({ broke: 5 }).head).toBe('All 5 are on YouTube. Google Photos keeps them.');
  expect(stayWords({ broke: 5 }).note).toBe('Nothing more to do for these 5.');
  // Both reasons in one move (v55a, E54): each sentence counts its own.
  expect(stayWords({ broke: 1, channel: 1 }).sub).toBe('1 was never checked from start to end, because its upload broke off. 1 is on another YouTube channel.');
  expect(stayWords({ broke: 2, channel: 2 }).sub).toBe('2 were never checked from start to end, because their uploads broke off. 2 are on another YouTube channel.');
  expect(stayWords({ broke: 1, channel: 1 }).head).toBe('Both are on YouTube. Google Photos keeps them.');
});

test('nothing of this move stays: no stay words', () => {
  expect(stayWords({ went: 2 })).toBe(null);
  expect(stayWords({})).toBe(null);
});

test('the main button never counts videos from earlier moves', () => {
  // E50: nothing of this move is in Delete; 4 from before.
  expect(nextWords({ mine: 0, total: 4, stays: true })).toStrictEqual({ main: 'choose', text: 'Continue choosing', quiet: 'Proceed with Delete: 4 from before', note: '' });
  // 2 moved, both stay, 2 OTHER videos in Delete. Never "Next: delete 2".
  expect(nextWords({ mine: 0, total: 2, stays: true }).text).toBe('Continue choosing');
  expect(nextWords({ mine: 0, total: 2, stays: true }).quiet).toBe('Proceed with Delete: 2 from before');
  // Nothing anywhere: no quiet button.
  expect(nextWords({ mine: 0, total: 0 })).toStrictEqual({ main: 'choose', text: 'Continue choosing', quiet: null, note: '' });
  // E51: no number on the button, the note says what Delete has.
  expect(nextWords({ mine: 1, total: 5, stays: true })).toStrictEqual({ main: 'delete', text: 'Proceed with Delete', quiet: null, note: 'Delete now has the 1 from this move and 4 from before.' });
  expect(nextWords({ mine: 1, total: 1, stays: true }).note).toBe('Delete now has the 1 from this move.');
  expect(nextWords({ mine: 1, total: 1, stays: true }).text).toBe('Proceed with Delete');
  // No stays: only this move in Delete keeps its count; with earlier ones too, no number.
  expect(nextWords({ mine: 2, total: 2 })).toStrictEqual({ main: 'delete', text: 'Next: delete 2', quiet: null, note: '' });
  expect(nextWords({ mine: 2, total: 6 })).toStrictEqual({ main: 'delete', text: 'Proceed with Delete', quiet: null, note: 'Delete now has the 2 from this move and 4 from before.' });
  // No move in this visit (or after a reload): everything is from before.
  expect(nextWords({ total: 3 }).quiet).toBe('Proceed with Delete: 3 from before');
  expect(!/\d/.test(nextWords({ mine: 3, total: 7 }).text)).toBeTruthy();
});

test('v58: the Move dialog line about shared albums no longer says they stay', () => {
  expect(sharedWords(1)).toBe('1 is in a shared album. If you delete it later, it leaves that album for everyone.');
  expect(sharedWords(2)).toBe('2 are in a shared album. If you delete them later, they leave that album for everyone.');
  expect(sharedWords(6)).toBe('6 are in a shared album. If you delete them later, they leave that album for everyone.');
  expect(sharedWords(0)).toBe(null);
  for (const n of [1, 2, 6]) expect(!/keeps|stay|free/.test(sharedWords(n))).toBeTruthy();
});

test('step 2 tiles say what the Choose grid says, and why', () => {
  expect(STAYS).toStrictEqual({ text: 'Stays in Google Photos', broke: 'Not fully checked. Also on YouTube.', also: 'Also on YouTube.', channel: 'On another YouTube channel.' });
});

test('v58: step 3 words for a video in a shared album', () => {
  expect(SHARED_DEL.tile).toBe('In a shared album. Deleting this video takes it out of the album for everyone.');
  expect(SHARED_DEL.named('tile')).toStrictEqual(['In the shared album ', '. Deleting this video takes it out of the album for everyone.']);
  expect(SHARED_DEL.named('tile', 2)).toStrictEqual(['In the shared albums ', ' and 2 more. Deleting this video takes it out of them for everyone.']);
  // The questions are unchanged.
  expect(SHARED_DEL.named('ask')).toStrictEqual(['It is in the shared album ', ', so deleting it also takes it out of that album for everyone in it.']);
  expect(SHARED_DEL.ask(1, 1)).toBe('It is in a shared album, so deleting it also takes it out of that album for everyone in it.');
  expect(SHARED_DEL.ask(1)).toBe(SHARED_DEL.ask(1, 1));
  expect(SHARED_DEL.ask(1, 3)).toBe('1 of them is in a shared album, so deleting it also takes it out of that album for everyone in it.');
  expect(SHARED_DEL.ask(2, 2)).toBe('2 of them are in a shared album, so deleting them also takes them out of that album for everyone in it.');
  expect(SHARED_DEL.ask(4, 6)).toBe('4 of them are in a shared album, so deleting them also takes them out of that album for everyone in it.');
  expect(SHARED_DEL.ask(0, 6)).toBe('');
});

test('v55a 4b: step 2 with only videos that stay, with no move this visit, uses the E50 heading and a reason', () => {
  expect(stayWords({ broke: 1 })).toStrictEqual({ head: 'It is on YouTube. Google Photos keeps it.', sub: 'The upload broke off, so it was never checked from start to end.', note: 'Nothing more to do for this one.' });
  // Another channel: the reason says what to do, so no "Nothing more to do".
  expect(stayWords({ channel: 1 })).toStrictEqual({ head: 'It is on YouTube. Google Photos keeps it.', sub: 'It is on another YouTube channel. Switch channel to check it.', note: '' });
  expect(stayWords({ channel: 2 }).sub).toBe('They are on another YouTube channel. Switch channel to check them.');
  // Another reason with no sentence of its own: the heading still says where it is; counted with the rest.
  expect(stayWords({ other: 1 })).toStrictEqual({ head: 'It is on YouTube. Google Photos keeps it.', sub: '', note: 'Nothing more to do for this one.' });
  expect(stayWords({ broke: 1, other: 1 }).sub).toBe('1 was never checked from start to end, because its upload broke off.');
  expect(stayWords({ broke: 1, other: 1 }).head).toBe('Both are on YouTube. Google Photos keeps them.');
});
