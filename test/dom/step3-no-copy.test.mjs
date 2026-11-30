// 0.16.1 step 3 (approved 30 Nov, owner: "approved"): a video with no YouTube copy is there by his choice, so it is said in
// grey ("No copy, your choice", the skip mark), never red; the footer splits the ticked count into "N on YouTube" and
// "N with no copy", whose sum is the number on Delete; Undo sits in the no-copy chip and does what "Put N back in
// Choose" did; the note "The N on YouTube stay in Delete." is gone; the player says "Undo no copy".
import { test, expect, afterAll } from 'vitest';
import { page, MOVED, BARE } from './scenes/mixed.mjs';
import '../../extension/app.js';
import { until, painted } from '../support/until.mjs';

afterAll(() => page.server.close());
const $ = (s) => document.querySelector(s);
const tiles = () => [...document.querySelectorAll('#view ul[data-key=dgrid] > li')];
const stored = () => page.chrome.storage.local.data;
const tick = async (key) => { $(`[data-f=del-${key}]`).click(); await painted(); };
const foot = () => $('#view footer');
const SKIP = 'M3.5 17C5 8.5 16 7 19.5 14.5 M19.5 14.5l.6-4.4 M19.5 14.5l-4.3-1.1 M11.5 15.5v5';

test('step 3: the moved ones say On YouTube in green, the no-copy ones "No copy, your choice" in grey with the skip mark', async () => {
  await until(() => page.yt.asked.length && $('[data-f=step-3]'));
  $('[data-f=step-3]').click();
  await until(() => tiles().length === 4);
  const status = (key) => tiles().find((li) => li.dataset.key === key).querySelector('.line1');
  for (const v of MOVED) expect([status(v.key).className, status(v.key).textContent]).toEqual(['line1 c-safe', 'On YouTube']);
  for (const v of MOVED) expect($(`[data-f=del-${v.key}]`).getAttribute('aria-label')).toMatch(/, on YouTube$/);
  for (const v of BARE) {
    expect([status(v.key).className, status(v.key).textContent]).toEqual(['line1 nc', 'No copy, your choice']);
    expect(status(v.key).querySelector('svg path').getAttribute('d')).toBe(SKIP);
    expect($(`[data-f=del-${v.key}]`).getAttribute('aria-label')).toMatch(new RegExp(`^Delete ${v.name}, .+, no copy, your choice$`));
  }
  expect(document.querySelectorAll('#view .c-stop').length).toBe(0); // nothing in step 3 is red
  expect($('[data-f=count3]').textContent).toBe('0 of 4 ticked.');
  expect($('[data-f=putbackn]')).toBe(null);
});

test('Tick all: "4 of 4 ticked:" and two chips that add up to the 4 on Delete; Undo is in the no-copy chip', async () => {
  $('[data-f=deltickall]').click();
  await painted();
  expect($('[data-f=count3]').textContent).toBe('4 of 4 ticked:2 on YouTube2 with no copyUndo');
  const chips = [...document.querySelectorAll('[data-f=count3] .chip')];
  expect(chips.map((c) => c.className)).toEqual(['chip yt', 'chip nc']);
  const undo = $('[data-f=putbackn]');
  expect([undo.textContent, undo.getAttribute('aria-label'), undo.className, undo.closest('.chip')]).toEqual(['Undo', 'Undo no copy for these 2', 'txt', chips[1]]);
  expect($('[data-f=send]').textContent).toMatch(/^Delete 4 from Google Photos, /);
  // The old note and the outlined Put-back button are gone; Delete is the only button with a number.
  expect($('[data-f=stays3]')).toBe(null);
  expect(foot().textContent).not.toContain('stay in Delete');
  expect(foot().textContent).not.toContain('back in Choose');
  expect([...foot().querySelectorAll('button')].filter((b) => /\d/.test(b.textContent)).map((b) => b.dataset.f)).toEqual(['send']);
});

test('one no-copy one ticked: "for this one"; only moved ones ticked: no no-copy chip and no Undo', async () => {
  await tick(BARE[0].key);
  expect($('[data-f=count3]').textContent).toBe('3 of 4 ticked:2 on YouTube1 with no copyUndo');
  expect($('[data-f=putbackn]').getAttribute('aria-label')).toBe('Undo no copy for this one');
  await tick(BARE[1].key);
  expect($('[data-f=count3]').textContent).toBe('2 of 4 ticked:2 on YouTube');
  expect([$('[data-f=putbackn]'), $('#view .chip.nc')]).toEqual([null, null]);
  await tick(MOVED[0].key);
  await tick(MOVED[1].key);
  expect([$('[data-f=count3]').textContent, $('#view .chip')]).toEqual(['0 of 4 ticked.', null]);
  await tick(BARE[1].key);
  expect($('[data-f=count3]').textContent).toBe('1 of 4 ticked:1 with no copyUndo');
  expect($('#view .chip.yt')).toBe(null);
});

test('Undo sends the ticked no-copy ones back to Choose, with the bar and its Undo; the moved ones stay, still ticked', async () => {
  await tick(BARE[0].key);
  await tick(MOVED[0].key);
  expect($('[data-f=count3]').textContent).toBe('3 of 4 ticked:1 on YouTube2 with no copyUndo');
  $('[data-f=putbackn]').click();
  await until(() => tiles().length === 2);
  expect(tiles().map((li) => li.dataset.key)).toEqual(MOVED.map((v) => v.key));
  expect($('[data-f=undobare]').closest('.snack').textContent).toBe('2 put back in Choose.Undo');
  expect(BARE.map((v) => stored()[`mark:${v.key}`])).toEqual([undefined, undefined]);
  expect($('[data-f=count3]').textContent).toBe('1 of 2 ticked:1 on YouTube');
  // The bar's Undo brings them back to Delete.
  $('[data-f=undobare]').click();
  await until(() => tiles().length === 4);
  expect(BARE.every((v) => stored()[`mark:${v.key}`]?.decision === 'bare')).toBe(true);
});

test('the step 3 player for one with no copy says "Undo no copy", and it sends that one back to Choose', async () => {
  $(`[data-f=watch-${BARE[1].key}]`).click();
  await until(() => $('[data-f=wback]'));
  expect([$('[data-f=wback]').textContent, $('[data-f=wback]').className]).toEqual(['Undo no copy', 'txt']);
  $('[data-f=wback]').click();
  await until(() => tiles().length === 3);
  expect(stored()[`mark:${BARE[1].key}`]).toBe(undefined);
  expect($('[data-f=undobare]').closest('.snack').textContent).toBe('Put back in Choose.Undo');
});
