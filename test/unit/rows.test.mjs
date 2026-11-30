// What each video's row says and where it is shown (ui/rows.js), from what this app recorded and what Google Photos
// and YouTube say. The rule underneath all of it: anything not known is "not yet" or "keep it", never safe.
import { test, expect } from 'vitest';
import { rowState, placeOf, shownPlace, gridPicks, stepTwoWords, gate, compare, canCopy, factsFor, differs, stopTally } from '../../extension/ui/rows.js';

const SHA = 'a'.repeat(64);
/** What YouTube says about a copy that passes every check; `o` changes any part of it. */
const yt = (o = {}) => ({
  id: 'y', snippet: { channelId: 'UC' },
  status: { uploadStatus: 'processed', privacyStatus: 'private', ...o.status },
  processingDetails: { processingStatus: 'succeeded', ...o.processingDetails },
  fileDetails: { fileSize: '100', videoStreams: [{ widthPixels: 3840, heightPixels: 2160 }], ...o.fileDetails },
  ...o.more,
});
const rec = (o = {}) => ({ state: 'uploaded', id: 'y', channel: 'UC', size: 100, sha256: SHA, ...o });
const ctx = (o = {}) => ({ failed: new Map(), held: new Map(), ready: new Set(), channelId: 'UC', asked: new Set(['y']), statuses: new Map([['y', yt()]]), ...o });
const vid = (record, o = {}) => ({ key: 'K', size: 100, original: true, record, ...o });
/** Google Photos' details of the same video. */
const D = { size: 100, width: 2160, height: 3840, original: true, sharedAlbums: [], timestamp: Date.parse('2026-11-25T12:00:00Z'), tzOffset: 0 };
const said = (st) => [st.s, st.word, st.at];

// ---- rowState: every state of one video

for (const [what, record, c, v, row] of [
  ['in Google Photos only', null, {}, {}, ['lib', 'Not on YouTube', 'Not yet']],
  ['not held in Original quality', null, {}, { original: false }, ['no', 'Cannot be moved', 'Keep it']],
  ['of no known size', null, {}, { size: undefined }, ['no', 'Cannot be moved', 'Keep it']],
  ['that failed before any record', null, { failed: new Map([['K', 'x']]) }, {}, ['fail', 'Did not upload', 'Not yet']],
  ['that failed while half sent', { state: 'sending' }, { failed: new Map([['K', 'x']]) }, {}, ['fail', 'Did not upload', 'Not yet']],
  ['uploaded, with an old failure still listed', rec(), { failed: new Map([['K', 'x']]) }, {}, ['yt', 'Confirmed', 'Not compared yet']],
  ['uncertain, with an old failure still listed', { state: 'uncertain' }, { failed: new Map([['K', 'x']]) }, {}, ['ask', 'YouTube cannot say', 'Keep it']],
  ['waiting in the queue', null, { run: new Map([['K', { text: 'waiting' }]]) }, {}, ['wait', 'Waiting to upload', 'Not yet']],
  ['waiting while sign-in is paused', null, { paused: true, run: new Map([['K', { text: 'waiting' }]]) }, {}, ['pause', 'Waiting for sign-in', 'Not yet']],
  ['getting ready', null, { run: new Map([['K', { text: 'Preparing' }]]) }, {}, ['up', 'Getting ready', 'Not yet']],
  ['half uploaded', null, { run: new Map([['K', { text: 'Uploading', part: 0.505 }]]) }, {}, ['up', 'Uploading, 50%', 'Not yet']],
  ['getting ready while sign-in is paused', null, { paused: true, run: new Map([['K', { text: 'Preparing' }]]) }, {}, ['pause', 'Waiting for sign-in', 'Not yet']],
  ['started and not finished', { state: 'sending' }, {}, {}, ['cut', 'Started, not finished', 'Not yet']],
  ['that YouTube cannot say about', { state: 'uncertain' }, {}, {}, ['ask', 'YouTube cannot say', 'Keep it']],
  ['moved before, its YouTube link forgotten', rec({ forgotten: true }), {}, {}, ['again', 'Moved before', 'Keep it']],
  ['uploaded with no YouTube id', rec({ id: undefined }), {}, {}, ['again', 'Moved before', 'Keep it']],
  ['uploaded, nobody signed in', rec(), { channelId: null }, {}, ['sent', 'Uploaded, not confirmed now', 'Not yet']],
  ['uploaded to another channel', rec({ channel: 'UX' }), {}, {}, ['sent', 'On another channel', 'Not yet']],
  ['uploaded, YouTube not asked yet', rec(), { asked: new Set() }, {}, ['sent', 'Uploaded, not confirmed yet', 'Not yet']],
  ['uploaded, YouTube did not answer', rec(), { asked: new Set(), askFailed: true }, {}, ['sent', 'Not known', 'Not yet']],
  ['uploaded, missing on YouTube', rec(), { statuses: new Map() }, {}, ['stop', 'Missing on YouTube', 'Do not delete']],
  ['uploaded, rejected by YouTube', rec(), { statuses: new Map([['y', yt({ status: { uploadStatus: 'rejected', rejectionReason: 'duplicate' } })]]) }, {}, ['stop', 'Something is wrong', 'Do not delete']],
  ['uploaded, still processing', rec(), { statuses: new Map([['y', yt({ processingDetails: { processingStatus: 'processing' } })]]) }, {}, ['proc', 'Arrived, still processing', 'Not yet']],
  ['on YouTube, never checked from start to end', rec({ sha256: null }), {}, {}, ['held', 'On YouTube, not fully checked', 'Keep it']],
  ['on YouTube, held back by the rules', rec(), { held: new Map([['K', ['in a shared album (Trip)']]]) }, {}, ['held', 'Confirmed', 'Not yet']],
  ['on YouTube, not compared yet', rec(), {}, {}, ['yt', 'Confirmed', 'Not compared yet']],
  ['on YouTube, every check passed', rec(), { ready: new Set(['K']) }, {}, ['yt', 'Confirmed', 'Every check passed']],
]) {
  test(`a video ${what}`, () => {
    expect(said(rowState(vid(record, v), ctx(c)))).toStrictEqual(row);
  });
}

