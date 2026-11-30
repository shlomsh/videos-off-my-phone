// What was sent, marked and trashed, kept in this browser only (lib/records.js), on the chrome.storage stand-in.
// The 30-day rule (YouTube API policy III.E.4): YouTube details not read again for 30 days are forgotten.
import { test, expect } from 'vitest';
import { installChrome } from '../support/chrome.mjs';
import {
  allMarks, allTrash, allRecords, dropKeeps, setMark, setTrash, staleYouTube, staleChannel, forgetStale,
} from '../../extension/lib/records.js';

/** A fresh browser profile holding `local`; gives what chrome.storage.local holds, live. */
const profile = (local = {}) => installChrome({ local: structuredClone(local) }).storage.local.data;

// ---- marks, records and trash notes

for (const [why, key, value, expected] of [
  ['an old "keep" answer goes', 'mark:A', { decision: 'keep', at: 't' }, {}],
  ['a mark to Delete stays', 'mark:B', { decision: 'bare', at: 't' }, { 'mark:B': { decision: 'bare', at: 't' } }],
  ['a mark with another answer stays', 'mark:C', { decision: 'other' }, { 'mark:C': { decision: 'other' } }],
  ['an upload record that says keep stays', 'upload:A', { state: 'uploaded', id: 'y', decision: 'keep' }, { 'upload:A': { state: 'uploaded', id: 'y', decision: 'keep' } }],
  ['a trash note stays', 'trash:T', { state: 'sending' }, { 'trash:T': { state: 'sending' } }],
  ['a setting stays', 'oldSetting', 'x', { oldSetting: 'x' }],
]) {
  test(`dropping the old "keep" answers: ${why}`, async () => {
    const stored = profile({ [key]: value });
    await dropKeeps();
    expect(stored).toStrictEqual(expected);
  });
}

for (const [why, local, expected] of [
  ['two "keep" answers among others', { 'mark:A': { decision: 'keep' }, 'mark:B': { decision: 'keep' }, 'mark:C': { decision: 'bare' } }, 2],
  ['none', { 'mark:C': { decision: 'bare' } }, 0],
]) {
  test(`dropping the old "keep" answers says how many went: ${why}`, async () => {
    profile(local);
    expect(await dropKeeps()).toBe(expected);
  });
}

test('the marks read are the ones sent to Delete only', async () => {
  profile({ 'mark:A': { decision: 'keep' }, 'mark:B': { decision: 'bare', at: 't' }, 'upload:C': { state: 'uploaded' } });
  expect([...(await allMarks())]).toStrictEqual([['B', { decision: 'bare', at: 't' }]]);
});

test('a mark set to nothing is removed', async () => {
  const stored = profile({ 'mark:B': { decision: 'bare' }, 'mark:C': { decision: 'bare' } });
  await setMark('B', null);
  expect(stored).toStrictEqual({ 'mark:C': { decision: 'bare' } });
});

test('the upload records read are the upload: entries only; one from 0.1, with no state, reads as uploaded', async () => {
  profile({ 'upload:A': { id: 'y' }, 'upload:B': { state: 'sending' }, 'mark:A': { decision: 'bare' }, channel: { id: 'UC' } });
  expect([...(await allRecords())]).toStrictEqual([['A', { state: 'uploaded', id: 'y' }], ['B', { state: 'sending' }]]);
});

test('the trash notes read are the trash: entries only', async () => {
  profile({ 'trash:T': { state: 'sending' }, 'upload:T': { state: 'uploaded' } });
  expect([...(await allTrash())]).toStrictEqual([['T', { state: 'sending' }]]);
});

test('a trash note set again replaces the one before', async () => {
  const stored = profile({ 'trash:T': { state: 'sending', contentId: 'c' } });
  await setTrash('T', { state: 'kept', seen: true });
  expect(stored).toStrictEqual({ 'trash:T': { state: 'kept', seen: true } });
});

// ---- the 30-day rule

const NOW = Date.parse('2026-12-31T00:00:00Z');
const DAYS30 = '2026-12-01T00:00:00.000Z'; // exactly 30 days before NOW
const OVER30 = '2026-11-30T23:59:59.000Z'; // one second more
const RECENT = '2026-12-30T00:00:00.000Z';
const LONG_AGO = '2026-09-01T00:00:00.000Z';
const sent = (o) => ({ state: 'uploaded', id: 'y1', channel: 'UC', privacy: 'unlisted', size: 5, sha256: 's', fileName: 'a.MOV', ...o });
/** What is kept of `sent` once its YouTube side is forgotten: the Google Photos side only. */
const photosSide = (o) => ({ state: 'uploaded', size: 5, sha256: 's', fileName: 'a.MOV', ...o, forgotten: true });

