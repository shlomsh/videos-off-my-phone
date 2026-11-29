// The YouTube Data API as the page reads it (lib/youtube.js), answered by MSW: the channel, and the videos by id.
// `yt.videos` maps an id to what YouTube has; `yt.answering(false)` makes the videos call fail, as when YouTube does not answer.
import { http, HttpResponse } from 'msw';

export function youtubeApi({ channel = { id: 'UCfake', title: 'Harbor Lane Home Videos' } } = {}) {
  let down = false;
  const yt = { channel, videos: new Map(), asked: [], answering: (on) => { down = !on; } };
  const video = (id, v) => ({
    id, snippet: { channelId: channel.id, title: v.title ?? 'video', description: v.description ?? '' }, contentDetails: { duration: 'PT5S' },
    status: { uploadStatus: 'processed', privacyStatus: v.privacy ?? 'private' },
    processingDetails: { processingStatus: 'succeeded' },
    fileDetails: { fileSize: String(v.size), videoStreams: [{ widthPixels: 3840, heightPixels: 2160, frameRateFps: 29.97 }] },
  });
  yt.handlers = [
    http.get('https://www.googleapis.com/youtube/v3/channels', () => HttpResponse.json({ items: [{ id: channel.id, snippet: { title: channel.title }, contentDetails: { relatedPlaylists: { uploads: 'UUfake' } } }] })),
    http.get('https://www.googleapis.com/youtube/v3/videos', ({ request }) => {
      const ids = (new URL(request.url).searchParams.get('id') ?? '').split(',').filter(Boolean);
      yt.asked.push(ids);
      if (down) return HttpResponse.json({ error: { message: 'Backend Error' } }, { status: 500 });
      return HttpResponse.json({ items: ids.filter((i) => yt.videos.has(i)).map((i) => video(i, yt.videos.get(i))) });
    }),
  ];
  return yt;
}
