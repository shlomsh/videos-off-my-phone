// "YouTube is working" (ui/working.js): how far YouTube is, in plain words, how often it is asked, and the tab title.
import { test, expect } from 'vitest';
import { ytProgress, keepHighest, leftWords, progressWords, agoWords, checkedWords, isSlow, tabTitle, lowestPct, askEvery } from '../../extension/ui/working.js';

const MIN = 60_000; const HOUR = 60 * MIN;
const AT = '2026-11-26T10:00:00.000Z';
const T = Date.parse(AT);
const vid = (p) => ({ processingDetails: { processingStatus: 'processing', processingProgress: p } });

// ---- ytProgress: YouTube sends its numbers as strings

for (const [what, video, got] of [
  ['parts and time left as strings', vid({ partsTotal: '1000', partsProcessed: '350', timeLeftMs: '540000' }), { pct: 35, leftMs: 540000 }],
  ['numbers, no time left', vid({ partsTotal: 3, partsProcessed: 1 }), { pct: 33, leftMs: null }],
  ['every part done: still 99, never 100', vid({ partsTotal: '10', partsProcessed: '10', timeLeftMs: '0' }), { pct: 99, leftMs: 0 }],
  ['more parts done than there are', vid({ partsTotal: '10', partsProcessed: '12' }), { pct: 99, leftMs: null }],
  ['nothing done yet', vid({ partsTotal: '10', partsProcessed: '0', timeLeftMs: '0' }), { pct: 0, leftMs: 0 }],
  ['a time left that is not a number', vid({ partsTotal: '10', partsProcessed: '5', timeLeftMs: 'soon' }), { pct: 50, leftMs: null }],
  ['a negative time left', vid({ partsTotal: '10', partsProcessed: '5', timeLeftMs: '-1' }), { pct: 50, leftMs: null }],
  ['an empty time left', vid({ partsTotal: '10', partsProcessed: '5', timeLeftMs: '' }), { pct: 50, leftMs: null }],
  ['no video', undefined, null],
  ['no processing details', {}, null],
  ['no progress', { processingDetails: { processingStatus: 'processing' } }, null],
  ['no parts', vid({ partsTotal: '0', partsProcessed: '0' }), null],
  ['parts that are not a number', vid({ partsTotal: 'x', partsProcessed: '1' }), null],
  ['no parts processed', vid({ partsTotal: '10' }), null],
  ['negative parts processed', vid({ partsTotal: '10', partsProcessed: '-1' }), null],
]) {
  test(`YouTube's progress, ${what}`, () => {
    expect(ytProgress(video)).toStrictEqual(got);
  });
}

// ---- keepHighest: the bar never goes back

for (const [what, before, now, got] of [
  ['the first answer is taken', null, { pct: 35, leftMs: 540000 }, { pct: 35, leftMs: 540000 }],
  ['a lower % keeps the higher one, with the newest time left', { pct: 35, leftMs: 540000 }, { pct: 20, leftMs: 600000 }, { pct: 35, leftMs: 600000 }],
  ['a higher % is taken', { pct: 35, leftMs: 600000 }, { pct: 60, leftMs: 120000 }, { pct: 60, leftMs: 120000 }],
  ['an answer without progress keeps what was known', { pct: 35, leftMs: 1 }, null, { pct: 35, leftMs: 1 }],
  ['nothing known and nothing new', undefined, null, null],
]) {
  test(`the highest % seen: ${what}`, () => {
    expect(keepHighest(before, now)).toStrictEqual(got);
  });
}

// ---- the time left, the time since the upload, and the last check

for (const [ms, words] of [
  [0, 'less than a minute left'],
  [59_000, 'less than a minute left'],
  [90_000, 'about 2 min left'],
  [8.6 * MIN, 'about 9 min left'],
  [100 * MIN, 'about 1 h 40 min left'],
  [120 * MIN, 'about 2 h left'],
  [-1, ''],
  [NaN, ''],
  [null, ''],
]) {
  test(`${ms} ms left reads "${words}"`, () => {
    expect(leftWords(ms)).toBe(words);
  });
}

for (const [p, words] of [
  [{ pct: 35, leftMs: 9 * MIN }, '35%, about 9 min left'],
  [{ pct: 90, leftMs: 59_000 }, '90%, less than a minute left'],
  [{ pct: 12, leftMs: null }, '12%'],
]) {
  test(`progress ${JSON.stringify(p)} reads "${words}"`, () => {
    expect(progressWords(p)).toBe(words);
  });
}

for (const [at, now, words] of [
  [AT, T + 30_000, 'Uploaded just now'],
  [AT, T - 5000, 'Uploaded just now'], // a clock a little off
  [AT, T + 12 * MIN + 59_000, 'Uploaded 12 min ago'],
  [AT, T + 100 * MIN, 'Uploaded 1 h 40 min ago'],
  [AT, T + 120 * MIN, 'Uploaded 2 h ago'],
  [T, T + MIN, 'Uploaded 1 min ago'], // milliseconds work as well as ISO text
  ['t', T, ''],
  [undefined, T, ''],
]) {
  test(`uploaded at ${at}, ${now - T} ms later: "${words}"`, () => {
    expect(agoWords(at, now)).toBe(words);
  });
}

