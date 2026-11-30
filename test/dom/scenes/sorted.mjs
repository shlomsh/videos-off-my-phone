import { http } from 'msw';
import { openPage } from '../../support/page.mjs';
import { videosOf } from '../../support/photos-site.mjs';

// Four videos sorted in an earlier visit: IMG_0201 was sent to Move to YouTube; IMG_0203 (in the shared album
// “Family”) and IMG_0204 were sent to Delete with no copy; IMG_0202 is not chosen yet. A 1.50 GB video was deleted before.
export const GO = { key: 'AF1QipGo1', name: 'IMG_0201.MOV', size: 2_740_000_000 };
export const NEW = { key: 'AF1QipNew2', name: 'IMG_0202.MOV', size: 1_310_000_000 };
export const DEL = { key: 'AF1QipDel3', name: 'IMG_0203.MOV', size: 900_000_000, albums: [['AF1QipAlbFam', 'Family', true]] };
export const DEL2 = { key: 'AF1QipDel4', name: 'IMG_0204.MOV', size: 600_000_000 };
const at = '2026-11-29T10:00:00.000Z';
export const page = openPage({
  videos: videosOf([GO, NEW, DEL, DEL2]),
  stored: {
    [`go:${GO.key}`]: { at },
    [`mark:${DEL.key}`]: { decision: 'bare', at },
    [`mark:${DEL2.key}`]: { decision: 'bare', at },
    'trash:AF1QipOld0': { state: 'trashed', contentId: 'contentAF1QipOld0xxxxxxxxxx', fileName: 'IMG_0100.MOV', size: 1_500_000_000, at, trashedAt: at },
  },
});
// The first read of the library is held until the test lets it go, so the page can be seen while it reads.
const library = Promise.withResolvers();
export const releaseLibrary = library.resolve;
page.server.use(http.post('https://photos.google.com/_/PhotosUi/data/batchexecute', async ({ request }) => {
  if (new URL(request.url).searchParams.get('rpcids') === 'lcxiM') await library.promise;
  return undefined;
}));
