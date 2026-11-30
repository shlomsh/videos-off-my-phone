// Scene w2 (release manager, 30 Nov 2026): a tab of another Google account (photos.google.com/u/1/, signed in, an
// empty library) was opened first, his own second, and the app was opened with no ?tab=. Nothing he chose may be
// dropped because the other account does not have it, and no library or details read may go to that account.
// On build016 the choices were erased: the ready check took the first signed-in tab, of any account. From build016b
// a choice is forgotten only when exactly one tab is signed in, so step 3 waits ("Reading your videos…") instead.
import { test, expect, afterAll } from 'vitest';
import { page } from './scenes/tabs-other-account.mjs';
import '../../extension/app.js';
import { until, painted } from '../support/until.mjs';
import { N1, S1, M1 } from '../support/two-tabs.mjs';

afterAll(() => page.server.close());
const $ = (s) => document.querySelector(s);
const keys = (p) => Object.keys(page.chrome.storage.local.data).filter((k) => k.startsWith(p)).sort();

test('w2: after every read settles and step 3 opens, his choices are all still there', async () => {
  await until(() => $('#view h1')?.textContent && $('[data-f=step-3]') && !$('#view .loading, #view [aria-busy=true]'));
  $('[data-f=step-3]').click();
  await until(() => /ready to delete|Nothing|Reading/.test($('#view h1')?.textContent ?? ''));
  await painted();
  expect.soft(keys('mark:'), 'Delete choices').toEqual([`mark:${N1}`, `mark:${S1}`]);
  expect.soft(keys('go:'), 'Move to YouTube choices').toEqual([`go:${M1}`]);
});

// Known gap, to be fixed in 0.16.1: test.fails turns red the day it passes, so this line is taken out then.
test.fails('w2: no library or details read went to the other account (0.16.1: the app still reads the first signed-in tab)', () => {
  expect.soft(page.otherCalls.filter((id) => id === 'lcxiM'), 'library reads').toEqual([]);
  expect.soft(page.otherCalls.filter((id) => id === 'fDcn4b'), 'details reads').toEqual([]);
});
