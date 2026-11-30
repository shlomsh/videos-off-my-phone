// The app page with uploads that really go: openPage (page.mjs) plus Google Photos' download address and bytes and
// YouTube's resumable upload from upload-world.mjs. `tube.hold = true` holds each upload's last part, so a test can
// press Stop while two are half sent; `tube.end(key)` lets one finish. What YouTube then reports for a finished
// upload is in `yt.videos` under the id the upload gave (`id-<key>`), with its size, as YouTube would list it.
import { randomBytes } from 'node:crypto';
import { openPage } from './page.mjs';
import { videosOf } from './photos-site.mjs';
import { resumable, downloads } from './upload-world.mjs';

/** list: [{ key, name, size }] in Google Photos (small sizes: the bytes are made and sent). stored: as openPage. */
export function uploadPage({ list, stored = {} }) {
  const page = openPage({ videos: videosOf(list), stored });
  const data = new Map(list.map((v) => [v.key, randomBytes(v.size)]));
  const tube = resumable((n) => list.find((v) => v.name === n)?.key);
  page.server.use(...downloads(data), ...tube.handlers);
  for (const v of list) page.yt.videos.set(`id-${v.key}`, { size: v.size });
  return { ...page, tube, data };
}