test('a row held back by the rules says the reason in plain words', () => {
  expect(rowState(vid(rec()), ctx({ held: new Map([['K', ['in a shared album (Trip)']]]) })).ax).toBe('It is in a shared album. Deleting it would take it out of that album for everyone.');
});

test('the album of an earlier version changes nothing in a row', () => {
  expect(rowState(vid(rec({ album: { key: 'A', contentId: 'c', at: 't' } })), ctx())).toStrictEqual(rowState(vid(rec()), ctx()));
});

// ---- rowState: who may watch it

for (const [chosen, actual, row] of [
  ['private', 'private', { s: 'yt', meta: 'The whole file, under 1 MB. Private. 4K (3840 × 2160).' }],
  ['private', 'unlisted', { s: 'stop', word: 'Not as you chose', meta: 'It is Unlisted on YouTube. You chose Private.', ax: 'Set it back to Private in YouTube Studio, then check again.' }],
  ['private', 'public', { s: 'stop', word: 'Not as you chose', meta: 'It is Public on YouTube. You chose Private.', ax: 'Set it back to Private in YouTube Studio, then check again.' }],
  ['unlisted', 'private', { s: 'yt', meta: 'The whole file, under 1 MB. Private. 4K (3840 × 2160).' }],
  ['unlisted', 'unlisted', { s: 'yt', meta: 'The whole file, under 1 MB. Unlisted. 4K (3840 × 2160).' }],
  ['unlisted', 'public', { s: 'stop', word: 'Not as you chose', meta: 'It is Public on YouTube. You chose Unlisted.', ax: 'Set it back to Unlisted in YouTube Studio, then check again.' }],
  ['public', 'private', { s: 'yt', meta: 'The whole file, under 1 MB. Private. 4K (3840 × 2160).' }],
  ['public', 'unlisted', { s: 'yt', meta: 'The whole file, under 1 MB. Unlisted. 4K (3840 × 2160).' }],
  ['public', 'public', { s: 'yt', meta: 'The whole file, under 1 MB. Public. 4K (3840 × 2160).' }],
  [undefined, 'unlisted', { s: 'stop', word: 'Not as you chose', meta: 'It is Unlisted on YouTube. You chose Private.', ax: 'Set it back to Private in YouTube Studio, then check again.' }],
]) {
  test(`a row for chosen ${chosen}, ${actual} on YouTube`, () => {
    const st = rowState(vid(rec({ privacy: chosen })), ctx({ statuses: new Map([['y', yt({ status: { privacyStatus: actual } })]]) }));
    expect(Object.fromEntries(Object.keys(row).map((k) => [k, st[k]]))).toStrictEqual(row);
  });
}

