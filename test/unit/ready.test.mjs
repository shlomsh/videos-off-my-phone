// 0.16.0: "Move to YouTube" in Choose sends a video to step 2, where it waits for the yes there
// (owner: "1 is choose, 2 should include those marked to be moved , 3 are those which should be deleted").
// Where it is shown, the words that follow the count, and the step-2 list kept in chrome.storage.
// The approved words themselves are checked on the page, in test/dom/sorted.test.mjs.
import { test, expect } from 'vitest';
import { installChrome } from '../support/chrome.mjs';
import { allGoing, setGoing, allMarks, forgetAll } from '../../extension/lib/records.js';
import { shownPlace, stepTwoWords } from '../../extension/ui/rows.js';
import { READY, MOVE_ASK, backWords } from '../../extension/ui/text.js';

// ---- where a video sent to Move to YouTube is shown

for (const [what, p, o, shown] of [
  ['sent to Move to YouTube, not started', 'choose', { going: true }, 'ready'],
  ['in the queue that runs now', 'choose', { going: true, running: true }, 'choose'],
  ['also sent to Delete: Delete wins, never in two steps', 'choose', { going: true, marked: true }, 'choose'],
  ['not sent', 'choose', { going: false }, 'choose'],
  ['waiting after Stop, still ticked and queued', 'choose', { queued: true, ticked: true, going: true }, 'moving'],
  ['with an upload that is moving', 'moving', { going: true }, 'moving'],
  ['with an upload YouTube works on', 'working', { going: true }, 'working'],
  ['with an upload that needs a look', 'look', { going: true }, 'look'],
  ['with an upload that did not arrive', 'lost', { going: true }, 'lost'],
  ['with an upload that stays', 'stays', { going: true }, 'stays'],
  ['with an upload that passed every check', 'youtube', { going: true }, 'youtube'],
]) {
  test(`a video ${what} is shown in ${shown}`, () => {
    expect(shownPlace(p, o)).toBe(shown);
  });
}

test('its faded tile in Choose says it is in Move to YouTube, not going to YouTube yet', () => {
  expect(stepTwoWords('ready')).toBe('In Move to YouTube');
});

// ---- words that follow the count

for (const [n, head] of [[1, '1 video is ready to move.'], [3, '3 videos are ready to move.']]) {
  test(`step 2's heading for ${n} ready`, () => {
    expect(READY.head(n)).toBe(head);
  });
}

for (const [n, words] of [
  [1, { head: 'Who can watch it on YouTube?', group: 'Who can watch it', back: 'Put it back in Choose' }],
  [2, { head: 'Who can watch them on YouTube?', group: 'Who can watch them', back: 'Put them back in Choose' }],
]) {
  test(`"it" or "them" follows the count: ${n}`, () => {
    expect({ head: MOVE_ASK.head(n), group: MOVE_ASK.group(n), back: backWords(n) }).toStrictEqual(words);
  });
}

for (const [n, warn] of [
  [1, 'Anyone on the internet can find and watch it. Home videos often show people, faces and places.'],
  [2, 'Anyone on the internet can find and watch them. Home videos often show people, faces and places.'],
]) {
  test(`the Public warning for ${n}`, () => {
    expect(MOVE_ASK.publicWarn(n)).toBe(warn);
  });
}

for (const [n, name, yes] of [[1, 'Unlisted', 'Upload 1 as Unlisted'], [3, 'Private', 'Upload 3 as Private']]) {
  test(`the Who can watch button names the act: ${yes}`, () => {
    expect(MOVE_ASK.yes(n, name)).toBe(yes);
  });
}

// ---- the step-2 list in chrome.storage.local

test('setGoing keeps an entry under go:, and allGoing lists it by key', async () => {
  const chrome = installChrome();
  await setGoing('A', { at: 't', taken: 1 });
  expect(chrome.storage.local.data).toStrictEqual({ 'go:A': { at: 't', taken: 1 } });
  expect([...await allGoing()]).toStrictEqual([['A', { at: 't', taken: 1 }]]);
});

test('setGoing with no entry takes it off the list', async () => {
  const chrome = installChrome({ local: { 'go:A': { at: 't' }, 'go:B': { at: 't' } } });
  await setGoing('B', null);
  expect(chrome.storage.local.data).toStrictEqual({ 'go:A': { at: 't' } });
});

test('allGoing skips what is not an entry, and the Delete choices are not on it', async () => {
  installChrome({ local: { 'go:A': { at: 't' }, 'go:junk': 'not an entry', 'go:none': null, 'mark:C': { decision: 'bare', at: 't' } } });
  expect([...(await allGoing()).keys()]).toStrictEqual(['A']);
  expect([...(await allMarks()).keys()]).toStrictEqual(['C']);
});

test('forgetAll forgets the step-2 list with everything moved, marked or deleted, and nothing else', async () => {
  const chrome = installChrome({ local: {
    'go:A': { at: 't' }, 'go:junk': 'x', 'mark:C': { decision: 'bare' }, 'upload:D': { state: 'uploaded' }, 'trash:E': { state: 'trashed', size: 1 },
    channel: { id: 'c' }, uploadish: 1,
  } });
  expect(await forgetAll()).toBe(5);
  expect(chrome.storage.local.data).toStrictEqual({ channel: { id: 'c' }, uploadish: 1 });
});
