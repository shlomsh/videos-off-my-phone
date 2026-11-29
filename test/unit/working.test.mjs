import { test, expect } from 'vitest';
import { ytProgress, keepHighest, leftWords, progressWords, agoWords, checkedWords, isSlow, tabTitle, lowestPct, SLOW_NOTE, askEvery } from '../../extension/ui/working.js';

const vid = (p) => ({ processingDetails: { processingStatus: 'processing', processingProgress: p } });

test('YouTube progress is read from processingProgress, given as strings', () => {
  expect(ytProgress(vid({ partsTotal: '1000', partsProcessed: '350', timeLeftMs: '540000' }))).toStrictEqual({ pct: 35, leftMs: 540000 });
  expect(ytProgress(vid({ partsTotal: 3, partsProcessed: 1 }))).toStrictEqual({ pct: 33, leftMs: null });
  // Never 100% while YouTube is still at it.
  expect(ytProgress(vid({ partsTotal: '10', partsProcessed: '10', timeLeftMs: '0' })).pct).toBe(99);
  expect(ytProgress(vid({ partsTotal: '10', partsProcessed: '12' })).pct).toBe(99);
  expect(ytProgress(vid({ partsTotal: '10', partsProcessed: '0', timeLeftMs: '0' }))).toStrictEqual({ pct: 0, leftMs: 0 });
});

test('no usable progress gives nothing, so the bar is striped', () => {
  expect(ytProgress(undefined)).toBe(null);
  expect(ytProgress({})).toBe(null);
  expect(ytProgress({ processingDetails: { processingStatus: 'processing' } })).toBe(null);
  expect(ytProgress(vid({ partsTotal: '0', partsProcessed: '0' }))).toBe(null);
  expect(ytProgress(vid({ partsTotal: 'x', partsProcessed: '1' }))).toBe(null);
  expect(ytProgress(vid({ partsTotal: '10' }))).toBe(null);
  expect(ytProgress(vid({ partsTotal: '10', partsProcessed: '-1' }))).toBe(null);
  expect(ytProgress(vid({ partsTotal: '10', partsProcessed: '5', timeLeftMs: 'soon' })).leftMs).toBe(null);
});

test('the highest % seen is kept, so the bar never goes back', () => {
  let b = null;
  b = keepHighest(b, { pct: 35, leftMs: 540000 });
  expect(b).toStrictEqual({ pct: 35, leftMs: 540000 });
  b = keepHighest(b, { pct: 20, leftMs: 600000 });
  expect(b.pct).toBe(35);
  expect(b.leftMs).toBe(600000); // the time left is the newest
  b = keepHighest(b, null); // an answer without progress keeps what was known
  expect(b.pct).toBe(35);
  b = keepHighest(b, { pct: 60, leftMs: 120000 });
  expect(b).toStrictEqual({ pct: 60, leftMs: 120000 });
  expect(keepHighest(undefined, null)).toBe(null);
});

test('the % and time left in words', () => {
  expect(progressWords({ pct: 35, leftMs: 9 * 60_000 })).toBe('35%, about 9 min left');
  expect(progressWords({ pct: 35, leftMs: 8.6 * 60_000 })).toBe('35%, about 9 min left'); // rounded
  expect(progressWords({ pct: 90, leftMs: 59_000 })).toBe('90%, less than a minute left');
  expect(progressWords({ pct: 90, leftMs: 0 })).toBe('90%, less than a minute left');
  expect(progressWords({ pct: 5, leftMs: 100 * 60_000 })).toBe('5%, about 1 h 40 min left');
  expect(progressWords({ pct: 5, leftMs: 120 * 60_000 })).toBe('5%, about 2 h left');
  expect(progressWords({ pct: 12, leftMs: null })).toBe('12%');
  expect(leftWords(90_000)).toBe('about 2 min left');
  expect(leftWords(NaN)).toBe('');
});

test('"Uploaded 12 min ago" counts up from the upload time', () => {
  const at = '2026-11-26T10:00:00.000Z';
  const t = Date.parse(at);
  expect(agoWords(at, t + 30_000)).toBe('Uploaded just now');
  expect(agoWords(at, t + 12 * 60_000 + 59_000)).toBe('Uploaded 12 min ago');
  expect(agoWords(at, t + 100 * 60_000)).toBe('Uploaded 1 h 40 min ago');
  expect(agoWords(at, t + 120 * 60_000)).toBe('Uploaded 2 h ago');
  expect(agoWords(t, t + 60_000)).toBe('Uploaded 1 min ago');
  expect(agoWords(at, t - 5000)).toBe('Uploaded just now'); // a clock a little off
  expect(agoWords('t', t)).toBe('');
  expect(agoWords(undefined, t)).toBe('');
});

test('"Checked 20 seconds ago." from the last answer', () => {
  expect(checkedWords(0)).toBe('Checked just now.');
  expect(checkedWords(1000)).toBe('Checked 1 second ago.');
  expect(checkedWords(20_400)).toBe('Checked 20 seconds ago.');
  expect(checkedWords(60_000)).toBe('Checked 1 minute ago.');
  expect(checkedWords(5 * 60_000 + 10_000)).toBe('Checked 5 minutes ago.');
  expect(checkedWords(65 * 60_000)).toBe('Checked 1 h 5 min ago.');
  expect(checkedWords(NaN)).toBe('Not checked yet.');
});

