// Deleting, with every collaborator real: lib/photos.js in a Google Photos tab (chrome-page.mjs), lib/records.js on
// chrome.storage, lib/youtube.js signed in, and Google Photos and YouTube answered by MSW (photos-site.mjs, below).
// `calls` is put together the way app.js's trashCalls() is, from the same modules.
import { http, HttpResponse } from 'msw';
import * as photos from '../../extension/lib/photos.js';
import * as yt from '../../extension/lib/youtube.js';
import { getRecord, allMarks, allTrash, setTrash } from '../../extension/lib/records.js';
import { installPageChrome, photosTab } from './chrome-page.mjs';
import { photosSite, cid } from './photos-site.mjs';

export const CLIENT = 'client';
export const CHANNEL = 'UCmine';
export const SHA = 'a'.repeat(64);
export { cid };

/** What YouTube says about an upload that passes every check; `o` changes any part of it. */
export const ytVideo = (id, size, o = {}) => ({
  id,
  snippet: { channelId: CHANNEL, ...o.snippet },
  contentDetails: { duration: 'PT5S', ...o.contentDetails },
  status: { uploadStatus: 'processed', privacyStatus: 'private', ...o.status },
  processingDetails: { processingStatus: 'succeeded', ...o.processingDetails },
  fileDetails: { fileSize: String(size), videoStreams: [{ widthPixels: 3840, heightPixels: 2160, frameRateFps: 30 }], ...o.fileDetails },
});

/** The YouTube Data API: the signed-in channel, and videos by id from `tube.videos`. `tube.down` fails the videos call. */
function youtube() {
  const tube = { videos: new Map(), down: false, asked: 0 };
  tube.handlers = [
    http.get('https://www.googleapis.com/youtube/v3/channels', () => HttpResponse.json({ items: [{ id: CHANNEL, snippet: { title: 'Mine' } }] })),
    http.get('https://www.googleapis.com/youtube/v3/videos', ({ request }) => {
      tube.asked++;
      if (tube.down) return HttpResponse.json({ error: { message: 'Backend Error' } }, { status: 500 });
      const ids = new URL(request.url).searchParams.get('id').split(',');
      return HttpResponse.json({ items: ids.filter((i) => tube.videos.has(i)).map((i) => tube.videos.get(i)) });
    }),
  ];
  return tube;
}

/**
 * videos: what Google Photos has ({ key, name, size, at, albums }). local: chrome.storage.local to start with.
 * Returns { site, tube, chrome, calls, handlers, signIn }. Hand `handlers` to the file's MSW server.
 */
export function deleteWorld({ videos, local = {} }) {
  const site = photosSite(videos.map((v) => ({ at: Date.UTC(2026, 10, 20), length: 5000, ...v })));
  const tube = youtube();
  const tab = photosTab();
  const chrome = installPageChrome({ tabs: [tab], local: structuredClone(local), google: { flows: [], consented: true } });
  const calls = {
    getDetails: (k) => photos.getDetails(tab.id, k),
    libraryId: (k, at) => photos.libraryId(tab.id, k, at),
    itemId: (k) => photos.itemId(tab.id, k),
    trashList: () => photos.trashList(tab.id),
    marked: async (k) => (await allMarks()).has(k),
    getRecord,
    getVideo: async (id) => { await yt.getToken(CLIENT, false); return (await yt.getStatuses(CLIENT, [id])).get(id); },
    channelId: () => CHANNEL,
    entries: allTrash,
    moveToTrash: (id) => photos.moveToTrash(tab.id, id),
    setTrash,
    now: () => '2026-11-30T10:00:00.000Z',
    // The read-back is what is tested, not how long it waits between looks.
    sleep: async () => {},
  };
  return { site, tube, chrome, calls, handlers: [...site.handlers, ...tube.handlers], signIn: () => yt.signIn(CLIENT) };
}
