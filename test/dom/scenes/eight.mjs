import { openPage } from '../../support/page.mjs';
import { videosOf } from '../../support/photos-site.mjs';

// Eight videos of your own, newest first one day apart. IMG_0003 is the largest, IMG_0001 the newest.
export const SIZES = [1_200_000_000, 900_000_000, 3_400_000_000, 600_000_000, 2_100_000_000, 700_000_000, 1_500_000_000, 500_000_000];
export const page = openPage({
  videos: videosOf(SIZES.map((size, i) => ({ key: `AF1QipVid${i + 1}`, name: `IMG_000${i + 1}.MOV`, size }))),
});
