# One message, four places

Plan of 29 Nov 2026, after the owner approved the 0.14.0+ start screen ("this is approved, but we need to speak the same language in the website, video, the app itself and the store page").

## The words: use these exact phrases everywhere

| # | Role | Words |
|---|---|---|
| 1 | Promise | **Free your phone.** |
| 2 | The news | **Your own YouTube channel doesn't use your Google storage.** Replaces "YouTube storage doesn't count toward your Google storage" (old app headline, store opening). |
| 3 | Proof picture | "Did you know?" with a big **0 GB** (the start screen's green card). |
| 4 | What it does | Videos Off My Phone moves your big videos from Google Photos to your own YouTube channel, then helps you delete them. **Nothing is deleted without your yes.** |
| 5 | Who can watch | Put it all there, **private or unlisted**. (Public exists; it never leads.) |
| 6 | Three steps | **Choose · Move to YouTube · Delete from Google Photos, after your yes**. From 0.16.0 (approved 29 Nov): Choose only sorts; step 2 holds the videos to move and one yes uploads them. Step lines and rollout: `docs/app-model.md`. |
| 7 | Zeros | Free · Open source · No servers · No account with us · No ads |
| 8 | Before you start | Google Photos open and signed in, in Chrome. Open the app from any page; from a video in Google Photos it starts with that video. |
| 9 | Legal | Google Photos and YouTube are trademarks of Google LLC. This app/extension is not made or endorsed by Google. |

Never: "unlimited", "free storage forever", saying space is free before the delete, speed claims, Google's colours or logos.

## Per place

### 1. App: 0.15.0 (app session builds)
- Start screen = the approved prototype `vomp-story-assets/proto/app-start/index.html` (handover v58 from the design session).
- `manifest.json` description = store summary, 130 of 132 characters:
  > Free your phone. Your own YouTube channel doesn't use your Google storage. Move big videos there, then delete them after your yes.
- Any other app string saying "doesn't count toward" says "doesn't use" instead. (Design session's list, 29 Nov: only the start screen and the manifest carry the core message; the "moved out" counter, done page, empty Delete step and no-Photos-tab texts already fit and stay.)
- `docs/listing.md` (the listing source) gets the new summary and description, so the next listing starts from the same words.
- 0.14.0 is in store review now. Uploading 0.15.0 restarts the review; 0.15.0 contains everything in 0.14.0.

### 2. Store listing (owner pastes it in the dashboard; Chrome blocks Claude there)
- Summary comes from the manifest (above).
- Description: the draft below.
- Screenshot 1: the new start screen, ready at `docs/assets/screenshot-1-start-0.15.0.png`. Screenshots 2–5: the 0.14.0 set that matches the built app, in `vomp-story-assets/store-drafts/0.14.0-draft/`.
- Small promo tile: ready at `docs/assets/promo-440x280-0.15.0.png`.

### 3. Website (this session; deploy only on the owner's yes, after 0.15.0 is published)
- The opening stays ("You know the drill": owner's rule).
- "Did you know?" beat gets the news first: "Your own YouTube channel doesn't use your Google storage. It keeps every one of them, in 4K, 60 frames a second, HDR. Free. Private or unlisted: you decide who sees them."
- The closing already says "Free your phone and put it all on YouTube, private or unlisted." Kept.
- Shared-album lines switch to the 0.14.0 wording once 0.15.0 is published (owner's rule).
- New video ID in the player when the new cut is up.

### 4. Video (this session re-cuts; the owner uploads)
- Opening name card: "Videos Off My Phone" with "Free your phone."
- New beat after Move: "Your own YouTube channel doesn't use your Google storage." with the 0 GB card.
- Closing card: "Add to Chrome" instead of "Coming soon to Chrome".
- Captions and the YouTube description updated to the same words; "Add to Chrome: <store link>".
- Uploaded as a new video; the site's player switches to it. The old one: the owner chooses Unlisted or delete.

## Order
1. Now: app session builds 0.15.0. Design session makes screenshot 1 (and the promo tile).
2. Owner: cancel the 0.14.0 review, approve the 0.15.0 store step on GitHub, paste the new description, swap screenshot 1, submit.
3. Meanwhile: this session re-cuts the video; owner uploads it.
4. When 0.15.0 is approved and published: website update and deploy (owner's yes).

## Store description (draft to paste)

> Free your phone. Your own YouTube channel doesn't use your Google storage.
>
> Videos Off My Phone moves your big videos from Google Photos to your own YouTube channel, in full original quality, then helps you delete them. Nothing is deleted without your yes. Put it all there, private or unlisted: you choose who can watch each time you move, and the titles and description.
>
> Free and open source. No servers, no account with us, no ads. Your videos go straight from Google Photos to YouTube, in your own browser.
>
> BEFORE YOU START
> Open Google Photos in Chrome, signed in, and keep that tab open. You can open the app from any page. Click it on a video in Google Photos to start with that video.
>
> HOW IT WORKS
> 1. Choose: your videos, biggest first. Send each one to Move to YouTube, or straight to Delete with no YouTube copy. Nothing happens yet.
> 2. Move to YouTube: one yes uploads them, and you choose who can watch. Each video streams from Google Photos to your channel; nothing is saved to disk. Size, resolution, length and day are then compared with the original, and what passes goes to Delete by itself.
> 3. Delete from Google Photos, after your yes: the original goes to the Google Photos trash, where it stays for 30 days. The extension never empties the trash.
>
> WHAT YOU SHOULD KNOW
> • Google Photos has no public interface for this. The extension uses the same internal web calls the Google Photos website uses, in your own open Google Photos tab, with your existing session. It never sees your password. If Google changes these calls, the extension stops and deletes nothing.
> • It can upload to YouTube and read what it uploaded. It cannot delete or change anything on YouTube.
> • A video in a shared album is deleted only after a yes to a question that says it also leaves that album for everyone in it.
> • YouTube does not give the original file back. Keep another copy of anything you can't replace.
> • YouTube has daily upload limits.
> • The steps for removing the videos from your phone are written for iPhone.
>
> By using it you agree to the YouTube Terms of Service (https://www.youtube.com/t/terms).
>
> Google Photos and YouTube are trademarks of Google LLC. This extension is not made or endorsed by Google.
