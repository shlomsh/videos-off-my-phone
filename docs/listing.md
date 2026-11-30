# Name and message

Chosen by the user on 26 Nov 2026: **Videos Off My Phone**. Repo: `videos-off-my-phone`.

## The point of the tool
Your Google storage (15 GB free) is shared by Gmail, Google Drive and Google Photos. **YouTube is not part of it.** Google's list of what uses storage has no YouTube, and its storage policy names YouTube among the services it does not apply to. So a video moved to your own YouTube channel stops using your Google storage, and stops using space on your phone once Google Photos syncs the delete.

Most people don't know this. It is the first thing the app and its listing should say.

Two more things to say every time: **free** and **open source**.

## One message (approved 29 Nov 2026)
The words for the app, store, site and video are in [message-plan.md](message-plan.md): **Free your phone.** and **Your own YouTube channel doesn't use your Google storage.** (not "doesn't count toward"). The store description to paste is at the end of that file.

- **Short description from 0.15.0** (130 of 132): Free your phone. Your own YouTube channel doesn't use your Google storage. Move big videos there, then delete them after your yes.

## Earlier draft listing text (before 0.15.0)
- **Store title:** Videos Off My Phone – Free Up Storage for Google Photos™
- **Short description** (store limit 132 characters; it is the manifest description, from 0.15.0): Free your phone. Your own YouTube channel doesn't use your Google storage. Move big videos there, then delete them after your yes.
- **Description** (29 Nov 2026, the one message of docs/message-plan.md, for the website, the video, the app and the store):

> Free your phone. Your own YouTube channel doesn't use your Google storage.
>
> Videos Off My Phone moves your big videos from Google Photos to your own YouTube channel, in full original quality, then helps you delete them. Nothing is deleted without your yes. Put it all there, private or unlisted: you choose who can watch each video, and the title and description.
>
> Free and open source. No servers, no account with us, no ads. Your videos go straight from Google Photos to YouTube, in your own browser.
>
> BEFORE YOU START
> Open Google Photos in Chrome, signed in, and keep that tab open. You can open the app from any page. Click it on a video in Google Photos to start with that video.
>
> HOW IT WORKS
> 1. Choose: your videos, biggest first. Send each one to Move to YouTube, or straight to Delete with no YouTube copy. Nothing happens yet.
> 2. Move to YouTube: one yes uploads them, and you choose who can watch. Each copy is checked against the original (size, resolution, length, day), then goes to Delete by itself.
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

- **Attribution line:** Google Photos and YouTube are trademarks of Google LLC. This app is not made or endorsed by Google.

## Words to avoid
- "YouTube" or "YT" in the name, the icon or the domain (YouTube API branding rules).
- "Unlimited" or "free storage forever": YouTube can change its rules, and there are upload limits.
- Saying the space is free the moment a video is deleted. Google Photos keeps the trash for 30 days, and Google doesn't say whether the trash still counts.

## Sources
- [How your Google storage works](https://support.google.com/googleone/answer/9312312?hl=en)
- [An update to storage policies across your Google Account](https://blog.google/products-and-platforms/products/workspace/storage-policy-update/)
