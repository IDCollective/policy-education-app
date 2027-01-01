# Education first (decided December 31, 2026)

Capitol visits open in March, once the bill list is final. Until then the app teaches people about the bills Intentional Data Collective has prioritized. People can read the bills without signing up. Signing up gets them short texts about the bills in their topics, and word when visits open.

This file is the build contract for the change. Where it disagrees with SPEC.md, this file wins. Never use em dashes anywhere.

Education comes first everywhere: the address (aipolicy.intentionaldatacollective.org), the name, the icon and the front screen are about AI policy education. The app's name is AI Policy. Visits are only ever mentioned as something a person can choose.

## The texts

- Mondays, Wednesdays and Fridays, starting at 10am Austin time. At most one text per person per send day.
- One bill at a time per person, three texts per bill, in this order: `bill_plain`, `who_it_affects`, `who_wrote`. Then the next bill.
- A person's next bill comes from whichever of their topics they have had the fewest bills in, so topics take turns. Inside a topic it is the approved bill with the lowest `priority` number that they have not started. Ties break by bill_id. When they have had them all, nothing sends.
- That is at most 14 texts in any month plus one welcome text, so the consent says up to 15 a month.
- Nothing sends unless `texts_live` is yes, the person's status is active, the bill is approved and that exact text is approved. If the person's next text is not approved, they wait. Never skip ahead to a later text of the same bill.

## Consent (config.js and Core.js must match word for word)

Version `2026-12-31`. Text: `Yes, Intentional Data Collective can text me about AI policy, including bills in my topics and ways I can take part. Up to 15 texts a month. Msg and data rates may apply. Reply STOP to opt out, HELP for help.`

## API

`GET /exec?action=bills` answers
`{ok:true, textsLive, requireEmail, visitsOpen, bills:[{id, topics, priority, title, summary, affects, author, status, url, historyUrl}]}`
Only approved bills with one or two known topic ids and an https://capitol.texas.gov/ url. Sorted by priority then id. Cached five minutes with CacheService (a cache failure must never break the answer; clear the cache when bills change through the menu).

`GET /exec?action=visits` stays as it is.

`POST` action `signup`: when `visits_open` is not yes, `speakMode` and `visitIds` are not needed and are ignored (not saved, not checked), nothing touches Roster or the calendar, and the answer is `{ok:true, dates:[], full:[], invites:false, textsLive, needsStart}`. When `visits_open` is yes, everything works as it does today. A returning person who signs up again in education mode keeps their saved speak_mode and dates.

Welcome text in education mode, under 320 characters with three topics: `Hi {first}, it's Intentional Data Collective. We'll text you about AI bills on {topic labels, joined with commas and "and"}. Read them any time: {site_url} Reply STOP to opt out, HELP for help.` Confirmation email in the same spirit (says texts come Mondays, Wednesdays and Fridays only if texts are live), and that Capitol visits open in March.

TOPICS in Core.js gains `label`, matching the labels in site/config.js (a test checks).

## Sheet

New tabs:
- `Bills`: bill_id (`HB 605`), topic (one or two topic ids, separated by a comma, because Checking AI cuts across the others), priority (whole number, 1 is first), title_plain, summary_plain, who_it_affects_plain, author_plain, status_plain, bill_url, history_url, text_version, approval (`needs review`, `approved`, `hold`), approved_at, note, matches (bill ids with the same idea, taught through this one; a hearing on any of them counts for this bill)
- `BillTexts`: bill_id, kind, body, source_url, source_excerpt, approval, approved_at, note. One row per bill per kind.
- `Sends`: person_id, bill_id, kind, status (`sending`, `sent`, `failed`, `stopped`), at

New Settings row: `visits_open`, default `no`, "yes brings back Capitol visit sign-up". Existing sheets get it through Finish setup.

## Sending

- `hourlyTick()`, an hourly time trigger. It acts only on Mon, Wed, Fri between 10:00 and 13:59 Austin time, so a run that is cut short finishes in the next hour. Setup creates the trigger once, never twice.
- Skip anyone who already has a Sends row dated today (Austin date).
- Write the Sends row as `sending` and flush before calling Twilio, then update it. A crash must never cause a second copy of the same text. Do not retry failures automatically: a `failed` text counts as had, so the person moves on, and Problems gets a row with no contact details.
- Twilio error 21610 means the person replied STOP. Set People.status to `opted_out`, set Consent.opted_out_at on their rows, mark the send `stopped`. Same for the welcome text.
- Stop cleanly after about 4.5 minutes and let the next hour carry on. Do not hold the script lock for the whole run: sign-ups must still get through. Two overlapping runs must not double send.
- Twilio handles STOP, START and HELP replies by itself for now.
- Every body must be under 320 characters, start with `Intentional Data Collective: `, contain the bill's own bill_url, and have a source_url and source_excerpt. One that breaks a rule does not send, and shows in Problems once, not every hour.

