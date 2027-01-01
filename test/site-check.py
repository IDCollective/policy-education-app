"""Browser check of the sign-up page. Run: python3 test/site-check.py"""
import functools, json, pathlib, re, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE, SHOTS = ROOT / 'site', ROOT / 'test/shots'
ENDPOINT = 'https://script.google.com/macros/s/test/exec'
STEPS = ['start', 'support', 'topics', 'pick', 'how', 'texts', 'you', 'in', 'bills', 'bill']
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

def bills():
    def one(n, topics, title, priority, **kw):
        row = dict(id=f'HB {n}', topics=topics, priority=priority, title=title,
                   summary='Big data centers would have to say how much power and water they use, every three months, and anyone could look it up.',
                   affects='Families near data centers, whose water and power bills can rise, and cities deciding whether to approve new ones.',
                   author='Rep. Example, House District 000', status='Filed, not yet sent to a committee',
                   url=f'https://capitol.texas.gov/tlodocs/90R/billtext/html/HB0{n}I.htm',
                   historyUrl=f'https://capitol.texas.gov/BillLookup/History.aspx?LegSess=90R&Bill=HB{n}')
        row['lessons'] = [dict(kind=k, headline=f'{h} for HB {n}', body='The first paragraph says it simply.\n\nWhat changes:\n- One thing\n- Another thing\n\nA last thought.',
                               quote='A covered facility shall report the total volume of water consumed.' if k == 'bill_plain' else '', where='Section 1' if k == 'bill_plain' else '',
                               plain='Big data centers have to say how much water they use.' if k == 'bill_plain' else '', source=row['url'])
                          for k, h in (('bill_plain', 'A water report'), ('who_it_affects', 'Families nearby'), ('who_wrote', 'Meet the author'), ('what_to_ask', 'Four questions'), ('speak_up', 'It is waiting'))]
        row.update(kw)
        return row
    return [one(9001, ['data-centers'], 'Make big data centers report their power and water use', 1),
            one(9002, ['education', 'checking-ai'], 'Test AI tools before schools use them with students', 2),
            one(9003, ['data-centers'], 'End the sales tax break for new data centers', 3),
            one(9004, ['pricing'], 'Stop landlords from sharing rent data to set prices', 4, affects='', historyUrl='javascript:alert(1)', lessons=[])]

def hearings():
    return [dict(billIds=['HB 9001', 'HB 9003'], chamber='House', committee='State Affairs', date='2027-02-09', time='08:00', place='JHR 120', invited=False,
                 noticeUrl='https://capitol.texas.gov/tlodocs/90R/schedules/html/C450.HTM', commentUrl='https://comments.house.texas.gov/home?c=c450'),
            dict(billIds=['HB 9001'], chamber='Senate', committee='Business', date='2027-02-20', time='09:00', later=True, place='E1.036', invited=False, video=True, videoUrl='https://zoom.us/meeting/register/abc', noticeUrl='https://capitol.texas.gov/x.HTM', commentUrl=''),
            dict(billIds=['HB 9002'], chamber='Senate', committee='Education', date='2027-02-10', time='13:30', place='E1.028', invited=True, noticeUrl='javascript:alert(1)', commentUrl='')]

class Fake:
    def __init__(self, **kw):
        self.textsLive = False; self.requireEmail = False; self.list = bills(); self.hearings = hearings(); self.get_fails = 0
        self.posts = []; self.answer = None; self.hold = False; self.held = []; self.abort = False
        self.__dict__.update(kw)

    def signup_ok(self, body, **extra):
        return dict(ok=True, dates=[], full=[], invites=False, textsLive=self.textsLive, needsStart=False, hello=self.textsLive, **extra)

    def handle(self, route):
        req = route.request
        if req.method == 'GET':
            if self.get_fails:
                self.get_fails -= 1
                return route.fulfill(json={'ok': False, 'error': 'server'}, headers=CORS)
            return route.fulfill(json=dict(ok=True, textsLive=self.textsLive, requireEmail=self.requireEmail, visitsOpen=False, bills=self.list, hearings=self.hearings), headers=CORS)
        body = json.loads(req.post_data)
        self.posts.append(body)
        check(req.headers['content-type'] == 'text/plain;charset=utf-8', 'post content type')
        if self.abort: return route.abort()
        if self.hold: return self.held.append(route)
        answer = self.answer or self.signup_ok(body)
        route.fulfill(json=answer, headers=CORS)

CORS = {'Access-Control-Allow-Origin': '*'}

