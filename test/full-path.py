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

def sign_up(browser, first, last, phone, email, topics, query='', off=(), picks=(), drop=()):
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(URL + '/' + query)
    page.click('#step-start .cut'); page.click('#step-support .cut')
    for topic in topics: page.click(f'.topic[data-id={topic}]')
    page.click('#next-topics'); page.wait_for_selector('#picks .pick')
    for b in page.locator('#picks button:text-is("Pick for me")').all(): b.click()
    for bill in picks: page.check(f'#picks input[data-id="{bill}"]')
    for bill in drop: page.uncheck(f'#picks input[data-id="{bill}"]')
    page.click('#next-pick'); page.click('#step-how .cut')
    for kind in off: page.uncheck(f'#choices input[data-id={kind}]')
    page.click('#step-texts .cut')
    page.fill('#first', first); page.fill('#last', last); page.fill('#phone', phone); page.fill('#email', email)
    page.check('#ok'); page.click('#send')
    return page, errors

try:
    time.sleep(2)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        page, errors = sign_up(browser, 'Zo\u00eb', 'r', '(512) 555-0199', 'zoe@example.org', ['data-centers', 'jobs'], '?from=linkedin', drop=['HB 9001', 'SB 9003'])
        page.wait_for_selector('#step-in:not([hidden])')
        assert "You're in, Zo\u00eb" in page.inner_text('#in-title')
        assert 'Texts start soon' in page.inner_text('#in-line') and not page.is_visible('#board')
        s = state()
        person = s['tabs']['People'][0]
        assert person['phone_e164'] == '+15125550199' and person['last_initial'] == 'R' and person['source'] == 'linkedin', person
        assert person['topics'] == 'data-centers, jobs' and not person['speak_mode'] and not person['available_dates'], person
        assert person['bills'] == 'data-centers: SB 9005; jobs: our picks', person
        assert not s['tabs']['Roster'] and not s['events'] and not s['texts']
        shown = page.evaluate('window.CAPITOL.CONSENT_TEXT')
        assert s['tabs']['Consent'][0]['consent_text'] == shown == ' '.join(shown.split()) and 'Up to 30 texts a month' in shown
        assert len(s['mail']) == 1 and not s['tabs']['Problems'] and not s['tabs']['TextLog']

        # The page shows the approved bills from the Sheet and none of the others.
        page.click('#step-in [data-go=bills]'); page.wait_for_selector('.bill-row')
        ids = {r.inner_text() for r in page.locator('.bill-no').all()}
        rows = s['tabs']['Bills']
        assert ids == {r['bill_id'] for r in rows if r['approval'] == 'approved'} and len(ids) < len(rows), ids
        page.click('.bill-row'); page.wait_for_selector('#step-bill:not([hidden])')
        row = next(r for r in rows if r['bill_id'] == page.inner_text('#bill-id'))
        assert page.inner_text('.lead') == row['summary_plain'] and page.get_attribute('#bill-url', 'href') == row['bill_url']
        # Every approved lesson opens with the Sheet's own words, and the hearing page shows what is approved.
        page.click('#bill-go')
        for day, kind in enumerate(['bill_plain', 'who_it_affects', 'who_wrote', 'what_to_ask', 'speak_up'], 1):
            page.wait_for_function(f"document.getElementById('bill-id').textContent.includes('day {day}')")
            lesson = next(r for r in s['tabs']['BillTexts'] if r['bill_id'] == row['bill_id'] and r['kind'] == kind)
            assert page.inner_text('#bill-title') == lesson['lesson_headline'], (day, lesson['lesson_headline'])
            page.click('#bill-go')
        page.wait_for_selector('.days'); assert page.locator('.days .check').count() == 5
        page.goto(URL + '/#hearings'); page.wait_for_selector('#hearing-list .hearing')
        assert page.locator('#hearing-list .hearing').count() == 2

        # Texts on: a hello goes out at sign-up, and the page says so.
        urllib.request.urlopen(urllib.request.Request(URL + '/__set', data=json.dumps({'texts_live': 'yes'}).encode(), method='POST'))
        page, more = sign_up(browser, 'Luis', 'T', '512 555 0188', '', ['education'])
        page.wait_for_selector('#step-in:not([hidden])')
        assert 'Watch for a hello' in page.inner_text('#in-line') and page.is_visible('#board')
        texts = state()['texts']
        assert state()['tabs']['People'][1]['bills'] == 'education: our picks'
        assert len(texts) == 1 and 'Education' in texts[0]['Body'] and 'STOP' in texts[0]['Body'] and len(texts[0]['Body']) < 320, texts
        assert len(state()['tabs']['People']) == 2

        # Someone who only wants the alerts keeps them, and is told no lesson is coming.
        page, only = sign_up(browser, 'Ana', 'P', '512 555 0166', '', ['jobs'], off=['lessons'])
        page.wait_for_selector('#step-in:not([hidden])')
        ana = next(r for r in state()['tabs']['People'] if r['first_name'] == 'Ana')
        assert ana['texts'] == 'hearings, assemblies, capitol' and not page.is_visible('#board') and page.is_visible('#in-capitol'), ana
        assert "hearing alerts, It's Assembly! invites and Capitol meetups." in state()['texts'][-1]['Body'], state()['texts'][-1]
        more += only

        # A web address as a name is stopped with a plain message, and nothing is saved.
        page, even_more = sign_up(browser, 'win at bit.ly', 'x', '512 555 0177', 'a@example.org', ['jobs'])
        page.wait_for_function("document.getElementById('err-first_name').textContent !== ''")
        assert len(state()['tabs']['People']) == 3
        assert not (errors + more + even_more)
        browser.close()
    print('Full path: all good')
finally:
    server.terminate()
