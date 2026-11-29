import { test, expect } from 'vitest';
import { rowState, placeOf, shownPlace, gridPicks, stepTwoWords, gate, compare, canCopy, factsFor, differs } from '../../extension/ui/rows.js';
import { VIS, visName } from '../../extension/lib/gate.js';
import { plainReason, plainError, isoLength, amountLine, timeLeft, sentLine } from '../../extension/ui/text.js';

const good = () => ({ id: 'y', snippet: { channelId: 'UC' }, status: { uploadStatus: 'processed', privacyStatus: 'private' }, processingDetails: { processingStatus: 'succeeded' }, fileDetails: { fileSize: '100', videoStreams: [{ widthPixels: 3840, heightPixels: 2160 }] } });
const rec = (o = {}) => ({ state: 'uploaded', id: 'y', channel: 'UC', size: 100, sha256: 'a'.repeat(64), ...o });
const ctx = (o = {}) => ({ failed: new Map(), held: new Map(), ready: new Set(), channelId: 'UC', asked: new Set(['y']), statuses: new Map([['y', good()]]), ...o });
const v = (record, o = {}) => ({ key: 'K', size: 100, original: true, record, ...o });
const s = (record, o, vo) => rowState(v(record, vo), ctx(o)).s;

test('every state of one video', () => {
  expect(s(null)).toBe('lib');
  expect(s(null, {}, { original: false })).toBe('no');
  expect(s(null, {}, { size: undefined })).toBe('no');
  expect(s(null, { failed: new Map([['K', 'x']]) })).toBe('fail');
  expect(s(null, { run: new Map([['K', { text: 'waiting' }]]) })).toBe('wait');
  expect(s(null, { run: new Map([['K', { text: 'Uploading', part: 0.5 }]]) })).toBe('up');
  expect(s(null, { paused: true, run: new Map([['K', { text: 'Preparing' }]]) })).toBe('pause');
  expect(s({ state: 'sending' })).toBe('cut');
  expect(s({ state: 'uncertain' })).toBe('ask');
  expect(s(rec())).toBe('yt');
  expect(s(rec({ sha256: null }))).toBe('held');
  expect(s(rec(), { held: new Map([['K', ['in a shared album (Trip)']]]) })).toBe('held');
  expect(s(rec(), { asked: new Set() })).toBe('sent');
  expect(s(rec({ channel: 'UX' }))).toBe('sent');
  expect(s(rec(), { channelId: null })).toBe('sent');
  expect(s(rec(), { statuses: new Map() })).toBe('stop');
  const pub = good(); pub.status.privacyStatus = 'unlisted';
  expect(s(rec(), { statuses: new Map([['y', pub]]) })).toBe('stop');
  const slow = good(); slow.processingDetails.processingStatus = 'processing';
  expect(s(rec(), { statuses: new Map([['y', slow]]) })).toBe('proc');
});

test('an album of an earlier version changes nothing', () => {
  for (const o of [{}, { statuses: new Map() }, { asked: new Set() }, { held: new Map([['K', ['in a shared album (Trip)']]]) }]) {
    expect(rowState(v(rec({ album: { key: 'A', contentId: 'c', at: 't' } })), ctx(o))).toStrictEqual(rowState(v(rec()), ctx(o)));
  }
});