def open_page(browser, fake, size=(390, 844), endpoint=ENDPOINT, query='', signup=True, **ctx):
    context = browser.new_context(viewport={'width': size[0], 'height': size[1]}, accept_downloads=True, service_workers='block', **ctx)
    page = context.new_page()
    page.errors, page.outside = [], []
    page.on('console', lambda m: m.type in ('error', 'warning') and page.errors.append(m.text))
    page.on('pageerror', lambda e: page.errors.append(str(e)))
    page.on('request', lambda r: not r.url.startswith((BASE, ENDPOINT, 'blob:', 'data:')) and page.outside.append(r.url))
    config = re.sub(r"ENDPOINT: '[^']*'", f"ENDPOINT: '{endpoint}'", (SITE / 'config.js').read_text()).replace('SIGNUP_OPEN: false', f'SIGNUP_OPEN: {str(signup).lower()}')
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
  const seen = (e) => !e.closest('.trap,[hidden]') && !(e.closest('details:not([open])') && !e.closest('summary')) && getComputedStyle(e).visibility !== 'hidden';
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

def walk(page, hook=lambda name: None, name='Maria', email='maria@example.org', topics=('data-centers', 'education', 'health-care')):
    step(page, 'start'); hook('start'); page.click('text="I\'m in"')
    step(page, 'support'); hook('support'); page.click('#step-support .cut')
    step(page, 'topics')
    for t in topics: page.click(f'.topic[data-id="{t}"]')
    hook('topics'); page.click('#next-topics')
    pick(page, hook)
    step(page, 'how'); hook('how'); page.click('#step-how .cut')
    step(page, 'texts'); hook('texts'); page.click('#step-texts .cut')
    step(page, 'you')
    fill(page, name, email)
    hook('you')

def pick(page, hook=lambda name: None):
    step(page, 'pick'); page.wait_for_function("document.querySelector('#picks .pick') || document.getElementById('pick-status').textContent.includes(\"couldn't load\")")
    for b in page.locator('#picks button:text-is("Pick for me")').all(): b.click()
    hook('pick'); page.click('#next-pick')

def fill(page, name='Maria', email='maria@example.org'):
    page.fill('#first', name); page.fill('#last', 'g'); page.fill('#phone', '(512) 555-0142'); page.fill('#email', email)
    page.check('#ok')

