// Public identifier of this app at Google, not a secret. Never shown in the interface.
export const CLIENT_ID = '1052847843495-4brootbotbqepuhf2cjmnio4nra3ime3.apps.googleusercontent.com';
// Shows "Free and open source" on the start page. Turn on once the repo is public.
export const OPEN_SOURCE = true;

// Where the privacy policy is published.
export const PRIVACY_URL = 'https://videos-off-my-phone.vercel.app/privacy';

// False in this unpacked copy; tools/pack-store.sh sets it to true in the Web Store zip.
// Shows "Switching to the Web Store version?" in the account menu only while false.
export const STORE_BUILD = false;

// v60, the shared album's name in step 3. False (B, the owner's choice, 29 Nov 2026: "shared album - B. the
// intent was never to delete shared album, just to notify the user as a warning it is a part of a shared
// album and will be removed from there as well"): the name only, with no link and no album-list read.
// True (A) would make the name a link, read from the album list once per visit.
export const ALBUM_LINKS = false;