test('a video is in exactly one place, and only what passed every check is "on YouTube"', () => {
  const ok = [{ m: 'same' }, { m: 'fine' }];
  const at = (st, facts = ok, o = { ready: true }) => placeOf({ word: '', ax: '', s: st }, facts, o);
  for (const st of ['lib', 'no']) expect(at(st)).toBe('choose');
  for (const st of ['wait', 'up', 'pause']) expect(at(st)).toBe('moving');
  for (const st of ['cut', 'fail']) expect(at(st)).toBe('lost');
  expect(at('cut', ok, { queued: true })).toBe('moving'); // stopped by the user
  expect(at('fail', ok, { queued: true })).toBe('lost');
  for (const st of ['ask', 'stop']) expect(at(st)).toBe('look');
  for (const st of ['sent', 'proc']) expect(at(st)).toBe('working');
  expect(placeOf({ s: 'sent', word: 'On another channel', ax: '' }, ok, { ready: true })).toBe('stays');
  expect(at('held')).toBe('stays');
  expect(at('yt')).toBe('youtube');
  expect(at('yt', [...ok, { m: 'none' }])).toBe('youtube'); // not checked does not hold it
  expect(at('yt', ok, { ready: false })).toBe('working');
  expect(at('yt', ok, { ready: true, gone: true })).toBe('working');
  for (const st of ['yt', 'held']) expect(at(st, [...ok, { m: 'diff' }])).toBe('look'); // even when the rules passed
  for (const st of ['lib', 'no', 'wait', 'up', 'pause', 'cut', 'fail', 'ask', 'stop', 'sent', 'proc', 'held', 'anything']) expect(at(st), st).not.toBe('youtube');
});

test('the gate gives no answer while something is unknown', () => {
  const d = { size: 100, width: 2160, height: 3840, original: true, sharedAlbums: [] };
  const g = (o) => gate({ record: rec(), details: d, video: good(), channelId: 'UC', ...o });
  expect(g({})).toBe('ready');
  expect(g({ record: rec({ album: { key: 'A' } }) })).toBe('ready');
  expect(g({ details: null })).toBe(null);
  const slow = good(); slow.processingDetails.processingStatus = 'processing';
  expect(g({ video: slow })).toBe(null);
  expect(g({ record: rec({ sha256: null }) })).toStrictEqual(['the upload was interrupted, so its bytes were not fully checked']);
  // v58: a shared album is no reason to stay; it goes to Delete, where the question warns (the gates still need that yes).
  expect(g({ details: { ...d, sharedAlbums: ['Trip'] } })).toBe('ready');
  expect(g({ details: { ...d, sharedAlbums: ['Trip'] }, record: rec({ sha256: null }) })).toStrictEqual(['the upload was interrupted, so its bytes were not fully checked']);
  expect(g({ details: { ...d, sharedAlbums: undefined } })).toStrictEqual(['shared albums unknown']);
  expect(Array.isArray(g({ video: undefined }))).toBeTruthy();
  expect(Array.isArray(g({ channelId: null }))).toBeTruthy();
});

test('only videos that are not on YouTube can be copied', () => {
  for (const st of ['lib', 'cut', 'fail']) expect(canCopy(st)).toBeTruthy();
  for (const st of ['sent', 'proc', 'yt', 'held', 'stop', 'ask', 'no', 'up', 'wait', 'pause']) expect(!canCopy(st)).toBeTruthy();
});

test('the comparison never claims what was not checked', () => {
  const st = { s: 'yt' };
  const m = (d, y) => Object.fromEntries(compare(v(rec()), st, d, y).map((x) => [x.name, x.m]));
  const d = { size: 100, width: 2160, height: 3840, original: true, sharedAlbums: [] };
  expect(m(d, good())).toStrictEqual({ Size: 'same', Picture: 'same', 'Seen by': 'fine', State: 'fine', 'Every byte': 'same' });
  expect(m(null, good()).Picture).toBe('none');
  expect(m(d, undefined).Size).toBe('wait');
  expect(m({ ...d, size: 99 }, good()).Size).toBe('diff');
  expect(compare(v(rec({ sha256: null })), st, d, good()).at(-1).m).toBe('none');
});