## Loading bills

`backend/bills/bills.json` is an array of `{bill_id, topics, priority, title_plain, summary_plain, who_it_affects_plain, author_plain, status_plain, bill_url, history_url, text_version, texts:{bill_plain:{body,source_url,source_excerpt}, who_it_affects:{...}, who_wrote:{...}}}`. `backend/build.mjs` checks each entry (known topic, lengths, sources present, no em dashes, unique ids) and writes `backend/dist/Bills.gs` holding `var BILL_SEED = [...]`. An empty array is fine, and Code.gs must still work when Bills.gs is not there. The file ships empty for now: do not write any real bill content. Tests use made-up bills with ids like `HB 9001`.

Menu item "Review the bills" opens the review window (`backend/src/review.html`, carried inside Code.gs). Words the owner changes there get the note `You changed the wording` and are never replaced by a newer text_version. "Suggest a change" in that window saves a row on the Suggestions tab, and a bill with an open one waits out of the queue. To answer, change the bill in `bills.json`, raise its `text_version`, and add `"replies": {"<suggestion_id>": "what was done"}` to it. This repository is public, so a reply never repeats anything private. Menu item "Add bills to review" reads the newest `bills.json` from the main branch, and uses the pasted Bills.gs only if it cannot be reached: new bills are added as `needs review`. A bill already there with the same text_version keeps its words and approval, and only priority is updated. A newer text_version replaces the words and sets the bill and its texts back to `needs review`.

## Menu, named "AI Policy"

Finish setup, Add bills to review, Approve the bill on this row (works from Bills or BillTexts, approves the bill and its three texts after an "are you sure" that shows the words), Text me the message on this row (asks for a number, sends only that text to it, works even when texts_live is no, never writes to People or Sends), Show what sends next (counts per bill and kind for the next send day, who is waiting on approval), Send me a test sign-up, Remove test sign-ups.

## Setup

Finish setup in education mode: no calendar work and no complaints about dates or meeting points. It reports how many bills are approved and how many are waiting. Remove the calendar scope from appsscript.json and add `https://www.googleapis.com/auth/script.scriptapp` for the trigger. When visits_open is yes and the calendar is not allowed, setup says what to add instead of crashing.

## Decided while building

- A bill on `hold` is passed over, so no one waits behind it. If it is approved again they pick it back up.
- Signing up again replaces the person's topics. It sends no second hello within 31 days.
- Someone who replied STOP comes back by texting START and signing up again. We try the hello, and Twilio refuses it unless they did text START. An opt-out typed into the Sheet by hand is only undone by hand.
- The answer to a sign-up has `hello: true` only when the hello text really went out.
- The Visits tab stays empty until `visits_open` is yes. The old January dates are not filled in.

# Version 2 of the lessons and texts (December 31, 2026, later the same day)

Dominique asked for much more detail in the app, more texts, and hearings with ways to speak up. Where this section disagrees with anything above, this section wins.

## Five days per bill

Kinds, in order, one per weekday (Monday to Friday), and the same five are the bill's lesson pages in the app:

