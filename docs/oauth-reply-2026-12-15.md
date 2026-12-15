Reply to Google's "[Action Needed] Your Google APIs Verification Request" thread (their 15 Dec 2026 12:28 message). SENT 15 Dec 2026 13:34, after the Data Access resubmit with the new video link.

---

Hello Third Party Data Safety Team,

Thank you for the review. I have fixed both points for project video-offload-515813 (project number 1052847843495) and resubmitted it in the Cloud Console.

1. Demo video: https://youtu.be/yAFSOqxXhgw (Unlisted). It now shows:
- Scope matching: the Cloud Console Data Access page lists exactly youtube.upload and youtube.readonly, the same two scopes the app requests on the consent screen.
- youtube.upload: a real upload (videos.insert) of the one video the user chose, as Private.
- Every use of youtube.readonly: channels.list (mine) to show the signed-in channel; videos.list to read the upload back and compare it with the original before any delete is offered; and channels.list (contentDetails) plus playlistItems.list on the channel's uploads playlist, to find the same video again by exact file name and size after the app's local record is cleared.
- Source account impact: the uploaded video in the same account's YouTube Studio, Private, with its file name.
- Why no narrower scope works: youtube.upload cannot read anything back, and youtube.readonly is the narrowest scope that allows these reads on the user's own channel. The app never edits or deletes anything on YouTube, so it does not request youtube or youtube.force-ssl.

2. Privacy policy: https://vomp.pdkef.com/privacy now has a section "How your data is protected" (effective 15 December 2026). It covers: no server or database; HTTPS (TLS) to Google only; a short-lived access token kept only in Chrome's memory, never on disk and never a refresh token; least-privilege scopes; records kept only in Chrome's extension storage, unreadable by websites and other extensions; video files never stored; Manifest V3 with no remote code; 30-day retention; and no human access.

Please continue the review.

Best regards,
Shlomi Shemesh
Videos Off My Phone
