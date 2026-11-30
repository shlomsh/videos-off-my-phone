import { openPage } from '../../support/page.mjs';
import { videosOf } from '../../support/photos-site.mjs';

// Step 3 with both kinds (0.16.1): two this Chrome moved to the channel a day ago, and two the owner sent to Delete
// with no YouTube copy, by his choice.
export const MOVED = [
  { key: 'AF1QipMix1', name: 'IMG_0301.MOV', size: 2_000_000_000, id: 'ytMix1' },
  { key: 'AF1QipMix2', name: 'IMG_0302.MOV', size: 1_800_000_000, id: 'ytMix2' },
];
export const BARE = [
  { key: 'AF1QipMix3', name: 'IMG_0303.MOV', size: 900_000_000 },
  { key: 'AF1QipMix4', name: 'IMG_0304.MOV', size: 700_000_000 },
];
const at = new Date(Date.now() - 86_400_000).toISOString();
export const page = openPage({
  videos: videosOf([...MOVED, ...BARE].map(({ key, name, size }) => ({ key, name, size }))),
  stored: {
    ...Object.fromEntries(MOVED.map((v) => [`upload:${v.key}`, { state: 'uploaded', id: v.id, sha256: 'a'.repeat(64), size: v.size, fileName: v.name, channel: 'UCfake', privacy: 'private', at }])),
    ...Object.fromEntries(BARE.map((v) => [`mark:${v.key}`, { decision: 'bare', at, taken: Date.UTC(2026, 10, 20) }])),
  },
});
for (const v of MOVED) page.yt.videos.set(v.id, { size: v.size });