for (const odd of [undefined, '', 'Private', 'secret']) {
  test(`a row stops when YouTube says ${JSON.stringify(odd)} about who may watch`, () => {
    const st = rowState(vid(rec({ privacy: 'unlisted' })), ctx({ statuses: new Map([['y', yt({ status: { privacyStatus: odd } })]]) }));
    expect([st.s, st.word, st.meta, st.ax]).toStrictEqual(['stop', 'Something is wrong', 'YouTube did not say who can watch it.', 'Keep the original.']);
  });
}

for (const [what, record, video, meta] of [
  ['still processing, as Private', rec({ privacy: 'public' }), yt({ status: { privacyStatus: 'private' }, processingDetails: { processingStatus: 'processing' } }), 'The whole file, under 1 MB. Private.'],
  ['still processing, as Unlisted', rec({ privacy: 'unlisted' }), yt({ status: { privacyStatus: 'unlisted' }, processingDetails: { processingStatus: 'processing' } }), 'The whole file, under 1 MB. Unlisted.'],
  ['never checked from start to end, as Public', rec({ privacy: 'public', sha256: null }), yt({ status: { privacyStatus: 'public' } }), 'Public. The upload was interrupted.'],
]) {
  test(`a row ${what} names what YouTube says`, () => {
    expect(rowState(vid(record), ctx({ statuses: new Map([['y', video]]) })).meta).toBe(meta);
  });
}

// ---- canCopy: only what is not on YouTube

for (const [s, can, words] of [
  ['lib', true, 'can'], ['cut', true, 'can'], ['fail', true, 'can'],
  ['sent', false, 'cannot'], ['proc', false, 'cannot'], ['yt', false, 'cannot'], ['held', false, 'cannot'], ['stop', false, 'cannot'],
  ['ask', false, 'cannot'], ['no', false, 'cannot'], ['up', false, 'cannot'], ['wait', false, 'cannot'], ['pause', false, 'cannot'], ['again', false, 'cannot'],
]) {
  test(`a video in state ${s} ${words} be copied`, () => {
    expect(canCopy(s)).toBe(can);
  });
}

// ---- placeOf: one place each, and only what passed every check is on YouTube

const OK = [{ m: 'same' }, { m: 'fine' }];
for (const [s, word, facts, o, place] of [
  ['lib', '', OK, { ready: true }, 'choose'],
  ['no', '', OK, { ready: true }, 'choose'],
  ['wait', '', OK, { ready: true }, 'moving'],
  ['up', '', OK, { ready: true }, 'moving'],
  ['pause', '', OK, { ready: true }, 'moving'],
  ['fail', '', OK, { ready: true }, 'lost'],
  ['fail', '', OK, { ready: true, queued: true }, 'lost'],
  ['cut', '', OK, { ready: true }, 'lost'],
  ['cut', '', OK, { ready: true, queued: true }, 'moving'],
  ['again', 'Moved before', OK, { ready: true }, 'stays'],
  ['ask', '', OK, { ready: true }, 'look'],
  ['stop', '', OK, { ready: true }, 'look'],
  ['proc', '', OK, { ready: true }, 'working'],
  ['sent', 'Uploaded, not confirmed yet', OK, { ready: true }, 'working'],
  ['sent', 'On another channel', OK, { ready: true }, 'stays'],
  ['held', '', OK, { ready: true }, 'stays'],
  ['held', '', [...OK, { m: 'diff' }], { ready: true }, 'look'],
  ['yt', '', OK, { ready: true }, 'youtube'],
  ['yt', '', [...OK, { m: 'none' }], { ready: true }, 'youtube'],
  ['yt', '', [...OK, { m: 'more' }, { m: 'asyou' }], { ready: true }, 'youtube'],
  ['yt', '', [...OK, { m: 'diff' }], { ready: true }, 'look'],
  ['yt', '', OK, { ready: false }, 'working'],
  ['yt', '', OK, {}, 'working'],
  ['yt', '', OK, { ready: true, gone: true }, 'working'],
  ['anything new', '', OK, { ready: true }, 'working'],
]) {
  test(`a video in state ${s} (word "${word}") with facts ${facts.map((f) => f.m).join(',')} and ${JSON.stringify(o)} is in ${place}`, () => {
    expect(placeOf({ s, word, ax: '' }, facts, o)).toBe(place);
  });
}

