// The account menu's two dialogs (ui/account.js): Remove access, which stays open until Google has answered,
// and "finish first" before switching to the Web Store version.
import { test, expect, beforeEach } from 'vitest';
import { askRemove, askFinish } from '../../extension/ui/account.js';
import { openDialog, gone, byText, press, until } from '../support/until.mjs';

beforeEach(() => { document.body.innerHTML = '<div class="ge"></div>'; });

test('Remove access: ticking Also forget shows what would be lost and renames the button; it is done with forget', async () => {
  const asked = [];
  const got = askRemove({ moved: 3, counter: 'Freed', act: async (forget) => { asked.push(forget); return null; } });
  const d = await openDialog();
  const yes = d.querySelector('[data-f=rv-yes]');
  const warn = d.querySelector('p.vwarn');
  expect([yes.textContent, warn.hidden]).toEqual(['Remove access', true]);
  d.querySelector('[data-f=rv-forget]').click();
  expect([yes.textContent, warn.hidden, warn.textContent]).toEqual(['Remove and forget', false,
    '3 videos you moved would look new again, and could be moved to YouTube twice. This cannot be undone. The Freed counter starts again at 0.']);
  yes.click();
  expect(await got).toBe(true);
  expect(asked).toEqual([true]);
  await gone(d);
});

test('Remove access: while Google answers every control is grey and Esc does nothing; a refusal is shown and it stays open', async () => {
  const answer = Promise.withResolvers();
  const got = askRemove({ moved: 0, counter: '', act: () => answer.promise });
  const d = await openDialog();
  d.querySelector('[data-f=rv-yes]').click();
  expect([...d.querySelectorAll('button, input')].map((b) => b.disabled)).toEqual([true, true, true]);
  press(d, 'Escape');
  expect(d.open).toBe(true);
  answer.resolve('Google did not remove the access (HTTP 500).');
  const err = await until(() => !d.querySelector('p.why').hidden && d.querySelector('p.why'));
  expect(err.textContent).toBe('Google did not remove the access (HTTP 500).');
  expect(d.querySelector('[data-f=rv-yes]').disabled).toBe(false);
  byText(d, 'Cancel').click();
  expect(await got).toBe(false);
});

test('finish first: each count that is not 0 gets its line, and Show the N answers true', async () => {
  const got = askFinish({ done: 1, left: 2, sending: 1, ready: 3, toDelete: 0 }, 'Freed');
  const d = await openDialog();
  expect([...d.querySelectorAll('ul.fin > li')].map((li) => li.textContent)).toEqual([
    '3 videos are ready to move.',
    '1 moved video is deleted from Google Photos. Nothing to do.',
    '2 moved videos are still in Google Photos. Delete them here first, or the new version may move them again.',
    '1 is still uploading. Wait until YouTube has it.',
  ]);
  expect(document.activeElement).toBe(byText(d, 'Later'));
  byText(d, 'Show the 2').click();
  expect(await got).toBe(true);
});

test('finish first with nothing left: no Show button, and Later answers false', async () => {
  const got = askFinish({ done: 0, left: 0, sending: 0 }, '');
  const d = await openDialog();
  expect(d.querySelector('.fin0').textContent).toBe('Nothing left to finish. You can switch.');
  expect(d.querySelector('[data-f=fin-show]')).toBe(null);
  byText(d, 'Later').click();
  expect(await got).toBe(false);
});