1. `bill_plain`: What it would do
2. `who_it_affects`: Who it affects
3. `who_wrote`: Who's behind it (from the legislator's official member page)
4. `what_to_ask`: Questions to ask (what the bill's own words cover and leave out, such as testing, disclosure, a person in charge, reporting harm). Neutral, never for or against.
5. `speak_up`: Where it stands, and how to speak up

A person can start on any weekday, and always gets the five in order.

## Consent

Version stays `2026-12-31` (nothing was live before). Text: `Yes, Intentional Data Collective can text me about AI policy, including bills in my topics, hearings and ways I can take part. Up to 30 texts a month. Msg and data rates may apply. Reply STOP to opt out, HELP for help.`

At most 23 weekday lessons in a month, one welcome, and hearing alerts. The code must hold the promise: count everything sent to a number in the Austin calendar month (Sends rows other than `stopped`, plus welcomes in TextLog) and never go past 30. A hearing alert counts as one text however many bills it names.

## BillTexts tab, now one row per bill per day, holding the text and the lesson

Columns: bill_id, kind, body, source_url, source_excerpt, lesson_headline, lesson_body, bill_words, bill_words_where, plain_words, approval, approved_at, note.

- `lesson_body` is plain text. A blank line starts a new paragraph. A line starting with `- ` is a list item.
- `bill_words` is an exact passage from the bill, `bill_words_where` says where it is (`Section 2064.201`), and `plain_words` says the same thing in everyday words. These three are optional but go together: all or none.
- `source_url` for `who_wrote` may be on house.texas.gov, www.house.texas.gov, senate.texas.gov, www.senate.texas.gov or capitol.texas.gov. Other kinds: capitol.texas.gov only.
- Approving a row approves its text and its lesson together. A row with no lesson_headline or lesson_body cannot be approved.
- lesson_body up to 3000 characters, headline 120, bill_words 1200, plain_words 600. No em dashes.

`bills.json`: `texts.{kind}` gains `lesson_headline, lesson_body, bill_words, bill_words_where, plain_words`.

## Hearings tab

Columns: bill_id, chamber (`House` or `Senate`), committee, date, time, place, testimony (`public` or `invited`), notice_url, comment_url, approval, approved_at, note. One row per bill per hearing. The owner adds rows by hand for now. notice_url must be on capitol.texas.gov. comment_url is optional and must be on comments.house.texas.gov. Dates and times may be typed in any of the shapes the Visits tab accepts.

- A hearing shows in the app and sends an alert only when approved, the bill is approved, and it has not started. "Approve the bill on this row" also works on a Hearings row (approves just that hearing).
- Alerts go out hourly between 10:00 and 19:59 Austin time on any day of the week, separate from the one lesson a day. Everyone active whose topics match gets one text per hearing (same chamber, committee, date, time) naming all their matching bills in it. Sends row per bill with kind `hearing 2027-02-09 08:00` so nothing repeats. Changing a hearing's date or time makes it a new hearing.
- The wording is made by code, under 320 characters: `Intentional Data Collective: HB 605 has a Texas House hearing Tue Feb 9 at 8:00 AM, room JHR 120. You can comment from home or speak in person. Here's how: {site_url}/#hearings` For the Senate: `You can speak in person, or call and write before then.` For invited testimony in the House: `Only invited speakers will talk, and you can still comment from home.` and in the Senate: `Only invited speakers will talk, and you can call or write before then.` Two bills read `HB 605 and HB 585 have`. If a list is too long, `3 bills you follow have`.
- "Show what sends next" also lists hearing alerts waiting to go or waiting on approval.

## API

`bills` answers also carry `hearings:[{billIds, chamber, committee, date, time, place, invited, noticeUrl, commentUrl}]` (approved, not started, grouped, soonest first), and each bill gains `lessons:[{kind, headline, body, quote, where, plain, source}]` with only the approved ones, in order. `affects` and `author` stay. Answers can now pass CacheService's 100 KB limit per entry, so split the cached copy into pieces.

## Wording registered with Twilio (December 31, 2026)

Real texts must keep these shapes, or phone companies can block them.

- Lesson: `Intentional Data Collective: HB 605, day 1 of 5. {the lesson itself, in full sentences} More: {site_url}/#bill/HB-605/1 The bill: {bill_url}` The lesson is taught in the text itself, followed by the link to the longer lesson in the app and the link to the bill, both required. Up to 640 characters, plain characters only.
- Hearing: `Intentional Data Collective: HB 605 has a Texas House hearing {date} at {time}, room {room}. You can comment from home or speak in person. Here's how: {site_url}/#hearings Reply STOP to opt out.`

## Hearings come in on their own (December 31, 2026)

Dominique does not type in hearings. At 9am and 4pm Austin time the Sheet reads the Legislature's upcoming meetings pages for both chambers, opens each notice, and adds a Hearings row for every bill on the Bills tab that is on the agenda. Those rows are approved by themselves, because the wording comes only from the official notice. Alerts still need the bill to be approved and texts to be live.

- Only notices titled public hearing count. Formal meetings take no testimony, so they are skipped.
- A new time updates the row and sends a new text. A cancelled hearing leaves the app, and people who were told about it get a text saying it is off.
- A hearing is only called off when its own notice says so, or when the notice or the bill is missing from it twice in a row. A site that is down never counts as a cancellation.
- `approval` set to `hold` on a Hearings row keeps it out, and the reader leaves that alone. Rows typed in by hand still work.
- After three bad checks in a row, the Problems tab says what went wrong. "Check for hearings now" in the menu runs it on the spot.
- We do not read the bill history pages, because the site asks automated readers to stay out of /BillLookup/.

## Testifying (checked against notices and rules, December 31, 2026)

Anyone can sign up to testify in person. Some hearings also let the public sign up online and testify by video (the 2025 redistricting hearings in both chambers did). The app says so for a hearing only when its own notice does. House and Senate rules for 2027 get set in January, so check this page again then.

## Choosing texts (December 31, 2026)

- People has a `texts` column: any of `lessons`, `hearings`, `assemblies`, `capitol`, separated by commas. Blank means all four. The sign-up sends `texts`; signing up again replaces it. At least one has to stay on, because STOP is how someone ends everything.
- Lessons go only to people with `lessons`, hearing alerts only to people with `hearings`.
- `Invites` tab: invite_id, kind (`assembly` or `capitol`), date, time, body, approval, approved_at, note. An approved row goes once to each active person with `assemblies` or `capitol`, 10:00 to 19:59 on any day until its date and time pass. It leaves a Sends row with kind `invite` and counts toward the 30 a month.
- The consent wording did not change.
