"""Drives the bill review window with the real bills. Run: python3 test/review-check.py"""
import base64, json, subprocess, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parent.parent
server = subprocess.Popen(['node', str(ROOT / 'test/review-server.mjs'), '8799'])
URL = 'http://127.0.0.1:8799/'
state = lambda: json.load(urllib.request.urlopen(URL + 'state'))
bill = lambda id: next(b for b in state()['Bills'] if b['bill_id'] == id)
day = lambda id, kind: next(t for t in state()['BillTexts'] if t['bill_id'] == id and t['kind'] == kind)
FONTS = ''.join(f"@font-face{{font-family:'{n}';font-weight:{w};src:url(data:font/woff2;base64,{base64.b64encode((ROOT / f'site/fonts/{f}-latin-{w}-normal.woff2').read_bytes()).decode()})}}" for n, f, w in
  (('Caveat', 'caveat', 700), ('Gochi Hand', 'gochi-hand', 400), ('Atkinson Hyperlegible', 'atkinson-hyperlegible', 400), ('Atkinson Hyperlegible', 'atkinson-hyperlegible', 700)))
try:
    time.sleep(2)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        page = b.new_page(viewport={'width': 1180, 'height': 700}); errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(content_type='text/css', body=FONTS))
        page.goto(URL); page.wait_for_selector('#main:not([hidden])')
        said = lambda text: page.wait_for_function('t => document.getElementById("say").textContent.includes(t)', arg=text)
        first = page.inner_text('#no')
        assert first == 'HB 605' and page.locator('.bubble').count() == 5 and '0 of 69 approved' in page.inner_text('#all'), first
        assert page.locator('.cat').count() == 15
        # It opens on what changed, with the bill's own words beside each fix.
        assert page.locator('.change').count() == len(next(b for b in json.loads((ROOT / 'backend/bills/bills.json').read_text()) if b['bill_id'] == first)['changes']) > 5 and 'The bill says' in page.inner_text('#read')
        page.screenshot(path=str(ROOT / 'test/shots/review-1.png'))
        # The bubbles are the exact texts, and a tap opens that day's lesson.
        for i, kind in enumerate(['bill_plain', 'who_it_affects', 'who_wrote', 'what_to_ask', 'speak_up']):
            row = day(first, kind)
            assert page.locator('.bubble').nth(i).text_content() == row['body'], kind
            page.locator('.bubble').nth(i).click(); assert page.inner_text('#read .headline') == row['lesson_headline']
        page.locator('.bubble').first.click(); page.screenshot(path=str(ROOT / 'test/shots/review-2.png'))
        # Fix the wording, with the rules checked before anything is saved.
        page.click('text="Fix the wording"'); page.wait_for_selector('#f-middle'); page.screenshot(path=str(ROOT / 'test/shots/review-3.png'))
        assert page.is_disabled('#approve')
        words = page.input_value('#f-middle'); before = day(first, 'bill_plain')
        page.fill('#f-middle', words + ' x' * 200); assert 'too long' in page.inner_text('.hint.over')
        page.click('#read .big'); said('too long'); assert day(first, 'bill_plain') == before and page.is_visible('#f-middle')
        page.fill('#f-middle', words.replace('What it would do: create', 'What it would do: set up') + ' It\u2019s \u201cnew\u201d.'); page.fill('#f-lesson', '- One thing\n- Two things\n\nThe end.')
        assert 'set up' in page.locator('.bubble').first.inner_text(), 'the phone follows along'
        page.click('#read .big'); said('Saved')
        after = day(first, 'bill_plain')
        assert 'set up' in after['body'] and 'It\'s "new". More: https://' in after['body'] and after['body'].endswith(before['body'][-60:]) and after['note'] == 'You changed the wording' and after['approval'] == 'needs review', after
        assert page.locator('#read li').count() == 2 and 'set up' in page.locator('.bubble').first.inner_text()
        page.click('#tabs button >> nth=0'); page.click('text="Fix the wording"'); page.fill('#f-title', 'A new title'); page.click('#read .big'); said('Saved'); assert page.inner_text('#title') == 'A new title' and bill(first)['title_plain'] == 'A new title'
        page.click('text="Fix the wording"'); page.fill('#f-title', 'zzz'); page.click('#read .row .small'); assert page.inner_text('#title') == 'A new title'
        # Suggest a change, with the highlighted words along. The bill then waits out of the queue.
        page.click('#tabs button >> nth=2'); page.locator('.bubble').nth(1).evaluate("n => { const r = document.createRange(); r.setStart(n.firstChild, 0); r.setEnd(n.firstChild, 27); getSelection().removeAllRanges(); getSelection().addRange(r); }")
        page.wait_for_timeout(100); page.click('text="Suggest a change"'); assert page.inner_text('#box blockquote') == 'Intentional Data Collective' and page.is_disabled('#approve')
        page.click('#box .big'); said('Write your suggestion first'); page.fill('#f-suggest', 'Say what it does first.\nThen the rest.'); page.screenshot(path=str(ROOT / 'test/shots/review-5.png'))
        page.click('#box .big'); said('tell Claude in your chat'); s = state()['Suggestions'][0]
        assert (s['bill_id'], s['part'], s['about_words'], s['status']) == (first, 'Tuesday', 'Intentional Data Collective', 'open') and 'Then the rest.' in s['suggestion']
        assert page.inner_text('#state') == 'Waiting on your suggestion' and 'Say what it does first' in page.inner_text('#mine') and '1 bill is waiting' in page.inner_text('.cat >> nth=1')
        page.screenshot(path=str(ROOT / 'test/shots/review-6.png'))
        page.click('text="Suggest a change"'); assert page.locator('#box blockquote').count() == 0; page.fill('#f-suggest', 'Another'); page.click('#box .big'); said('Saved'); page.wait_for_function('document.querySelectorAll(".mine").length === 2')
        page.click('.mine >> nth=1 >> text="Take it back"'); said('Taken back'); assert len(state()['Suggestions']) == 1
        page.click('text="Suggest a change"'); page.click('#box .small'); assert page.locator('#box').count() == 0
        page.click('.cat >> nth=1'); assert page.inner_text('#no') == first
        page.click('.cat >> nth=0'); assert page.inner_text('#no') != first, 'a waiting bill is not next'
        page.click('#back')
        # Approving it anyway asks first.
        asked = []; page.once('dialog', lambda d: (asked.append(d.message), d.dismiss())); page.click('#approve'); assert "hasn't answered" in asked[0] and bill(first)['approval'] == 'needs review'
        # Once answered, the reply shows under the suggestion and the bill is back in the queue.
        urllib.request.urlopen(URL + 'answer'); answered = b.new_page(viewport={'width': 1180, 'height': 700}); answered.goto(URL); answered.wait_for_selector('#main:not([hidden])')
        assert answered.inner_text('#no') == first and 'Claude: Done.' in answered.inner_text('#mine') and answered.inner_text('#state') == 'Changed after your suggestion' and '1 bill ready for you' in answered.inner_text('.cat >> nth=1') and answered.is_visible('#newer')
        answered.click('.bubble >> nth=1'); answered.locator('#mine').scroll_into_view_if_needed(); answered.screenshot(path=str(ROOT / 'test/shots/review-7.png')); answered.close()
        page.goto(URL); page.wait_for_selector('#main:not([hidden])')
        # A bill far down the list goes first once it has been changed after a suggestion, and then the line picks up where it was.
        late = b.new_page(viewport={'width': 1180, 'height': 700}); late.goto(URL); late.wait_for_selector('#main:not([hidden])'); late.click('.cat:has-text("Insurance")'); late.click('text="Suggest a change"'); late.fill('#f-suggest', 'Plainer, please.'); late.click('#box .big'); late.wait_for_selector('.mine')
        urllib.request.urlopen(URL + 'answer'); late.goto(URL); late.wait_for_selector('#main:not([hidden])'); order = [late.inner_text('#no')]
        for _ in range(2): late.click('#skip'); order.append(late.inner_text('#no'))
        assert set(order[:2]) == {first, 'SB 485'} and order[2] not in order[:2], order
        late.close(); page.goto(URL); page.wait_for_selector('#main:not([hidden])')
        # Approve and next, then take it back.
        page.click('#approve'); said(first + ' is approved'); second = page.inner_text('#no')
        assert second != first and bill(first)['approval'] == 'approved' and all(t['approval'] == 'approved' for t in state()['BillTexts'] if t['bill_id'] == first) and '1 of 69 approved' in page.inner_text('#all')
        page.click('#skip'); assert page.inner_text('#no') not in (first, second)
        page.click('#back'); assert page.inner_text('#no') == second; page.click('#back'); assert page.inner_text('#no') == first and page.inner_text('#state') == 'Approved'
        page.click('#undo'); said('needs your review again'); assert bill(first)['approval'] == 'needs review'
        # Following "next" fills every category with as few approvals as it can.
        page.click('.cat >> nth=0'); n = 0
        while 'categories still need' in page.inner_text('#all') or 'category still needs' in page.inner_text('#all'):
            was = page.inner_text('#no'); page.click('#approve'); said(was + ' is approved'); n += 1
            if n == 8: page.screenshot(path=str(ROOT / 'test/shots/review-4.png'))
            assert n < 45
        assert 'Every category has enough' in page.inner_text('#all'); print(n, 'approvals fill every category')
        page.click('.cat:has-text("Insurance")'); assert page.inner_text('#no') == 'SB 485'; page.click('#skip'); said('Every bill here is approved')
        # Words changed in the Sheet after opening are never approved unseen.
        page.set_viewport_size({'width': 820, 'height': 560}); page.click('.cat >> nth=0')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'); page.screenshot(path=str(ROOT / 'test/shots/review-small.png'))
        now = page.inner_text('#no'); other = b.new_page(); other.goto(URL); other.wait_for_selector('#main:not([hidden])')
        while other.inner_text('#no') != now: other.click('#skip')
        other.click('#tabs button >> nth=0'); other.click('text="Fix the wording"'); other.fill('#f-title', 'Changed elsewhere'); other.click('#read .big'); other.wait_for_function('document.getElementById("say").textContent === "Saved."')
        page.click('#approve'); said('words changed in the Sheet'); assert bill(now)['approval'] == 'needs review' and page.inner_text('#title') == 'Changed elsewhere'
        # A lost connection says so and changes nothing.
        page.route('**/call/**', lambda r: r.abort()); page.click('#approve'); said("didn't save"); assert page.is_enabled('#approve')
        assert not errors, errors
        b.close()
    print('Review window: all good')
finally:
    server.terminate()