test('plain words', () => {
  // No album names (v58).
  expect(plainReason('in a shared album (Trip)')).toBe('It is in a shared album. Deleting it would take it out of that album for everyone.');
  expect(plainReason('privacy is unlisted, not private')).toBe('It is Unlisted on YouTube, but you chose Private. Set it back to Private in YouTube Studio, then check again.');
  expect(plainReason('privacy is public, not unlisted')).toBe('It is Public on YouTube, but you chose Unlisted. Set it back to Unlisted in YouTube Studio, then check again.');
  for (const chosen of VIS) expect(plainReason(`privacy is unknown, not ${chosen}`)).toBe('YouTube did not say who can watch it.');
  expect(plainReason('something new')).toBe('something new.');
  expect(plainError('YouTube: The user has exceeded the number of videos they may upload.').title).toMatch(/all YouTube takes/);
  // Review 0.16.0, item 7: a tab that is there but does not answer is not "no tab".
  expect(plainError('Lost the Google Photos tab. Keep one open at photos.google.com.').title).toBe('Google Photos did not answer properly.');
  expect(plainError('Google Photos did not answer properly. Try again in a moment.').title).toBe('Google Photos did not answer properly.'); // a tab that does not answer in 20 s (photos.js RPC_MS)
  expect(plainError('Open photos.google.com in another tab first, then try again.').title).toMatch(/No Google Photos tab/);
  expect(plainError('Another Videos Off My Phone page is busy. Wait for it or close it.').title).toMatch(/another tab/);
  expect(isoLength('PT1M3S')).toBe(63000);
  expect(isoLength('bad')).toBe(null);
  expect(amountLine({ bytes: 60e6, total: 120e6, sent: 60e6, seconds: 20 })).toBe('60 MB of 120 MB, 3.0 MB a second, about 20 seconds left');
});

test('progress words', () => {
  expect(timeLeft({ bytes: 60e6, total: 120e6, sent: 60e6, seconds: 20 })).toBe('About 20 seconds left.');
  expect(timeLeft({ bytes: 0, total: 120e6, sent: 0, seconds: 0 })).toBe('');
  expect(sentLine({ bytes: 60e6, total: 120e6, sent: 60e6, seconds: 5 })).toBe('60 MB of 120 MB, 12 MB a second');
});

// ---- who may watch it
const yv = (privacyStatus) => { const y = good(); y.status.privacyStatus = privacyStatus; return y; };
const D = { size: 100, width: 2160, height: 3840, original: true, sharedAlbums: [], timestamp: Date.parse('2026-11-25T12:00:00Z'), tzOffset: 0 };

test('a row stops only when YouTube is less private than chosen, or does not say', () => {
  const row = (chosen, actual) => rowState(v(rec({ privacy: chosen })), ctx({ statuses: new Map([['y', yv(actual)]]) }));
  // Less private than chosen: stop.
  for (const [chosen, actual, chosenName, actualName] of [['private', 'unlisted', 'Private', 'Unlisted'], ['private', 'public', 'Private', 'Public'], ['unlisted', 'public', 'Unlisted', 'Public']]) {
    const st = row(chosen, actual);
    expect({ s: st.s, word: st.word, meta: st.meta, at: st.at, ax: st.ax }, `${chosen} ${actual}`).toStrictEqual({
      s: 'stop', word: 'Not as you chose', meta: `It is ${actualName} on YouTube. You chose ${chosenName}.`,
      at: 'Do not delete', ax: `Set it back to ${chosenName} in YouTube Studio, then check again.`,
    });
  }
  // As private as chosen, or more: on YouTube.
  for (const [chosen, actual, actualName] of [['private', 'private', 'Private'], ['unlisted', 'private', 'Private'], ['unlisted', 'unlisted', 'Unlisted'], ['public', 'private', 'Private'], ['public', 'unlisted', 'Unlisted'], ['public', 'public', 'Public']]) {
    const st = row(chosen, actual);
    expect([st.s, st.meta], `${chosen} ${actual}`).toStrictEqual(['yt', `The whole file, under 1 MB. ${actualName}. 4K (3840 × 2160).`]);
  }
  for (const chosen of VIS) {
    for (const odd of [undefined, '', 'Private', 'secret']) {
      const st = row(chosen, odd);
      expect([st.s, st.word, st.ax], String(odd)).toStrictEqual(['stop', 'Something is wrong', 'Keep the original.']);
      expect(st.meta).toBe('YouTube did not say who can watch it.');
    }
  }
  // Records from before the choice: Private.
  expect(s(rec(), { statuses: new Map([['y', yv('unlisted')]]) })).toBe('stop');
  expect(rowState(v(rec()), ctx({ statuses: new Map([['y', yv('unlisted')]]) })).word).toBe('Not as you chose');
  // Other rows name what YouTube says, not "Private".
  const slow = yv('private'); slow.processingDetails.processingStatus = 'processing';
  expect(rowState(v(rec({ privacy: 'public' })), ctx({ statuses: new Map([['y', slow]]) })).meta).toBe('The whole file, under 1 MB. Private.');
  const slowU = yv('unlisted'); slowU.processingDetails.processingStatus = 'processing';
  expect(rowState(v(rec({ privacy: 'unlisted' })), ctx({ statuses: new Map([['y', slowU]]) })).meta).toBe('The whole file, under 1 MB. Unlisted.');
  expect(rowState(v(rec({ privacy: 'public', sha256: null })), ctx({ statuses: new Map([['y', yv('public')]]) })).meta).toBe('Public. The upload was interrupted.');
});

