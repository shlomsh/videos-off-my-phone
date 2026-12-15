# New OAuth demo video (v2), plan — 15 Dec 2026

Why: Google's reply of 15 Dec says the 9 Dec video (youtu.be/QhMNHrRJY4k) does not show the full use of
`youtube.readonly` or why a narrower scope will not do. It also asks for the change to be shown in the
user's own Google account, and for the scopes to match the Cloud Console.

Same method as v1 (`vomp-story-assets/demo-oauth/run.mjs` + `video/build.py`): its own Chrome for Testing
profile, never the owner's Chrome. Only Google Photos is a disclosed stand-in. Sign-in, consent, the
YouTube API, YouTube Studio and the Cloud Console are real. Captions, no voice, 1920x1080, about 2-3 min.

## Scenes (new ones marked NEW)

1. Intro card: the app, the two scopes, the stand-in disclosure.
2. NEW Scope matching: Cloud Console → Data Access, showing exactly `youtube.upload` + `youtube.readonly`
   for project video-offload-515813. Then the extension's scope list (lib/youtube.js) side by side: same two.
3. Sign-in: client ID in the address bar (enlarged), the unverified warning, consent with both scopes expanded
   ("Show all services" if folded).
4. `youtube.readonly` #1, channels.list (mine): the app shows the signed-in channel name, matching YouTube.
5. `youtube.upload`: pick the 10 s test clip, Private, upload.
6. `youtube.readonly` #2, videos.list: the read-back (processing state, size, resolution, length, date) and the
   compare with the original, before any delete is offered.
7. NEW Source account impact: open YouTube Studio → Content in the same profile; the new video is there,
   Private, titled with the file name, "Original file:" line in the description.
8. NEW `youtube.readonly` #3, channels.list (contentDetails) + playlistItems.list: the app's local record is
   lost (Chrome storage cleared, as after the 30-day clean-up or a reinstall); sign in again; the app reads the
   channel's uploads playlist and finds the same video by exact file name and size, and shows it as on YouTube.
9. NEW "Why not narrower" card: `youtube.upload` can only insert, it cannot read anything back; every read
   above is on the user's own channel; `youtube.readonly` is the narrowest scope that allows these reads;
   the app never edits or deletes on YouTube (no `youtube` or `youtube.force-ssl`).
10. Outro card: each scope, each API call, nothing leaves the browser except to Google.

## What the owner does (the rest is scripted)

- Run `node run.mjs headed` with me: he signs in to his Google account and clicks Continue on consent himself
  (Claude never types passwords). Same session covers YouTube Studio and the Cloud Console scenes.
- Watch the cut, then upload it to YouTube as Unlisted and give me the link.

## Cleanup after (each on his yes)

- Delete the test profile `demo-oauth/prof` (it holds his Google session).
- Revoke the app's access in his account; delete the test upload from YouTube.
- Keep the new video Unlisted until the review ends.

## Then

Update the demo video link in the Cloud Console (Data Access / verification form), resubmit, and reply in the
Gmail thread confirming both fixes (privacy section live at https://vomp.pdkef.com/privacy, new video link).
