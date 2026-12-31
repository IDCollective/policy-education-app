> This is the plan for Capitol visit sign-up, which returns in March 2027. For what the app does now, read docs/education-first.md.

# Capitol visits: build contract, stage 1 (sign-up)

Owner: Intentional Data Collective. Approved design: `design/*.dc.html` (Main, Support, Topics, Speak, Dates, Texts, Details, Confirmed are stage 1). Read those files for exact words, colors, sizes and drawings. Do not reword her copy except where this file says so. No em dashes anywhere, in code comments either.

## Shape

- `site/`: static page for GitHub Pages at capitol.intentionaldata.org. Plain HTML, CSS and JS. No framework, no build step, no outside requests except the Apps Script endpoint. Fonts self-hosted.
- `backend/src/`: Google Apps Script (V8), bound to a Google Sheet. `Core.js` is pure logic with no Google services (runs in Node too). `Code.js` is everything that touches Google services.
- `backend/dist/Code.gs`: Core.js + Code.js joined, for pasting once. Made by `node backend/build.mjs`.
- `test/`: Node tests, a fake of the Google services, and a local server that runs the real backend code against those fakes.

## API (one Apps Script web app URL)

Requests from the page are "simple" CORS requests: GET, or POST with `Content-Type: text/plain;charset=utf-8` and a JSON body. Every answer is JSON through ContentService.

### GET ?action=visits
`{ ok:true, textsLive:false, requireEmail:false, visits:[{ id:"2027-01-19", date:"2027-01-19", type:"tuesday_visit"|"friday_followup", start:"09:30", end:"11:30" }] }`
Only visits with status `open`, date today or later (America/Chicago), and seats left (blank seat_limit means no limit; held, matched and confirmed roster rows count). Sorted by date.

### POST { action:"signup" }
```
{ action:"signup", requestId, firstName, lastInitial, phone, email, topics:[ids], speakMode:"hearing"|"office"|"either",
  visitIds:[ids], consent:true, consentVersion, source, pageUrl, website }
```
`website` is a honeypot: if filled, answer `{ok:true}` shaped like success and save nothing.
Success: `{ ok:true, dates:[{id,date,type,start,end}], full:[ids that filled up], invites:true|false, textsLive, needsStart:false }`
Failure: `{ ok:false, error:"code", field:"phone" }`. Codes: `bad_request, first_name, last_initial, phone, email, topics, speak_mode, dates, dates_full, consent, busy, server`.
The page must never show success unless `ok:true` came back.

Rules
- phone: US only, normalize to E.164 `+1XXXXXXXXXX`; area code and exchange must start 2 to 9.
- lastInitial: one letter, saved upper case. firstName: 1 to 40 characters. email optional unless requireEmail; basic shape check; 254 max.
- topics: 1 to 3 known ids. visitIds: 1 or more currently open.
- consent must be exactly `true` and consentVersion must be the current one.
- requestId: same id again within 10 minutes returns the first answer without saving twice (CacheService).
- Same phone signs up again: update that person, add new topics up to 3 newest and new dates, never duplicate roster rows, add a new Consent row. If their status is `opted_out`, keep it, send no text and return `needsStart:true` (only texting START turns texts back on).
- Everything runs inside a LockService script lock (wait 20s, else `busy`).
- Soft limit: more than 60 sign-ups in 10 minutes returns `busy`.
- Every cell written from user input is protected against formula injection: values starting with `=`, `+`, `-`, `@`, tab or carriage return are stored as text. Phones start with `+`, so set the phone columns to plain text format and store the literal value.
- Saving comes first. A calendar or email failure is recorded in the Problems tab and never fails the sign-up.
- Never log phone numbers or emails with console.log.

### After saving
1. If there is an email: one calendar event per person per date on a calendar named "Capitol visits" (create it in setup, save its id in Settings), sent as an invite. Guests cannot see or invite others. Title "Capitol visit" or "Capitol follow-up". Description: "You're coming to the Texas Capitol with Intentional Data Collective. We'll send you what's on the schedule 5 days before." plus the meeting point, or "We'll send the meeting point before your visit." when blank. Save the event id in Roster.calendar_invite_id.
2. If textsLive: send the welcome text through Twilio. Otherwise, if there is an email, send a short plain confirmation email with the same facts (dates, calendar invites on the way, updates 5 days before).
Welcome text (under 320 characters even with many dates; if too long, list the first 3 dates and "and N more"):
"Hi {first}, it's Intentional Data Collective. Your dates are held: {dates}. 5 days before each visit, we'll text you what's on the schedule that day. Reply STOP to opt out, HELP for help."
Include "Calendar invites are on the way." only if there is an email.
Every text attempt gets a TextLog row.

## Consent (exact, single source)
version `2026-12-22`:
"Yes, Intentional Data Collective can text me about my topics and Capitol visits. Up to 5 texts per visit. Msg and data rates may apply. Reply STOP to opt out, HELP for help."
In `site/config.js` and `Core.js`. A test must fail if they differ. The Consent row stores the version and the full text.

