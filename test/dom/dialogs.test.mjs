// The page's own questions (ui/dom.js), driven as a person does: the buttons, Esc and a click beside the box.
// Each resolves only when its dialog has closed, and the dialog then leaves the page.
import { test, expect, beforeEach, afterEach, vi } from 'vitest';
import { h, draw, ask, askDelete, askDeleteMany, askChoice, button } from '../../extension/ui/dom.js';
import { openDialog, byText, press } from '../support/until.mjs';

beforeEach(() => { document.body.innerHTML = '<div class="ge"><main tabindex="-1"></main></div>'; });
afterEach(() => { vi.useRealTimers(); });
const pic = () => h('span', { class: 'th' });

test('ask: the yes button answers true, Cancel and Esc answer false, and the box leaves the page each time', async () => {
  const yes = ask('Forget it?', 'It cannot be undone.', 'Forget');
  const d = await openDialog();
  expect([d.querySelector('h2').textContent, d.querySelector('p').textContent]).toEqual(['Forget it?', 'It cannot be undone.']);
  byText(d, 'Forget').click();
  expect(await yes).toBe(true);
  expect(d.isConnected).toBe(false);

  const no = ask('Forget it?', 'Sure?', 'Forget', 'Keep it');
  byText(await openDialog(), 'Keep it').click();
  expect(await no).toBe(false);

  const esc = ask('Forget it?', 'Sure?', 'Forget');
  press(await openDialog(), 'Escape');
  expect(await esc).toBe(false);
  expect(document.querySelector('dialog')).toBe(null);
});

test('askDelete, one video: its picture, name, facts and copy line; Cancel has the keyboard; Delete answers true', async () => {
  const one = { pic: pic(), name: 'IMG_0101.MOV', facts: '2.74 GB, 20 Nov 2026', copy: 'On YouTube, Private. Checked just now.', safe: true };
  const got = askDelete('Delete it from Google Photos?', one, 'The YouTube copy stays.', 'Delete from Google Photos');
  const d = await openDialog();
  expect(d.querySelector('li').textContent).toBe('IMG_0101.MOV2.74 GB, 20 Nov 2026On YouTube, Private. Checked just now.');
  expect(d.querySelector('li .c-safe')).not.toBe(null);
  expect(document.activeElement).toBe(byText(d, 'Cancel'));
  byText(d, 'Delete from Google Photos').click();
  expect(await got).toBe(true);
});

test('askDelete: a public copy and a shared album each get their own line; no copy is said as such', async () => {
  const got = askDelete('Delete it?', { pic: pic(), name: 'A.MOV', facts: '1 GB', copy: 'It has no YouTube copy.', safe: false, shared: true, album: 'In the shared album “Family”', pub: true }, 'Text');
  const d = await openDialog();
  const lines = [...d.querySelectorAll('li .line1')].map((s) => s.textContent);
  expect(lines).toEqual(['It has no YouTube copy.', 'Anyone can watch the YouTube copy.', 'In the shared album “Family”']);
  expect(d.querySelector('li .c-stop')).not.toBe(null);
  press(d, 'Escape');
  expect(await got).toBe(false);
});

test('askDeleteMany: every video gets a row with its size and status, and the paragraph comes before the list', async () => {
  const list = [
    { pic: pic(), name: 'A.MOV', size: '2.74 GB', safe: true },
    { pic: pic(), name: 'B.MOV', size: '900 MB', shared: true, albumName: 'Family' },
    { pic: pic(), name: 'C.MOV', size: '600 MB', pub: true, safe: true },
  ];
  const got = askDeleteMany('Delete these 3 from Google Photos?', list, 'They go to the trash.', 'Delete 3 from Google Photos');
  const d = await openDialog();
  expect([...d.querySelector('.in').children].map((e) => e.tagName)).toEqual(['H2', 'P', 'UL', 'DIV']);
  expect([...d.querySelectorAll('ul.many3 > li')].map((li) => [li.title, li.textContent])).toEqual([
    ['A.MOV', '2.74 GBOn YouTube'],
    ['B.MOV', '900 MBNo copy, your choiceFamily'],
    ['C.MOV', '600 MBOn YouTubeAnyone can watch the YouTube copy.'],
  ]);
  byText(d, 'Delete 3 from Google Photos').click();
  expect(await got).toBe(true);
});

test('a click beside the box cancels, but not the second click of the double click that opened it', async () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  const got = askDeleteMany('Delete these 2?', [{ pic: pic(), name: 'A', size: '1 GB' }, { pic: pic(), name: 'B', size: '1 GB' }], 'Text');
  const d = await openDialog();
  d.click(); // at once: the double click's second half
  expect(d.open).toBe(true);
  vi.advanceTimersByTime(401);
  d.click();
  expect(await got).toBe(false);
});

test('askChoice: the first choice is chosen, a choice with a warning shows it, and the button follows the choice', async () => {
  const options = [{ value: 'private', name: 'Private', text: 'Only you.', icon: 'lock' }, { value: 'public', name: 'Public', text: 'Anyone.', icon: 'search' }];
  const got = askChoice('Who can watch it?', '1 video.', { options, first: 'private', warn: { public: 'Anyone can find it.' }, yes: (o) => `Upload as ${o.name}` });
  const d = await openDialog();
  const go = d.querySelector('.bt .btn:not(.sec)');
  const tip = d.querySelector('.vwarn');
  expect([go.textContent, tip.hidden, d.querySelector('input:checked').value]).toEqual(['Upload as Private', true, 'private']);
  d.querySelector('input[value=public]').click();
  expect([go.textContent, tip.hidden, tip.textContent]).toEqual(['Upload as Public', false, 'Anyone can find it.']);
  go.click();
  expect(await got).toBe('public');

  const none = askChoice('Who?', '', { options, yes: (o) => o.name });
  byText(await openDialog(), 'Cancel').click();
  expect(await none).toBe(null);
});

test('draw keeps the element that has the keyboard, by its name, when the page is drawn again', () => {
  const box = document.querySelector('main');
  const view = (n) => [h('p', null, `Ticked ${n}`), button('go', 'btn', `Move ${n}`, null)];
  draw(box, view(1));
  box.querySelector('[data-f=go]').focus();
  draw(box, view(2));
  expect(box.textContent).toBe('Ticked 2Move 2');
  expect(document.activeElement.dataset.f).toBe('go');
  expect(document.activeElement.textContent).toBe('Move 2');
});

test('draw keeps a keyed element that did not change, and replaces the one that did', () => {
  const box = document.querySelector('main');
  draw(box, [h('li', { 'data-key': 'a' }, 'A'), h('li', { 'data-key': 'b' }, 'B')]);
  const [a, b] = box.children;
  draw(box, [h('li', { 'data-key': 'b' }, 'B2'), h('li', { 'data-key': 'a' }, 'A')]);
  expect([...box.children].map((e) => e.textContent)).toEqual(['B2', 'A']);
  expect(box.children[1]).toBe(a);
  expect(box.children[0]).not.toBe(b);
});
