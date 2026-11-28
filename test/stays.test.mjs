// v55 (canvas v56, boards E50 to E52): moved videos that stay in Google Photos.
// v58 (owner, 28 Nov): a shared album is no reason to stay. Such a video goes to Delete with a comment,
// and its yes question says deleting it takes it out of that album for everyone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stayWords, nextWords, sharedWords, STAYS, SHARED_DEL } from '../extension/ui/text.js';

test('v58: a shared album is no reason to stay any more', () => {
  // Nothing else holds them: no stay words at all, so step 2 has nothing to do.
  assert.equal(stayWords({ went: 0, shared: 2 }), null);
  assert.equal(stayWords({ went: 2, shared: 2 }), null);
  assert.equal(stayWords({ shared: 1 }), null);
  // With another reason, only that reason counts; nothing says a shared album keeps it.
  assert.deepEqual(stayWords({ shared: 1, broke: 1 }), stayWords({ broke: 1 }));
  for (const o of [{ broke: 1 }, { broke: 2 }, { channel: 1 }, { broke: 1, channel: 1 }, { went: 1, broke: 1 }, { other: 1 }]) {
    const w = stayWords(o);
    assert.ok(!/shared|album/i.test(`${w.head} ${w.sub} ${w.note}`), JSON.stringify(o));
  }
});

test('E51: some of this move went on to Delete, some stay', () => {
  assert.deepEqual(stayWords({ went: 1, broke: 1 }), {
    head: '1 went on to Delete. 1 stays in Google Photos.',
    sub: 'The upload broke off, so it was never checked from start to end.',
    note: '',
  });
  const w = stayWords({ went: 3, broke: 2 });
  assert.equal(w.head, '3 went on to Delete. 2 stay in Google Photos.');
  assert.equal(w.sub, 'The uploads broke off, so they were never checked from start to end.');
});

test('the other reasons to stay: the upload broke off, another channel', () => {
  assert.equal(stayWords({ broke: 1 }).sub, 'The upload broke off, so it was never checked from start to end.');
  assert.equal(stayWords({ broke: 2 }).sub, 'The uploads broke off, so they were never checked from start to end.');
  assert.equal(stayWords({ broke: 2 }).head, 'Both are on YouTube. Google Photos keeps them.');
  assert.equal(stayWords({ broke: 5 }).head, 'All 5 are on YouTube. Google Photos keeps them.');
  assert.equal(stayWords({ broke: 5 }).note, 'Nothing more to do for these 5.');
  // Both reasons in one move (v55a, E54): each sentence counts its own.
  assert.equal(stayWords({ broke: 1, channel: 1 }).sub, '1 was never checked from start to end, because its upload broke off. 1 is on another YouTube channel.');
  assert.equal(stayWords({ broke: 2, channel: 2 }).sub, '2 were never checked from start to end, because their uploads broke off. 2 are on another YouTube channel.');
  assert.equal(stayWords({ broke: 1, channel: 1 }).head, 'Both are on YouTube. Google Photos keeps them.');
});

test('nothing of this move stays: no stay words', () => {
  assert.equal(stayWords({ went: 2 }), null);
  assert.equal(stayWords({}), null);
});

