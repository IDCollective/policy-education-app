# Capitol visits

The sign-up for people who want to go to the Texas Capitol with Intentional Data Collective and talk with legislators about AI.

- `site/` is the app people see, served by GitHub Pages at capitol.intentionaldata.org. People can use it from the link or put it on their phone from there. No app store is involved.
- `backend/dist/Code.gs` is the code that lives inside the Google Sheet. It saves sign-ups and sends calendar invites.
- `docs/texting-application.md` has the answers for the texting registration.
- `design/` holds the approved screens. `SPEC.md` is the build contract.

No one's name, number or email is ever kept in this repo. They live only in the Google Sheet.

## Set up the Sheet (once, about 10 minutes)

Do this signed in to the Google account that should send the calendar invites (Get Intentional Data).

1. Make a new Google Sheet and name it "Capitol visits".
2. Choose Extensions, then Apps Script. Delete what is there and paste in everything from `backend/dist/Code.gs`.
3. Open Project Settings (the gear), check "Show appsscript.json manifest file in editor", then paste in `backend/appsscript.json`. Save.
4. Go back to the Sheet and reload it. A "Capitol visits" menu appears after a few seconds. Choose "Finish setup" and approve the permissions Google asks for.
5. In the Visits tab, check the dates and times, and fill in the meeting point when you know it.
6. In Apps Script, choose Deploy, New deployment, Web app. Execute as: Me. Who has access: Anyone. Copy the address that ends in `/exec`.
7. Put that address in `site/config.js` as ENDPOINT.
8. In the Sheet, choose "Send me a test sign-up" and check that the invite arrives. Then choose "Remove test sign-ups".

## Put the page online (once)

1. In the GitHub repo: Settings, Pages, Source: GitHub Actions.
2. In Squarespace, where intentionaldata.org's settings live: add a CNAME record, host `capitol`, pointing to `dominiquecharlie.github.io`.
3. Back in Settings, Pages: check that the custom domain is capitol.intentionaldata.org, and turn on Enforce HTTPS once it is offered.

## Day to day

- Close a date: set its status to `closed` in the Visits tab.
- Limit a date: put a number in `seat_limit`. Blank means no limit.
- Turn texting on: set `texts_live` to `yes` in the Settings tab, only after the texting registration is approved.
- Something went wrong: look in the Problems tab.

## How the app gets onto a phone

- Android: the "Put this app on my phone" button opens the phone's own install prompt, or shows the steps.
- iPhone: Apple has no install button for this, so the app shows the three steps.
- The app opens on the person's upcoming dates. Only dates are saved on the phone, never a name, number or email.
- It opens without a signal. Signing up still needs one.
- When a file is added to `site/`, add it to the list in `site/sw.js` too. `test/install-check.py` fails if one is missing.

Try these on a real iPhone and a real Android phone before sharing the link: install after signing up and check that the icon opens on the dates, turn on airplane mode and open it again, and tap "Add these dates to my calendar" from inside the installed app.

## Test it

`node backend/build.mjs`, `node --test 'test/backend-*.mjs'`, then `python3 test/site-check.py`, `python3 test/full-path.py` and `python3 test/install-check.py`.
