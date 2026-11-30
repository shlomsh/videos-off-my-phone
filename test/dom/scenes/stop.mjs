import { uploadPage } from '../../support/page-upload.mjs';
// Three of your own; B1 was sent to Delete (no copy) on an earlier visit.
export const LIST = [
  { key: 'AF1QipA1', name: 'IMG_0401.MOV', size: 3000 },
  { key: 'AF1QipA2', name: 'IMG_0402.MOV', size: 2000 },
  { key: 'AF1QipB1', name: 'IMG_0403.MOV', size: 1000 },
];
export const page = uploadPage({ list: LIST, stored: {
  'mark:AF1QipB1': { decision: 'bare', at: '2026-11-29T10:00:00.000Z' },
  // Words an older version kept from the last Move: they never carry over (owner, 30 Nov).
  titleSetting: { words: 'Last move words', date: true },
} });