for (const [why, record, expected] of [
  ['sent over 30 days ago: the YouTube side and the choice go, the Google Photos side stays', sent({ at: OVER30 }), [['k', photosSide({ at: OVER30 })]]],
  ['sent exactly 30 days ago: kept', sent({ at: DAYS30 }), []],
  ['sent just now: kept', sent({ at: RECENT }), []],
  ['found on the channel within 30 days, however old the upload: kept', sent({ at: LONG_AGO, foundAt: RECENT }), []],
  ['found on the channel over 30 days ago: forgotten', sent({ at: LONG_AGO, foundAt: OVER30 }), [['k', photosSide({ at: LONG_AGO })]]],
  ['deleted here: still counted as deleted, never found again', sent({ at: OVER30, deletedAt: DAYS30 }), [['k', photosSide({ at: OVER30, deletedAt: DAYS30 })]]],
  ['still being sent: becomes uncertain, so it is never sent again by itself', { state: 'sending', sessionUri: 'https://up', channel: 'UC', size: 5, at: OVER30 }, [['k', { state: 'uncertain', size: 5, at: OVER30, forgotten: true }]]],
  ['only an upload address kept: forgotten', { state: 'uncertain', sessionUri: 'https://up', at: OVER30 }, [['k', { state: 'uncertain', at: OVER30, forgotten: true }]]],
  ['no date: counts as old', { state: 'uploaded', id: 'y5', channel: 'UC', size: 5 }, [['k', { state: 'uploaded', size: 5, forgotten: true }]]],
  ['forgotten already: left alone', { state: 'uploaded', size: 5, forgotten: true, at: LONG_AGO }, []],
  ['no YouTube details: left alone', { state: 'uploaded', size: 5, at: LONG_AGO }, []],
]) {
  test(`30 days, an upload record: ${why}`, () => {
    expect([...staleYouTube(new Map([['k', record]]), NOW)]).toStrictEqual(expected);
  });
}

// The channel kept for signing in again is YouTube's too.
for (const [why, store, expected] of [
  ['given over 30 days ago: it goes, so the next visit asks to sign in', { channel: { id: 'UC' }, channelAt: OVER30 }, { set: {}, remove: ['channel', 'channelAt'] }],
  ['given exactly 30 days ago: kept', { channel: { id: 'UC' }, channelAt: DAYS30 }, { set: {}, remove: [] }],
  ['given just now: kept', { channel: { id: 'UC' }, channelAt: RECENT }, { set: {}, remove: [] }],
  ['kept by a version before this rule: its clock starts now', { channel: { id: 'UC' } }, { set: { channelAt: '2026-12-31T00:00:00.000Z' }, remove: [] }],
  ['a date that is not one: its clock starts now', { channel: { id: 'UC' }, channelAt: 'soon' }, { set: { channelAt: '2026-12-31T00:00:00.000Z' }, remove: [] }],
  ['none kept: nothing to do', {}, { set: {}, remove: [] }],
  ['none kept, but its date left behind: the date goes', { channelAt: RECENT }, { set: {}, remove: ['channelAt'] }],
]) {
  test(`30 days, the channel: ${why}`, () => {
    expect(staleChannel(store, NOW)).toStrictEqual(expected);
  });
}

// On the store: only what is stale changes, and it says what it did.
for (const [why, local, expected] of [
  ['a stale upload record is forgotten', { 'upload:k': sent({ at: OVER30 }) }, { said: { records: 1, channel: false }, stored: { 'upload:k': photosSide({ at: OVER30 }) } }],
  ['a stale record from 0.1, with no state, is forgotten as uploaded', { 'upload:k': { id: 'y', size: 5, at: OVER30 } }, { said: { records: 1, channel: false }, stored: { 'upload:k': { state: 'uploaded', size: 5, at: OVER30, forgotten: true } } }],
  ['a fresh upload record stays as it was', { 'upload:k': sent({ at: RECENT }) }, { said: { records: 0, channel: false }, stored: { 'upload:k': sent({ at: RECENT }) } }],
  ['a mark stays as it was', { 'mark:M': { decision: 'bare', at: LONG_AGO } }, { said: { records: 0, channel: false }, stored: { 'mark:M': { decision: 'bare', at: LONG_AGO } } }],
  ['a trash note stays as it was', { 'trash:T': { state: 'trashed', size: 9, at: LONG_AGO } }, { said: { records: 0, channel: false }, stored: { 'trash:T': { state: 'trashed', size: 9, at: LONG_AGO } } }],
  ['a stale channel is removed', { channel: { id: 'UC' }, channelAt: OVER30 }, { said: { records: 0, channel: true }, stored: {} }],
  ['a date left behind with no channel goes, and no channel is said removed', { channelAt: RECENT }, { said: { records: 0, channel: false }, stored: {} }],
  ['a channel from before this rule gets its clock started', { channel: { id: 'UC' } }, { said: { records: 0, channel: false }, stored: { channel: { id: 'UC' }, channelAt: '2026-12-31T00:00:00.000Z' } }],
]) {
  test(`30 days, in storage: ${why}`, async () => {
    const stored = profile(local);
    expect({ said: await forgetStale(NOW), stored }).toStrictEqual(expected);
  });
}

test('30 days, in storage: run again, there is nothing more to forget', async () => {
  profile({ 'upload:k': sent({ at: OVER30 }), channel: { id: 'UC' }, channelAt: OVER30 });
  await forgetStale(NOW);
  expect(await forgetStale(NOW)).toStrictEqual({ records: 0, channel: false });
});

test('30 days, in storage: skipped while a page uploads or deletes, and nothing changes', async () => {
  const local = { 'upload:k': sent({ at: OVER30 }), channel: { id: 'UC' }, channelAt: OVER30 };
  const stored = profile(local);
  const busy = Promise.withResolvers(); const held = Promise.withResolvers();
  const page = navigator.locks.request('video-offload', async () => { held.resolve(); await busy.promise; });
  await held.promise;
  const said = await forgetStale(NOW);
  busy.resolve();
  await page;
  expect({ said, stored }).toStrictEqual({ said: null, stored: local });
});
