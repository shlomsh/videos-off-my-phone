import { http, HttpResponse } from 'msw';
import { openPage } from '../../support/page.mjs';
import { videosOf, cid } from '../../support/photos-site.mjs';

// Thirty videos of your own over three pages of the library (ten a page), newest and largest first, so Choose (12
// a page here) needs a later page of the library only when it goes on. The address the list gives for P3 has expired
// for its picture and its video; the one for P27 still shows its picture but no longer plays.
// Google Photos gives a new address when asked for that video alone (VrseUb). `played`: each video address asked.
const PIC = 'https://photos.fife.usercontent.google.com';
export const VIDEOS = videosOf(Array.from({ length: 30 }, (_, i) => ({ key: `AF1QipP${i + 1}`, name: `IMG_03${String(i + 1).padStart(2, '0')}.MOV`, size: (31 - i) * 10_000_000 })));
export const PAGES = [[null, 'p2'], ['p2', 'p3'], ['p3', null]];
export const page = openPage({ videos: VIDEOS });
page.tokens = [];
page.played = [];
const LISTED = { AF1QipP3: 'old-AF1QipP3', AF1QipP27: 'stale-AF1QipP27' };
const row = (v) => [v.key, [`${PIC}/${LISTED[v.key] ?? v.key}`], v.at, cid(v.key), 7_200_000, 0, 0, [[1]], null, null, null, null, null, { 76647426: [v.length] }];
const answer = (id, d) => { const env = JSON.stringify([['wrb.fr', id, JSON.stringify(d), null, null, null, 'generic']]); return new HttpResponse(`)]}'\n\n${env.length}\n${env}\n`); };
page.server.use(
  http.post('https://photos.google.com/_/PhotosUi/data/batchexecute', async ({ request }) => {
    if (new URL(request.url).searchParams.get('rpcids') !== 'lcxiM') return undefined;
    const [token] = JSON.parse(JSON.parse(new URLSearchParams(await request.text()).get('f.req'))[0][0][1]);
    page.tokens.push(token);
    const i = PAGES.findIndex(([t]) => t === token);
    return answer('lcxiM', [VIDEOS.slice(i * 10, i * 10 + 10).map(row), PAGES[i][1]]);
  }),
  // An expired address: Google answers 403.
  http.get(`${PIC}/:pic`, ({ params }) => {
    const [base, size] = params.pic.split('=');
    const video = /^m(22|18)$/.test(size);
    if (video) page.played.push(params.pic);
    if (base.startsWith('old-') || (video && base.startsWith('stale-'))) return new HttpResponse(null, { status: 403 });
    if (!video) return undefined;
    return HttpResponse.redirect(`https://rr1---sn-x.googlevideo.com/videoplayback?id=${base}&itag=${size}`, 302);
  }),
  http.get('https://rr1---sn-x.googlevideo.com/videoplayback', () => new HttpResponse(new Uint8Array(2), { status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 0-1/100' } })),
);
