// Step 2 after Stop (canvas v53): what the page counts, and what "Put them back in Choose" does with a half-sent
// upload. The page itself, with its approved words, is in test/dom/stopped-waiting.test.mjs. What a later Move does
// with the record (a new session, or going on in the old one) is in upload.test.mjs, through the real modules.
import { test, expect } from 'vitest';
import { putBackPlan } from '../../extension/lib/queue.js';
import { unsafeReasons } from '../../extension/lib/gate.js';
import { stoppedWords } from '../../extension/ui/text.js';
import { stopTally, rowState, placeOf } from '../../extension/ui/rows.js';

// ---- stoppedWords: the heading counts only the waiting ones

for (const [o, words] of [
  [{ waiting: 4, up: 2, total: 6 }, { head: 'You stopped. 4 videos are waiting.', sub: '2 of 6 are on YouTube.', small: '2 of 6 sent' }],
  [{ waiting: 1, up: 0, total: 1 }, { head: 'You stopped. 1 video is waiting.', sub: '0 of 1 are on YouTube.', small: '0 of 1 sent' }],
  [{ waiting: 5, up: 1, total: 6 }, { head: 'You stopped. 5 videos are waiting.', sub: '1 of 6 is on YouTube.', small: '1 of 6 sent' }],
]) {
  test(`the stopped page for ${JSON.stringify(o)}`, () => {
    expect(stoppedWords(o)).toStrictEqual(words);
  });
}

// ---- stopTally: "2 of 6" counts what was moved together, by the records now

const BATCH = {
  a: { size: 100, up: true }, b: { size: 100, up: true }, c: { size: 200, half: true }, d: { size: 300 }, e: { size: 200 }, f: { size: 100 },
};
const of = (k) => BATCH[k];
for (const [what, keys, lookup, parts, tally] of [
  ['two up and half of one: (100 + 100 + 100) of 1000', ['a', 'b', 'c', 'd', 'e', 'f'], of, { key: 'c', bytes: 100 }, { up: 2, total: 6, pct: 30 }],
  ['a video moved again later is counted once', ['a', 'b', 'c', 'd', 'e', 'f', 'a'], of, { key: 'c', bytes: 100 }, { up: 2, total: 6, pct: 30 }],
  ['the parts of two half-sent ones', ['c', 'd'], () => ({ size: 200, half: true }), [{ key: 'c', bytes: 100 }, { key: 'd', bytes: 50 }], { up: 0, total: 2, pct: 37 }],
  ['bytes held of one that is not half sent any more do not count', ['c', 'd'], () => ({ size: 200 }), { key: 'c', bytes: 100 }, { up: 0, total: 2, pct: 0 }],
  ['never more than its size', ['x'], () => ({ size: 10, half: true }), { key: 'x', bytes: 99 }, { up: 0, total: 1, pct: 100 }],
  ['bytes over its size do not count for the others', ['x', 'y'], (k) => ({ x: { size: 10, half: true }, y: { size: 90 } })[k], { key: 'x', bytes: 99 }, { up: 0, total: 2, pct: 10 }],
  ['never below 0', ['x'], () => ({ size: 10, half: true }), { key: 'x', bytes: -5 }, { up: 0, total: 1, pct: 0 }],
  ['an unknown size counts nothing', ['x'], () => undefined, null, { up: 0, total: 1, pct: 0 }],
]) {
  test(`stop tally: ${what}`, () => {
    expect(stopTally(keys, lookup, parts)).toStrictEqual(tally);
  });
}

// ---- putBackPlan: drop only when YouTube holds part of it, keep when it has all of it, else leave it