// ---- shownPlace: after Stop, one still ticked and queued waits in Move to YouTube

for (const [o, place] of [
  [{ queued: true, ticked: true, running: false, marked: false }, 'moving'],
  [{ queued: false, ticked: true, running: false, marked: false }, 'choose'],
  [{ queued: true, ticked: false, running: false, marked: false }, 'choose'],
  [{ queued: true, ticked: true, running: true, marked: false }, 'choose'],
  [{ queued: true, ticked: true, running: false, marked: true }, 'choose'],
]) {
  test(`a video placed in Choose and ${JSON.stringify(o)} is shown in ${place}`, () => {
    expect(shownPlace('choose', o)).toBe(place);
  });
}

for (const p of ['moving', 'lost', 'working', 'look', 'stays', 'youtube']) {
  test(`a video placed in ${p} is shown there, queued and ticked or not`, () => {
    expect(shownPlace(p, { queued: true, ticked: true, running: false, marked: false })).toBe(p);
  });
}

// ---- stepTwoWords: a faded tile in Choose says where the video is in step 2

for (const [p, st, words] of [
  ['moving', { s: 'up', word: '' }, 'Going to YouTube'],
  ['working', { s: 'proc', word: '' }, 'Going to YouTube'],
  ['look', { s: 'stop', word: 'Missing on YouTube' }, 'Needs a look'],
  ['lost', { s: 'cut', word: '' }, 'Needs a look'],
  ['stays', { s: 'held', word: 'On YouTube, not fully checked' }, 'Stays in Google Photos'],
  ['stays', { s: 'again', word: 'Moved before' }, ''],
  ['stays', { s: 'sent', word: 'On another channel' }, ''],
  ['choose', { s: 'lib', word: '' }, ''],
  ['youtube', { s: 'yt', word: '' }, ''],
]) {
  test(`a faded tile for one in ${p} (${st.s}) says "${words}"`, () => {
    expect(stepTwoWords(p, st)).toBe(words);
  });
}

// ---- gridPicks: Move and Send count the same ticks

const tile = (key, p, s, record = null) => ({ v: { key, record }, st: { s }, p });
test('Move and Send in Choose take only ticked tiles that can be copied and are not sent to Delete', () => {
  const rows = [
    tile('a', 'choose', 'lib'), tile('b', 'choose', 'lib'),
    tile('c', 'choose', 'no'), // cannot be moved
    tile('w', 'moving', 'lib'), // waits to continue after Stop
    tile('cut', 'moving', 'cut', { state: 'sending' }),
    tile('lost', 'lost', 'cut', { state: 'sending' }),
    tile('d', 'choose', 'lib'), // sent to Delete
    tile('e', 'choose', 'lib'), // not ticked
  ];
  const { move, send } = gridPicks(rows, new Set(['a', 'b', 'c', 'w', 'cut', 'lost', 'd']), (x) => x.v.key === 'd');
  expect([move.map((x) => x.v.key), send.map((x) => x.v.key)]).toStrictEqual([['a', 'b'], ['a', 'b']]);
});

test('Send never takes a tile with an upload record, even in Choose', () => {
  const { move, send } = gridPicks([tile('a', 'choose', 'lib'), tile('f', 'choose', 'fail', { state: 'sending' })], new Set(['a', 'f']));
  expect([move.map((x) => x.v.key), send.map((x) => x.v.key)]).toStrictEqual([['a', 'f'], ['a']]);
});

test('nothing is picked when only faded tiles are ticked', () => {
  expect(gridPicks([tile('w', 'moving', 'lib'), tile('cut', 'moving', 'cut', { state: 'sending' })], new Set(['w', 'cut']))).toStrictEqual({ move: [], send: [] });
});

