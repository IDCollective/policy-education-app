"""Browser check of the sign-up page. Run: python3 test/site-check.py"""
import functools, json, pathlib, re, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE, SHOTS = ROOT / 'site', ROOT / 'test/shots'
ENDPOINT = 'https://script.google.com/macros/s/test/exec'
STEPS = ['start', 'support', 'topics', 'speak', 'dates', 'how', 'you', 'in']
FAILS = []
CHECKS = [0]

def check(ok, what):
    CHECKS[0] += 1
    if not ok:
        FAILS.append(what)
        print('FAIL', what)

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(SITE)))
threading.Thread(target=server.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{server.server_port}/'

def visits(n=16):
    out = []
    days = [('01', 19, 22), ('01', 26, 29), ('02', 2, 5), ('02', 9, 12), ('02', 16, 19), ('02', 23, 26), ('03', 2, 5), ('03', 9, 12)]
    for m, tue, fri in days:
        for d, kind, start, end in ((tue, 'tuesday_visit', '09:30', '11:30'), (fri, 'friday_followup', '16:00', '17:30')):
            date = f'2027-{m}-{d:02d}'
            out.append(dict(id=date, date=date, type=kind, start=start, end=end))
    return out[:n]

class Fake:
    def __init__(self, **kw):
        self.textsLive = False; self.requireEmail = False; self.list = visits(); self.get_fails = 0
        self.posts = []; self.answer = None; self.hold = False; self.held = []; self.abort = False
        self.__dict__.update(kw)

    def signup_ok(self, body, **extra):
        dates = [v for v in self.list if v['id'] in body['visitIds']]
        return dict(ok=True, dates=dates, full=[], invites=bool(body['email']), textsLive=self.textsLive, needsStart=False, **extra)

    def handle(self, route):
        req = route.request
        if req.method == 'GET':
            if self.get_fails:
                self.get_fails -= 1
                return route.fulfill(json={'ok': False, 'error': 'server'}, headers=CORS)
            return route.fulfill(json=dict(ok=True, textsLive=self.textsLive, requireEmail=self.requireEmail, visits=self.list), headers=CORS)
        body = json.loads(req.post_data)
        self.posts.append(body)
        check(req.headers['content-type'] == 'text/plain;charset=utf-8', 'post content type')
        if self.abort: return route.abort()
        if self.hold: return self.held.append(route)
        answer = self.answer or self.signup_ok(body)
        route.fulfill(json=answer, headers=CORS)

CORS = {'Access-Control-Allow-Origin': '*'}

def open_page(browser, fake, size=(390, 844), endpoint=ENDPOINT, query='', **ctx):
    context = browser.new_context(viewport={'width': size[0], 'height': size[1]}, accept_downloads=True, service_workers='block', **ctx)
    page = context.new_page()
    page.errors, page.outside = [], []
    page.on('console', lambda m: m.type in ('error', 'warning') and page.errors.append(m.text))
    page.on('pageerror', lambda e: page.errors.append(str(e)))
    page.on('request', lambda r: not r.url.startswith((BASE, ENDPOINT, 'blob:', 'data:')) and page.outside.append(r.url))
    config = (SITE / 'config.js').read_text().replace("ENDPOINT: ''", f"ENDPOINT: '{endpoint}'")
    page.route('**/config.js', lambda r: r.fulfill(body=config, content_type='text/javascript'))
    page.route(ENDPOINT + '**', fake.handle)
    page.goto(BASE + query)
    return page

def done(page, where, allow=None):
    # The offline copy is off in these checks on purpose. install-check.py covers it.
    errors = [e for e in page.errors if not (allow and allow in e) and 'Service Worker registration blocked' not in e]
    check(not errors, f'{where}: console {errors}')
    check(not page.outside, f'{where}: outside requests {page.outside}')
    page.context.close()

LAYOUT = r"""() => {
  const vw = document.documentElement.clientWidth, out = [], boxes = [];
  if (document.documentElement.scrollWidth > vw) out.push('horizontal scroll ' + document.documentElement.scrollWidth);
  const root = document.querySelector('.step:not([hidden])') || document.querySelector('main');
  const main = document.querySelector('main').getBoundingClientRect();
  const seen = (e) => !e.closest('.trap,[hidden]') && getComputedStyle(e).visibility !== 'hidden';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const e = n.parentElement;
    if (!n.textContent.trim() || !seen(e) || e.closest('noscript')) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    for (const b of r.getClientRects()) if (b.width) boxes.push({ e, b, t: n.textContent.trim().slice(0, 30) });
    // A word split across two lines counts as cut off.
    for (const m of n.textContent.matchAll(/[A-Za-z']+/g)) {
      const w = document.createRange(); w.setStart(n, m.index); w.setEnd(n, m.index + m[0].length);
      const tops = [...w.getClientRects()].map((x) => Math.round(x.top));
      if (new Set(tops).size > 1 && !e.closest('.flap')) out.push('word broken: ' + m[0]);
    }
  }
  root.querySelectorAll('input, .day, .photo-art, .support-art, .arrow, .topic svg.icon').forEach((e) => {
    if (seen(e)) boxes.push({ e, b: e.getBoundingClientRect(), t: e.id || e.getAttribute('class') });
  });
  for (const { b, t } of boxes) if (b.left < main.left - 1 || b.right > main.right + 1) out.push('outside column: ' + t);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], c = boxes[j];
    if (a.e === c.e || a.e.contains(c.e) || c.e.contains(a.e)) continue;
    const x = Math.min(a.b.right, c.b.right) - Math.max(a.b.left, c.b.left);
    const y = Math.min(a.b.bottom, c.b.bottom) - Math.max(a.b.top, c.b.top);
    if (x > 3 && y > 6) out.push(`overlap: ${a.t} / ${c.t} (${x | 0}x${y | 0})`);
  }
  root.querySelectorAll('button, p, h1, li, label, span:not(.box)').forEach((e) => {
    if (seen(e) && e.clientWidth && !e.matches('.topic,.way,.day,.box') && e.scrollWidth > e.clientWidth + 2) out.push('cut: ' + e.textContent.trim().slice(0, 30));
  });
  return out;
}"""

def settle(page):
    page.evaluate('document.fonts.ready')
    page.wait_for_timeout(150)

def layout(page, where):
    page.emulate_media(reduced_motion='reduce')
    settle(page)
    problems = page.evaluate(LAYOUT)
    check(not problems, f'{where}: {problems[:6]}')

def step(page, name):
    page.wait_for_selector(f'#step-{name}:not([hidden])')
    check(page.url.endswith('#' + name) or name == 'start', f'url for {name}: {page.url}')

def walk(page, hook=lambda name: None, name='Maria', email='maria@example.org', ndates=3):
    step(page, 'start'); hook('start'); page.click('text="I\'m in"')
    step(page, 'support'); hook('support'); page.click('#step-support .cut')
    step(page, 'topics')
    for t in ('data-centers', 'education', 'health-care'): page.click(f'.topic[data-id="{t}"]')
    hook('topics'); page.click('#next-topics')
    step(page, 'speak'); page.click('.way[data-id="hearing"]'); hook('speak'); page.click('#next-speak')
    step(page, 'dates'); page.wait_for_selector('#dates-card:not([hidden])')
    ids = [v['id'] for v in visits()]
    for i in ([ids[0], ids[3], ids[4]] if ndates == 3 else ids[:ndates]): page.click(f'.day[data-id="{i}"]')
    hook('dates'); page.click('#next-dates')
    step(page, 'how'); hook('how'); page.click('#step-how .cut')
    step(page, 'you')
    fill(page, name, email)
    hook('you')

def fill(page, name='Maria', email='maria@example.org'):
    page.fill('#first', name); page.fill('#last', 'g'); page.fill('#phone', '(512) 555-0142'); page.fill('#email', email)
    page.check('#ok')

def send(page):
    page.click('#send'); step(page, 'in')

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

    # Layout of every step at four sizes, and at 200% text size.
    for size, zoom in [((320, 568), 1), ((390, 844), 1), ((768, 1024), 1), ((1280, 800), 1), ((320, 568), 2), ((390, 844), 2)]:
        fake = Fake()
        page = open_page(browser, fake, size, reduced_motion='reduce')
        if zoom == 2: page.add_style_tag(content='html{font-size:200%}')
        tag = f'{size[0]}x{size[1]}' + ('-200' if zoom == 2 else '')
        def hook(name):
            layout(page, f'{tag} {name}')
            shot = zoom == 1 and (size == (390, 844) or (size == (320, 568) and name in ('start', 'topics', 'you', 'dates'))
                                  or (size == (1280, 800) and name == 'start'))
            if shot or zoom == 2:
                page.evaluate('document.activeElement.blur()')
                page.screenshot(path=str(SHOTS / f'{name}-{tag}.png'), full_page=True)
        walk(page, hook)
        send(page); page.wait_for_timeout(100); hook('in')
        done(page, tag)

    # Flow, history, storage, disabled states.
    fake = Fake()
    page = open_page(browser, fake, query='?from=flyer_1!-<b>')
    page.goto(BASE + '#you'); step(page, 'topics')
    check(page.is_disabled('#next-topics') and page.inner_text('#next-topics') == 'Pick at least one', 'topics disabled')
    for t in ('jobs', 'labels', 'insurance', 'education'): page.click(f'.topic[data-id="{t}"]')
    check(page.inner_text('#topic-line') == "That's 3. Tap one off to swap it.", 'fourth topic line')
    check(page.locator('.topic[aria-pressed="true"]').count() == 3, 'max 3')
    page.click('#next-topics'); step(page, 'speak')
    check(page.evaluate('document.activeElement.tagName') == 'H1', 'focus moves to heading')
    check(page.is_disabled('#next-speak'), 'speak disabled')
    page.click('.way[data-id="either"]'); page.click('#next-speak'); step(page, 'dates')
    check(page.is_disabled('#next-dates') and page.locator('.day[aria-pressed="true"]').count() == 0, 'dates start empty')
    page.go_back(); step(page, 'speak'); page.go_back(); step(page, 'topics'); page.go_forward(); step(page, 'speak')
    page.click('#next-speak'); page.click('.day[data-id="2027-01-19"]'); page.click('#next-dates'); page.click('#step-how .cut'); step(page, 'you')
    check(page.is_disabled('#send'), 'send disabled')
    page.fill('#first', 'Zelda'); page.fill('#last', 'q'); page.fill('#phone', '5125550142'); page.fill('#email', 'z@example.org')
    check(page.is_disabled('#send'), 'send disabled without check')
    check(not page.is_checked('#ok'), 'box starts unchecked')
    stored = page.evaluate('JSON.stringify({s: {...sessionStorage}, l: {...localStorage}})')
    check(not re.search('Zelda|5125550142|example|"q"', stored + page.url), f'no personal data stored: {stored}')
    check('jobs' in stored and '2027-01-19' in stored, 'answers stored')
    page.reload(); step(page, 'you')
    check(page.input_value('#first') == '' and page.input_value('#phone') == '' and page.input_value('#email') == '', 'contact cleared on reload')
    page.goto(BASE + '?from=flyer_1!-<b>#dates'); page.wait_for_selector('.day[aria-pressed="true"]')
    check(page.locator('.day[aria-pressed="true"]').count() == 1, 'date kept after reload')
    page.click('#next-dates'); page.click('#step-how .cut'); step(page, 'you'); fill(page); send(page)
    body = fake.posts[-1]
    check(body['phone'] == '+15125550142' and body['lastInitial'] == 'G' and body['source'] == 'flyer1-b', f'payload {body}')
    check(body['consent'] is True and body['consentVersion'] == '2026-12-22' and body['website'] == '' and '?' not in body['pageUrl'], 'payload rest')
    check(page.evaluate('sessionStorage.length') == 0, 'storage cleared after success')
    page.go_back(); step(page, 'topics')
    done(page, 'flow')

    # Sends once; slow answer state.
    fake = Fake(hold=True)
    page = open_page(browser, fake); walk(page)
    page.dblclick('#send'); page.evaluate("document.getElementById('form').requestSubmit()"); page.wait_for_timeout(200)
    check(len(fake.posts) == 1, f'double click sends once ({len(fake.posts)})')
    check(page.inner_text('#send') == 'Signing you up' and page.is_disabled('#send'), 'sending state')
    fake.held[0].fulfill(json=fake.signup_ok(fake.posts[0]), headers=CORS); step(page, 'in')
    done(page, 'double')

    # Every failure code, then retry with the same requestId.
    phone_msg = "That number doesn't look right. Use a 10-digit US mobile number."
    again = "That didn't go through. Your answers are still here, so please try again."
    codes = {'bad_request': ('form', again), 'first_name': ('first_name', 'first name'), 'last_initial': ('last_initial', 'last initial'),
             'phone': ('phone', phone_msg), 'email': ('email', 'email'), 'topics': ('topics', 'topics'), 'speak_mode': ('speak', 'speak up'),
             'dates': ('dates', 'dates again'), 'dates_full': ('dates', 'Those dates just filled up. Please pick another.'),
             'consent': ('consent', 'check the box'), 'busy': ('form', again), 'server': ('form', again), 'weird': ('form', again)}
    for code, (box, text) in codes.items():
        fake = Fake(answer={'ok': False, 'error': code})
        page = open_page(browser, fake); walk(page); page.click('#send')
        page.wait_for_function(f"document.getElementById('err-{box}').textContent !== ''")
        check(text in page.inner_text(f'#err-{box}'), f'{code} message: {page.inner_text("#err-" + box)}')
        check(page.input_value('#first') == 'Maria' and page.input_value('#phone') == '(512) 555-0142', f'{code} keeps input')
        check(page.locator('#step-in:not([hidden])').count() == 0, f'{code} no success')
        layout(page, f'error {code}')
        if box == 'form':
            page.click('#send'); page.wait_for_timeout(200)
            check(fake.posts[0]['requestId'] == fake.posts[1]['requestId'], f'{code} same requestId')
            page.fill('#first', 'Mario'); page.click('#send'); page.wait_for_timeout(200)
            check(fake.posts[2]['requestId'] != fake.posts[0]['requestId'], 'new requestId for new answers')
        done(page, code)

    fake = Fake(abort=True)
    page = open_page(browser, fake); walk(page); page.click('#send'); page.wait_for_selector('#err-form:not(:empty)')
    check(page.inner_text('#err-form') == again and page.input_value('#first') == 'Maria', 'network error')
    done(page, 'network', allow='Failed to load resource')

    fake = Fake(hold=True)
    page = open_page(browser, fake); page.clock.install(); page.reload(); walk(page); page.click('#send')
    page.clock.fast_forward(19000); check(page.inner_text('#err-form') == '', 'no timeout before 20s')
    page.clock.fast_forward(1500); page.wait_for_selector('#err-form:not(:empty)')
    check(page.inner_text('#err-form') == again, 'timeout')
    done(page, 'timeout', allow='Failed to load resource')

    # Local field checks never reach the server.
    fake = Fake()
    page = open_page(browser, fake); walk(page)
    page.fill('#phone', '1125550142'); page.fill('#last', '7'); page.fill('#email', 'nope'); page.click('#send')
    check(page.inner_text('#err-phone') == phone_msg and page.inner_text('#err-email') != '' and page.inner_text('#err-last_initial') != '', 'field errors')
    check(not fake.posts, 'nothing sent with bad fields')
    layout(page, 'field errors')
    done(page, 'fields')

    # Success wording.
    for live, email, needs in [(False, 'm@example.org', False), (False, '', False), (True, 'm@example.org', False), (True, '', False), (True, '', True)]:
        fake = Fake(textsLive=live)
        page = open_page(browser, fake); walk(page, email=email)
        if needs: fake.answer = dict(ok=True, dates=visits(1), full=[], invites=False, textsLive=True, needsStart=True)
        send(page)
        note, line = page.inner_text('#in-note'), page.inner_text('#in-line') if page.is_visible('#in-line') else ''
        tag = f'live={live} email={bool(email)} needs={needs}'
        check(note == f"5 days before each visit, we'll {'text' if live and not needs else 'send'} you what's on the schedule", f'{tag} note {note}')
        want = {(False, True): 'Your calendar invites are on the way to your email.', (False, False): '',
                (True, True): 'Your calendar invites are on the way. Watch for a text from us in the next minute.',
                (True, False): 'Watch for a text from us in the next minute.'}[(live, bool(email))]
        if needs: check('text START' in line and 'Watch for' not in line, f'{tag} line {line}')
        else: check(line == want, f'{tag} line "{line}"')
        layout(page, tag)
        done(page, tag)

    # Long name, 8 dates, filled dates, calendar file, share.
    for size in [(320, 568), (390, 844)]:
        fake = Fake()
        page = open_page(browser, fake, size, permissions=['clipboard-read', 'clipboard-write'])
        long_name = 'Bartholomew-Alexandrina Montgomery-Vanes'
        walk(page, name=long_name, ndates=8); send(page)
        page.wait_for_timeout(5000)
        check(page.inner_text('#in-title') == f"You're in, {long_name}", 'long name')
        check(page.locator('.flaps').count() == 6 and page.inner_text('.board .more') == 'and 2 more', '6 rows and more')
        label = page.get_attribute('#board', 'aria-label')
        check(label.startswith('Your dates: Tuesday January 19, Friday January 22') and label.endswith('and 2 more'), label)
        rows = page.eval_on_selector_all('.flaps', "rs => rs.map(r => [...r.children].map(c => c.firstChild ? c.firstChild.textContent : ' ').join(''))")
        check(rows[0] == 'TUE JAN 19' and rows[4] == 'TUE FEB  2', f'board text {rows}')
        layout(page, f'long name {size}')
        page.screenshot(path=str(SHOTS / f'in-long-{size[0]}.png'), full_page=True)
        with page.expect_download() as d: page.click('#step-in [data-ics]')
        raw = pathlib.Path(d.value.path()).read_bytes().decode()
        check(raw.count('BEGIN:VEVENT') == 8 and '\n' not in raw.replace('\r\n', ''), 'ics events and CRLF')
        check(all(len(l.encode()) <= 75 for l in raw.split('\r\n')), 'ics folding')
        flat = raw.replace('\r\n ', '')
        uids = re.findall(r'UID:(.*?)\r\n', flat)
        check(len(set(uids)) == 8, 'ics unique UID')
        for need in ('BEGIN:VTIMEZONE', 'TZID:America/Chicago', 'BYMONTH=3;BYDAY=2SU', 'DTSTART;TZID=America/Chicago:20270119T093000',
                     'DTEND;TZID=America/Chicago:20270122T173000', 'Texas Capitol\\, Austin\\, TX', 'END:VCALENDAR'):
            check(need in flat, f'ics has {need}')
        page.evaluate("Object.defineProperty(navigator, 'share', {value: undefined})")
        page.click('#step-in [data-share]'); page.wait_for_selector('#step-in [data-share-status]:not(:empty)')
        check(page.inner_text('#step-in [data-share-status]') == 'Link copied.' and page.evaluate('navigator.clipboard.readText()') == BASE, 'share copies')
        done(page, 'long')

    fake = Fake()
    page = open_page(browser, fake); walk(page)
    fake.answer = dict(ok=True, dates=visits(1), full=['2027-01-29'], invites=True, textsLive=False, needsStart=False)
    send(page)
    check('Friday January 29' in page.inner_text('#full-note'), 'full dates named')
    layout(page, 'full'); done(page, 'full')

    # Require email, honest loading states, motion.
    fake = Fake(requireEmail=True)
    page = open_page(browser, fake); walk(page, email='')
    check(page.inner_text('label[for=email]') == 'Email' and page.is_disabled('#send'), 'email required')
    page.fill('#email', 'a@example.org'); check(not page.is_disabled('#send'), 'email given')
    done(page, 'require email')

    for endpoint, fails, label in [('', 0, 'empty'), (ENDPOINT, 1, 'failed')]:
        fake = Fake(get_fails=fails)
        page = open_page(browser, fake, endpoint=endpoint)
        page.click('text="I\'m in"'); page.click('#step-support .cut'); page.click('.topic[data-id="jobs"]'); page.click('#next-topics')
        page.click('.way[data-id="office"]'); page.click('#next-speak'); step(page, 'dates')
        layout(page, label)
        if label == 'empty':
            check(page.inner_text('#dates-status') == 'Sign-up opens soon' and not page.is_visible('#dates-retry') and page.is_disabled('#next-dates'), 'empty endpoint')
        else:
            check("couldn't load" in page.inner_text('#dates-status') and page.is_visible('#dates-retry'), 'load failed')
            page.click('#dates-retry'); page.wait_for_selector('#dates-card:not([hidden])')
            check(page.locator('.day').count() == 16 and not page.is_visible('#dates-retry'), 'try again works')
        done(page, label)

    fake = Fake(list=[v for v in visits() if v['id'] not in ('2027-01-22', '2027-01-26', '2027-01-29')])
    page = open_page(browser, fake); page.wait_for_function("document.querySelectorAll('.week:not(.head)').length === 7")
    check(page.locator('.day').count() == 13, 'missing dates leave places empty')
    done(page, 'gaps')

    # Keyboard only.
    fake = Fake()
    page = open_page(browser, fake)
    def tab_to(selector):
        for _ in range(60):
            page.keyboard.press('Tab')
            if page.evaluate('s => document.activeElement.matches(s)', selector): return
        check(False, 'keyboard cannot reach ' + selector)
    def press(selector, key='Enter'):
        tab_to(selector); page.keyboard.press(key)
    press('#step-start .cut'); step(page, 'support'); press('#step-support .cut'); step(page, 'topics')
    press('.topic[data-id="pricing"]', 'Space'); press('#next-topics'); step(page, 'speak')
    press('.way[data-id="office"]', 'Space'); press('#next-speak'); step(page, 'dates'); page.wait_for_selector('.day')
    press('.day[data-id="2027-02-02"]', 'Space'); press('#next-dates'); step(page, 'how'); press('#step-how .cut'); step(page, 'you')
    for sel, text in (('#first', 'Kay'), ('#last', 'B'), ('#phone', '512-555-0142'), ('#email', '')):
        tab_to(sel); page.keyboard.type(text)
    press('#ok', 'Space'); press('#send'); step(page, 'in'); tab_to('#step-in [data-ics]'); tab_to('#step-in [data-share]')
    done(page, 'keyboard')

    # Other pages.
    for path in ('privacy.html', 'terms.html', '404.html'):
        page = open_page(browser, Fake(), (320, 568), query=path)
        layout(page, path)
        check('[contact email]' in page.inner_text('main') or path == '404.html', f'{path} contact')
        if path != '404.html': check('December 22, 2026' in page.inner_text('main'), f'{path} date')
        page.screenshot(path=str(SHOTS / f'{path[:-5]}.png'), full_page=True)
        if path == '404.html':
            page.wait_for_url(BASE, timeout=8000)
        done(page, path)

    for f in SITE.rglob('*'):
        if f.suffix in ('.html', '.css', '.js', '.svg'):
            check('\u2014' not in f.read_text(), f'em dash in {f.name}')
    browser.close()

server.shutdown()
print(f'{CHECKS[0]} checks, {len(FAILS)} failed')
raise SystemExit(1 if FAILS else 0)