test('the main button never counts videos from earlier moves', () => {
  // E50: nothing of this move is in Delete; 4 from before.
  assert.deepEqual(nextWords({ mine: 0, total: 4, stays: true }), { main: 'choose', text: 'Choose videos', quiet: 'Go to Delete: 4 from before', note: '' });
  // 2 moved, both stay, 2 OTHER videos in Delete. Never "Next: delete 2".
  assert.equal(nextWords({ mine: 0, total: 2, stays: true }).text, 'Choose videos');
  assert.equal(nextWords({ mine: 0, total: 2, stays: true }).quiet, 'Go to Delete: 2 from before');
  // Nothing anywhere: no quiet button.
  assert.deepEqual(nextWords({ mine: 0, total: 0 }), { main: 'choose', text: 'Choose videos', quiet: null, note: '' });
  // E51: no number on the button, the note says what Delete has.
  assert.deepEqual(nextWords({ mine: 1, total: 5, stays: true }), { main: 'delete', text: 'Go to Delete', quiet: null, note: 'Delete now has the 1 from this move and 4 from before.' });
  assert.equal(nextWords({ mine: 1, total: 1, stays: true }).note, 'Delete now has the 1 from this move.');
  assert.equal(nextWords({ mine: 1, total: 1, stays: true }).text, 'Go to Delete');
  // No stays: only this move in Delete keeps its count; with earlier ones too, no number.
  assert.deepEqual(nextWords({ mine: 2, total: 2 }), { main: 'delete', text: 'Next: delete 2', quiet: null, note: '' });
  assert.deepEqual(nextWords({ mine: 2, total: 6 }), { main: 'delete', text: 'Go to Delete', quiet: null, note: 'Delete now has the 2 from this move and 4 from before.' });
  // No move in this visit (or after a reload): everything is from before.
  assert.equal(nextWords({ total: 3 }).quiet, 'Go to Delete: 3 from before');
  assert.ok(!/\d/.test(nextWords({ mine: 3, total: 7 }).text));
});

test('v58: the Move dialog line about shared albums no longer says they stay', () => {
  assert.equal(sharedWords(1), '1 is in a shared album. If you delete it later, it leaves that album for everyone.');
  assert.equal(sharedWords(2), '2 are in a shared album. If you delete them later, they leave that album for everyone.');
  assert.equal(sharedWords(6), '6 are in a shared album. If you delete them later, they leave that album for everyone.');
  assert.equal(sharedWords(0), null);
  for (const n of [1, 2, 6]) assert.ok(!/keeps|stay|free/.test(sharedWords(n)));
});

test('step 2 tiles say what the Choose grid says, and why', () => {
  assert.deepEqual(STAYS, { text: 'Stays in Google Photos', broke: 'Not fully checked. Also on YouTube.', also: 'Also on YouTube.', channel: 'On another YouTube channel.' });
});

test('v58: step 3 words for a video in a shared album', () => {
  assert.equal(SHARED_DEL.tile, 'In a shared album. Deleting it takes it out for everyone.');
  assert.equal(SHARED_DEL.ask(1, 1), 'It is in a shared album, so deleting it also takes it out of that album for everyone in it.');
  assert.equal(SHARED_DEL.ask(1), SHARED_DEL.ask(1, 1));
  assert.equal(SHARED_DEL.ask(1, 3), '1 of them is in a shared album, so deleting it also takes it out of that album for everyone in it.');
  assert.equal(SHARED_DEL.ask(2, 2), '2 of them are in a shared album, so deleting them also takes them out of that album for everyone in it.');
  assert.equal(SHARED_DEL.ask(4, 6), '4 of them are in a shared album, so deleting them also takes them out of that album for everyone in it.');
  assert.equal(SHARED_DEL.ask(0, 6), '');
});

test('v55a 4b: step 2 with only videos that stay, with no move this visit, uses the E50 heading and a reason', () => {
  assert.deepEqual(stayWords({ broke: 1 }), { head: 'It is on YouTube. Google Photos keeps it.', sub: 'The upload broke off, so it was never checked from start to end.', note: 'Nothing more to do for this one.' });
  // Another channel: the reason says what to do, so no "Nothing more to do".
  assert.deepEqual(stayWords({ channel: 1 }), { head: 'It is on YouTube. Google Photos keeps it.', sub: 'It is on another YouTube channel. Switch channel to check it.', note: '' });
  assert.equal(stayWords({ channel: 2 }).sub, 'They are on another YouTube channel. Switch channel to check them.');
  // Another reason with no sentence of its own: the heading still says where it is; counted with the rest.
  assert.deepEqual(stayWords({ other: 1 }), { head: 'It is on YouTube. Google Photos keeps it.', sub: '', note: 'Nothing more to do for this one.' });
  assert.equal(stayWords({ broke: 1, other: 1 }).sub, '1 was never checked from start to end, because its upload broke off.');
  assert.equal(stayWords({ broke: 1, other: 1 }).head, 'Both are on YouTube. Google Photos keeps them.');
});
