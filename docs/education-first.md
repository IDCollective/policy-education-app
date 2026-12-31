# Education first (decided December 31, 2026)

Capitol visits open in March, once the bill list is final. Until then the app teaches people about the bills Intentional Data Collective has prioritized. People can read the bills without signing up. Signing up gets them short texts about the bills in their topics, and word when visits open.

This file is the build contract for the change. Where it disagrees with SPEC.md, this file wins. Never use em dashes anywhere.

Education comes first everywhere: the address (aipolicy.intentionaldata.org), the name, the icon and the front screen are about AI policy education. The app's name is AI Policy. Visits are only ever mentioned as something a person can choose.

## The texts

- Mondays, Wednesdays and Fridays, starting at 10am Austin time. At most one text per person per send day.
- One bill at a time per person, three texts per bill, in this order: `bill_plain`, `who_it_affects`, `who_wrote`. Then the next bill.
- A person's next bill is the approved bill in one of their topics with the lowest `priority` number that they have not started. Ties break by bill_id. When they have had them all, nothing sends.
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
- `Bills`: bill_id (`HB 605`), topic (one or two topic ids, separated by a comma, because Checking AI cuts across the others), priority (whole number, 1 is first), title_plain, summary_plain, who_it_affects_plain, author_plain, status_plain, bill_url, history_url, text_version, approval (`needs review`, `approved`, `hold`), approved_at, note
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

Menu item "Add bills to review": new bills are added as `needs review`. A bill already there with the same text_version keeps its words and approval, and only priority is updated. A newer text_version replaces the words and sets the bill and its texts back to `needs review`.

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
