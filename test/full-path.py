# Walks the real page against the real saving code (with stand-ins for Google) and checks what was saved.
import json, subprocess, sys, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = '8793'
server = subprocess.Popen(['node', str(ROOT / 'test/dev-server.mjs'), PORT])
URL = 'http://localhost:' + PORT

def state():
    return json.load(urllib.request.urlopen(URL + '/__state'))

def sign_up(browser, first, last, phone, email, days, query=''):
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(URL + '/' + query)
    page.click('#step-start [data-go]')
    page.click('#step-support [data-go]')
    page.click('.topic[data-id=data-centers]')
    page.click('.topic[data-id=jobs]')
    page.click('#next-topics')
    page.click('.way[data-id=either]')
    page.click('#next-speak')
    for day in days:
        page.click(f'.day[aria-label*="{day}"]')
    page.click('#next-dates')
    page.click('#step-how [data-go]')
    page.fill('#first', first)
    page.fill('#last', last)
    page.fill('#phone', phone)
    page.fill('#email', email)
    page.check('#ok')
    page.click('#send')
    return page, errors

try:
    time.sleep(2)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        page, errors = sign_up(browser, 'Zo\u00eb', 'r', '(512) 555-0199', 'zoe@example.org', ['January 19', 'January 29'], '?from=linkedin')
        page.wait_for_selector('#step-in:not([hidden])')
        assert "You're in, Zo\u00eb" in page.inner_text('#in-title')
        s = state()
        person = s['tabs']['People'][0]
        assert person['phone_e164'] == '+15125550199' and person['last_initial'] == 'R' and person['source'] == 'linkedin', person
        assert person['topics'] == 'data-centers, jobs' and person['speak_mode'] == 'either', person
        assert [r['visit_id'] for r in s['tabs']['Roster']] == ['2027-01-19', '2027-01-29']
        shown = page.evaluate('window.CAPITOL.CONSENT_TEXT')
        assert s['tabs']['Consent'][0]['consent_text'] == shown == ' '.join(shown.split())
        # 9:30 AM and 4:00 PM in Austin.
        assert [e['start'] for e in s['events']] == ['2027-01-19T15:30:00.000Z', '2027-01-29T22:00:00.000Z'], s['events']
        assert all(not e['guestsCanSeeGuests'] for e in s['events'])
        assert len(s['mail']) == 1 and not s['tabs']['Problems'] and not s['tabs']['TextLog']

        # No email: saved, no invite, and the page does not promise one.
        page, more = sign_up(browser, 'Luis', 'T', '512 555 0188', '', ['February 2'])
        page.wait_for_selector('#step-in:not([hidden])')
        assert 'invite' not in page.inner_text('#step-in').lower()
        assert len(state()['events']) == 2 and len(state()['tabs']['People']) == 2

        # A web address as a name is stopped with a plain message, and nothing is saved.
        page, even_more = sign_up(browser, 'win at bit.ly', 'x', '512 555 0177', 'a@example.org', ['February 2'])
        page.wait_for_function("document.getElementById('err-first_name').textContent !== ''")
        assert len(state()['tabs']['People']) == 2
        assert not (errors + more + even_more)
        browser.close()
    print('Full path: all good')
finally:
    server.terminate()
