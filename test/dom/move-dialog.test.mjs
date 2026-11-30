// The Move dialog (ui/move.js, canvas v32/v50/v55): who can watch them, the title pages, and the shared-album line
// that the Move button waits for. Driven by its buttons, fields and Esc; the answer is what the upload then uses.
import { test, expect, beforeEach } from 'vitest';
import { h } from '../../extension/ui/dom.js';
import { askMove } from '../../extension/ui/move.js';
import { MOVE_ASK } from '../../extension/ui/text.js';
import { openDialog, gone, byText, press, until } from '../support/until.mjs';

beforeEach(() => { document.body.innerHTML = '<div class="ge"></div>'; });
const at = Date.UTC(2026, 10, 20, 12);
const LIST = [
  { key: 'K1', fileName: 'IMG_0001.MOV', size: 2_740_000_000, timestamp: at },
  { key: 'K2', fileName: 'IMG_0002.MOV', size: 1_310_000_000, timestamp: at - 86_400_000 },
];
const WHO = [
  { value: 'private', name: 'Private', icon: 'lock', text: 'Only you.' },
  { value: 'unlisted', name: 'Unlisted', icon: 'open', text: 'Anyone with the link.' },
  { value: 'public', name: 'Public', icon: 'search', text: 'Anyone.' },
];
const open = (o = {}) => askMove({
  sub: (l) => `${l.length} videos.`, options: WHO, warn: { public: MOVE_ASK.publicWarn }, yes: (opt, n) => MOVE_ASK.yes(n, opt.name),
  group: MOVE_ASK.group, list: LIST, pic: () => h('span'), ...o,
});
const input = (el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
const go = (d) => d.querySelector('[data-f=dlg-yes]');

test('it opens on Private with Cancel focused, and Move uploads every one as Private with its file name as title (owner, 30 Nov)', async () => {
  const got = open();
  const d = await openDialog();
  expect(d.querySelector('h2').textContent).toBe('Who can watch them on YouTube?');
  expect(d.querySelector('input:checked').value).toBe('private');
  expect(document.activeElement.dataset.f).toBe('dlg-no');
  expect(go(d).textContent).toBe('Upload 2 as Private');
  expect(d.querySelector('[data-f=tsum]').textContent).toBe('Title: the file name, like “IMG_0001”. No description.');
  go(d).click();
  const a = await got;
  expect({ ...a, titles: Object.fromEntries(a.titles) }).toEqual({
    who: 'private', keys: ['K1', 'K2'], setting: { words: '', date: false }, titles: { K1: 'IMG_0001', K2: 'IMG_0002' }, text: '',
  });
});

test('Public shows its warning and names itself on the button', async () => {
  const got = open();
  const d = await openDialog();
  const tip = d.querySelector('p.vwarn[role=note]');
  expect(tip.hidden).toBe(true);
  d.querySelector('input[value=public]').click();
  expect(tip.hidden).toBe(false);
  expect(tip.textContent).toBe('Anyone on the internet can find and watch them. Home videos often show people, faces and places.');
  expect(go(d).textContent).toBe('Upload 2 as Public');
  go(d).click();
  expect((await got).who).toBe('public');
});

test('Title and description: typed words and the date make each title; Done keeps them, the summary says so', async () => {
  const got = open({ saved: { words: 'Beach', date: true } });
  const d = await openDialog();
  byText(d, 'Change').click();
  expect(d.querySelector('h2').textContent).toBe('Title and description');
  expect(d.querySelector('.ex strong').textContent).toBe('Beach, 20 Nov 2026');
  input(d.querySelector('[data-f=twords]'), 'Trip <one>');
  d.querySelector('[data-f=tdate]').click();
  expect(d.querySelector('.ex strong').textContent).toBe('Trip one');
  input(d.querySelector('[data-f=tdesc]'), 'Summer');
  byText(d, 'Done').click();
  expect(d.querySelector('[data-f=tsum]').textContent).toBe('Title: “Trip one”. Description added.');
  go(d).click();
  const a = await got;
  expect([a.setting, Object.fromEntries(a.titles), a.text]).toEqual([{ words: 'Trip <one>', date: false }, { K1: 'Trip one', K2: 'Trip one' }, 'Summer']);
});

test('Esc on a title page goes one page back without keeping its changes; Esc on the first page cancels', async () => {
  const got = open();
  const d = await openDialog();
  byText(d, 'Change').click();
  input(d.querySelector('[data-f=twords]'), 'Lost words');
  byText(d, 'Set each title one by one').click();
  expect(d.querySelector('h2').textContent).toBe('Titles, one by one');
  press(d.querySelector('input'), 'Escape');
  expect(d.querySelector('h2').textContent).toBe('Title and description');
  press(d.querySelector('input'), 'Escape');
  expect(d.querySelector('h2').textContent).toBe('Who can watch them on YouTube?');
  expect(d.querySelector('[data-f=tsum]').textContent).toBe('Title: the file name, like “IMG_0001”. No description.');
  expect(d.open).toBe(true);
  press(d, 'Escape');
  expect(await got).toBe(null);
  await gone(d);
});

test('titles one by one: each starts with its date, and what is typed is that one title', async () => {
  const got = open();
  const d = await openDialog();
  byText(d, 'Change').click();
  byText(d, 'Set each title one by one').click();
  const fields = [...d.querySelectorAll('ul.each input')];
  expect(fields.map((f) => [f.value, f.getAttribute('aria-label')])).toEqual([
    ['20 Nov 2026', 'Title for the video from 20 Nov 2026'], ['19 Nov 2026', 'Title for the video from 19 Nov 2026']]);
  input(fields[1], '  ');
  byText(d, 'Done').click();
  expect(d.querySelector('[data-f=tsum]').textContent).toBe('Titles: one by one. No description.');
  go(d).click();
  expect(Object.fromEntries((await got).titles)).toEqual({ K1: '20 Nov 2026', K2: 'IMG_0002' }); // an empty title falls back to the file name
});

test('Move waits, grey and busy, until the shared albums are read, then says which are in one', async () => {
  const shared = Promise.withResolvers();
  const got = open({ shared: shared.promise });
  const d = await openDialog();
  expect([go(d).disabled, go(d).getAttribute('aria-busy')]).toEqual([true, 'true']);
  go(d).click(); // a press while it reads does nothing
  expect(d.open).toBe(true);
  shared.resolve(new Set(['K2']));
  await until(() => !go(d).disabled && d);
  expect(go(d).hasAttribute('aria-busy')).toBe(false);
  expect(d.querySelector('[data-f=shline]').textContent).toBe('1 is in a shared album. If you delete it later, it leaves that album for everyone.');
  go(d).click();
  expect((await got).keys).toEqual(['K1', 'K2']); // they move like the others
});

test('albums that cannot be read leave no line, and Move is free again', async () => {
  const shared = Promise.withResolvers();
  const got = open({ shared: shared.promise });
  const d = await openDialog();
  shared.reject(new Error('Google Photos did not answer'));
  await until(() => !go(d).disabled && d);
  expect(d.querySelector('[data-f=shline]')).toBe(null);
  byText(d, 'Cancel').click();
  expect(await got).toBe(null);
});

test('ticking "Add the date taken" alone still gives the date as title, and the summary says so', async () => {
  const got = open();
  const d = await openDialog();
  byText(d, 'Change').click();
  expect(d.querySelector('[data-f=tdate]').checked).toBe(false);
  expect(d.querySelector('.ex strong').textContent).toBe('IMG_0001');
  d.querySelector('[data-f=tdate]').click();
  expect(d.querySelector('.ex strong').textContent).toBe('20 Nov 2026');
  byText(d, 'Done').click();
  expect(d.querySelector('[data-f=tsum]').textContent).toBe('Title: the date taken, like “20 Nov 2026”. No description.');
  go(d).click();
  expect(Object.fromEntries((await got).titles)).toEqual({ K1: '20 Nov 2026', K2: '19 Nov 2026' });
});
