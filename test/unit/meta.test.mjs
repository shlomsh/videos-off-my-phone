// The title and description a video gets on YouTube (lib/meta.js). Pure functions, so each case is a row:
// what goes in, and the exact text that comes out.
import { test, expect } from 'vitest';
import { titleFor, ownTitle, takenDay, bareName, descriptionFor } from '../../extension/lib/meta.js';

// Midday in this computer's time, so the day is the same in every time zone.
const NOV2 = new Date(2026, 10, 2, 12).getTime();
const v = { fileName: 'IMG_4012.MOV', timestamp: NOV2 };
const LINE = '\n\nOriginal file: IMG_4012.MOV';

// ---- the date taken

for (const [why, timestamp, expected] of [
  ['2 Nov 2026', NOV2, '2 Nov 2026'],
  ['a two-digit day', new Date(2026, 0, 31, 12).getTime(), '31 Jan 2026'],
  ['not known', undefined, ''],
  ['not a number', NaN, ''],
]) {
  test(`the date taken reads like "2 Nov 2026" in every locale: ${why}`, () => {
    expect(takenDay(timestamp)).toBe(expected);
  });
}

// ---- the title from the words and the "Add the date taken" box

for (const [why, choice, video, expected] of [
  ['words and the date are joined with a comma', { words: 'Cabin weekend', date: true }, v, 'Cabin weekend, 2 Nov 2026'],
  ['spaces around the words go', { words: '  Cabin weekend  ', date: true }, v, 'Cabin weekend, 2 Nov 2026'],
  ['no words and the box on: the date only', { words: '', date: true }, v, '2 Nov 2026'],
  ['nothing chosen: the date only (the default)', {}, v, '2 Nov 2026'],
  ['only spaces are no words', { words: '   ', date: true }, v, '2 Nov 2026'],
  ['words and the box off: the words alone', { words: 'Cabin weekend', date: false }, v, 'Cabin weekend'],
  ['no words and the box off: the file name without its ending', { words: '', date: false }, v, 'IMG_4012'],
  ['the box on but no date known: the file name without its ending', { words: '', date: true }, { fileName: 'IMG_4012.MOV' }, 'IMG_4012'],
  ['only the last ending goes', { words: '', date: false }, { fileName: 'clip.final.mp4' }, 'clip.final'],
  ['a file name that is only an ending: "Video"', { words: '', date: false }, { fileName: '.MOV' }, 'Video'],
  ['no file name: "Video"', { words: '', date: false }, { fileName: '' }, 'Video'],
  ['"<" and ">" are stripped from the words', { words: '<b>Cabin</b> > lake', date: true }, v, 'bCabin/b  lake, 2 Nov 2026'],
  ['"<" and ">" are stripped from the file name', { words: '<>', date: false }, { fileName: 'a<b>.MOV', timestamp: NOV2 }, 'ab'],
  ['long words are cut to 100 characters', { words: 'x'.repeat(150), date: false }, v, 'x'.repeat(100)],
  ['long words with the date: the date is cut off', { words: 'x'.repeat(150), date: true }, v, 'x'.repeat(100)],
  ['words and the date over 100 characters are cut at 100', { words: 'y'.repeat(95), date: true }, v, `${'y'.repeat(95)}, 2 N`],
]) {
  test(`title: ${why}`, () => {
    expect(titleFor(choice, video)).toBe(expected);
  });
}

// ---- a title typed for one video

for (const [why, text, fileName, expected] of [
  ['kept as typed', 'Lake at dusk', 'IMG_4120.MOV', 'Lake at dusk'],
  ['only spaces: the file name without its ending', '   ', 'IMG_4120.MOV', 'IMG_4120'],
  ['only "<" and ">": the file name without its ending', '<<>>', 'IMG_1.MOV', 'IMG_1'],
  ['cut to 100 characters, never splitting one in two', '😀'.repeat(120), 'a.MOV', '😀'.repeat(100)],
  ['a space left at the cut goes', `${'z'.repeat(99)} more`, 'a.MOV', 'z'.repeat(99)],
  ['a long file name used as the title is cut to 100 too', '', `${'f'.repeat(150)}.MOV`, 'f'.repeat(100)],
  ['no text and no file name: "Video"', '', '', 'Video'],
]) {
  test(`own title: ${why}`, () => {
    expect(ownTitle(text, fileName)).toBe(expected);
  });
}

for (const [fileName, expected] of [
  ['IMG_4012.MOV', 'IMG_4012'],
  [' IMG_4012.MOV ', 'IMG_4012'],
  ['a<b>.MOV', 'ab'],
  ['.MOV', ''],
]) {
  test(`the file name without its ending: "${fileName}"`, () => {
    expect(bareName(fileName)).toBe(expected);
  });
}

// ---- the description

for (const [why, text, fileName, expected] of [
  ['the text, a blank line, then the original file line', 'Filmed by Dana.', 'IMG_4012.MOV', `Filmed by Dana.${LINE}`],
  ['spaces and new lines around the text go', '  Filmed by Dana.\n', 'IMG_4012.MOV', `Filmed by Dana.${LINE}`],
  ['no text: only the line', '', 'IMG_4012.MOV', 'Original file: IMG_4012.MOV'],
  ['no text given: only the line', undefined, 'IMG_4012.MOV', 'Original file: IMG_4012.MOV'],
  ['only spaces: only the line', ' \n ', 'IMG_4012.MOV', 'Original file: IMG_4012.MOV'],
  ['"<" and ">" are stripped from the text and the name', 'a <b> c', 'x<y>.MOV', 'a b c\n\nOriginal file: xy.MOV'],
  // YouTube's limit is 5000 UTF-8 bytes. The line takes 29 of them.
  ['a long text is cut to fit 5000 bytes, never the line', 'a'.repeat(6000), 'IMG_4012.MOV', `${'a'.repeat(4971)}${LINE}`],
  ['two-byte characters are cut whole, to fit 5000 bytes', 'é'.repeat(4000), 'IMG_4012.MOV', `${'é'.repeat(2485)}${LINE}`],
  ['a text that just fits is not cut', 'a'.repeat(4971), 'IMG_4012.MOV', `${'a'.repeat(4971)}${LINE}`],
]) {
  test(`description: ${why}`, () => {
    expect(descriptionFor(text, fileName)).toBe(expected);
  });
}
