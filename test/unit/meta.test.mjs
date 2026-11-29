import { test, expect } from 'vitest';
import { titleFor, ownTitle, takenDay, bareName, descriptionFor, originalLine, TITLE_MAX } from '../../extension/lib/meta.js';

// 2 Nov 2026, midday in this computer's time, so the day is the same in every time zone.
const NOV2 = new Date(2026, 10, 2, 12).getTime();
const v = { fileName: 'IMG_4012.MOV', timestamp: NOV2 };

test('the date taken reads like "2 Nov 2026", in every locale', () => {
  expect(takenDay(NOV2)).toBe('2 Nov 2026');
  expect(takenDay(new Date(2026, 0, 31, 12).getTime())).toBe('31 Jan 2026');
  expect(takenDay(undefined)).toBe('');
  expect(takenDay(NaN)).toBe('');
});

test('title: words and the date taken are joined with a comma', () => {
  expect(titleFor({ words: 'Cabin weekend', date: true }, v)).toBe('Cabin weekend, 2 Nov 2026');
  expect(titleFor({ words: '  Cabin weekend  ', date: true }, v)).toBe('Cabin weekend, 2 Nov 2026');
});

test('title: no words and the box on gives the date only (the default)', () => {
  expect(titleFor({ words: '', date: true }, v)).toBe('2 Nov 2026');
  expect(titleFor({}, v)).toBe('2 Nov 2026');
  expect(titleFor({ words: '   ', date: true }, v)).toBe('2 Nov 2026');
});

test('title: words with the box off are the words alone', () => {
  expect(titleFor({ words: 'Cabin weekend', date: false }, v)).toBe('Cabin weekend');
});

test('title: never empty. No words and the box off falls back to the file name without its ending', () => {
  expect(titleFor({ words: '', date: false }, v)).toBe('IMG_4012');
  // The box is on, but the date is not known: the same fallback.
  expect(titleFor({ words: '', date: true }, { fileName: 'IMG_4012.MOV' })).toBe('IMG_4012');
  expect(titleFor({ words: '', date: false }, { fileName: 'clip.final.mp4' })).toBe('clip.final');
  expect(titleFor({ words: '', date: false }, { fileName: '.MOV' })).toBe('Video');
  expect(titleFor({ words: '', date: false }, { fileName: '' })).toBe('Video');
  expect(bareName('IMG_4012.MOV')).toBe('IMG_4012');
});

test('title: "<" and ">" are stripped, as YouTube refuses them', () => {
  expect(titleFor({ words: '<b>Cabin</b> > lake', date: true }, v)).toBe('bCabin/b  lake, 2 Nov 2026');
  expect(titleFor({ words: '<>', date: false }, { fileName: 'a<b>.MOV', timestamp: NOV2 })).toBe('ab');
  expect(ownTitle('<<>>', 'IMG_1.MOV')).toBe('IMG_1');
});

test('title: cut to 100 characters, never splitting a character in two', () => {
  const long = 'x'.repeat(150);
  expect(titleFor({ words: long, date: false }, v).length).toBe(TITLE_MAX);
  expect(titleFor({ words: long, date: true }, v)).toBe('x'.repeat(100));
  expect(titleFor({ words: 'y'.repeat(95), date: true }, v)).toBe(`${'y'.repeat(95)}, 2 N`);
  const emoji = '😀'.repeat(120);
  const t = ownTitle(emoji, 'a.MOV');
  expect([...t].length).toBe(100);
  expect(t).toBe('😀'.repeat(100));
  expect(ownTitle(`${'z'.repeat(99)} more`, 'a.MOV')).toBe('z'.repeat(99));
});

test('a title typed for one video: kept as typed, empty falls back to the file name', () => {
  expect(ownTitle('Lake at dusk', 'IMG_4120.MOV')).toBe('Lake at dusk');
  expect(ownTitle('   ', 'IMG_4120.MOV')).toBe('IMG_4120');
});

test('description: the text, a blank line, then the original file line', () => {
  expect(descriptionFor('Filmed by Dana.', 'IMG_4012.MOV')).toBe('Filmed by Dana.\n\nOriginal file: IMG_4012.MOV');
  expect(descriptionFor('  Filmed by Dana.\n', 'IMG_4012.MOV')).toBe('Filmed by Dana.\n\nOriginal file: IMG_4012.MOV');
});

test('description: with no text, only the original file line', () => {
  expect(descriptionFor('', 'IMG_4012.MOV')).toBe('Original file: IMG_4012.MOV');
  expect(descriptionFor(undefined, 'IMG_4012.MOV')).toBe('Original file: IMG_4012.MOV');
  expect(descriptionFor(' \n ', 'IMG_4012.MOV')).toBe('Original file: IMG_4012.MOV');
  expect(originalLine('IMG_4012.MOV')).toBe('Original file: IMG_4012.MOV');
});

test('description: "<" and ">" are stripped, and a long text is cut, never the line', () => {
  expect(descriptionFor('a <b> c', 'x<y>.MOV')).toBe('a b c\n\nOriginal file: xy.MOV');
  const d = descriptionFor('é'.repeat(4000), 'IMG_4012.MOV');
  expect(new TextEncoder().encode(d).length <= 5000).toBeTruthy();
  expect(d.endsWith('\n\nOriginal file: IMG_4012.MOV')).toBeTruthy();
  expect(d.startsWith('éééé')).toBeTruthy();
});