## Topics (id, page label, page line, tracker topic)
Labels and lines are in design/Topics.dc.html, in this order. ids: data-centers, surveillance, education, pricing, elections, health-care, jobs, kids-online, state-ai, labels, high-risk, driverless, insurance, checking-ai.
Tracker topics in the same order: Data centers | Surveillance, license plate readers and automated enforcement | Education | Algorithmic pricing and rent | Elections, synthetic media and provenance | Health care | Employment and workforce | Online safety and minors | State agency AI governance and oversight | Consumer disclosure, labeling and AI vendor contracts | AI safety, high-risk systems and incident reporting | Autonomous vehicles | Insurance and financial services | Evaluation, audit and accountability (any topic)

## Sheet tabs (setup makes all, with a frozen bold header row; never deletes or reorders existing data)
People: person_id, first_name, last_initial, phone_e164, email, speak_mode, zip, topics, available_dates, source, created_at, status, visits_attended, last_active_at
Consent: person_id, phone_e164, consent_text_version, consent_text, consent_checked, page_url, created_at, opted_out_at
Visits: visit_id, date, type, start_time, end_time, meeting_point, topics, default_bill_id, default_legislator_id, meeting_list, seat_limit, status, transport_amount
Roster: visit_id, person_id, state, held_at, matched_at, replied_at, calendar_invite_id, wants_support_call, going_with
TextLog: text_id, direction, phone_e164, body, twilio_sid, status, at
Settings: key, value, what_it_does
Problems: at, where, person_id, what_happened, fixed
Settings keys: texts_live (no), require_email (no), calendar_id, site_url (https://capitol.intentionaldata.org), help_email. yes/no values, any case. Twilio secrets are never in the Sheet: Script Properties TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM.

Setup seeds Visits only when the tab is empty: Tuesdays 2027-01-19 to 2027-03-09 at 09:30 to 11:30 and Fridays 2027-01-22 to 2027-03-12 at 16:00 to 17:30, status `open`, meeting_point and seat_limit blank.
Dates and times must survive the Sheet turning them into Date objects: read them back in either form and format in America/Chicago. Set those columns to plain text.

Menu on opening the Sheet, "Capitol visits": "Finish setup" (idempotent, ends with a plain message of what is ready and what is missing), "Send me a test sign-up" (signs up the person running it, using their own email and the number 512-555-0142, then says what to look for; marks source `test`), "Remove test sign-ups" (deletes only rows of people whose source is `test`, and cancels their events).

## The page
- One page, eight steps with real history: #start, #support, #topics, #speak, #dates, #how, #you, #in. Phone Back works. A step whose earlier answers are missing goes to the first missing one. Answers survive a reload through sessionStorage in try/catch, cleared after success. Phone, name and email are never put in storage or in the URL.
- Works from 320px to desktop. Turn the fixed 390x844 frames into flowing layout: content on top, main button at the bottom of the screen when there is room, page scrolls when there is not. Nothing may overlap or be cut off at 320x568 or at 200% text zoom. On wide screens the page is a 430px column centered on kraft #E9E4DA.
- Real buttons, labels and fieldsets. Focus moves to the new step's heading. Errors sit next to the field and are announced. Targets are 44px or more. Reduced motion shows finished states at once.
- Keep the motion from the design: bloom, circles drawn on topics and dates, texts arriving, split-flap departure board on #in (visually flapping, with the real dates as its accessible label).
- Topics: main button disabled until 1 is picked. Speak: disabled until picked. Dates: nothing is picked at the start (the design's three circled dates are samples); disabled until 1 is picked.
- Dates come from GET visits, fetched when the page opens. While it loads, show a calm loading line on #dates. If it fails, say so and offer "Try again". Lay out by week like the design: month, Tuesday, Friday; a missing or full date leaves its place empty.
- #you: name, last initial, mobile, email. Label "Email (optional)", or "Email" when requireEmail. The box starts unchecked. "Read the privacy note" opens privacy.html in a new tab. "Sign me up" shows "Signing you up" while sending and cannot be sent twice. On failure keep what they typed and say what to fix, in plain words.
- #in: heading "You're in, {first}" shrinks to fit a long name. Board shows up to 6 dates (first 6, then "and N more"). When textsLive is false, "we'll text you" reads "we'll send you", and the line reads "Your calendar invites are on the way to your email." or, with no email, nothing about invites. When true, use the design's words, leaving out the invites sentence if there is no email. Always offer "Add these dates to my calendar" (an .ics file made in the browser, America/Chicago times). "Share with a friend" uses navigator.share, or copies the link and says so.
- If `full` came back, say plainly which dates filled up.
- `privacy.html` and `terms.html`, same look, quieter. `404.html` sends people to the start. `CNAME` holds capitol.intentionaldata.org.
- `config.js`: ENDPOINT (empty string until deployed), consent, topics, contact email placeholder. With an empty ENDPOINT the page shows "Sign-up opens soon" on #dates in place of the failure message.
- Title, description and a share image. `source` comes from `?from=` (letters, digits and dashes, 40 max).

## Installing from the link (decided December 22, 2026)

The app installs from its link, not from an app store. `site/app.webmanifest`, `site/sw.js` and the "Your Capitol visits" screen (`#mine`) do this. On iPhone the installed app cannot read what Safari saved, so no manifest is added there and the address carries the dates (`#mine/2027-01-19.2027-01-29`). Only dates are ever saved on the phone or put in an address.
