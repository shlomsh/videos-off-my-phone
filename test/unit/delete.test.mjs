// The only code that deletes (lib/trash.js), run against the real Google Photos, YouTube and records modules.
// Each refusal is checked for what matters to the owner: the reason said, and that nothing reached the trash.
import { test, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { trashOne, trashSeveral, lookAgain, openEnds } from '../../extension/lib/trash.js';
import { trashCall, parseTrashPage, libraryId } from '../../extension/lib/photos.js';
import { StopError } from '../../extension/lib/transfer.js';
import { plainError } from '../../extension/ui/text.js';
import { deleteWorld, ytVideo, cid, SHA, CHANNEL } from '../support/delete-world.mjs';

const server = setupServer();
beforeAll(() => { server.listen({ onUnhandledRequest: 'error' }); });
afterEach(() => { server.resetHandlers(); });
afterAll(() => { server.close(); });

const A = 'AF1QipAAAA1'; const B = 'AF1QipBBBB2'; const C = 'AF1QipCCCC3';
const SIZE = 1_000_000;
const video = (key, o = {}) => ({ key, name: `${key}.MOV`, size: SIZE, ...o });
const uploaded = (key, o = {}) => ({ state: 'uploaded', id: `yt-${key}`, channel: CHANNEL, size: SIZE, sha256: SHA, privacy: 'private', fileName: `${key}.MOV`, ...o });
/** What the delete question showed and the user said yes to. */
const asked = (key, kind, o = {}) => ({ key, fileName: `${key}.MOV`, size: SIZE, duration: 5000, kind, ...o });

/** A world where `moved` keys were uploaded and YouTube has them, and `bare` keys were sent to Delete with no copy. */
async function world({ moved = [], bare = [], videos, local = {} } = {}) {
  const keys = [...moved, ...bare];
  const w = deleteWorld({
    videos: videos ?? keys.map((k) => video(k)),
    local: {
      ...Object.fromEntries(moved.map((k) => [`upload:${k}`, uploaded(k)])),
      ...Object.fromEntries(bare.map((k) => [`mark:${k}`, { decision: 'bare', at: 't' }])),
      ...local,
    },
  });
  for (const k of moved) w.tube.videos.set(`yt-${k}`, ytVideo(`yt-${k}`, SIZE));
  server.use(...w.handlers);
  await w.signIn();
  return w;
}
const trashNote = (w, k) => w.chrome.storage.local.data[`trash:${k}`];
/** Google Photos answers one of its calls differently from here on (the rest as before). */
const photosAnswers = (rpc, answer) => server.use(http.post('https://photos.google.com/_/PhotosUi/data/batchexecute', async ({ request }) => {
  if (new URL(request.url).searchParams.get('rpcids') !== rpc) return undefined;
  return answer(request);
}));
const envelope = (rpc, data) => {
  const env = JSON.stringify([['wrb.fr', rpc, JSON.stringify(data), null, null, null, 'generic']]);
  return new HttpResponse(`)]}'\n\n${env.length}\n${env}\n`, { headers: { 'content-type': 'application/json; charset=utf-8' } });
};

/** Google Photos' details of one video, as photos-site.mjs gives them, with `patch` by field index. */
const details = (key, patch = {}) => envelope('fDcn4b', [Object.assign(Array(32).fill(null), { 0: key, 2: `${key}.MOV`, 3: Date.UTC(2026, 10, 20), 4: 7_200_000, 5: SIZE, 6: 2160, 7: 3840, 11: cid(key), 19: [], 30: [1, 1, 2] }, patch)]);

// ---- what goes

test('a moved video goes to the trash: one call with its own content id, written down first, then read back', async () => {
  const w = await world({ moved: [A] });
  const states = [];
  const r = await trashOne(asked(A, 'moved'), w.calls, (s) => states.push([s, trashNote(w, A)?.state]));
  expect(r).toStrictEqual({ state: 'trashed', extra: 0, problem: null });
  expect(w.site.trashCalls).toStrictEqual([cid(A)]);
  expect(states, 'the note says sending before the call goes').toStrictEqual([['sending', 'sending']]);
  expect(trashNote(w, A)).toStrictEqual({ contentId: cid(A), fileName: `${A}.MOV`, size: SIZE, at: '2026-11-30T10:00:00.000Z', state: 'trashed', trashedAt: '2026-11-30T10:00:00.000Z' });
});

test('a moved video: YouTube is the last thing asked before the call', async () => {
  const w = await world({ moved: [A] });
  const order = [];
  server.use(http.get('https://www.googleapis.com/youtube/v3/videos', () => { order.push('youtube'); return undefined; }));
  photosAnswers('XwAOJf', () => { order.push('trash'); return undefined; });
  photosAnswers('VrseUb', () => { order.push('photos'); return undefined; });
  await trashOne(asked(A, 'moved'), w.calls);
  expect(order.slice(0, 3)).toStrictEqual(['photos', 'youtube', 'trash']);
});

test('one sent to Delete with no copy goes without asking YouTube', async () => {
  const w = await world({ bare: [A] });
  expect((await trashOne(asked(A, 'bare'), w.calls)).state).toBe('trashed');
  expect(w.site.trashCalls).toStrictEqual([cid(A)]);
  expect(w.tube.asked).toBe(0);
});

// ---- what is refused, with nothing sent

/** Runs trashOne and checks that it refused with `why` and sent nothing. */
async function refused(w, what, why) {
  await expect(trashOne(what, w.calls)).rejects.toThrow(`Nothing was deleted. ${why}`);
  expect(w.site.trashCalls, 'nothing reached the trash').toStrictEqual([]);
  expect(trashNote(w, what.key), 'nothing was written down as sent').toBe(undefined);
}

test('refused while an earlier delete is not cleared up', async () => {
  const w = await world({ moved: [A], local: { 'trash:B0': { state: 'sending', contentId: cid(B) } } });
  await refused(w, asked(A, 'moved'), 'Look in the trash first: an earlier one is not cleared up.');
});

for (const kind of [undefined, 'both', 'Moved']) {
  test(`refused when the kind is not known (${kind})`, async () => {
    const w = await world({ moved: [A] });
    await refused(w, asked(A, 'moved', { kind }), 'It is not known what kind it is.');
  });
}

test('one with no copy is refused unless it was sent to Delete', async () => {
  const w = await world({ moved: [], videos: [video(A)] });
  await refused(w, asked(A, 'bare'), 'It was not marked for this.');
});

for (const [what, change] of [['name', { fileName: 'other.MOV' }], ['size', { size: SIZE + 1 }], ['missing size', { size: 0 }]]) {
  test(`refused when the ${what} is not what the question showed`, async () => {
    const w = await world({ moved: [A] });
    await refused(w, asked(A, 'moved', change), 'Its name or size is not what you were shown.');
  });
}

test('one with no copy is refused when this app has an upload record for it', async () => {
  const w = await world({ bare: [A], local: { [`upload:${A}`]: { state: 'uncertain', size: SIZE } } });
  await refused(w, asked(A, 'bare'), 'This app moved it, or tried to, so it is not one without a copy.');
});

test('a moved one is refused when its upload never finished, before YouTube is asked', async () => {
  const w = await world({ moved: [A], local: { [`upload:${A}`]: { state: 'sending', size: SIZE } } });
  await refused(w, asked(A, 'moved'), 'This app has no finished upload for it.');
  expect(w.tube.asked).toBe(0);
});

test('refused when Google Photos gives no content id', async () => {
  const w = await world({ moved: [A] });
  photosAnswers('fDcn4b', () => details(A, { 11: null }));
  await refused(w, asked(A, 'moved'), 'Google Photos did not give enough information.');
});

test('a moved one is refused when Google Photos does not hold it in Original quality', async () => {
  const w = await world({ moved: [A] });
  photosAnswers('fDcn4b', () => details(A, { 30: [1, 1, 1] }));
  await refused(w, asked(A, 'moved'), 'Google Photos does not hold it in Original quality.');
});

test('a moved one is refused when the Google Photos file changed since it was moved', async () => {
  const w = await world({ moved: [A], local: { [`upload:${A}`]: uploaded(A, { size: SIZE - 10 }) } });
  await refused(w, asked(A, 'moved'), 'The file in Google Photos changed since it was moved.');
});

test('refused when it is in the trash already (deleted elsewhere)', async () => {
  const w = await world({ moved: [A] });
  w.site.trashed.add(A);
  photosAnswers('fDcn4b', () => details(A));
  await refused(w, asked(A, 'moved'), 'It is already in the trash.');
});

test('refused when the library list does not show it', async () => {
  const w = await world({ moved: [A] });
  photosAnswers('lcxiM', () => envelope('lcxiM', [[], null]));
  await refused(w, asked(A, 'moved'), 'The library list does not show the same video.');
});

test('refused when a third look gives another content id', async () => {
  const w = await world({ moved: [A] });
  photosAnswers('VrseUb', () => envelope('VrseUb', [[A, ['x'], 1, cid(B)]]));
  await refused(w, asked(A, 'moved'), 'Google Photos gave two different answers about it.');
});

test('a moved one is refused when YouTube does not answer', async () => {
  const w = await world({ moved: [A] });
  w.tube.down = true;
  await refused(w, asked(A, 'moved'), 'YouTube did not answer, so the copy could not be checked.');
});

for (const [why, o, said] of [
  ['YouTube no longer lists it', null, 'YouTube does not list this video. Keep the original.'],
  ['it is still processing', { processingDetails: { processingStatus: 'processing' } }, 'YouTube is still processing it.'],
  ['YouTube has less than the whole file', { fileDetails: { fileSize: String(SIZE - 1), videoStreams: [{ widthPixels: 3840, heightPixels: 2160 }] } }, 'YouTube has not confirmed the full size.'],
  ['it is on another channel', { snippet: { channelId: 'UCother' } }, 'It is not on the channel you are signed in to.'],
  ['it is Unlisted but Private was chosen', { status: { privacyStatus: 'unlisted' } }, 'It is Unlisted on YouTube, but you chose Private. Set it back to Private in YouTube Studio, then check again.'],
  ['YouTube does not say who can watch it', { status: { privacyStatus: 'secret' } }, 'YouTube did not say who can watch it.'],
  ['the picture size differs', { fileDetails: { fileSize: String(SIZE), videoStreams: [{ widthPixels: 1920, heightPixels: 1080 }] } }, 'YouTube has not confirmed the picture size.'],
  ['the length differs', { contentDetails: { duration: 'PT9S' } }, 'Length is not the same on both sides. Keep the original.'],
]) {
  test(`a moved one is refused when ${why}`, async () => {
    const w = await world({ moved: [A] });
    if (o) w.tube.videos.set(`yt-${A}`, ytVideo(`yt-${A}`, SIZE, o)); else w.tube.videos.clear();
    await refused(w, asked(A, 'moved'), said);
  });
}

test('a moved one is refused when the upload was never checked from start to end', async () => {
  const w = await world({ moved: [A], local: { [`upload:${A}`]: uploaded(A, { sha256: null }) } });
  await refused(w, asked(A, 'moved'), 'It was never checked from start to end.');
});

test('a moved one chosen Unlisted goes when YouTube has it as Private (more private than chosen)', async () => {
  const w = await world({ moved: [A], local: { [`upload:${A}`]: uploaded(A, { privacy: 'unlisted' }) } });
  expect((await trashOne(asked(A, 'moved'), w.calls)).state).toBe('trashed');
});

// ---- shared albums (v58, v60): only after a yes to a question that said so, and only `true`

const inShared = (key) => video(key, { albums: [['AF1QipAlbum1', 'Trip', true]] });
for (const kind of ['moved', 'bare']) {
  for (const sharedOk of [undefined, false, 'yes', 1]) {
    test(`${kind}: one in a shared album is refused without a yes that said so (sharedOk ${sharedOk})`, async () => {
      const w = await world({ [kind]: [A], videos: [inShared(A)] });
      await refused(w, asked(A, kind, { sharedOk }), 'It is in a shared album. Deleting it would take it out of that album for everyone.');
    });
  }
  test(`${kind}: one in a shared album goes after that yes`, async () => {
    const w = await world({ [kind]: [A], videos: [inShared(A)] });
    expect((await trashOne(asked(A, kind, { sharedOk: true }), w.calls)).state).toBe('trashed');
  });
  test(`${kind}: one in an album that is not shared goes without asking`, async () => {
    const w = await world({ [kind]: [A], videos: [video(A, { albums: [['AF1QipAlbum2', 'Mine', false]] })] });
    expect((await trashOne(asked(A, kind), w.calls)).state).toBe('trashed');
  });
}

test('the yes for a shared album does not lift any other check', async () => {
  const w = await world({ moved: [A], videos: [inShared(A)] });
  w.tube.videos.set(`yt-${A}`, ytVideo(`yt-${A}`, SIZE, { status: { privacyStatus: 'public' } }));
  await refused(w, asked(A, 'moved', { sharedOk: true }), 'It is Public on YouTube, but you chose Private. Set it back to Private in YouTube Studio, then check again.');
});

// ---- the answer proves nothing: only the read-back counts

test('an error from the trash call still counts as trashed when the read-back shows it there', async () => {
  const w = await world({ moved: [A] });
  photosAnswers('XwAOJf', () => { w.site.trashed.add(A); return new HttpResponse(null, { status: 500 }); });
  const r = await trashOne(asked(A, 'moved'), w.calls);
  expect(r).toStrictEqual({ state: 'trashed', extra: 0, problem: 'Google Photos answered HTTP 500.' });
});

test('a yes from the trash call is not believed: not in the trash after five looks is unclear, and the call is not sent again', async () => {
  const w = await world({ moved: [A] });
  let sent = 0;
  photosAnswers('XwAOJf', () => { sent++; return envelope('XwAOJf', []); });
  const r = await trashOne(asked(A, 'moved'), w.calls);
  expect(r).toStrictEqual({ state: 'unclear', extra: 0, problem: null });
  expect(sent).toBe(1);
  expect(trashNote(w, A).state, 'the note stays at sending, so the next delete waits for a look').toBe('sending');
  await refused(w, asked(B, 'moved'), 'Look in the trash first: an earlier one is not cleared up.');
});

test('gone from the library but not in the trash is unclear, never trashed', async () => {
  const w = await world({ moved: [A] });
  photosAnswers('XwAOJf', () => { w.site.videos.length = 0; return envelope('XwAOJf', []); });
  expect((await trashOne(asked(A, 'moved'), w.calls)).state).toBe('unclear');
});

test('in the trash but still in the library is unclear, never trashed', async () => {
  const w = await world({ moved: [A] });
  photosAnswers('XwAOJf', () => { w.site.trashed.add(A); return envelope('XwAOJf', []); });
  photosAnswers('lcxiM', () => envelope('lcxiM', [[[A, ['x'], Date.UTC(2026, 10, 20), cid(A), 7_200_000, 0, 0, [[1]], null, null, null, null, null, { 76647426: [5000] }]], null]));
  expect((await trashOne(asked(A, 'moved'), w.calls)).state).toBe('unclear');
});

test('trashed when the trash shows it only on the third look after the call', async () => {
  const w = await world({ moved: [A] });
  photosAnswers('XwAOJf', () => envelope('XwAOJf', [])); // accepted, but Google Photos is slow to move it
  let reads = 0; // the first read is the one before the call
  photosAnswers('zy0IHe', () => { reads += 1; if (reads === 4) w.site.trashed.add(A); return undefined; });
  expect((await trashOne(asked(A, 'moved'), w.calls)).state).toBe('trashed');
  expect(reads).toBe(4);
});

test('says so when something else reached the trash with it', async () => {
  const w = await world({ moved: [A], videos: [video(A), video(B)] });
  const r = await trashOne(asked(A, 'moved'), w.calls, () => { w.site.trashed.add(B); });
  expect(r).toStrictEqual({ state: 'trashed', extra: 1, problem: null });
  expect(trashNote(w, A).extra).toBe(1);
});

// ---- several at once: one by one, each with every check

test('several: each goes in order, one call each', async () => {
  const w = await world({ moved: [A, B, C] });
  const r = await trashSeveral([A, B, C].map((k) => asked(k, 'moved')), w.calls);
  expect(r).toStrictEqual({ went: [A, B, C].map((k) => asked(k, 'moved')), at: null, why: null, outcome: null });
  expect(w.site.trashCalls).toStrictEqual([cid(A), cid(B), cid(C)]);
});

test('several: a refusal at the second stops there; the third is never sent', async () => {
  const w = await world({ moved: [A, B, C] });
  w.tube.videos.delete(`yt-${B}`);
  const r = await trashSeveral([A, B, C].map((k) => asked(k, 'moved')), w.calls);
  expect([r.went.map((x) => x.key), r.at, r.why, r.outcome.error.message]).toStrictEqual([[A], 1, 'refused', 'Nothing was deleted. YouTube does not list this video. Keep the original.']);
  expect(w.site.trashCalls).toStrictEqual([cid(A)]);
});

test('several: one in a shared album needs its own yes; the others\' yes is not enough', async () => {
  const w = await world({ moved: [A, B], videos: [video(A), inShared(B)] });
  const r = await trashSeveral([asked(A, 'moved', { sharedOk: true }), asked(B, 'moved')], w.calls);
  expect([r.at, r.why]).toStrictEqual([1, 'refused']);
  expect(w.site.trashCalls).toStrictEqual([cid(A)]);
});

test('several: an unclear one stops them', async () => {
  const w = await world({ moved: [A, B] });
  photosAnswers('XwAOJf', () => envelope('XwAOJf', []));
  const r = await trashSeveral([A, B].map((k) => asked(k, 'moved')), w.calls);
  expect([r.went, r.at, r.why]).toStrictEqual([[], 0, 'unclear']);
});

test('several: something else in the trash with one stops them', async () => {
  const w = await world({ moved: [A, B], videos: [video(A), video(B), video(C)] });
  photosAnswers('XwAOJf', () => { w.site.trashed.add(A); w.site.trashed.add(C); return envelope('XwAOJf', []); });
  const r = await trashSeveral([A, B].map((k) => asked(k, 'moved')), w.calls);
  expect([r.went.map((x) => x.key), r.at, r.why]).toStrictEqual([[A], 0, 'extra']);
});

test('several: Stop lets the one under way finish, then sends nothing more', async () => {
  const w = await world({ moved: [A, B, C] });
  let stop = false;
  const r = await trashSeveral([A, B, C].map((k) => asked(k, 'moved')), w.calls, { stopAsked: () => stop, onEach: () => { stop = true; } });
  expect([r.went.map((x) => x.key), r.at, r.why]).toStrictEqual([[A], 1, 'asked']);
  expect(w.site.trashCalls).toStrictEqual([cid(A)]);
});

// ---- looking again after an unclear one: reads only

for (const [where, setUp, said] of [
  ['in the trash, out of the library', (w) => { w.site.trashed.add(A); }, 'trashed'],
  ['still in the library', () => {}, 'kept'],
  ['in neither, and unknown to Google Photos', (w) => { w.site.videos.length = 0; }, 'gone'],
]) {
  test(`looking again says ${said} when it is ${where}, and sends nothing`, async () => {
    const w = await world({ moved: [A] });
    setUp(w);
    expect(await lookAgain({ key: A, contentId: cid(A) }, w.calls)).toBe(said);
    expect(w.site.trashCalls).toStrictEqual([]);
  });
}

test('looking again says unclear when Google Photos shows it in the trash and in the library', async () => {
  const w = await world({ moved: [A] });
  photosAnswers('zy0IHe', () => envelope('zy0IHe', [[[A, ['x'], 1, cid(A)]], null]));
  expect(await lookAgain({ key: A, contentId: cid(A) }, w.calls)).toBe('unclear');
});

// ---- the rules underneath, on their own

test('the trash call takes exactly one real content id, and can only mean trash', () => {
  expect(trashCall(cid(A))).toStrictEqual(['XwAOJf', [null, 1, [cid(A)], 3]]);
});

for (const bad of [null, undefined, '', 'AF1Qip', [cid(A)], 'x'.repeat(60)]) {
  test(`the trash call refuses ${JSON.stringify(bad)?.slice(0, 20)}`, () => {
    expect(() => trashCall(bad)).toThrow(StopError);
  });
}

for (const bad of [null, {}, ['x'], [[[A, ['u'], 1, null]]], [[['bad', [], 1, cid(A)]]]]) {
  test(`reading the trash stops when its format changes: ${JSON.stringify(bad)}`, () => {
    expect(() => parseTrashPage(bad)).toThrow(StopError);
  });
}

test('an empty trash reads as empty', () => {
  expect(parseTrashPage([])).toStrictEqual({ items: [], next: null });
});

const DAY = 86_400_000;
const pagesOf = (list, seen) => (async function* () { for (const p of list) { seen.push(p); yield p; } }());
test('the library id is found on a later page', async () => {
  const seen = [];
  expect(await libraryId(1, A, 100 * DAY, null, pagesOf([{ videos: [], oldest: 101 * DAY }, { videos: [{ key: A, contentId: 'c' }], oldest: 99 * DAY }], seen))).toBe('c');
});

test('the library search stops three days past the day it was taken', async () => {
  const seen = [];
  expect(await libraryId(1, A, 100 * DAY, null, pagesOf([{ videos: [], oldest: 96 * DAY }, { videos: [{ key: A, contentId: 'c' }], oldest: 1 }], seen))).toBe(null);
  expect(seen.length).toBe(1);
});

for (const [entry, locked] of [
  [{ state: 'sending' }, true], [{ state: 'something new' }, true], [{}, true], [{ state: 'trashed', extra: 2 }, true],
  [{ state: 'trashed' }, false], [{ state: 'kept' }, false], [{ state: 'gone' }, false], [{ state: 'trashed', extra: 2, seen: true }, false], [{ state: 'sending', seen: true }, false],
]) {
  test(`an earlier delete ${JSON.stringify(entry)} ${locked ? 'locks' : 'does not lock'} the next one`, () => {
    expect(openEnds(new Map([['K', entry]])).size).toBe(locked ? 1 : 0);
  });
}

test('a refusal reads as "Nothing was deleted." with its reason', () => {
  expect(plainError('Nothing was deleted. It is already in the trash.')).toStrictEqual({ kind: 'stop', title: 'Nothing was deleted.', text: 'It is already in the trash.', action: 'photos' });
});
