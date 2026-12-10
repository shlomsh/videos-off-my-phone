# Reply to Google's "[Action Needed] Your Google APIs Verification Request" (9 Dec 2026)

Send as a reply in the same Gmail thread (from API OAuth Dev Verification). Paste everything under the line.

---

Hello Third Party Data Safety Team,

Thank you. I have gone through the checklist for project video-offload-515813 (project number 1052847843495) and confirm the app meets it. Details:

**Home page ownership.** The home page https://videos-off-my-phone.vercel.app/ is verified to me in Google Search Console (URL-prefix property, HTML tag method, verified 7 Dec 2026). The branding check of 9 Dec still says it is not registered to me; I believe that finding is incorrect and ask for it to be reviewed.

**Scopes.** The app requests only two sensitive scopes, the same two configured in the Cloud Console and requested in the extension code:
- youtube.upload: only videos.insert for each video the user selects, with the privacy the user chooses. It never edits or deletes YouTube videos.
- youtube.readonly: only read calls on the user's own channel (channels.list mine=true, videos.list on the uploaded IDs, playlistItems.list on the channel's own uploads playlist) to confirm the upload is complete before the app offers to delete the original. youtube.upload alone cannot read this back, so no narrower scope works.
Both features are live and user-facing. The app requests no restricted scopes and uses no Google Photos API, Workspace API or Data Portability API.

**Demo video.** https://youtu.be/QhMNHrRJY4k (Unlisted). It shows the OAuth client ID in the address bar, the sign-in, the consent screen with both scopes, a real Private upload with youtube.upload, and youtube.readonly reading that upload back from the user's own channel (processing state, size, resolution) and comparing it with the original. The Google Photos library in the video is a disclosed local stand-in; the sign-in, consent, API calls and upload are real.

**App access.** The app is a free Chrome extension with no account, no login of its own and no payment: https://chromewebstore.google.com/detail/imkmnploomooalicacgniiicblmfclka (install, click the toolbar icon, sign in to YouTube from the app). No test credentials are needed.

**Privacy policy.** https://videos-off-my-phone.vercel.app/privacy states what Google user data is accessed and why, how it is used, that it is not shared or sold to anyone, how it is protected (it stays in the user's own browser; the app has no server), how long it is kept and how to delete it, and that use of data from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements. The app has no ads, no analytics and no AI/ML use of user data.

Please continue the review. Happy to answer any questions.

Best regards,
Shlomi Shemesh
Videos Off My Phone