test('the note after 60 minutes with YouTube', () => {
  const at = '2026-11-26T10:00:00.000Z';
  const t = Date.parse(at);
  expect(isSlow(at, t + 59 * 60_000)).toBe(false);
  expect(isSlow(at, t + 60 * 60_000)).toBe(false);
  expect(isSlow(at, t + 60 * 60_000 + 1)).toBe(true);
  expect(isSlow(at, t + 100 * 60_000)).toBe(true);
  expect(isSlow('t', t + 1e9)).toBe(false);
  expect(isSlow(undefined)).toBe(false);
  expect(SLOW_NOTE).toMatch(/^This is taking longer than usual\. A long 4K video can take a few hours on YouTube\. It is still there and nothing is lost\.$/);
});

test('the tab title', () => {
  expect(tabTitle()).toBe('Videos Off My Phone');
  expect(tabTitle({ youtube: 1, ytPct: 35 })).toBe('YouTube 35% – Videos Off My Phone');
  expect(tabTitle({ youtube: 2, ytPct: null })).toBe('YouTube working – Videos Off My Phone');
  expect(tabTitle({ youtube: 1, ytPct: 0 })).toBe('YouTube 0% – Videos Off My Phone');
  expect(tabTitle({ upload: 58 })).toBe('Uploading 58% – Videos Off My Phone');
  expect(tabTitle({ upload: 0 })).toBe('Uploading 0% – Videos Off My Phone');
  expect(tabTitle({ upload: 58, paused: true })).toBe('Paused – Videos Off My Phone');
  expect(tabTitle({ ready: 1 })).toBe('✓ 1 ready to delete – Videos Off My Phone');
  expect(tabTitle({ ready: 3, youtube: 1, ytPct: 40 })).toBe('✓ 3 ready to delete – Videos Off My Phone');
  expect(tabTitle({ upload: 10, ready: 1, youtube: 1, ytPct: 40 })).toBe('Uploading 10% – Videos Off My Phone');
  expect(tabTitle({ ready: 0, youtube: 0, ytPct: 50 })).toBe('Videos Off My Phone');
});

test('YouTube is asked less often the longer a video has been with it', () => {
  const now = Date.parse('2026-11-26T12:00:00Z');
  const ago = (ms) => new Date(now - ms).toISOString();
  const M = 60_000; const H = 60 * M;
  expect(askEvery([ago(0)], now)).toBe(M);
  expect(askEvery([ago(12 * M)], now)).toBe(M);
  expect(askEvery([ago(H - 1)], now)).toBe(M);
  expect(askEvery([ago(H)], now)).toBe(5 * M); // the first hour is over
  expect(askEvery([ago(3 * H)], now)).toBe(5 * M);
  expect(askEvery([ago(6 * H - 1)], now)).toBe(5 * M);
  expect(askEvery([ago(6 * H)], now)).toBe(15 * M);
  expect(askEvery([ago(3 * 24 * H)], now)).toBe(15 * M);
  // Milliseconds work as well as ISO text.
  expect(askEvery([now - 2 * H], now)).toBe(5 * M);
});

test('one question covers them all, so the youngest sets the pace', () => {
  const now = Date.parse('2026-11-26T12:00:00Z');
  const ago = (ms) => new Date(now - ms).toISOString();
  expect(askEvery([ago(30 * 3600_000), ago(5 * 60_000)], now)).toBe(60_000);
  expect(askEvery([ago(30 * 3600_000), ago(2 * 3600_000)], now)).toBe(5 * 60_000);
});

test('an unknown or odd upload time never makes it ask every minute for ever', () => {
  const now = Date.parse('2026-11-26T12:00:00Z');
  expect(askEvery([undefined], now)).toBe(15 * 60_000);
  expect(askEvery(['not a date'], now)).toBe(15 * 60_000);
  expect(askEvery([null], now)).toBe(15 * 60_000);
  // A time in the future (a clock that was off) counts as just uploaded.
  expect(askEvery([new Date(now + 3600_000).toISOString()], now)).toBe(60_000);
  // Nothing with YouTube: the plain minute, as before.
  expect(askEvery([], now)).toBe(60_000);
  expect(askEvery(undefined, now)).toBe(60_000);
});

test('the tab title shows a % only when every video with YouTube has one', () => {
  expect(lowestPct([{ pct: 35, leftMs: 1 }, { pct: 18, leftMs: null }])).toBe(18);
  expect(lowestPct([{ pct: 0, leftMs: 0 }])).toBe(0);
  // One without a known %: no %, the same title as with none.
  expect(lowestPct([{ pct: 10, leftMs: 1 }, null])).toBe(null);
  expect(lowestPct([null])).toBe(null);
  expect(lowestPct([])).toBe(null);
  expect(lowestPct(undefined)).toBe(null);
  expect(tabTitle({ youtube: 2, ytPct: lowestPct([{ pct: 10 }, null]) })).toBe(tabTitle({ youtube: 2 }));
  expect(tabTitle({ youtube: 2, ytPct: lowestPct([{ pct: 10 }, null]) })).toBe('YouTube working – Videos Off My Phone');
  expect(tabTitle({ youtube: 2, ytPct: lowestPct([{ pct: 10 }, { pct: 40 }]) })).toBe('YouTube 10% – Videos Off My Phone');
});
