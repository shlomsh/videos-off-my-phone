// Stop in step 2, and the way on (risks (b) and (f) of 0.16.0). Two uploads go at once and are stopped half sent:
// they stay in step 2, still chosen, and Choose does not offer them again. Continue goes on in the same YouTube
// sessions. Once both are on YouTube, step 2 offers "Continue choosing" beside "Proceed with Delete" (owner: "Yes,
// both"), and each opens its step. B1 was sent to Delete on an earlier visit, so it is the "from before".
import { test, expect, afterAll } from 'vitest';
import { page } from './scenes/stop.mjs';
import '../../extension/app.js';
import { until, openDialog } from '../support/until.mjs';

afterAll(() => page.server.close());
const $ = (s) => document.querySelector(s);
const { tube } = page;
const h1 = () => $('#view h1')?.textContent;
const going = () => Object.keys(page.chrome.storage.local.data).filter((k) => k.startsWith('go:')).sort();
const onStep = (n) => $(`[data-f=step-${n}]`)?.getAttribute('aria-current') === 'step';
const label = (f) => $(`[data-f=${f}]`)?.textContent;

test('step 2 before any move: Continue choosing, and the quiet Proceed with Delete for the one from before', async () => {
  await until(() => $('[data-f=tick-AF1QipA1]') && $('[data-f=step-2]'));
  $('[data-f=step-2]').click();
  await until(() => $('[data-f=tochoose]'));
  expect(label('tochoose')).toBe('Continue choosing');
  expect(label('tobefore')).toBe('Proceed with Delete: 1 from before');
  expect($('[data-f=contchoose]'), 'no second Continue choosing').toBeNull();
  $('[data-f=tochoose]').click();
  await until(() => h1() === 'Which videos should leave?');
});

test('two go at once; Stop leaves both half sent in step 2, still chosen', async () => {
  tube.hold = true;
  $('[data-f=tick-AF1QipA1]').click();
  $('[data-f=tick-AF1QipA2]').click();
  await until(() => $('[data-f=copy]')?.textContent === 'Move 2 to YouTube, under 1 MB');
  $('[data-f=copy]').click();
  await until(() => $('[data-f=moveready]'));
  // The scene holds words an older version kept from the last Move: they never carry over (owner, 30 Nov).
  $('[data-f=moveready]').click();
  const d = await openDialog();
  expect(d.querySelector('[data-f=tsum]').textContent).toMatch(/^Title: the file name, like “[^”]+”\. No description\.$/);
  expect(d.querySelector('[data-f=tsum]').textContent).not.toContain('Last move words');
  await until(() => !('titleSetting' in page.chrome.storage.local.data));
  const yes = await until(() => { const b = d.querySelector('[data-f=dlg-yes]'); return !b.disabled && b; });
  yes.click();
  await tube.until(() => tube.open.size === 2);
  $('[data-f=stop]').click();
  await until(() => h1() === 'You stopped. 2 videos are waiting.');
  // The two last parts never arrived at YouTube.
  for (const k of ['AF1QipA1', 'AF1QipA2']) tube.end(k, 503);
  expect(going()).toEqual(['go:AF1QipA1', 'go:AF1QipA2']);
  expect(page.chrome.storage.local.data['go:AF1QipA1']).toMatchObject({ started: true, who: 'private' });
  expect('titleSetting' in page.chrome.storage.local.data, 'nothing is kept for the next Move').toBe(false);
  expect([...document.querySelectorAll('#view [data-f^=watch-]')].map((b) => b.getAttribute('aria-label') ?? b.textContent).map((t) => t.slice(0, 40)))
    .toEqual(['Half sent. Carries on where it stopped L', 'Half sent. Carries on where it stopped L']);
  expect(label('continue')).toBe('Continue with 2');
});

test('Choose does not offer the two half-sent ones again', async () => {
  $('[data-f=step-1]').click();
  await until(() => onStep(1) && !$('[data-f=continue]'));
  expect(h1(), 'the other one is in Delete').toBe('No videos left to choose.');
  expect($('[data-f=tick-AF1QipA1]')).toBeNull();
  expect($('[data-f=tick-AF1QipA2]')).toBeNull();
  expect(going()).toEqual(['go:AF1QipA1', 'go:AF1QipA2']);
});

test('Continue goes on in the same sessions, and every byte arrives once', async () => {
  $('[data-f=step-2]').click();
  await until(() => $('[data-f=continue]'));
  $('[data-f=continue]').click();
  await tube.until(() => tube.open.size === 2);
  for (const k of ['AF1QipA1', 'AF1QipA2']) tube.end(k);
  await until(() => $('[data-f=contchoose]'));
  for (const k of ['AF1QipA1', 'AF1QipA2']) {
    expect(tube.sessionsOf(k), k).toHaveLength(1);
    expect(tube.bytes(k).equals(page.data.get(k)), k).toBe(true);
  }
});

test('with both on YouTube: Continue choosing beside Proceed with Delete, and each opens its step', async () => {
  expect(label('contchoose')).toBe('Continue choosing');
  expect(label('todelete')).toBe('Proceed with Delete');
  $('[data-f=contchoose]').click();
  await until(() => onStep(1) && !$('[data-f=contchoose]'));
  expect(h1()).toBe('No videos left to choose.');
  $('[data-f=step-2]').click();
  await until(() => $('[data-f=todelete]'));
  $('[data-f=todelete]').click();
  await until(() => h1() === '3 videos are ready to delete.');
});