test('"Seen by" says who can watch it; only less private, or not saying, is different', () => {
  const seen = (chosen, actual, d = D, st = { s: 'yt' }) => compare(v(rec({ privacy: chosen })), st, d, actual === null ? undefined : yv(actual)).find((f) => f.name === 'Seen by');
  const fact = (chosen, actual, d = D, st = { s: 'yt' }) => factsFor(v(rec({ privacy: chosen })), st, d, actual === null ? undefined : yv(actual)).find((f) => f.name === 'Seen by');
  const who = { private: 'Only you (Private)', unlisted: 'Anyone with the link (Unlisted)', public: 'Anyone (Public)' };
  const short = { private: 'Only you', unlisted: 'Anyone with the link', public: 'Anyone' };
  for (const chosen of VIS) {
    for (const actual of VIS) {
      const way = actual === chosen ? 'same' : VIS.indexOf(actual) < VIS.indexOf(chosen) ? 'more' : 'less';
      const m = way === 'less' ? 'diff' : way === 'more' ? 'more' : chosen === 'private' ? 'fine' : 'asyou';
      const f = seen(chosen, actual);
      expect([f.b, f.m], `${chosen} ${actual}`).toStrictEqual([who[actual], m]);
      const g = fact(chosen, actual);
      expect([g.b, g.m], `${chosen} ${actual}`).toStrictEqual([short[actual], m]);
      // A shared album still says so, unless YouTube is less private than chosen.
      expect(seen(chosen, actual, { ...D, sharedAlbums: ['Trip'] }).m).toBe(way === 'less' ? 'diff' : 'shared');
      expect(seen(chosen, actual, null).m).toBe(way === 'less' ? 'diff' : 'none');
      // Placing it: only 'diff' holds it back from step 3.
      const facts = factsFor(v(rec({ privacy: chosen })), { s: 'yt' }, D, yv(actual));
      expect(differs(facts).map((x) => x.name), `${chosen} ${actual}`).toStrictEqual(way === 'less' ? ['Seen by'] : []);
      expect(placeOf({ s: 'yt', word: '', ax: '' }, facts, { ready: true }), `${chosen} ${actual}`).toBe(way === 'less' ? 'look' : 'youtube');
    }
    for (const odd of [undefined, '', 'Private']) {
      const f = seen(chosen, odd);
      expect(f.m, String(odd)).toBe('diff');
      expect(fact(chosen, odd).b).toBe('Not known');
    }
    expect(seen(chosen, 'secret').b).toBe('secret');
    expect(seen(chosen, null).m).toBe('wait');
  }
  // 'more' and 'asyou' are not differences anywhere.
  for (const m of ['more', 'asyou']) {
    expect(differs([{ m }])).toStrictEqual([]);
    expect(placeOf({ s: 'yt', word: '', ax: '' }, [{ m: 'same' }, { m }], { ready: true })).toBe('youtube');
  }
  // Before the choice existed: Private.
  expect([seen(undefined, 'private').m, seen(undefined, 'unlisted').m]).toStrictEqual(['fine', 'diff']);
});

