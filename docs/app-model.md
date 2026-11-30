# The app's model (0.16.0, 29 Nov 2026)

Built on the owner's own words: "1 is choose, 2 should include those marked to be moved, 3 are those which should be deleted either skiping upload or uploaded safely". Status: APPROVED 29 Nov 2026 ("Approve A and B"; release "fold it into 0.16 definitly"). The app session builds it as 0.16.0.

## The rule

1. **Every video is in one place:** Choose, Move to YouTube, Delete from Google Photos, or gone (in the Google Photos trash for 30 days).
2. **Choose only sorts.** Nothing happens there. Each video is sent to step 2 or to step 3. The choice is saved and survives a reload.
3. **Steps 2 and 3 act, each after one yes.** Step 2 asks "Who can watch them on YouTube?", then uploads. Step 3 asks the delete question, then moves the originals to the Google Photos trash.
4. **The app carries a video from 2 to 3 by itself** once every check has passed. If a check fails, the video stays in step 2 and says why.
5. **Until the yes there is always a way back:** Undo for the last action, "Back to Choose" for one video, "Put N back in Choose" for several.

## The places

| Place | What is there | What you do | Way back |
|---|---|---|---|
| 1 Choose | Videos not sorted yet, biggest first. Videos already in step 2 or 3 show faded, labelled with where they are. The step count is the unsorted ones. | Watch, then send each one to step 2 (to YouTube) or step 3 (no copy). | Undo |
| 2 Move to YouTube | Ready to move, Uploading, YouTube working / Comparing, Needs a look (you act: try again or do not move it), Stays in Google Photos (final, with the reason), Stopped. | One button uploads the ready ones, after the who-can-watch question. | Back to Choose / Put N back in Choose |
| 3 Delete from Google Photos | Copies on YouTube that passed every check, and videos sent with no copy. Shared albums are named, with a warning. | Tick, then one yes. | Back to Choose (no-copy ones); "Move it first" sends a no-copy video to step 2 |
| Gone | In the Google Photos trash for 30 days, then deleted for good. The iPhone steps follow. | Nothing. Restore from the Google Photos trash if needed. | Restore from the trash |

## Word changes this needs (proposed)

**A. One verb per action** (the confusion the owner reported: the same words for sorting and for doing)
- Step 1 keeps the step names as destinations: "Move to YouTube" (player), "Move N to YouTube" (grid), "Skip YouTube, send to Delete", "Send N to Delete, no copy". Pressing them only sorts. Step 2's count goes up straight away.
- Step 1 note after sending: "Sent to Move to YouTube: <facts>. It uploads after your yes in step 2." with Undo.
- Stamp: "Sent to Move to YouTube".
- Step 2's button becomes **"Upload N to YouTube"** (was going to be "Move N to YouTube"). It opens "Who can watch them on YouTube?".
- Step 3's button stays "Delete N from Google Photos".
- Rule: step 1 names a step; steps 2 and 3 name the act (upload, delete).

**B. The header counter**
- Today: "1.27 GB moved out". It counts what was deleted from Google Photos, but "moved" is step 2's verb, so after an upload and before the delete it looks wrong.
- Proposed: "1.27 GB out of Google Photos".

**C. Step 2 words (placeholders from 29 Nov)**
- Faded label in Choose: "In Move to YouTube".
- Heading: "N videos are ready to move."
- Tile: "Ready to move".
- Pill: "N to move".

## Rolling it out everywhere (owner: "those should propogate all across the team and resources if it is a change of the workflow")

The step names, "Free your phone." and the other plan words stay. What changes is the description of steps 1 and 2. **New step lines for every place** (draft, with A):
> 1. Choose: your videos, biggest first. Send each one to Move to YouTube, or straight to Delete with no YouTube copy. Nothing happens yet.
> 2. Move to YouTube: one yes uploads them, and you choose who can watch. Each copy is checked against the original (size, resolution, length, day), then goes to Delete by itself.
> 3. Delete from Google Photos, after your yes: the original goes to the Google Photos trash for 30 days.

| Place | Lines | Who | When |
|---|---|---|---|
| App: step 1 buttons, stamp, foot note, faded labels; step 2 page, pill, heading, button; step 3 "Move it first" note; start tip; saving the step-2 list | ui/text.js, app.js | App session | After the yes on A/B |
| README.md | step lines 18–19 | App session | With 0.16.0 |
| docs/listing.md, docs/store-submission.md | store description, HOW IT WORKS | App session, from the lines above | With 0.16.0 |
| docs/home.md | lines 13–14 | App session | With 0.16.0 |
| docs/verification.md | Google demo script step 6: send to step 2, then "Upload 1 to YouTube", choose Private | App session | With 0.16.0 |
| docs/message-plan.md | row 6 explanation and store draft | Manager | After the yes |
| RELEASE.md | 0.16.0 notes, real-account test steps | App session | With 0.16.0 |
| Site: site-next/how-it-works.html (104–105), llms.txt (14), live site index.html (31–32) | step lines | Manager | Deploy on the owner's yes, after 0.16.0 is published |
| Store screenshots 2–5 | old tick-then-move flow | Design session, from the built 0.16.0 | Before submitting |
| Demo video, captions, storyboard | check whether they show Choose → Move directly | Manager checks; re-cut only on the owner's yes | After 0.16.0 is built |

Unchanged: the privacy page and the store privacy answers (the step-2 list is video keys in Chrome's storage, like the Delete choices).
