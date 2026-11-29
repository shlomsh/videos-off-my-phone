// 0.16.0: "Move to YouTube" in Choose sends a video to step 2, where it waits for the yes there
// (owner: "1 is choose, 2 should include those marked to be moved , 3 are those which should be deleted").
import { test, expect } from 'vitest';
import { READY, COUNTER, MOVE_ASK, backWords } from '../../extension/ui/text.js';
import { installChrome } from '../support/chrome.mjs';

const store = {};
installChrome({ local: store });
import { allGoing, setGoing, allMarks, forgetAll } from '../../extension/lib/records.js';
import { shownPlace, stepTwoWords } from '../../extension/ui/rows.js';

test('a video sent to Move to YouTube is shown in step 2 as ready, until it starts', () => {
  expect(shownPlace('choose', { going: true })).toBe('ready');
  expect(shownPlace('choose', { going: true, running: true })).toBe('choose'); // in the queue that runs now
  expect(shownPlace('choose', { going: true, marked: true })).toBe('choose'); // sent to Delete wins: never in two steps
  expect(shownPlace('choose', { going: false })).toBe('choose');
  // What waits after Stop is still "moving", as before.
  expect(shownPlace('choose', { queued: true, ticked: true, going: true })).toBe('moving');
  // Only a video in Choose can be ready: one with an upload is where its upload says.
  for (const p of ['moving', 'working', 'look', 'lost', 'stays', 'youtube']) expect(shownPlace(p, { going: true })).toBe(p);
});

test('its faded tile in Choose says "In Move to YouTube", not "Going to YouTube"', () => {
  expect(stepTwoWords('ready')).toBe('In Move to YouTube');
  expect(stepTwoWords('moving')).toBe('Going to YouTube');
  expect(stepTwoWords('working')).toBe('Going to YouTube');
});

test('the step-2 list is kept over a reload, apart from the Delete choices, and forgotten with everything', async () => {
  await setGoing('A', { at: 't', taken: 1 });
  await setGoing('B', { at: 't' });
  store['mark:C'] = { decision: 'bare', at: 't' };
  store['go:junk'] = 'not an entry';
  expect([...(await allGoing()).keys()].sort()).toStrictEqual(['A', 'B']);
  expect([...(await allMarks()).keys()]).toStrictEqual(['C']);
  await setGoing('B', null);
  expect([...(await allGoing()).keys()]).toStrictEqual(['A']);
  store['upload:D'] = { state: 'uploaded' }; store.channel = { id: 'c' };
  await forgetAll();
  expect((await allGoing()).size).toBe(0);
  expect(store['go:junk']).toBe(undefined);
  expect(store.channel).toStrictEqual({ id: 'c' }); // only what was moved, marked, sent or deleted goes
});

test('the approved words (owner, 29 Nov 2026: "Approve A and B"): step 1 names a step, step 2 names the act', async () => {
  expect(READY.stamp).toBe('Sent to Move to YouTube');
  expect(READY.note('2.74 GB, Nov 16, 2026')).toBe('Sent to Move to YouTube: 2.74 GB, Nov 16, 2026. It uploads after your yes in step 2.');
  expect(READY.button(3)).toBe('Upload 3 to YouTube');
  expect(READY.head(1)).toBe('1 video is ready to move.');
  expect(READY.head(3)).toBe('3 videos are ready to move.');
  expect(READY.pill(2)).toBe('2 to move');
  expect(READY.tile).toBe('Ready to move');
  expect(READY.first).toBe('It is in step 2 now, ready to move.');
  expect(COUNTER.short).toBe('out of Google Photos');
  expect(COUNTER.full('1.27 GB', 3)).toBe('1.27 GB out of Google Photos by this app, 3 videos. Google Photos empties its trash after 30 days.');
});

test('the "Who can watch" question names the act, and "it"/"them" follow the count', async () => {
  expect(MOVE_ASK.yes(1, 'Unlisted')).toBe('Upload 1 as Unlisted');
  expect(MOVE_ASK.yes(3, 'Private')).toBe('Upload 3 as Private');
  expect(MOVE_ASK.head(1)).toBe('Who can watch it on YouTube?');
  expect(MOVE_ASK.head(2)).toBe('Who can watch them on YouTube?');
  expect(MOVE_ASK.group(1)).toBe('Who can watch it');
  expect(MOVE_ASK.publicWarn(1)).toMatch(/find and watch it\./);
  expect(MOVE_ASK.publicWarn(2)).toMatch(/find and watch them\./);
  expect(backWords(1)).toBe('Put it back in Choose');
  expect(backWords(2)).toBe('Put them back in Choose');
});
