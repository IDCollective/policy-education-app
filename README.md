# AI Policy

A free AI policy education app. It helps people learn the AI bills in front of Texas lawmakers, in plain words. From Intentional Data Collective.

People can read the bills without signing up. If they sign up, they pick up to 3 topics and up to 3 bills in each (or let us pick). They get one short text each weekday that opens a lesson in the app, and a heads up when a bill they follow gets a public hearing. Visits to the Capitol are an optional extra that opens in March 2027, once the bill list is final. The finished visit sign-up is saved in this repo under the tag `visits-version`.

- `site/` is the app people see, served by GitHub Pages at aipolicy.intentionaldatacollective.org. People use it from the link, or put it on their phone from there. No app store is involved.
- `backend/dist/Code.gs` is the code that lives inside the Google Sheet. It saves sign-ups and sends the texts.
- `backend/bills/bills.json` holds the bills to load. `backend/dist/Bills.gs` is made from it.
- `docs/education-first.md` is the plan this version follows. `SPEC.md` is the older plan for visits.
- `docs/texting-application.md` has the answers for the texting registration.

No one's name, number or email is ever kept in this repo. They live only in the Google Sheet and Twilio.

## Set up the Sheet (once, about 10 minutes)

Do this signed in to the Get Intentional Data account, in the Sheet named "App_Signup", in the Collective shared drive.

1. Choose Extensions, then Apps Script. Delete what is there and paste in everything from `backend/dist/Code.gs`.
2. Add a second script file named Bills and paste in `backend/dist/Bills.gs`. This is only a spare: the menu reads the newest bills from this repository.
3. Open Project Settings (the gear), check "Show appsscript.json manifest file in editor", then paste in `backend/appsscript.json`. Save.
4. Still in Project Settings, under Script Properties, add TWILIO_SID, TWILIO_TOKEN and TWILIO_FROM (the phone number, like +15125550100). Type these in yourself. Never put them in the Sheet, in this repo or in a chat.
5. Go back to the Sheet and reload it. A "AI Policy" menu appears after a few seconds. Choose "Finish setup" and approve the permissions Google asks for.
6. In Apps Script, choose Deploy, New deployment, Web app. Execute as: Me. Who has access: Anyone. Copy the address that ends in `/exec`.
7. Put that address in `site/config.js` as ENDPOINT, and the contact email as CONTACT_EMAIL. SIGNUP_OPEN stays false, so people can read the bills but not sign up, until Twilio approves the campaign. Then set it to true.

## Put the app online (once)

1. Make this repo public (Settings, General, Danger Zone). GitHub only serves free websites from public repos. Nothing private is in it.
2. Settings, Pages, Source: GitHub Actions.
3. Where you bought intentionaldatacollective.org, open its DNS settings: add a CNAME record, host `aipolicy`, pointing to `idcollective.github.io`.
4. Back in Settings, Pages: check that the custom domain is aipolicy.intentionaldatacollective.org, and turn on Enforce HTTPS once it is offered.

## The bills and their texts

1. In the Sheet's menu, choose "Add bills to review".
2. Read a bill on the Bills tab, then its five days on the BillTexts tab. Each row there holds one day's text and the full lesson that goes with it. Change any words you like.
3. Click the bill's row and choose "Approve the bill on this row". It shows in the app within five minutes.
4. Choose "Text me the message on this row" to see one on your own phone.
5. When you are ready for real texts, set `texts_live` to `yes` on the Settings tab.

Lessons go out Monday to Friday from 10am. No one ever gets more than 30 texts in a month. Nothing you have not approved is ever sent. "Show what sends next" tells you what is lined up and what is waiting on you. To stop everything, set `texts_live` to `no`.

Hearings come in on their own. At 9am and 4pm every day the Sheet reads the Legislature's posted notices, adds any hearing for your bills to the Hearings tab, shows it in the app and texts the people following that bill's topics. If a hearing is cancelled, they get a text about that too. To keep one hearing out, set its approval to `hold`. To look right now, choose "Check for hearings now".

People choose which texts they get when they sign up: AI policy education, hearing alerts, It's Assembly! invites and Capitol meetups. All four start on, and someone can turn off the education texts and keep the rest. Their choices are in the `texts` column on the People tab. To change them, they sign up again with the same number.

To invite people to It's Assembly! or a Capitol meetup, add a row on the Invites tab: a short name, `assembly` or `capitol`, the date, the time and the words. Start with "Intentional Data Collective:" and end with "Reply STOP to opt out." Then choose "Approve the invitation on this row". It goes once to everyone who kept that kind on, between 10am and 8pm.

People stop every text by replying STOP. Twilio handles that by itself. Other replies are not read yet.

Before a bill's fifth text goes out, check that "where it stands" is still true. Bills move, and that text and lesson say what was true when they were written.

Some bills are nearly the same as others. We teach one and list the rest in its `matches` column. A hearing on any of them texts the people following the one we teach, and the text says which bill it is.

You don't have to approve every bill at once. People get one bill a week. If they picked several topics, the topics take turns, and inside a topic bills go in the order of the priority column. So the first few in each topic are enough to start. Every topic needs at least one approved bill, or people who pick only that topic get no lessons.

Something went wrong: look in the Problems tab.

## How the app gets onto a phone

- Android: the "Put this app on my phone" button opens the phone's own install prompt, or shows the steps.
- iPhone: Apple has no install button for this, so the app shows the three steps.
- It opens on the bills, with the person's own topics first. Only topics are saved on the phone, never a name, number or email.
- The bills can be read without a signal. Signing up still needs one.
- When a file is added to `site/`, add it to the list in `site/sw.js` too. `test/install-check.py` fails if one is missing.

Try these on a real iPhone and a real Android phone before sharing the link: install after signing up and check that the icon opens on your topics, then turn on airplane mode and open a bill.

## Test it

`node backend/build.mjs`, `node --test 'test/backend-*.mjs'`, then `python3 test/real-bills.py`, `python3 test/site-check.py`, `python3 test/full-path.py` and `python3 test/install-check.py`.