const half = (o = {}) => ({ state: 'sending', sessionUri: 'https://up/u1', size: 100, fileName: 'a.MOV', channel: 'ch', privacy: 'unlisted', at: 's', ...o });
for (const [what, record, probe, channelId, plan] of [
  ['YouTube holds 40 of 100 bytes', half(), { state: 'incomplete', offset: 40 }, 'ch', 'drop'],
  ['YouTube holds none of it yet', half(), { state: 'incomplete', offset: 0 }, 'ch', 'drop'],
  ['YouTube holds 99 of 100', half(), { state: 'incomplete', offset: 99 }, 'ch', 'drop'],
  ['YouTube has it whole', half(), { state: 'finished', id: 'yt1' }, 'ch', 'keep'],
  ['YouTube was not asked, or gave no answer', half(), null, 'ch', 'leave'],
  ['the session expired', half(), { state: 'expired' }, 'ch', 'leave'],
  ['every byte is there, but it is not finished', half(), { state: 'incomplete', offset: 100 }, 'ch', 'leave'],
  ['more bytes than the file has', half(), { state: 'incomplete', offset: 101 }, 'ch', 'leave'],
  ['no offset', half(), { state: 'incomplete' }, 'ch', 'leave'],
  ['an offset that is not a whole number', half(), { state: 'incomplete', offset: 4.5 }, 'ch', 'leave'],
  ['a negative offset', half(), { state: 'incomplete', offset: -1 }, 'ch', 'leave'],
  ['finished with no id', half(), { state: 'finished' }, 'ch', 'leave'],
  ['signed in to another channel', half(), { state: 'incomplete', offset: 4 }, 'other', 'leave'],
  ['not signed in', half(), { state: 'incomplete', offset: 4 }, null, 'leave'],
  ['no upload address on record', half({ sessionUri: undefined }), { state: 'incomplete', offset: 4 }, 'ch', 'leave'],
  ['no size on record', half({ size: 0 }), { state: 'incomplete', offset: 0 }, 'ch', 'leave'],
  ['no size on record, though YouTube says it is finished', half({ size: 0 }), { state: 'finished', id: 'yt1' }, 'ch', 'leave'],
  ['not signed in, and no channel on record', half({ channel: undefined }), { state: 'incomplete', offset: 4 }, undefined, 'leave'],
  ['already uploaded', half({ state: 'uploaded', id: 'y' }), { state: 'incomplete', offset: 4 }, 'ch', 'leave'],
  ['not known whether it arrived', half({ state: 'uncertain' }), { state: 'incomplete', offset: 4 }, 'ch', 'leave'],
  ['no record', null, { state: 'incomplete', offset: 4 }, 'ch', 'leave'],
]) {
  test(`put back when ${what}: ${plan}`, () => {
    expect(putBackPlan(record, probe, channelId, 't').do).toBe(plan);
  });
}

test('a put-back upload that YouTube has whole is kept as uploaded, with no hash and no session', () => {
  expect(putBackPlan(half(), { state: 'finished', id: 'yt1' }, 'ch', 't2')).toStrictEqual({
    do: 'keep', record: { state: 'uploaded', id: 'yt1', sha256: null, size: 100, fileName: 'a.MOV', channel: 'ch', privacy: 'unlisted', at: 't2' },
  });
});

test('the gate never lets that kept record be deleted, even when YouTube confirms everything', () => {
  const { record } = putBackPlan(half(), { state: 'finished', id: 'yt1' }, 'ch', 't2');
  const video = { id: 'yt1', snippet: { channelId: 'ch' }, status: { uploadStatus: 'processed', privacyStatus: 'unlisted' }, processingDetails: { processingStatus: 'succeeded' }, fileDetails: { fileSize: '100', videoStreams: [{ widthPixels: 3840, heightPixels: 2160 }] } };
  const details = { size: 100, width: 3840, height: 2160, original: true, sharedAlbums: [] };
  expect(unsafeReasons({ record, details, video, channelId: 'ch' })).toStrictEqual(['the upload was interrupted, so its bytes were not fully checked']);
});

// ---- where it is shown, before and after

const c = { channelId: 'ch', asked: new Set(), statuses: new Map() };
for (const [what, record, o, place] of [
  ['dropped: no record, so it is in Choose again', null, {}, 'choose'],
  ['still half sent and waiting to continue', half(), { queued: true }, 'moving'],
  ['half sent and not waiting', half(), {}, 'lost'],
]) {
  test(`a video ${what}`, () => {
    expect(placeOf(rowState({ key: 'a', size: 100, original: true, record }, c), [], o)).toBe(place);
  });
}
