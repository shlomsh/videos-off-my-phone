import { test, expect } from 'vitest';
import { staleYouTube, staleChannel, forgetStale, STALE_MS } from '../../extension/lib/records.js';
import { installChrome } from '../support/chrome.mjs';

const store = {};
installChrome({ local: store });
import { allMarks, allTrash, allRecords, dropKeeps, setMark, setTrash } from '../../extension/lib/records.js';

test('drops the old "keep" answers and nothing else', async () => {
  Object.assign(store, {
    'mark:A': { decision: 'keep', at: 't' }, 'mark:B': { decision: 'bare', at: 't' }, 'mark:C': { decision: 'other' },
    'upload:A': { state: 'uploaded', id: 'y', decision: 'keep' }, 'trash:T': { state: 'sending' }, channel: { id: 'c' }, oldSetting: 'x',
  });
  const before = { ...store };
  expect(await dropKeeps()).toBe(1);
  delete before['mark:A'];
  expect(store).toStrictEqual(before);
  expect(await dropKeeps()).toBe(0);
  expect([...(await allMarks()).keys()]).toStrictEqual(['B']);
  expect([...(await allRecords()).keys()]).toStrictEqual(['A']);
  expect([...(await allTrash()).entries()]).toStrictEqual([['T', { state: 'sending' }]]);
  await setMark('B', null);
  await setTrash('T', { state: 'kept', seen: true });
  expect((await allMarks()).size).toBe(0);
  expect((await allTrash()).get('T').state).toBe('kept');
});

test('the 30-day rule: YouTube details not read for 30 days are forgotten, the Google Photos side stays', async () => {
  const now = Date.parse('2026-12-31T00:00:00Z');
  const ago = (ms) => new Date(now - ms).toISOString();
  const recs = new Map([
    ['old', { state: 'uploaded', id: 'y1', channel: 'UC', privacy: 'unlisted', size: 5, sha256: 's', fileName: 'a.MOV', at: ago(STALE_MS + 1000) }],
    ['refreshed', { state: 'uploaded', id: 'y2', channel: 'UC', size: 5, at: ago(STALE_MS * 2), foundAt: ago(1000) }],
    ['young', { state: 'uploaded', id: 'y3', channel: 'UC', size: 5, at: ago(1000) }],
    ['deleted', { state: 'uploaded', id: 'y4', channel: 'UC', size: 5, at: ago(STALE_MS + 1000), deletedAt: ago(STALE_MS) }],
    ['half', { state: 'sending', sessionUri: 'https://up', channel: 'UC', size: 5, at: ago(STALE_MS + 1000) }],
    ['nodate', { state: 'uploaded', id: 'y5', channel: 'UC', size: 5 }],
    ['gone', { state: 'uploaded', size: 5, forgotten: true, at: ago(STALE_MS * 3) }],
  ]);
  const out = staleYouTube(recs, now);
  expect([...out.keys()]).toStrictEqual(['old', 'deleted', 'half', 'nodate']);
  expect(out.get('old')).toStrictEqual({ state: 'uploaded', size: 5, sha256: 's', fileName: 'a.MOV', at: ago(STALE_MS + 1000), forgotten: true });
  expect(out.get('deleted').deletedAt).toBe(ago(STALE_MS)); // still counted as deleted, never found again
  expect(out.get('half').state).toBe('uncertain'); // never sent again by itself
  // The channel kept for signing in: an old one goes, one from before this rule starts its clock now.
  expect(staleChannel({ channel: { id: 'UC' }, channelAt: ago(STALE_MS + 1) }, now)).toStrictEqual({ set: {}, remove: ['channel', 'channelAt'] });
  expect(staleChannel({ channel: { id: 'UC' }, channelAt: ago(1000) }, now)).toStrictEqual({ set: {}, remove: [] });
  expect(staleChannel({ channel: { id: 'UC' } }, now)).toStrictEqual({ set: { channelAt: new Date(now).toISOString() }, remove: [] });
  expect(staleChannel({}, now)).toStrictEqual({ set: {}, remove: [] });
  // On the store: only the stale ones change; marks, trash notes and the rest stay as they were.
  for (const k of Object.keys(store)) delete store[k];
  Object.assign(store, Object.fromEntries([...recs].map(([k, r]) => [`upload:${k}`, r])), { 'mark:M': { decision: 'bare' }, 'trash:T': { state: 'trashed', size: 9 }, channel: { id: 'UC' }, channelAt: ago(STALE_MS + 5) });
  const before = structuredClone(store);
  expect(await forgetStale(now)).toStrictEqual({ records: 4, channel: true });
  expect(store.channel).toBe(undefined); expect(store.channelAt).toBe(undefined);
  for (const k of ['refreshed', 'young', 'gone']) expect(store[`upload:${k}`]).toStrictEqual(before[`upload:${k}`]);
  expect(store['mark:M']).toStrictEqual(before['mark:M']); expect(store['trash:T']).toStrictEqual(before['trash:T']);
  expect(store['upload:old'].id).toBe(undefined); expect(store['upload:old'].forgotten).toBe(true);
  // Run again: nothing more to forget.
  expect(await forgetStale(now)).toStrictEqual({ records: 0, channel: false });
});