def send(page):
    page.click('#send'); step(page, 'in')

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

    # Layout of every step at four sizes, and at 200% text size.
    for size, zoom in [((320, 568), 1), ((390, 844), 1), ((768, 1024), 1), ((1280, 800), 1), ((320, 568), 2), ((390, 844), 2)]:
        fake = Fake(textsLive=True)
        page = open_page(browser, fake, size, reduced_motion='reduce')
        if zoom == 2: page.add_style_tag(content='html{font-size:200%}')
        tag = f'{size[0]}x{size[1]}' + ('-200' if zoom == 2 else '')
        def hook(name):
            layout(page, f'{tag} {name}')
            shot = zoom == 1 and (size == (390, 844) or (size == (320, 568) and name in ('start', 'topics', 'you', 'bills'))
                                  or (size == (1280, 800) and name == 'start'))
            if shot or zoom == 2:
                page.evaluate('document.activeElement.blur()')
                page.screenshot(path=str(SHOTS / f'{name}-{tag}.png'), full_page=True)
        walk(page, hook)
        send(page); page.wait_for_timeout(100); hook('in')
        page.click('#step-in [data-go=bills]'); step(page, 'bills'); hook('bills')
        page.click('.bill-row'); page.wait_for_selector('#step-bill:not([hidden])'); hook('bill')
        page.click('#bill-go'); page.wait_for_function("document.getElementById('bill-id').textContent.includes('day 1')"); hook('lesson')
        page.goto(BASE + '#hearings'); step(page, 'hearings'); page.wait_for_selector('#hearing-list .hearing'); hook('hearings')
        page.goto(BASE + '#basics'); step(page, 'basics'); hook('basics')
        page.goto(BASE + '#next/HB-9001.HB-9002'); page.wait_for_selector('#act-ways dt'); hook('act')
        page.goto(BASE + '#ai'); step(page, 'ai'); hook('ai')
        page.goto(BASE + '#report'); step(page, 'report'); hook('report')
        check(page.is_visible('.always a') and page.evaluate("[...document.querySelectorAll('.always a')].every((a) => a.getBoundingClientRect().right <= innerWidth)"), f'{tag} footer fits')
        done(page, tag)

    # Flow, history, storage, disabled states.
    fake = Fake()
    page = open_page(browser, fake, query='?from=flyer_1!-<b>')
    page.goto(BASE + '#texts'); step(page, 'topics')
    page.goto(BASE + '#you'); step(page, 'you')
    check(' '.join(page.inner_text('#consent-text').split()) == page.evaluate('window.CAPITOL.CONSENT_TEXT') and not page.is_checked('#ok'), 'the consent step opens on its own link, unchecked, with the exact words once')
    check(page.evaluate('window.CAPITOL.CONSENT_TEXT') in (SITE / 'index.html').read_text() and page.evaluate('window.CAPITOL.CONSENT_TEXT') in (SITE / 'terms.html').read_text(), 'the consent words are in the pages themselves')
    page.fill('#first', 'Ana'); page.fill('#last', 'P'); page.fill('#phone', '512 555 0166'); page.check('#ok')
    if page.is_enabled('#send'):
        page.click('#send'); step(page, 'topics'); check('Please pick 1 to 3 topics' in page.inner_text('#err-topics'), 'sending without topics asks for them')
    page.goto(BASE + '?from=flyer_1!-<b>#topics'); page.reload(); step(page, 'topics')
    check(page.is_disabled('#next-topics') and page.inner_text('#next-topics') == 'Pick at least one', 'topics disabled')
    for t in ('jobs', 'labels', 'insurance', 'education'): page.click(f'.topic[data-id="{t}"]')
    check(page.inner_text('#topic-line') == "That's 3. Tap one off to swap it.", 'fourth topic line')
    check(page.locator('.topic[aria-pressed="true"]').count() == 3, 'max 3')
    page.click('#next-topics'); step(page, 'pick')
    check(page.evaluate('document.activeElement.tagName') == 'H1', 'focus moves to heading')
    pick(page); step(page, 'how')
    page.go_back(); step(page, 'pick'); page.go_forward(); step(page, 'how')
    page.click('#step-how .cut'); step(page, 'texts')
    check(page.locator('#choices input:checked').count() == 4, 'every kind of text starts on')
    for k in ('lessons', 'hearings', 'assemblies', 'capitol'): page.uncheck(f'#choices input[data-id={k}]')
    check(page.is_disabled('#next-texts') and page.inner_text('#next-texts') == 'Keep at least one on', 'texts disabled')
    for k in ('hearings', 'assemblies', 'capitol', 'lessons'): page.check(f'#choices input[data-id={k}]')
    page.click('#step-texts .cut'); step(page, 'you')
    check(page.is_disabled('#send'), 'send disabled')
    page.fill('#first', 'Zelda'); page.fill('#last', 'q'); page.fill('#phone', '5125550142'); page.fill('#email', 'z@example.org')
    check(page.is_disabled('#send'), 'send disabled without check')
    check(not page.is_checked('#ok'), 'box starts unchecked')
    stored = page.evaluate('JSON.stringify({s: {...sessionStorage}, l: {...localStorage}})')
    check(not re.search('Zelda|5125550142|example|"q"', stored + page.url), f'no personal data stored: {stored}')
    check('jobs' in stored, 'answers stored')
    page.reload(); step(page, 'you')
    check(page.input_value('#first') == '' and page.input_value('#phone') == '' and page.input_value('#email') == '', 'contact cleared on reload')
    page.goto(BASE + '?from=flyer_1!-<b>#topics'); step(page, 'topics')
    check(page.locator('.topic[aria-pressed="true"]').count() == 3, 'topics kept after reload')
    page.click('#next-topics'); pick(page); page.click('#step-how .cut'); page.click('#step-texts .cut'); step(page, 'you'); fill(page); send(page)
    body = fake.posts[-1]
    check(body['phone'] == '+15125550142' and body['lastInitial'] == 'G' and body['source'] == 'flyer1-b', f'payload {body}')
    check(body['consent'] is True and body['consentVersion'] == '2026-12-31' and 'visitIds' not in body and body['topics'] == ['jobs', 'labels', 'insurance'] and body['website'] == '' and '?' not in body['pageUrl'], 'payload rest')
    check(page.evaluate('sessionStorage.length') == 0, 'storage cleared after success')
    kept = page.evaluate('JSON.stringify({...localStorage})')
    check('jobs' in kept and not re.search('Maria|5550142|example.org', kept.replace('Rep. Example', '')), 'only topics stay on the phone')
    page.go_back(); page.wait_for_timeout(100); check(not page.is_visible('#step-in'), 'back leaves the finish')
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
             'phone': ('phone', phone_msg), 'email': ('email', 'email'), 'topics': ('topics', 'topics'), 'bills': ('bills', 'check your picks'), 'dates': ('form', again), 'consent': ('consent', 'check the box'), 'busy': ('form', again), 'server': ('form', again), 'weird': ('form', again)}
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

    # Success wording: never promise a text that will not come.
    for live, needs, topics in [(False, False, ['data-centers']), (True, False, ['data-centers']), (True, False, ['jobs']), (True, True, ['data-centers'])]:
        fake = Fake(textsLive=live)
        page = open_page(browser, fake, permissions=['clipboard-read', 'clipboard-write'], reduced_motion='reduce'); walk(page, topics=topics)
        if needs: fake.answer = dict(ok=True, dates=[], full=[], invites=False, textsLive=True, needsStart=True)
        send(page)
        line, tag = page.inner_text('#in-line'), f'live={live} needs={needs} {topics}'
        check(page.is_visible('#board') == (live and not needs and topics == ['data-centers']), f'{tag} board')
        want = 'text START' if needs else 'Texts start soon' if not live else 'Watch for a hello'
        check(want in line and ('still working' in line) == (topics == ['jobs']), f'{tag} line {line}')
        layout(page, tag)
        page.evaluate("Object.defineProperty(navigator, 'share', {value: undefined})")
        page.click('#step-in [data-share]'); page.wait_for_selector('#step-in [data-share-status]:not(:empty)')
        check(page.evaluate('navigator.clipboard.readText()') == BASE, 'share copies')
        done(page, tag)

    # The first text day is the next Monday, Wednesday or Friday after today in Austin.
    for now, want in [('2027-01-04T15:00:00Z', 'TUE JAN  5'), ('2027-01-08T20:00:00Z', 'MON JAN 11'), ('2027-01-05T05:30:00Z', 'TUE JAN  5'), ('2027-01-05T07:00:00Z', 'WED JAN  6'), ('2027-02-12T01:00:00Z', 'FRI FEB 12'), ('2027-01-30T18:00:00Z', 'MON FEB  1')]:
        page = open_page(browser, Fake(textsLive=True), reduced_motion='reduce'); page.clock.install(time=now); page.reload(); walk(page); send(page)
        row = page.eval_on_selector('.flaps', "r => [...r.children].map(c => c.textContent || ' ').join('')")
        check(row == want, f'first text at {now}: {row}')
        done(page, 'board')

    # Long name.
    for size in [(320, 568), (390, 844)]:
        page = open_page(browser, Fake(textsLive=True), size)
        long_name = 'Bartholomew-Alexandrina Montgomery-Vanes'
        walk(page, name=long_name); send(page); page.wait_for_timeout(1800)
        check(page.inner_text('#in-title') == f"You're in, {long_name}", 'long name')
        layout(page, f'long name {size}'); done(page, 'long')

    # Reading the bills without signing up.
    fake = Fake()
    page = open_page(browser, fake, permissions=['clipboard-read', 'clipboard-write'])
    page.click('#step-start [data-go=bills]'); step(page, 'bills'); page.wait_for_selector('.bill-row')
    check(page.locator('.bill-row').count() == 4, 'each bill once')
    check(page.inner_text('#bills-signup') == 'Get these by text' and page.locator('.bill-group.mine').count() == 0, 'bills before sign-up')
    page.click('.bill-row >> nth=0'); page.wait_for_selector('#step-bill:not([hidden])')
    check(page.url.endswith('#bill/HB-9001') and page.evaluate('document.activeElement.id') == 'bill-title', 'bill address and focus')
    check('capitol.texas.gov/tlodocs' in page.get_attribute('#bill-url', 'href') and page.locator('#bill-body a[href*=History]').count() == 1, 'links to the real bill')
    page.evaluate("Object.defineProperty(navigator, 'share', {value: undefined})")
    page.click('#step-bill [data-share]'); page.wait_for_selector('#step-bill [data-share-status]:not(:empty)')
    check(page.evaluate('navigator.clipboard.readText()') == BASE + '#bill/HB-9001', 'share one bill')
    # The five days, in order, with progress kept.
    check(page.locator('.days a').count() == 5 and page.inner_text('#bill-go') == 'Start learning', 'five days listed')
    check('Tuesday February 9, 8:00am' in page.inner_text('#bill-body') and page.locator('#bill-body .hearing').first.locator('a').count() == 2 and page.locator('#bill-body .hearing').count() == 2, 'hearing on the bill')
    page.click('#bill-go'); page.wait_for_function("document.getElementById('bill-id').textContent.includes('day 1')")
    check(page.url.endswith('#bill/HB-9001/1') and page.evaluate('document.activeElement.id') == 'bill-title', 'lesson address and focus')
    check(page.locator('#bill-body ul li').count() == 2 and page.locator('.bill-words').count() == 1 and 'Section 1' in page.inner_text('.bill-words'), 'lesson parts')
    for day in range(2, 6):
        page.click('#bill-go'); page.wait_for_function(f"document.getElementById('bill-id').textContent.includes('day {day}')")
    check(page.inner_text('#bill-go') == 'Finish this bill' and page.locator('#bill-body .hearing').count() == 2 and page.locator('#bill-body a[href="#hearings"]').count() == 1, 'day five ends with speaking up')
    page.click('#bill-go'); page.wait_for_selector('.days'); check(page.locator('.days .check').count() == 5, 'all five checked off')
    page.reload(); page.wait_for_selector('.days .check'); page.click('#bill-back'); step(page, 'bills')
    check('Finished' in page.locator('.bill-row').first.inner_text() and '5 lessons' in page.locator('.bill-row').nth(1).inner_text(), 'progress on the list')
    page.click('.bill-row >> nth=0'); page.wait_for_selector('#step-bill:not([hidden])')
    page.goto(BASE + '#bill/HB-9001'); page.wait_for_selector('.letters'); page.click('.letters summary')
    check('House Bill' in page.inner_text('.letters') and 'comment online from home' in page.inner_text('.letters'), 'letters explained')
    page.click('.letters a'); step(page, 'basics'); check('SB is a Senate Bill' in page.inner_text('#step-basics'), 'basics page')
    # Hearings page.
    page.goto(BASE + '#hearings'); step(page, 'hearings'); page.wait_for_selector('#hearing-list .hearing')
    words = page.inner_text('#hearing-list')
    check('HB 9001: ' in words and 'HB 9003: ' in words and 'Only invited speakers' in words and page.locator('#hearing-list a[href^="javascript"]').count() == 0, 'hearing list')
    check('Testify by video' in page.inner_text('.hearings') and 'Anyone can sign up to speak' in page.inner_text('.hearings'), 'ways to testify')
    check('sign up to speak by video at this one' in words and page.locator('#hearing-list a[href^="https://zoom.us/"]').count() == 1 and 'or later' in words, 'video hearing')
    page.goto(BASE + '#bill/HB-9001'); page.wait_for_selector('#step-bill:not([hidden])')
    seen = {page.inner_text('#bill-id')}
    for _ in range(3): page.click('#bill-next'); page.wait_for_timeout(60); seen.add(page.inner_text('#bill-id'))
    check(len(seen) == 4, f'next bill visits all {seen}')
    page.goto(BASE + '#bill/hb-9004'); page.wait_for_function("document.getElementById('bill-id').textContent === 'HB 9004'")
    check(page.locator('#bill-body a[href^="javascript"]').count() == 0 and not page.is_visible('.days') and 'Who it affects' not in page.inner_text('#step-bill') and 'Who wrote it' in page.inner_text('#step-bill') and not page.is_visible('#bill-go'), 'missing parts stay hidden')
    page.goto(BASE + '#bill/HB-1'); page.wait_for_function("document.getElementById('bill-title').textContent.includes(\"don't have\")")
    check(not page.is_visible('#bill-url') and page.is_visible('#step-bill .back'), 'unknown bill')
    layout(page, 'unknown bill'); check(not fake.posts, 'reading sends nothing')
    done(page, 'reading')

    # Hand-edited rows: broken ones are left out, words are shown as words.
    odd = bills(); odd[0]['title'] = '<img src=x onerror=alert(1)>'; odd[1]['url'] = 'javascript:alert(1)'; odd[2]['topics'] = ['nope']; odd.append(None); odd.append({'id': 'HB 5'})
    page = open_page(browser, Fake(list=odd)); page.goto(BASE + '#bills'); page.wait_for_selector('.bill-row')
    check(page.locator('.bill-row').count() == 2 and page.locator('#bill-list img').count() == 0, 'odd rows')
    done(page, 'odd')

    # Your topics first, including one with no bills yet.
    page = open_page(browser, Fake()); walk(page, topics=('pricing', 'jobs', 'checking-ai')); send(page); page.click('#step-in [data-go=bills]'); step(page, 'bills')
    heads = page.locator('.bill-group h2').all_inner_texts()
    check(heads == ['Pricing and rent', 'Jobs', 'Checking AI', 'Data centers'], f'order {heads}')
    check('Nothing here yet' in page.locator('.bill-group').nth(1).inner_text() and page.inner_text('#bills-signup') == 'Change my topics, bills or texts', 'own topics')
    page.reload(); step(page, 'bills'); check(page.locator('.bill-group.mine').count() == 3, 'topics remembered')
    done(page, 'mine')

    # Picking bills: up to 3 in a topic, or ours.
    def many():
        rows = []
        for n in range(12):
            b = json.loads(json.dumps(bills()[0]).replace('9001', str(8001 + n))); b['priority'] = n; rows.append(b)
        rows[11]['topics'] = ['education', 'data-centers']
        return rows + [dict(bills()[3], id='HB 7001')]
    fake = Fake(list=many(), textsLive=True)
    page = open_page(browser, fake, reduced_motion='reduce'); page.goto(BASE + '#pick'); step(page, 'topics')
    for t in ('data-centers', 'education', 'pricing'): page.click(f'.topic[data-id="{t}"]')
    page.click('#next-topics'); step(page, 'pick'); page.wait_for_selector('#picks .pick')
    box = lambda n: f'#picks input[data-id="HB {n}"]'
    check(page.locator('#picks input').count() == 13 and page.locator('[data-topic=education] input').count() == 1, 'a bill in two topics shows once')
    check(page.is_checked(box(8012)) and page.is_checked(box(7001)) and page.is_disabled('#next-pick') and page.inner_text('#next-pick') == 'Pick at least one in each', 'short lists start on, long ones wait for a pick')
    check(page.locator('[data-topic=data-centers] label:visible').count() == 6, 'a long list opens in two parts'); layout(page, 'pick short')
    page.click('text="Show all 11 bills"'); check(page.locator('[data-topic=data-centers] label:visible').count() == 11, 'all of them show')
    for n in (8011, 8005, 8002): page.check(box(n))
    page.click(box(8004))
    check(not page.is_checked(box(8004)) and page.inner_text('[data-line=data-centers]') == "That's 3. Tap one off to swap it." and '3 of 3 picked' in page.inner_text('[data-topic=data-centers] .pick-count'), 'never a fourth')
    layout(page, 'pick all'); page.screenshot(path=str(SHOTS / 'pick-many.png'), full_page=True)
    page.uncheck(box(7001)); check(page.is_disabled('#next-pick'), 'each topic needs one'); page.check(box(7001))
    page.reload(); step(page, 'pick'); page.wait_for_selector('#picks .pick')
    check(page.is_checked(box(8011)) and page.is_visible(box(8011)) and not page.is_checked(box(8001)), 'picks kept after reload, and stay in sight')
    page.click('#next-pick'); page.click('#step-how .cut'); page.click('#step-texts .cut'); step(page, 'you'); fill(page); send(page)
    check(fake.posts[-1]['picks'] == {'data-centers': ['HB 8011', 'HB 8005', 'HB 8002'], 'pricing': ['HB 7001']}, f"picks sent {fake.posts[-1]['picks']}")
    page.click('#step-in [data-go=bills]'); step(page, 'bills')
    first = page.locator('.bill-group').first.locator('.bill-row').all_inner_texts()
    check(all('You follow this' in t for t in first[:3]) and 'You follow this' not in first[3], 'followed bills come first')
    page.click('#bills-signup'); step(page, 'topics'); page.click('.topic[data-id="data-centers"]'); page.click('#next-topics'); step(page, 'pick')
    page.click('text="Pick for me"'); check([page.is_checked(box(n)) for n in (8001, 8002, 8003, 8004)] == [True, True, True, False], 'ours are the top 3')
    page.click('#next-pick'); page.click('#step-how .cut'); page.click('#step-texts .cut'); step(page, 'you'); fill(page); send(page)
    check(fake.posts[-1]['picks'] == {}, 'ours are left to the Sheet')
    done(page, 'picks')
    fake = Fake(get_fails=9)
    page = open_page(browser, fake); walk(page); check("couldn't load" in page.inner_text('#pick-status'), 'no list, we pick'); send(page)
    check(fake.posts[-1]['picks'] == {}, 'no list sends no picks'); done(page, 'picks without bills')

    # Finishing: the link in the text opens what to do next, and people can tell us what they did.
    fake = Fake(textsLive=True)
    page = open_page(browser, fake, reduced_motion='reduce', permissions=['clipboard-read', 'clipboard-write']); page.goto(BASE + '#next/HB-9001.HB-9003'); page.wait_for_selector('#act-ways dt')
    check(page.url.endswith('#act/HB-9001.HB-9003') and page.inner_text('#act-title') == 'You finished your bills!', f'finish link {page.url}')
    check(page.locator('#act-bill option').count() == 2 and 'HB 9001' in page.inner_text('#act-ways') and 'Tuesday February 9' in page.inner_text('#act-ways'), 'ways for the chosen bill')
    page.select_option('#act-bill', 'HB 9003'); check('HB 9003' in page.inner_text('#act-ways') and 'HB 9001' not in page.inner_text('#act-ways'), 'ways follow the bill')
    page.evaluate("Object.defineProperty(navigator, 'share', {value: undefined})"); page.click('#step-act [data-share]'); page.wait_for_selector('#step-act [data-share-status]:not(:empty)')
    check(page.evaluate('navigator.clipboard.readText()') == BASE + '#bill/HB-9003', 'shares the chosen bill')
    check(page.is_disabled('#did-send'), 'nothing to tell yet')
    page.check('#did input[data-id=contacted]'); page.check('#did input[data-id=shared]'); page.fill('#did-note', 'I called my representative.')
    fake.answer = {'ok': False, 'error': 'busy'}; page.click('#did-send'); page.wait_for_selector('#err-did:not(:empty)')
    check(page.input_value('#did-note') == 'I called my representative.' and page.is_checked('#did input[data-id=shared]'), 'a failed report keeps the answers')
    fake.answer = {'ok': True}; page.click('#did-send'); page.wait_for_selector('#did-thanks:not(:empty)')
    told = fake.posts[-1]
    check(told['requestId'] == fake.posts[-2]['requestId'] and {k: told[k] for k in ('action', 'billId', 'did', 'note', 'website')} == {'action': 'did', 'billId': 'HB 9003', 'did': ['contacted', 'shared'], 'note': 'I called my representative.', 'website': ''} and len(told) == 6, f'report {told}')
    check('HB 9003' in page.inner_text('#did-thanks') and page.is_disabled('#did-send') and page.input_value('#did-note') == '', 'thanked and cleared'); layout(page, 'thanked')
    page.click('#step-act .foot .cut'); step(page, 'topics'); page.click('.topic[data-id="data-centers"]'); page.click('.topic[data-id="education"]'); page.click('#next-topics'); step(page, 'pick')
    check(page.locator('#picks input').count() == 1 and page.is_visible('#past-note') and page.is_enabled('#next-pick'), 'finished bills are left out of the next picks'); layout(page, 'pick after finishing')
    page.click('#next-pick'); page.click('#step-how .cut'); page.click('#step-texts .cut'); step(page, 'you'); fake.answer = None; fill(page); send(page)
    page.click('#step-in [data-go=bills]'); step(page, 'bills'); check(page.locator('.bill-facts', has_text='You finished this by text').count() == 2 and page.locator('.bill-facts', has_text='You follow this').count() == 1, 'bills page tells them apart')
    page.click('#step-bills [data-go=act]'); page.wait_for_selector('#act-ways dt'); check(page.inner_text('#act-title') == 'Take action' and page.locator('#act-bill option').count() == 3, 'act page from the list')
    page.goto(BASE + '#bill/HB-9004'); page.goto(BASE + '#act/HB-9004'); page.wait_for_function("document.querySelector('#act-bill').value === 'HB 9004'")
    page.goto(BASE + '#next/<b>.nope'); page.wait_for_selector('#act-ways dt'); check(page.inner_text('#act-title') == 'Take action', 'junk in the link')
    done(page, 'finish')

    # How we use AI, and a way to report a mistake, from every screen.
    fake = Fake()
    page = open_page(browser, fake, reduced_motion='reduce')
    for name in ('start', 'support', 'topics', 'you', 'bills', 'hearings', 'act', 'basics', 'ai', 'report'):
        page.goto(BASE + '#' + name); step(page, name)
        check(page.is_visible('.always a[href="#ai"]') and page.is_visible('#always-report'), f'both links on {name}')
    page.goto(BASE + '#bill/HB-9001/2'); page.wait_for_function("document.getElementById('bill-id').textContent.includes('day 2')")
    page.click('.always a[href="#ai"]'); step(page, 'ai'); words = page.inner_text('#step-ai')
    check('Claude' in words and 'A person decides' in words and "AI doesn't write them" in words and page.evaluate('document.activeElement.tagName') == 'H1', 'AI page')
    page.go_back(); page.wait_for_function("document.getElementById('bill-id').textContent.includes('day 2')"); page.click('#always-report'); page.wait_for_selector('#step-report:not([hidden])')
    check(page.url.endswith('#report/HB-9001/2') and page.input_value('#report-bill') == 'HB 9001' and page.inner_text('#report-day') == 'Day 2: Who it affects' and page.is_disabled('#report-send'), 'the form knows the bill and day')
    page.select_option('#report-kind', 'old'); page.fill('#report-words', 'The hearing moved.'); page.fill('#report-email', 'nope'); page.click('#report-send')
    check('email' in page.inner_text('#err-report-email') and not fake.posts, 'a bad email is caught'); page.fill('#report-email', 'ana@example.org')
    fake.answer = {'ok': False, 'error': 'server'}; page.click('#report-send'); page.wait_for_selector('#err-report:not(:empty)'); check(page.input_value('#report-words') == 'The hearing moved.', 'a failed report keeps the words'); layout(page, 'report failed')
    fake.answer = {'ok': True}; page.click('#report-send'); page.wait_for_selector('#report-thanks:not(:empty)'); sent = dict(fake.posts[-1])
    check(sent.pop('requestId') == fake.posts[0]['requestId'] and sent == {'action': 'report', 'billId': 'HB 9001', 'day': 2, 'kind': 'old', 'words': 'The hearing moved.', 'email': 'ana@example.org', 'website': ''}, f'report sent {sent}')
    check('write back' in page.inner_text('#report-thanks') and page.input_value('#report-email') == '', 'thanked'); layout(page, 'report thanked')
    check('ana@' not in page.evaluate('JSON.stringify({...localStorage, ...sessionStorage})'), 'no email kept on the phone')
    page.select_option('#report-bill', ''); page.fill('#report-words', 'x'); check(page.inner_text('#report-day') == '', 'the day goes with the bill'); page.click('#report-send'); page.wait_for_selector('#report-thanks:not(:empty)')
    check(fake.posts[-1]['billId'] == '' and fake.posts[-1]['day'] == 0, 'about the app')
    done(page, 'ai and report')
    page = open_page(browser, Fake(get_fails=9)); page.goto(BASE + '#report/HB-605/9'); page.wait_for_selector('#step-report:not([hidden])'); page.wait_for_timeout(200)
    check(page.input_value('#report-bill') == 'HB 605' and page.inner_text('#report-day') == '', 'the form works when the bills do not load'); done(page, 'report without bills')

    # Require email, honest loading states, motion.
    fake = Fake(requireEmail=True)
    page = open_page(browser, fake); walk(page, email='')
    check(page.inner_text('label[for=email]') == 'Email' and page.is_disabled('#send'), 'email required')
    page.fill('#email', 'a@example.org'); check(not page.is_disabled('#send'), 'email given')
    done(page, 'require email')

    # Before Twilio approves: the bills can be read, and nobody can sign up.
    page = open_page(browser, Fake(), signup=False)
    page.goto(BASE + '#bills'); page.wait_for_selector('#bill-list a')
    page.goto(BASE + '#you'); step(page, 'you')
    page.fill('#first', 'Ana'); page.fill('#last', 'P'); page.fill('#phone', '512 555 0166'); page.check('#ok')
    check(page.is_disabled('#send') and page.inner_text('#hint') == 'Sign-up opens soon', 'sign-up stays closed while the bills are open')
    done(page, 'reading only')

    for endpoint, fake, label in [('', Fake(), 'closed'), (ENDPOINT, Fake(get_fails=1), 'failed'), (ENDPOINT, Fake(list=[]), 'none')]:
        page = open_page(browser, fake, endpoint=endpoint); page.goto(BASE + '#bills'); step(page, 'bills')
        want = "couldn't load" if label == 'failed' else 'on the way'
        page.wait_for_function('w => document.getElementById("bills-status").textContent.includes(w)', arg=want)
        layout(page, label); check(page.is_visible('#bills-retry') == (label == 'failed'), f'{label} retry')
        if label == 'failed':
            page.click('#bills-retry'); page.wait_for_selector('.bill-row'); check(not page.is_visible('#bills-retry'), 'try again works')
        if label == 'closed':
            page.goto(BASE); walk(page); check(page.is_disabled('#send') and page.inner_text('#hint') == 'Sign-up opens soon', 'closed sign-up')
        done(page, label)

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
    press('.topic[data-id="pricing"]', 'Space'); press('#next-topics'); step(page, 'pick'); page.wait_for_selector('#picks .pick'); press('#next-pick'); step(page, 'how'); press('#step-how .cut'); step(page, 'texts'); press('#step-texts .cut'); step(page, 'you')
    for sel, text in (('#first', 'Kay'), ('#last', 'B'), ('#phone', '512-555-0142'), ('#email', '')):
        tab_to(sel); page.keyboard.type(text)
    press('#ok', 'Space'); press('#send'); step(page, 'in'); tab_to('#step-in [data-share]'); press('#step-in .cut'); step(page, 'bills'); press('.bill-row'); page.wait_for_selector('#step-bill:not([hidden])'); tab_to('#bill-url')
    done(page, 'keyboard')

    # Other pages.
    for path in ('privacy.html', 'terms.html', '404.html'):
        page = open_page(browser, Fake(), (320, 568), query=path)
        layout(page, path)
        check('dominique.charlie@intentionaldatacollective.org' in page.inner_text('main') or path == '404.html', f'{path} contact')
        if path != '404.html': check('December 31, 2026' in page.inner_text('main'), f'{path} date')
        if path == 'privacy.html': check(page.inner_text('h1') == 'Privacy Policy' and page.title() == 'Privacy Policy' and 'We do not sell or share your SMS opt-in data or personal information with third parties for marketing purposes' in page.inner_text('main') and 'Intentional Data Collective' in page.inner_text('main'), 'privacy page has what Twilio asks for')
        if path == 'terms.html': check(page.inner_text('h1') == 'Terms & Conditions' and 'SMS Terms' in page.inner_text('main') and 'Message and data rates may apply' in page.inner_text('main') and page.evaluate('window.CAPITOL.CONSENT_TEXT') in page.inner_text('main'), 'terms page has what Twilio asks for')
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