// ---- gate (rows): no answer while something is unknown

for (const [what, o, answer] of [
  ['every check passes', {}, 'ready'],
  ['the record has an album of an earlier version', { record: rec({ album: { key: 'A' } }) }, 'ready'],
  ['it is in a shared album (the yes is asked in Delete)', { details: { ...D, sharedAlbums: ['Trip'] } }, 'ready'],
  ['Google Photos has not answered', { details: null }, null],
  ['YouTube is still processing', { video: yt({ processingDetails: { processingStatus: 'processing' } }) }, null],
  ['YouTube has not reported the picture yet', { video: yt({ fileDetails: { videoStreams: undefined } }) }, null],
  ['YouTube has reported neither size nor picture', { video: yt({ fileDetails: { fileSize: undefined, videoStreams: [] } }) }, null],
  ['the upload was interrupted', { record: rec({ sha256: null }) }, ['the upload was interrupted, so its bytes were not fully checked']],
  ['it was interrupted and is in a shared album', { details: { ...D, sharedAlbums: ['Trip'] }, record: rec({ sha256: null }) }, ['the upload was interrupted, so its bytes were not fully checked']],
  ['its albums are not known', { details: { ...D, sharedAlbums: undefined } }, ['shared albums unknown']],
  ['YouTube does not list it', { video: undefined }, ['not found on YouTube']],
  ['nobody is signed in', { channelId: null }, ['not on the signed-in channel']],
  ['Google Photos gave no picture size', { details: { ...D, width: undefined } }, ['resolution at YouTube not confirmed']],
  ['YouTube reports fewer bytes and no picture yet', { video: yt({ fileDetails: { fileSize: '99', videoStreams: undefined } }) }, ['size at YouTube not confirmed', 'resolution at YouTube not confirmed']],
  ['YouTube reports a smaller picture', { video: yt({ fileDetails: { videoStreams: [{ widthPixels: 1920, heightPixels: 1080 }] } }) }, ['resolution at YouTube not confirmed']],
  ['the picture is not reported and the size differs', { details: { ...D, size: 101 }, video: yt({ fileDetails: { videoStreams: undefined } }) }, ['the Google Photos file changed since the upload', 'size at YouTube not confirmed', 'resolution at YouTube not confirmed']],
  ['it is less private than chosen', { video: yt({ status: { privacyStatus: 'unlisted' } }) }, ['privacy is unlisted, not private']],
]) {
  test(`the gate in rows when ${what}`, () => {
    expect(gate({ record: rec(), details: D, video: yt(), channelId: 'UC', ...o })).toStrictEqual(answer);
  });
}

// ---- compare and factsFor: never claim what was not checked

const by = (facts, name) => facts.find((f) => f.name === name);
test('a copy that passes every check compares the same or fine on every line', () => {
  expect(compare(vid(rec()), { s: 'yt' }, D, yt()).map((f) => [f.name, f.m])).toStrictEqual([['Size', 'same'], ['Picture', 'same'], ['Seen by', 'fine'], ['State', 'fine'], ['Every byte', 'same']]);
});

for (const [what, record, d, video, name, fact] of [
  ['Google Photos gave nothing', rec(), null, yt(), 'Picture', { a: 'Not checked', m: 'none' }],
  ['YouTube has not answered', rec(), D, undefined, 'Size', { b: 'Not reported yet', m: 'wait' }],
  ['the sizes differ', rec(), { ...D, size: 99 }, yt(), 'Size', { a: '99 bytes', b: '100 bytes', m: 'diff' }],
  ['the upload was interrupted', rec({ sha256: null }), D, yt(), 'Every byte', { a: 'Not checked', b: 'The upload was interrupted', m: 'none' }],
  ['Google Photos does not hold the Original', rec(), { ...D, original: false }, yt(), 'State', { a: 'Not Original quality', m: 'diff' }],
]) {
  test(`compare says so when ${what}`, () => {
    const f = by(compare(vid(record), { s: 'yt' }, d, video), name);
    expect(Object.fromEntries(Object.keys(fact).map((k) => [k, f[k]]))).toStrictEqual(fact);
  });
}