test('the gate in rows lets an Unlisted or Public copy through as chosen', () => {
  for (const chosen of VIS) {
    for (const actual of VIS) {
      const less = VIS.indexOf(actual) > VIS.indexOf(chosen);
      expect(gate({ record: rec({ privacy: chosen }), details: D, video: yv(actual), channelId: 'UC' })).toStrictEqual(less ? [`privacy is ${actual}, not ${chosen}`] : 'ready');
    }
  }
});

test('after Stop, a video still ticked and queued waits in Move to YouTube, never in Choose', () => {
  const o = { queued: true, ticked: true, running: false, marked: false };
  expect(shownPlace('choose', o)).toBe('moving');
  // Not queued, not ticked, in the queue that runs now, or sent to Delete: as placeOf says.
  expect(shownPlace('choose', { ...o, queued: false })).toBe('choose');
  expect(shownPlace('choose', { ...o, ticked: false })).toBe('choose');
  expect(shownPlace('choose', { ...o, running: true })).toBe('choose');
  expect(shownPlace('choose', { ...o, marked: true })).toBe('choose');
  // Only Choose changes.
  for (const p of ['moving', 'lost', 'working', 'look', 'stays', 'youtube']) expect(shownPlace(p, o)).toBe(p);
});

test('Send and Move in Choose count the same ticks', () => {
  const row = (key, p, s, record = null) => ({ v: { key, record }, st: { s }, p });
  const rows = [
    row('a', 'choose', 'lib'), row('b', 'choose', 'lib'), row('c', 'choose', 'no'), // c cannot be moved
    row('w', 'moving', 'lib'), // waits to continue after Stop: a faded tile
    row('cut', 'moving', 'cut', { state: 'sending' }), // half-sent, queued: a faded tile
    row('lost', 'lost', 'cut', { state: 'sending' }),
    row('d', 'choose', 'lib'), // sent to Delete
  ];
  const sel = new Set(['a', 'b', 'c', 'w', 'cut', 'lost', 'd']);
  const { move, send } = gridPicks(rows, sel, (x) => x.v.key === 'd');
  expect(move.map((x) => x.v.key)).toStrictEqual(['a', 'b']);
  expect(send.map((x) => x.v.key)).toStrictEqual(['a', 'b']);
  expect(gridPicks(rows, new Set(['w', 'cut']))).toStrictEqual({ move: [], send: [] });
});

test('a faded tile in Choose says where the video is in step 2 (v52)', () => {
  for (const p of ['moving', 'working']) expect(stepTwoWords(p, { s: 'proc', word: '' })).toBe('Going to YouTube');
  expect(stepTwoWords('look', { s: 'stop', word: 'Missing on YouTube' })).toBe('Needs a look');
  expect(stepTwoWords('lost', { s: 'cut', word: '' })).toBe('Needs a look');
  expect(stepTwoWords('stays', { s: 'yt', word: 'Not fully checked' })).toBe('Stays in Google Photos');
  // Moved before, or on another channel: not shown in Choose, as before.
  expect(stepTwoWords('stays', { s: 'again', word: 'Moved before' })).toBe('');
  expect(stepTwoWords('stays', { s: 'sent', word: 'On another channel' })).toBe('');
  expect(stepTwoWords('choose', { s: 'lib' })).toBe('');
  expect(stepTwoWords('youtube', { s: 'yt' })).toBe('');
});
