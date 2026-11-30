# Videos Off My Phone: before an official release

## Your priorities (26 Nov 2026)
1. Get the official Chrome Web Store listing and Google sign-in going for public use; improve afterwards. (Its own session, working in your Chrome.)
2. Run end-to-end tests in your own Chrome, to see it works as expected. (Here, now that 0.11.0 is installed.)
3. Bug fixing and polish.

**Submitted for review on 26 Nov 2026: version 0.11.2, Pending review, manual publish.** After approval, publish within 30 days or it expires. Don't upload a new package while it is in review unless you want to restart the review; 0.12.0 goes up afterwards as its own upload.

Store draft created (26 Nov 2026). Item ID `imkmnploomooalicacgniiicblmfclka`; its sign-in redirect is `https://imkmnploomooalicacgniiicblmfclka.chromiumapp.org/`. The store refuses a manifest `key`, so build uploads with `npm run pack`. The local copy keeps its old ID until you choose how records carry over (backup file, or finish first).

Note for 1: the extension ID is pinned by `key` in manifest.json, and the Google sign-in client is tied to that ID. A Web Store item usually gets its own ID, so the sign-in setup may need a change for the store version.

Last updated: 26 Nov 2026. 0.13.1 pushed for the store (Unlisted, new listing text). 0.13.0 was submitted, then its review cancelled to send 0.13.1 in one review (your choice, 26 Nov 2026).

## 0.16.1 (30 Nov 2026): replaces 0.16.0 in store review
The owner tested 0.16.1 in his Chrome on 30 Nov ("yes looks good"); 0.16.0's review is cancelled and 0.16.1 goes to review in its place (the store allows one version in review at a time). Approved by the owner on 30 Nov ("approved", relayed by the release session); the design session's spec is proposal-0.16.1-no-copy.md. He chose the chips footer with Undo, not "Move 4 to YouTube instead".

### Step 3: "no copy" is a choice, and the footer's numbers add up
His three comments on step 3:
- "the no youtube copy text in read looks like an error but this is my own choice"
- "put back in choose, although true, something like undo skip youtube backup or something like this might be better phrasing"
- "also the fact that 6 and 4 are 2 different numbers and the distinction is not clear"

What changed:
- A step-3 tile with no YouTube copy says "No copy, your choice" in grey with a new skip mark, not "No YouTube copy" in red. The same goes for each row of the delete question and for the end of the tick's screen-reader label ("…, no copy, your choice"). Every no-copy video in step 3 is there by his choice, so nothing in step 3 is red. "On YouTube" stays green.
- The footer splits the ticked count: "6 of 6 ticked:" then "✓ 2 on YouTube" and "↷ 4 with no copy". The two numbers add up to the one on "Delete 6 from Google Photos, …", which is unchanged and the only button with a number. A chip with 0 is not shown. With nothing ticked it says "0 of 6 ticked." as before.
- "Undo" sits in the no-copy chip (screen readers: "Undo no copy for these 4", or "…for this one"). It does what "Put N back in Choose" did: the ticked no-copy ones go back to Choose, with the bar "4 put back in Choose." and its Undo.
- Removed: the note "The N on YouTube stay in Delete." and the outlined "Put N back in Choose" button.
- The step-3 player, for a no-copy video: "Back to Choose" is now "Undo no copy", with the same action.
- On a narrow window the counts take their own full-width row, wrapping only between chips, and Delete goes full width below.
- Unchanged: the Delete button, the bar after Undo, the delete question's paragraph, step 1's "Send N to Delete, no copy" and "In Delete, no copy", and the "X of N ticked." said to screen readers.

### Move: the title starts from the Google Photos file name, every time
His words, testing 0.16.1 on 30 Nov: "the title is still being carried over from previous video instead of the google photos file name" (his first report was "video name is stuck on …").
- Nothing carries over from the last Move. The words and the "Add the date taken" box are no longer remembered, and the words 0.16.0 and older kept in this Chrome are forgotten at the next Move.
- Each video's title is its file name without the ending ("IMG_4012"), unless the user types words or ticks "Add the date taken" in "Title and description". The box starts unticked.
- The Move dialog's row says "Title: the file name, like “IMG_4012”." (new words, for his OK). Typed words and the date work as before, and "Titles, one by one" is unchanged.
- Tests: move-dialog (the default is the file name; ticking the box alone gives the date), stop-step2 (a scene holding old saved words: the dialog shows the file name and the saved words are removed). The stop-step2 change fails on the unfixed 0.16.1 and passes on the fix. Gate: 1258 passed, 2 expected fails, lint clean.

### Tests (30 Nov 2026, on main with 0.16.1 in extension/)
- `npm test`: 39 files, 1257 passed and 2 expected fails (main had 1251 and 2). `npm run lint`: clean.
- New: test/dom/step3-no-copy.test.mjs (5 tests, scene test/dom/scenes/mixed.mjs with 2 moved and 2 no-copy). It covers the grey status, the skip mark and the tick labels; the chips for both kinds, one kind and none; Undo's label; Undo and the bar's Undo; and the player's "Undo no copy". All 5 fail on 0.16.0 and pass on 0.16.1. There is also a words test for the new words.
- Updated to the new words: choose-to-delete, delete-moved, dialogs and sorted.
- Not checked by eye here (no Chromium). The design session checks the wide and phone layout against its approved pictures.