for (const [chosen, actual, m, longB, shortB, differ, place] of [
  ['private', 'private', 'fine', 'Only you (Private)', 'Only you', [], 'youtube'],
  ['private', 'unlisted', 'diff', 'Anyone with the link (Unlisted)', 'Anyone with the link', ['Seen by'], 'look'],
  ['private', 'public', 'diff', 'Anyone (Public)', 'Anyone', ['Seen by'], 'look'],
  ['unlisted', 'private', 'more', 'Only you (Private)', 'Only you', [], 'youtube'],
  ['unlisted', 'unlisted', 'asyou', 'Anyone with the link (Unlisted)', 'Anyone with the link', [], 'youtube'],
  ['unlisted', 'public', 'diff', 'Anyone (Public)', 'Anyone', ['Seen by'], 'look'],
  ['public', 'private', 'more', 'Only you (Private)', 'Only you', [], 'youtube'],
  ['public', 'unlisted', 'more', 'Anyone with the link (Unlisted)', 'Anyone with the link', [], 'youtube'],
  ['public', 'public', 'asyou', 'Anyone (Public)', 'Anyone', [], 'youtube'],
  [undefined, 'private', 'fine', 'Only you (Private)', 'Only you', [], 'youtube'],
  [undefined, 'unlisted', 'diff', 'Anyone with the link (Unlisted)', 'Anyone with the link', ['Seen by'], 'look'],
]) {
  test(`"Seen by" for chosen ${chosen}, ${actual} on YouTube is ${m}, said as "${shortB}"`, () => {
    const v = vid(rec({ privacy: chosen }));
    const video = yt({ status: { privacyStatus: actual } });
    const long = by(compare(v, { s: 'yt' }, D, video), 'Seen by');
    expect([long.m, long.b, by(factsFor(v, { s: 'yt' }, D, video), 'Seen by').b]).toStrictEqual([m, longB, shortB]);
  });
  test(`a copy chosen ${chosen}, ${actual} on YouTube, differs in ${JSON.stringify(differ)} and is placed in ${place}`, () => {
    const facts = factsFor(vid(rec({ privacy: chosen })), { s: 'yt' }, D, yt({ status: { privacyStatus: actual } }));
    expect([differs(facts).map((f) => f.name), placeOf({ s: 'yt', word: '', ax: '' }, facts, { ready: true })]).toStrictEqual([differ, place]);
  });
}

for (const [chosen, actual, where, d, m] of [
  ['private', 'private', 'in a shared album', { ...D, sharedAlbums: ['Trip'] }, 'shared'],
  ['public', 'unlisted', 'in a shared album', { ...D, sharedAlbums: ['Trip'] }, 'shared'],
  ['private', 'unlisted', 'in a shared album', { ...D, sharedAlbums: ['Trip'] }, 'diff'],
  ['unlisted', 'unlisted', 'Google Photos not asked', null, 'none'],
  ['unlisted', 'public', 'Google Photos not asked', null, 'diff'],
]) {
  test(`"Seen by" for chosen ${chosen}, ${actual} on YouTube, ${where}, is ${m}`, () => {
    expect(by(compare(vid(rec({ privacy: chosen })), { s: 'yt' }, d, yt({ status: { privacyStatus: actual } })), 'Seen by').m).toBe(m);
  });
}

for (const [odd, longB, shortB] of [[undefined, 'Not reported yet', 'Not known'], ['', 'Not reported yet', 'Not known'], ['Private', 'Private', 'Not known'], ['secret', 'secret', 'Not known']]) {
  test(`"Seen by" is different when YouTube says ${JSON.stringify(odd)}`, () => {
    const v = vid(rec({ privacy: 'unlisted' }));
    const video = yt({ status: { privacyStatus: odd } });
    const long = by(compare(v, { s: 'yt' }, D, video), 'Seen by');
    expect([long.m, long.b, by(factsFor(v, { s: 'yt' }, D, video), 'Seen by').b]).toStrictEqual(['diff', longB, shortB]);
  });
}

test('"Seen by" waits while YouTube has not answered', () => {
  expect(by(compare(vid(rec()), { s: 'yt' }, D, undefined), 'Seen by').m).toBe('wait');
});

