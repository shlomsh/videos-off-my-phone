import { openPage } from '../../support/page.mjs';
import { videosOf } from '../../support/photos-site.mjs';

// No Google Photos tab is open. From an earlier visit: IMG_0301 was stopped half sent (YouTube holds part of it),
// IMG_0302 is on the channel, not compared with Google Photos yet; IMG_0303 is on it too, but its upload broke off
// before it was checked from start to end (no hash); IMG_0304 was moved to another channel.
export const HALF = { key: 'AF1QipHalf1', name: 'IMG_0301.MOV', size: 2_000_000_000 };
export const UP = { key: 'AF1QipUp2', name: 'IMG_0302.MOV', size: 1_000_000_000, id: 'ytUp2' };
export const BROKE = { key: 'AF1QipBroke3', name: 'IMG_0303.MOV', size: 800_000_000, id: 'ytBroke3' };
export const OTHER = { key: 'AF1QipOther4', name: 'IMG_0304.MOV', size: 700_000_000, id: 'ytOther4' };
export const SESSION = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=Shalf';
const at = new Date(Date.now() - 3_600_000).toISOString();
export const page = openPage({
  photosOpen: false,
  videos: videosOf([HALF, UP, BROKE, OTHER]),
  stored: {
    [`upload:${HALF.key}`]: { state: 'sending', sessionUri: SESSION, size: HALF.size, fileName: HALF.name, channel: 'UCfake', privacy: 'private', at },
    [`go:${HALF.key}`]: { at, started: true, who: 'private' },
    [`upload:${UP.key}`]: { state: 'uploaded', id: UP.id, sha256: 'a'.repeat(64), size: UP.size, fileName: UP.name, channel: 'UCfake', privacy: 'private', at },
    [`upload:${BROKE.key}`]: { state: 'uploaded', id: BROKE.id, sha256: null, size: BROKE.size, fileName: BROKE.name, channel: 'UCfake', privacy: 'private', at },
    [`upload:${OTHER.key}`]: { state: 'uploaded', id: OTHER.id, sha256: 'b'.repeat(64), size: OTHER.size, fileName: OTHER.name, channel: 'UCother', privacy: 'private', at },
  },
});
for (const v of [UP, BROKE]) page.yt.videos.set(v.id, { size: v.size });
