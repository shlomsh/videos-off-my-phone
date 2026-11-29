import { openPage } from '../../support/page.mjs';
import { videosOf } from '../../support/photos-site.mjs';

// Two videos this Chrome moved to the channel a day ago, both private, every byte counted while sending.
export const MOVED = [
  { key: 'AF1QipMov1', name: 'IMG_0101.MOV', size: 2_740_000_000, id: 'ytMov1' },
  { key: 'AF1QipMov2', name: 'IMG_0102.MOV', size: 1_310_000_000, id: 'ytMov2' },
];
const at = new Date(Date.now() - 86_400_000).toISOString();
export const page = openPage({
  videos: videosOf(MOVED.map(({ key, name, size }) => ({ key, name, size }))),
  stored: Object.fromEntries(MOVED.map((v) => [`upload:${v.key}`, { state: 'uploaded', id: v.id, sha256: 'a'.repeat(64), size: v.size, fileName: v.name, channel: 'UCfake', privacy: 'private', at }])),
});
for (const v of MOVED) page.yt.videos.set(v.id, { size: v.size });