for (const [own, iso, m] of [
  [5000, 'PT5S', 'same'],
  [6500, 'PT5S', 'same'],
  [6501, 'PT5S', 'diff'],
  [5000, 'PT7S', 'diff'],
  [0, 'PT5S', 'none'],
  [5000, undefined, 'wait'],
]) {
  test(`Length: ${own} ms in Google Photos and ${iso} on YouTube is ${m}`, () => {
    const video = yt({ more: { contentDetails: { duration: iso } } });
    expect(by(factsFor(vid(rec(), { duration: own }), { s: 'yt' }, D, video), 'Length').m).toBe(m);
  });
}

for (const [recorded, photos, d, m] of [
  ['2026-11-25T12:00:00Z', '25 Nov', D, 'same'],
  ['2026-11-24T12:00:00Z', '25 Nov', D, 'diff'],
  ['2026-11-25T12:00:00Z', 'nothing', null, 'none'],
  [undefined, '25 Nov', D, 'wait'],
]) {
  test(`Recorded: YouTube's ${recorded} against Google Photos' ${photos} is ${m}`, () => {
    const video = yt({ more: { recordingDetails: { recordingDate: recorded } } });
    expect(by(factsFor(vid(rec()), { s: 'yt' }, d, video), 'Recorded').m).toBe(m);
  });
}

for (const [s, record, size] of [
  ['lib', null, { b: 'Waiting', m: 'wait' }],
  ['up', null, { b: 'Waiting', m: 'wait' }],
  ['cut', { state: 'sending' }, { b: 'Not there', m: 'nothere' }],
  ['fail', null, { b: 'Not there', m: 'nothere' }],
  ['ask', { state: 'uncertain' }, { b: 'Not known', m: 'unknown' }],
  ['sent', rec(), { b: 'Waiting', m: 'wait' }],
]) {
  test(`with nothing from YouTube, a video in state ${s} says "${size.b}" for its size there`, () => {
    const f = by(factsFor(vid(record), { s }, D, undefined), 'Size');
    expect({ b: f.b, m: f.m }).toStrictEqual(size);
  });
}

test('only a "diff" fact counts as a difference', () => {
  expect(differs([{ name: 'a', m: 'same' }, { name: 'b', m: 'diff' }, { name: 'c', m: 'none' }, { name: 'd', m: 'more' }, { name: 'e', m: 'asyou' }, { name: 'f', m: 'wait' }, { name: 'g', m: 'diff' }]).map((f) => f.name)).toStrictEqual(['b', 'g']);
});

// ---- stopTally: how far the videos moved together got before Stop

const SIZES = new Map([['a', { size: 400, half: true }], ['b', { size: 100, up: true }], ['c', { size: 100, half: true }], ['d', { size: 400 }]]);
const of = (k) => SIZES.get(k);
for (const [what, keys, parts, tally] of [
  ['two half sent', ['a', 'b', 'c', 'd'], [{ key: 'a', bytes: 200 }, { key: 'c', bytes: 50 }], { up: 1, total: 4, pct: 35 }],
  ['one part given alone', ['a', 'b', 'c', 'd'], { key: 'a', bytes: 200 }, { up: 1, total: 4, pct: 30 }],
  ['no parts', ['a', 'b', 'c', 'd'], null, { up: 1, total: 4, pct: 10 }],
  ['a part of one that is not half sent', ['a', 'b', 'c', 'd'], [{ key: 'd', bytes: 400 }], { up: 1, total: 4, pct: 10 }],
  ['a part above its size', ['c'], [{ key: 'c', bytes: 999 }], { up: 0, total: 1, pct: 100 }],
  ['a part above its size, among others', ['c', 'd'], [{ key: 'c', bytes: 999 }], { up: 0, total: 2, pct: 20 }],
  ['a part below zero', ['c'], [{ key: 'c', bytes: -50 }], { up: 0, total: 1, pct: 0 }],
  ['a key given twice', ['b', 'd', 'b'], null, { up: 1, total: 2, pct: 20 }],
  ['an unknown key', ['x'], null, { up: 0, total: 1, pct: 0 }],
]) {
  test(`the stopped tally with ${what}`, () => {
    expect(stopTally(keys, of, parts)).toStrictEqual(tally);
  });
}