### Not in 0.16.1
- Picking his own tab when two Google accounts are open (two-tabs Part 2, w4). It needs his yes for a read-only look at a real Google Photos page first. 0.16.0 already keeps every choice in that case.

## 0.16.0 (29 Nov 2026): built, not pushed
0.16.0 is the next release: everything built as 0.15.0 (below), plus the new step 2. 0.15.0 is never released on its own (owner: "fold it into 0.16 definitly"). The store reasons ("alarms", scripting) and the commit list carry over from 0.15.0.

### The new step 2
The new step 2 (owner, 29 Nov: "1 is choose, 2 should include those marked to be moved , 3 are those which should be deleted either skiping upload or uploaded safely"; "aim for a new version 0.16 including the workflow change i requested"). Words approved by the owner: "Approve A and B" (docs/app-model.md). They are all in ui/text.js (READY, COUNTER), to change in one place.
- "Move to YouTube" in Choose (the player's button and the grid's "Move N to YouTube") now sends the videos to step 2. No question and no upload yet. The player shows the stamp "Sent to Move to YouTube" and the note "Sent to Move to YouTube: <facts>. It uploads after your yes in step 2." with Undo. The lines "Ticked to move. Press again to untick." and "Not ticked any more." are gone. "Skip YouTube, send to Delete" is as before.
- In Choose such a video is faded, "In Move to YouTube" ("Going to YouTube" stays for one uploading or checking).
- Step 2 lists them: "N videos are ready to move.", each tile "Ready to move", the step pill "N to move" (after "Stopped", and only while nothing uploads; the % stays while uploading). With other videos there too, the top heading stays and the ready ones get that sentence as their own heading.
- One button, "Upload N to YouTube" (A: step 1 names a step, steps 2 and 3 name the act): N is the ready ones plus any stopped ones. The "Who can watch them on YouTube?" question asks only about the ready ones; stopped or half-sent ones carry on with their earlier choice. With only stopped ones it is Stopped and Continue, as before.
- "Put them back in Choose" works for the ready ones too, with Undo. The player's Move is a press now, not a toggle; Undo and "Back to Choose" / "Put them back in Choose" are the way back.
- Step 3's "Move to YouTube first" sends the video to step 2: "It is in step 2 now, ready to move."
- Kept like a Delete choice (`go:` in this browser's storage), so a reload keeps them; "Remove access" with everything forgotten forgets them too.
- The "Who can watch" question names the act too (asked for by the homepage session after the owner's look, under A, no new words): its button is "Upload 1 as Unlisted", "Upload 3 as Private" (was "Move N as …"). With one video: "Who can watch it on YouTube?", the public warning "…watch it.", and "Put it back in Choose"; with more, "them" (v45–49).
- Owner's report on 0.16.0: the title of the previous video stayed in the title box of the next one. Cause: v50 remembers the title words and the date box in this Chrome for the next Move ("the next Move remembers the words", in v50's own stand-in check), so words typed for one move show on the next video. Not changed: waiting for the owner's choice, through the homepage session. Change opens and the words can be edited (stand-in check).
- Owner's report on 0.16.0: "i have accidently closed the google photos tab … a simple user sees this video stuck and has no clue there is something wrong". With no Google Photos tab (or a signed-out one), the player's picture now says the approved v59 reason ("No Google Photos tab is open." / "Google Photos is not signed in.") with "Open Google Photos", instead of "It did not play here." Once the tab is back, the play button comes back by itself. No new words.
- A known gap closed (homepage session: covered by the owner's "fix all the known issues"): a video deleted here with no YouTube copy could come back to Choose as a plain tile if Google Photos still listed it, on a later read of the list or after a reload. Now any video this app read back from the trash is shown again only if Google Photos says it is out of the trash (restored); otherwise it stays out, the log says so, and the header counter stays right. No new words.
- A video with no YouTube copy in a shared album (homepage session, 29 Nov, under the owner's 28 Nov rule "they can be deleted like the others, after a yes"): step 3 now reads its albums too, so its tile says "In the shared album “…”. Deleting this video takes it out of the album for everyone.", and the one- and several-video questions name the album, as for one on YouTube. After that yes it is deleted. Cause: v58 left these as they were ("Bare videos are unchanged"): their albums were never read, so nothing warned, and the final check refused any shared album without saying so on the tile. Albums that cannot be read still hold: nothing is deleted. Also from the step-3 player. No new words.
- B: the header counter says "<N GB> out of Google Photos" (was "moved out"), its label "<N GB> out of Google Photos by this app, N videos. Google Photos empties its trash after 30 days.", and the finished screen "<N GB> out of Google Photos so far". The account menu has no such line.
- The three step lines of docs/app-model.md are in README.md, docs/listing.md and docs/store-submission.md (the store description), docs/home.md; docs/verification.md's demo step 6 now sends the video to step 2, then "Upload 1 to YouTube", Private. The site and docs/message-plan.md are the homepage session's.
- Choices made without new words: the grid's Move goes straight to step 2 (no bar); while ready ones are in step 2, its Upload button takes the place of the quiet "Proceed with Delete" link (was "Go to Delete" before 0.16.0); a ready tile opens the pair view, as other step-2 tiles do.

### The flow review (29 Nov 2026), fixed in 0.16.0
The owner asked for one review of every flow ("instead of me encountering one bug after the other it seems best at this step that you spin a subagent to review all the available flows"). The findings are in internal notes (not in the repo); the homepage session gave GO for every P1 and P2 item, with existing words only, plus the renames under A (item 29). Stand-in checks (shot60, shot61, and the updated shot45/50/57) cover items 1–4, 6–9, 12–16, 20–22, 25, 26, 28 and 29 (16 only while nothing uploads). Items 5, 10, 11, 17, 18, 23, 24 and 27 are code changes read through and covered by the unit tests where they touch lib/, with no stand-in check yet.
- 1. Step-2 choices are kept until each video has an upload record: after a Stop, the daily limit, a failure or a reload they stay in step 2 (stopped or failed), with who can watch and the title words saved.
- 2. At a Stop or the daily limit the next one, never started, waits as "Stopped" and is counted in Continue, not "Did not upload".
- 3. A video already in the Google Photos trash (deleted elsewhere) is checked first, before the yes: "It is already in the trash.", and it leaves step 3. Back to Choose and a second tab of the app never bring a trashed video back.
- 4. Every "Needs a look" has a way on: missing, rejected or deleted on YouTube gives "Upload to YouTube again" and "Do not move it"; a fact that differs gives "Do not move it" and YouTube Studio. "Do not move it" keeps the video in Google Photos ("Stays in Google Photos").
- 5. Paused for sign-in has Stop; a tile shows "Paused at N%" only while its part has not moved.
- 6. With several Google Photos tabs, the signed-in one is used. A saved choice is erased only when Google Photos confirms the video is gone (not found, or in the trash), never because a list read did not show it.
- 7. Every Google Photos read has a 20 s limit. A tab that does not answer says "Google Photos did not answer properly." (existing words), not "No Google Photos tab is open.".
- 8. Opened from a video's page: the `?key` is used once and dropped, and a video in the trash or deleted here is not opened again.
- 9. After a reload, step 2 reads its choices at the start ("Reading your videos…" / "Open Google Photos first."), and its pill counts them.
- 10. After the daily limit or three failures in a row, the copies are still compared while the notice is up.
- 11. A failed Google Photos read for a copy is tried again (after 30 s, and when Google Photos is signed in again).
- 12. "Try again" stays beside "Upload N to YouTube" when YouTube did not answer.
- 13. YouTube "done" without the size or picture size reported yet stays with YouTube and is asked again, not "Stays in Google Photos".
- 14, 15. A ready tile's view says "Ready to move" with "Upload 1 to YouTube" and "Back to Choose" (with Undo). After the grid's Move, the bar "Sent to Move to YouTube" has Undo.
- 16. The step-3 pill and its heading agree while uploading.
- 17. Step 1 shows "N+ videos" while more can be read, and "0 so far" instead of "Nothing left".
- 18. "Read more videos" works while an upload runs.
- 20. After the player's last answer, and after Back, the Undo bar stays.
- 21. "Finish first" counts the videos waiting in step 2 ("N videos are ready to move.") and step 3 ("N videos are ready to delete.").
- 22. With Google Photos closed or signed out, the grid's Move stays Move: it only sorts.
- 23. A cancelled Switch channel while signed in no longer says "You are not signed in yet.".
- 24. The combined upload bar no longer counts failed or stopped videos as done.
- 25. Replaced by option A (below): "Tick all N" ticks the whole list, and the 6-per-yes limit is gone.
- 26. The several-video delete question names each row's shared album, as the tile does.
- 27. No content id, a changed name or size, or the app busy in another tab: found before the question opens.
- 28. "It is not there" puts the video back in Choose without a tick.
- 29. Renames under A: "Uploading N videos to YouTube", "Upload to YouTube again", "For the N you upload now.", "What is left waits in step 2.", the checking screen's grey button is "Delete from Google Photos" (not "Deleting"), and the done page's "Next video" is "Back to the list". "You choose each time you move." stays.
- Not changed, waiting: 19 (Largest first and Read more: a choice), the plural sentence of 26 (new words), A to D (words or a rule), E (a report), the remembered title words (the owner's answer).

### After the review: stale pages and the stuck player (29 Nov 2026), built in a copy, not in extension/ yet
The owner reported stale pages. A full refresh audit followed (every action against every view; internal notes, not in the repo); every NO cell there is fixed, with existing words. Built in scratchpad/build016. extension/ was put back on the stable build (base016pre) after a review edit broke it mid-edit; it changes again only on the homepage session's word, with a green build.
- The player stuck on its clock, or "Google Photos has no preview of this one." after a while (owner's reports): Google Photos' picture and play addresses expire. Shown in the stand-in, where addresses now expire after a set time and Google Photos answers slowly. An address older than 40 minutes, or one that fails, is read again for that one video before anything is said; the same for the pictures. Each next video plays in about 1.3 s (5 s with a slow Google Photos), 1 s of it the moment after the answer. A failed preview has "Try again". Uploads read their own download address each time, so they were not affected (checked).
- The empty step 3 after a delete of 6, with 2 more waiting (owner's report): a chosen video not read yet was looked for only once a visit. Now each is looked for until it is found, again every 30 s, also while an upload runs. Step 3 says "Reading your videos…" meanwhile, the done page's "Back to the list" goes back there, and pill 3 counts them.
- Choose: a page holds 18 (or 12) videos still to sort; faded ones stay where they are (owner: "Keep them faded") and do not fill a page; once a page has its 18 to sort, the next tile starts the next page. A page short of them reads on by itself, also during an upload. The player reads on too, and says "That was the last one." only when the whole library is read.
- Another tab of the app: its choices and uploads show in this tab at once.
- A Google Photos tab that does not answer: "Google Photos did not answer properly. Try again in a moment." (existing words), never a lost or closed tab. The notice goes when the tab answers again.
- Buttons that are kept as the page redraws act on what is shown when pressed: step 3's "Put N back in Choose", and a ready video's "Back to Choose" and "Upload 1 to YouTube".
- Review fixes corrected: "Do not move it" after a failed upload goes back to Choose again (item 1 had kept its step-2 choice); a paused tile says "Paused at N%" once its part stops (item 5).
- Stand-in suites: shot60 to shot64 (new), and shot45/50/57 updated.

### The owner's items of 29 Nov evening, built in the same copy (build016), not in extension/ yet
Words and behaviour as the homepage session passed them; the look from the design session's specs (approved: "approve the design with that agent").
- Step 3, option A (owner: "tick says only 6 although there are 2 pages", "saying 6 of 8 would help, and also an option to choose all 8"): "Tick all N" names and ticks the whole list, every page; the footer says "X of N ticked."; one yes deletes every ticked video. "Up to 6 at a time." and "Look at every page first." are gone. The question lists every ticked video (picture, size, status, and the shared album's name as plain text in <bdi>, "and N more"); only its list scrolls, so the heading, the paragraph and the buttons stay in view. After a delete, what is left fills page 1 at once.
- Step 3's footer: beside "Put N back in Choose", "The 1 on YouTube stays in Delete." / "The N on YouTube stay in Delete." when the ticked ones mix videos on YouTube and with no copy (owner: "Yes, add it").
- "Go to Delete" is "Proceed with Delete" everywhere (step 2's button, the quiet link "Proceed with Delete: N from before", step 1's bar). Step 2's "Choose videos" is "Continue choosing", and beside "Proceed with Delete" there is a quieter "Continue choosing" that opens step 1 (owner: "Yes, both").
- Step 1's "Show" is a two-option toggle, Largest first | Newest first (owner: "the dropdown and cheveron looks bad"): a radio group, arrow keys, 44 px, no chevron or floating menu.
- Tile pictures keep one shape in every grid, whatever the text under them (owner: "the video thumbnail size jumps around with the text size"): 16:9 in steps 1 and 2, 2:1 in step 3, 5:4 on a phone; the text takes the extra lines. In a short window step 1 and step 2 now scroll inside the step instead of shrinking the pictures.
- Append, don't reorder: while step 3 is on screen, and while step 2 uploads, a video that arrives joins the end; nothing ticked or running moves. Coming back to the step sorts it again.
- Stand-in suite: shot65 (new); shot45/50/57 updated for the new words.

### Also in 0.16.0: the work built as 0.15.0 (never released on its own)
The v58 start screen and one message for the app, website, video and store (docs/message-plan.md). The owner's words, relayed by the homepage session: "this is approved, but we need to speak the same language in the website, video, the app itself and the store page … then release a new version, apply to the store and update the store messaging". It contains everything in 0.14.0.
- Start screen (v58): "Free your phone.", the Google Photos ready line (checked in the photos.google.com tab before the YouTube sign-in, and updated by itself), "Sign in to YouTube", the tip, the five facts, and the storage picture with the 0 GB card. Anybody and Instrument Sans are bundled in extension/fonts (OFL), and the six drawn tiles are in extension/art.
- Manifest description, which is also the store summary (130 of 132 characters): "Free your phone. Your own YouTube channel doesn't use your Google storage. Move big videos there, then delete them after your yes."
- "doesn't count toward" is now "doesn't use" (start screen, README, docs/listing.md).
- v59, Google Photos in the account menu (owner: "Approve with dot"): a row under "Signed in to YouTube", with a tick for "open and signed in", or "not open" / "not signed in" with "Open Google Photos". An amber dot shows on the avatar while it isn't ready. The ready check now always runs.
- Step 2 waits for Google Photos (owner's report "this screen seems stuck on comparing"; words approved: "Approve the words"). With no Google Photos tab, or a signed-out one, the copies can't be compared, but step 2 used to say "Comparing…" forever (0.14.0 too). Now it says "Waiting for Google Photos." with the reason; the tiles and the pill say "Waiting"; the foot says "Google Photos is not open." or "Google Photos is not signed in." with "Open Google Photos". It starts comparing by itself once Google Photos is ready. The pill says "Comparing" when it really is comparing.
- v60, the shared album's name in step 3 (owner's choice, B: "shared album - B. the intent was never to delete shared album, just to notify the user as a warning it is a part of a shared album and will be removed from there as well"): the tile and the one-video question name the album, as a warning: "In the shared album “Family”. Deleting this video takes it out of the album for everyone." The album is named, not linked, and the album list is not read. The name comes from the video's own details, already read for the shared-album check.
- The step-3 tile line reworded (owner: "Yes, change it"), so it cannot be read as deleting the album. One album: "In the shared album “X”. Deleting this video takes it out of the album for everyone." Two or more: "In the shared albums “X” and N more. Deleting this video takes it out of them for everyone." No name known: "In a shared album. Deleting this video takes it out of the album for everyone." The questions, the step-2 reason and the logs are unchanged.
- Step 3 at narrow widths (900 px and less): the tile line had been squeezed beside the size and clipped to nothing (already before this change, with A too). It now has its own full-width row and wraps; the tile grows to fit it, and a long album name is cut inside the tile. A stand-in check at 390 px confirms every tile line wraps, stays inside its tile and shows the end of its sentence.
- The player's play button stuck on its clock (owner's report, 29 Nov: "it switches to the next video which then shows a mouse icon of running and then something seem to crash, then i see this which is not clickable"; and "i can still click on the "move to youtube" button but the page looks stuck"). After Move to YouTube, the next video asks the Google Photos tab for its play address, then loads it. Nothing limited that wait, so a part that never answered kept the grey button with the clock and the busy pointer for good. One such cause was reproduced on stand-ins: a frozen Google Photos tab (Chrome freezes tabs left in the background). Whether it was the owner's cause is not known yet; the extension card's Errors text will tell. Now, from the clock to a playing video, it takes at most 20 seconds; otherwise it says "It did not play here." with "Open in Google Photos" (existing words). The same applies to a video that arrives and then stalls. The arrows, Move and Skip work all along. A press on Move or Skip counts only for the video on screen: a press from a button drawn for another video (as when the screen is behind) ticks nothing. Stand-in checks: the owner's path (a video playing, back one, Move, on to the next), a play address that answers, a slow one, a move on while it is still asked for, one that never answers, a frozen Google Photos tab (stuck for good before the fix, 20 s after), a refused video, a stalled video, a press meant for another video, and no error thrown in the page.
- Step 3 pictures, one shape (asked for by the homepage session after the owner's look, no word change): in a row, a tile with more lines of text used to get a shorter picture. Now every picture has a fixed shape (2:1, 5:4 below 600 px), so a row's pictures are the same height; the text under each takes the extra lines, with the size and "On YouTube" level across the row. In a short window (1280 x 720) the list scrolls, as step 2's does, instead of the pictures shrinking. Stand-in checks at 1280, 900 and 390 px, with a 1-line text beside a 3- to 5-line one.
- Step 3 at 901 to about 1100 px: a long shared-album name ran past the tile's edge and cut off the end of the sentence (found by the new stand-in check at 1000 and 1100 px). The name is now cut with … inside its column at every width, its quote marks with it; no word change.
- Known issues fixed before release (owner: "no rush for 0.15, lets fix all the known issues before it is released"; the list was sent to the homepage session, which asked for these):
  - Step 1 with a signed-out Google Photos tab: the reason beside the buttons, the tile note and the notice footer now say "Google Photos is not signed in." (the approved v59 words), and "Open Google Photos" shows that tab instead of opening a second, signed-out one.
  - The 30-day rule, also when the app is not opened: once a day and at each Chrome start (the new `alarms` permission), and when the app opens, YouTube details not read again for 30 days are forgotten (records.js forgetStale); the channel kept for signing in too, so the next visit asks to sign in. The quiet re-check on open now runs from 25 days, so someone who uses the app keeps their links. Access taken back on Google's own permissions page is covered by the same rule: nothing can be read again, so everything goes within 30 days.
  - The known gap is closed, at a cost: a copy found again (its choice of who can watch was forgotten with the YouTube side) is judged by YouTube's own status of that copy, read just now. "Seen by" says "Fine", and the delete question says "On YouTube, Unlisted/Public…", with "Anyone can watch the YouTube copy." for Public, now also under each Public video in the several-videos question. No new words. A copy whose choice is still kept is still held when it became less private. The cost: once the choice is forgotten (Remove access, 30 days unused), a copy made less private outside the app is no longer stopped; the delete question, which shows each copy's visibility, is then the only guard.
  - "Do not move it" beside "Try again" for an upload that did not arrive (E18, approved 25 Nov 2026: "Yes, add both"): it goes back to Choose without a tick. A half-sent one is asked about first, as "Put them back in Choose" and the upload queue do: YouTube holds part of it, the record is dropped; YouTube has all of it, it stays; YouTube no longer knows the upload, it is "Please look"; YouTube does not answer, nothing changes and the footer says "This did not work. YouTube did not answer. Nothing is confirmed right now." Nothing is deleted anywhere.
- `ALBUM_LINKS` in extension/config.js is false (B). The link code (A: the name as a link, from a read of the album list) stays behind that switch, off, with its stand-in test kept for the off-switch.
- Store dashboard, Privacy practices: a reason for the new `alarms` permission is in docs/store-submission.md; paste it in step 2 below.
- [ ] Privacy page and the store's privacy answers: with B nothing new is read for v60. The homepage session handles the page's shared-album wording ("From version 0.15.0").
- Also in 0.16.0 (30 Nov 2026):
  - Full rows in Choose (owner: "Yes, full rows"): a page holds 18 tiles (12 in a narrow window), faded ones included, so rows are always full. Faded ones stay where they fall; a page with some has fewer left to sort.
  - Two Google Photos tabs: when another Google Photos tab is signed in too (maybe another account), a saved choice is never forgotten because one tab does not know the video. It is asked again later.
- Tests (30 Nov 2026): the old Chromium stand-in suites are replaced as the gate by Vitest + jsdom (owner: "run of all tests can not take more than a few minutes"). 1253 tests in about 4 s, including 2 known gaps marked as expected fails; landmines lint clean; CI installs the packages and runs the tests and lint. See docs/testing.md.
- Known gaps, for 0.16.1 (owner: "Yes, fix in 0.16.1"): with another account's Google Photos tab signed in, the app may still read that tab (step 3 then says "Reading your videos…" until it is closed); and with his own tab signed out while another account's is signed in, saved choices are erased (nothing is deleted). The fix for both is to recognise his account.

### The owner's clicks for 0.16.0, in order
1. Web Store dashboard (Package): cancel the 0.14.0 review. Wait until it shows Draft; the listing can be edited again.
2. Store listing, then save the draft (don't submit there):
   - Description: paste the block under "Description" in docs/listing.md, without the "> " marks.
   - Screenshots: replace all five with docs/assets/screenshot-1-start-0.16.0.png, screenshot-2-choose-0.16.0.png, screenshot-3-two-at-a-time-0.16.0.png, screenshot-4-check-0.16.0.png and screenshot-5-ask-0.16.0.png, in that order.
   - Small promo tile: docs/assets/promo-440x280-0.16.0.png.
   - The summary comes from the package (manifest description), so there's nothing to paste for it.
   - Privacy practices: paste the new **alarms** reason from docs/store-submission.md into its field (0.16.0 asks for this permission, new since 0.14.0).
3. Say "push": main is pushed, and the Release workflow runs the tests, tags v0.16.0 and builds the zip.
4. GitHub, Actions, the Release run: Review deployments, tick chrome-web-store, then Approve and deploy. This uploads 0.16.0 and submits it for review. If the dashboard still shows listing changes not submitted, press Submit for review there.
5. When Google approves it: press Publish in the dashboard.
- If the workflow can't upload, use the zip attached to the GitHub release v0.16.0 (built by CI from the pushed commit). The old local dist/videos-off-my-phone-0.16.0-store.zip is stale: never upload it.
- [ ] Push and the store step: only on the owner's own yes.
- [ ] Try it on the real account: the start screen and the menu with Google Photos open, signed out and closed; step 2 with no Google Photos tab; a shared-album video in step 3 names its album, with no link (looking only, no delete needed). 0.16.0: Move to YouTube in Choose puts a video in step 2 with no upload; a reload keeps it; "Put them back in Choose" brings it back (no upload needed for these).

## 0.14.0 (28 Nov 2026), first built as 0.13.2: sent for review
v56 two at a time in step 2 (approved: "Yes, approve v56"; "Yes, 0.13.2") and v57 choose many at once: Shift-click, Shift+Space, "Tick all on this page", "Tick all N" in step 3, still up to 6 per yes (approved: "Yes, approve v57"; "Yes, 0.13.2"). 195 unit tests and 667 stand-in end-to-end checks pass.
- 0.13.1 was approved and published on 28 Nov 2026 (Unlisted). 0.13.2 was tagged on GitHub but never reached the store; at the owner's wish the same code goes out as 0.14.0.
- Also in 0.13.2 (owner's direct words, 28 Nov 2026): Cmd-click, Shift-click anywhere on a tile and a mouse drag to tick, in Choose and Delete; a moved video in a shared album leaves step 2 and goes to Delete, deletable only after a yes that warns it leaves the album for everyone (replaces v55/v55a). 203 unit tests and 685 stand-in end-to-end checks pass.
- Store listing: the shared-album bullet must be replaced in the dashboard before submitting (docs/store-submission.md). The live privacy page still says shared-album videos are never deleted.
- [ ] Try it on the real account: two uploads at once, Cmd/Shift-click and drag, a shared-album video in Delete.

## 0.13.0 (26 Nov 2026): built, being tested on the real account
Merged on local main. 158 unit tests and 405 stand-in end-to-end checks pass. Pushing main starts the Release workflow; the store step needs your approval (0.11.2 review already cancelled).
- [x] Progress while YouTube works (v44), the Stop fixes (Stop then Continue resumes the same upload), and the stopped page with "Put them back in Choose" (v51–v53).
- [x] Wording set v45–v49: one vocabulary, player Skip/Move with Undo, batch "Send N to Delete, no copy", faded "In Move" / "In Delete" tiles in Choose.
- [x] Title and description on YouTube (v50): the Move dialog lets you change the title; the description ends with "Original file: <name>".
- [x] Find again (v43 with v50 matching): moved videos are looked up on the channel again before they can be deleted.
- [x] v54: "Back to Choose" for no-copy videos in step 3 (player and ticked list), with Undo; the grid's Undo bar stays on Go to Delete (named "Proceed with Delete" from 0.16.0).
- Real-account test, in progress: [x] version line and menu; [x] player Skip/Undo; [x] grid Send 2 to Delete; [x] Move 2 as Unlisted with a title ("ori in new york, 25 Jul 2026", description "Original file: IMG_3450.MOV", same channel); they stay in Google Photos because they are in a shared album, as designed; [ ] reload and try v54.
- Next, 0.13.1: v55 (approved): step 2 words when moved videos stay in a shared album, and a warning in the Move dialog. Faster uploads (read the next piece while sending) are being built on a branch.
- Known gap, closed in 0.15.0: a re-found Unlisted copy has no saved visibility, so it was held as "Not as you chose". Now YouTube's own status of the copy is taken.

## Built in 0.11.0 (26 Nov 2026)
- [x] **Who can watch on YouTube** (canvas v32 to v35). Move asks each time: Private (chosen first), Unlisted or Public, with a warning for Public. The choice is stored with each upload. Once a video is on YouTube, the app only shows its visibility and never changes it.
- [x] **Delete check goes by direction.** Private < Unlisted < Public.
  - Same as chosen, or more private: it can be deleted (with the note "YouTube kept it Private…").
  - Less private than chosen: it stops, with "Set it back to Private in YouTube Studio, then check again."
- [x] **The delete question shows the visibility.** For example "On YouTube, Unlisted. Checked just now.", plus "Anyone can watch the YouTube copy." for Public.
- [x] **"Moved out" counter** in the header and on the done page (hidden while 0), with milestones at 1, 2, 5, 10, 20, 50, 100, 200 and 500 GB.

## YouTube data rules (policy check, 26 Nov 2026)
Source: YouTube API Developer Policies III.D.2.3 and III.E.4. This is the store session's reading, not legal advice.
- [x] **After Remove access:** delete YouTube video IDs, the channel ID and statuses within 7 days. Keep only our own facts: Photos key, size, checksum and dates. (Being built in 0.12.0.)
- [x] **Find again:** after a new sign-in, find each moved video on the channel again (title = file name, exact size) before it can be deleted. Built in 0.13.0.
- [x] **30-day rule** (0.15.0: re-read from 25 days on open; forgotten after 30 days, daily in the background too): stored YouTube data must be refreshed or deleted within 30 days, even without revocation. The plan:
  - re-read every record with videos.list when the app opens, and store the time of that check;
  - strip the YouTube details of records not checked for 30 days, and find them again later.
- [x] **Revoked on Google's own permissions page:** delete the YouTube data within 30 days. 0.15.0: covered by the daily 30-day rule (nothing can be read again, so everything goes).

## Approved, not built yet
- [x] **Wording set, canvas v45–v49** (built in 0.13.0) (approved 26 Nov 2026: "approve the whole set, build it after v44"). Step names Move to YouTube / Delete from Google Photos; player "Skip YouTube, send to Delete" / "Move to YouTube" with a note and a 1-second confirmation, Undo; batch "Send N to Delete, no copy" in Choose; labels "No YouTube copy"; count-correct copy and it/them wording; the channel letter in the phone picture; the iPhone refresh tip. Build after v44.
- [x] Step 1 shows videos that are already in Move or Delete, faded with "In Move" / "In Delete". A click opens them there.
- [x] "Do not move it" beside "Try again" for an upload that did not arrive. (0.15.0)
- [x] After Stop, the waiting videos appear only in step 2.
- [x] In step 3, Delete on a no-copy video goes straight to the question.

## Also built in 0.11.0
- [x] Deleting several videos with one yes (canvas v36, approved 26 Nov 2026: "Yes, build v36"). Up to 6 at a time until 0.16.0, which lifts the limit (option A); they go one by one through the single-video checks, and it stops at the first problem.

## Decisions still open (yours)
- [x] Whether people other than you should be able to sign in: yes, everyone (26 Nov 2026).

## Full test on the real account (26 Nov 2026, 0.12.0 → 0.12.1): passed
- Unlisted upload (IMG_3916.MOV, 28 MB): stayed Unlisted, played in the app, every fact the same; deleted with one yes.
- Second upload (IMG_4776.MOV, 43 MB) reached Delete by itself after YouTube finished.
- Several at once: IMG_4776.MOV (on YouTube) + IMG_4972.MOV (no copy), one yes, one by one. Counter 882 → 985 MB.
- iPhone: Review out-of-sync changes → Delete all worked, after refreshing the Google Photos app.
- Account menu, version line, Sign out and Sign in again: the list and the counter stayed.
- Found while testing, sent to design (canvas v45–49, waiting for your yes): the player's Delete only marks; no sign after an answer; "Move" doesn't say where; batch delete from Choose; singular/plural slips; the "H" avatar; a refresh tip for the iPhone steps. Progress for "YouTube is working" (v44) is being built.

## Not proven on the real account yet
- [x] Deleting a **no-copy** video, and **several at once**: proven on 26 Nov 2026 with 0.12.1 (IMG_4776.MOV Unlisted with a copy + IMG_4972.MOV no copy, one yes, one by one; counter 910 → 985 MB).
- Versions are tagged on GitHub from 0.12.0. From 0.13.0 on, the Release workflow tags, makes the GitHub release and uploads to the store (after your approval): see [docs/store-publishing.md](docs/store-publishing.md). The Google side is set up and proven (26 Nov 2026).
- Your wish (26 Nov 2026): test the next drop (0.13.x) from the store itself. That means switching from the test copy to the store copy ("finish first" in the account menu). The app shows its version in the account menu and on the start page.
- [x] An **Unlisted** upload stays Unlisted and plays inside the app. Proven on the real account on 26 Nov 2026 with 0.11.2/0.12.0 (IMG_3916.MOV, 28 MB): every fact the same, Seen by "As you chose".
- [ ] **Whether the Google Photos trash still counts toward storage.** Google's Help pages don't say. Until it is known, the counter must not say the space is free now. To find out, compare the storage figure before and after a large delete.
  - Baseline (Google One storage page, 26 Nov 2026 evening): 141.82 GB of 400 GB used; Google Photos 53.9 GB, Drive 9.35 GB, Gmail 7.68 GB, family storage 70.88 GB (4 members). App counter at that time: 985 MB moved out.

## Needed before other people can use it
Researched 26 Nov 2026. Details and sources: [docs/release-plan.md](docs/release-plan.md).

- [ ] **Sign-in for others.** The Google Cloud project is in Testing mode:
  - Up to 100 people in total, each added by email as a test user.
  - Each sees Google's "unverified app" warning.
  - Everyone has to sign in again every 7 days, because Testing-mode sign-ins expire.
  - Google needs no verification for personal use or a test-user list.
  - Lifting these limits needs Google verification: a homepage and privacy policy on a domain you own (about $10–15 a year), a reason for each scope, an Unlisted demo video of the sign-in, and about 10 days of review (sometimes longer).
- [ ] **YouTube daily limit.** 100 uploads a day for the whole project, shared by everyone. Reading costs almost nothing. More needs a compliance audit, with no stated timeline.
- [ ] **Installing.**
  - Today it is an unpacked folder: Developer mode, a warning at every Chrome start, and manual updates. Fine for 2–3 people.
  - Local .crx files are blocked on Mac and Windows.
  - Best for family: a **Private Chrome Web Store listing**, installable only by named testers or a Google Group. It costs a one-time developer fee (long $5; confirm the amount on the dashboard), and review still applies.
- [ ] **Web Store policy risks.**
  - The listing must say plainly that the app uses your Google Photos session and deletes items.
  - Ask only for the permissions needed.
  - Follow Limited Use: no ads, no server of ours, data used only for what is stated.
  - Google has no ruling on extensions that call Google Photos' internal web calls, so it is a grey area.
  - Fallback if rejected: stay on unpacked installs for a few people.
- [ ] **Fragility.** Google Photos is reached through Google's internal web calls, not a public API (Google narrowed its Photos API in March 2025). When they change, the app stops safely without deleting.
- [ ] **Privacy policy and a one-page homepage** (free hosting is fine). They are needed for the Web Store and for any verification.
- [ ] **Android.** The phone steps are iPhone only.

### Recommended path, cheapest first
1. ~~Prove an Unlisted upload on the real account~~ (done 26 Nov 2026).
2. Pilot with 2–3 close people: unpacked folder plus test users (an afternoon, $0).
3. Stay in Testing for up to 100 people. Add a clear "sign in again" message for the weekly re-sign-in ($0).
4. Write the privacy policy and a one-page homepage (about 2 hours).
5. Move to a Private Web Store listing when manual updates get tedious (one-time fee, a day to prepare, plus review).
6. Apply for Google verification only to go past 100 people or end the weekly sign-in (domain cost, demo video, review time).
7. Don't ask for more YouTube quota unless daily uploads come close to 100.

## Name and message
- [x] Name chosen: **Videos Off My Phone**. GitHub repo renamed to `videos-off-my-phone`. Research is in [docs/naming.md](docs/naming.md); the draft listing is in [docs/listing.md](docs/listing.md).
- [x] Renamed inside the app, with the new start page (v38) and icon (v39), in 0.11.0.
- [ ] Say the point on the start page and in the listing: YouTube storage doesn't count toward your Google storage. Free and open source. (Design session.)
- [ ] **Open source** (your answers, 26 Nov 2026):
  - [x] Repo made public on 26 Nov 2026, with your yes.
  - [x] License: **MIT** (`LICENSE`).
  - [x] Every commit's author is your GitHub noreply address. History rewritten 26 Nov 2026; the merged branches v35, v36 and v38 were deleted from GitHub.
  - [x] `UX_PROMPT.md` removed from the repo and from its history. Open-source README written, with the client ID note for forks.
  - [x] Set `OPEN_SOURCE = true` in `extension/config.js`, in 0.12.0.

## Housekeeping
- [x] Put the folder in git, with a private GitHub repo.
- [x] Removed "(proof of concept)" from the name.
- [ ] Remove the old probe file and the `old/` folders (kept out of git).

## Rules that stay
- The app deletes only the Google Photos original, one confirmed video at a time, to the trash. It never empties the trash and never deletes or changes anything on YouTube.
- Nothing is deleted unless every check passes, including a fresh check of the YouTube copy right before the question.