for (const [ms, words] of [
  [0, 'Checked just now.'],
  [999, 'Checked just now.'],
  [-5000, 'Checked just now.'],
  [1000, 'Checked 1 second ago.'],
  [20_400, 'Checked 20 seconds ago.'],
  [MIN, 'Checked 1 minute ago.'],
  [5 * MIN + 10_000, 'Checked 5 minutes ago.'],
  [65 * MIN, 'Checked 1 h 5 min ago.'],
  [NaN, 'Not checked yet.'],
]) {
  test(`the last answer ${ms} ms ago: "${words}"`, () => {
    expect(checkedWords(ms)).toBe(words);
  });
}

// ---- isSlow: the note after an hour with YouTube

for (const [at, now, slow] of [
  [AT, T + 59 * MIN, false],
  [AT, T + HOUR, false],
  [AT, T + HOUR + 1, true],
  [T, T + 100 * MIN, true],
  ['t', T + 1e9, false],
  [undefined, T + 1e9, false],
]) {
  test(`with YouTube since ${at}, ${now - T} ms later: slow is ${slow}`, () => {
    expect(isSlow(at, now)).toBe(slow);
  });
}

// ---- askEvery: one question covers them all, so the youngest sets the pace

const NOW = Date.parse('2026-11-26T12:00:00Z');
const ago = (ms) => new Date(NOW - ms).toISOString();
for (const [what, ats, every] of [
  ['just uploaded', [ago(0)], MIN],
  ['12 min ago', [ago(12 * MIN)], MIN],
  ['just under an hour', [ago(HOUR - 1)], MIN],
  ['an hour', [ago(HOUR)], 5 * MIN],
  ['just under 6 hours', [ago(6 * HOUR - 1)], 5 * MIN],
  ['6 hours', [ago(6 * HOUR)], 15 * MIN],
  ['3 days', [ago(72 * HOUR)], 15 * MIN],
  ['2 hours, in milliseconds', [NOW - 2 * HOUR], 5 * MIN],
  ['one old and one 5 min ago', [ago(30 * HOUR), ago(5 * MIN)], MIN],
  ['one old and one 2 hours ago', [ago(30 * HOUR), ago(2 * HOUR)], 5 * MIN],
  ['an unknown time', [undefined], 15 * MIN],
  ['a time that is not a date', ['not a date'], 15 * MIN],
  ['no time', [null], 15 * MIN],
  ['a time in the future, as just uploaded', [new Date(NOW + HOUR).toISOString()], MIN],
  ['nothing with YouTube', [], MIN],
  ['no list', undefined, MIN],
]) {
  test(`YouTube is asked again after the right gap: ${what}`, () => {
    expect(askEvery(ats, NOW)).toBe(every);
  });
}

// ---- lowestPct and tabTitle

for (const [what, list, pct] of [
  ['the lowest of all', [{ pct: 35, leftMs: 1 }, { pct: 18, leftMs: null }], 18],
  ['a 0 counts', [{ pct: 0, leftMs: 0 }], 0],
  ['one without a %', [{ pct: 10, leftMs: 1 }, null], null],
  ['only one without', [null], null],
  ['an empty list', [], null],
  ['no list', undefined, null],
]) {
  test(`the tab title's %: ${what}`, () => {
    expect(lowestPct(list)).toBe(pct);
  });
}

for (const [o, title] of [
  [undefined, 'Videos Off My Phone'],
  [{ youtube: 1, ytPct: 35 }, 'YouTube 35% – Videos Off My Phone'],
  [{ youtube: 1, ytPct: 0 }, 'YouTube 0% – Videos Off My Phone'],
  [{ youtube: 2, ytPct: null }, 'YouTube working – Videos Off My Phone'],
  [{ youtube: 2 }, 'YouTube working – Videos Off My Phone'],
  [{ upload: 58 }, 'Uploading 58% – Videos Off My Phone'],
  [{ upload: 0 }, 'Uploading 0% – Videos Off My Phone'],
  [{ upload: 58, paused: true }, 'Paused – Videos Off My Phone'],
  [{ ready: 1 }, '✓ 1 ready to delete – Videos Off My Phone'],
  [{ ready: 3, youtube: 1, ytPct: 40 }, '✓ 3 ready to delete – Videos Off My Phone'],
  [{ upload: 10, ready: 1, youtube: 1, ytPct: 40 }, 'Uploading 10% – Videos Off My Phone'],
  [{ ready: 0, youtube: 0, ytPct: 50 }, 'Videos Off My Phone'],
]) {
  test(`the tab title for ${JSON.stringify(o)}`, () => {
    expect(tabTitle(o)).toBe(title);
  });
}
