"""Opens every real bill and lesson from backend/bills/bills.json in the app at phone size. Run: python3 test/real-bills.py"""
import functools, json, pathlib, re, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
END = 'https://script.google.com/macros/s/test/exec'
KINDS = ['bill_plain', 'who_it_affects', 'who_wrote', 'what_to_ask', 'speak_up']
seed = json.loads((ROOT / 'backend/bills/bills.json').read_text())
bills = [dict(id=b['bill_id'], topics=b['topics'], priority=b['priority'], title=b['title_plain'], summary=b['summary_plain'], affects=b['who_it_affects_plain'],
              author=b['author_plain'], status=b['status_plain'], url=b['bill_url'], historyUrl=b['history_url'], matches=b.get('matches', []),
              lessons=[dict(kind=k, headline=t['lesson_headline'], body=t['lesson_body'], quote=t['bill_words'], where=t['bill_words_where'], plain=t['plain_words'], source=t['source_url'])
                       for k in KINDS for t in [b['texts'][k]]]) for b in seed]
hearings = [dict(billIds=['HB 1139'], chamber='House', committee='Ways and Means', date='2027-03-09', time='08:00', place='JHR 120', invited=False, noticeUrl='', commentUrl='')]

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT / 'site')))
threading.Thread(target=server.serve_forever, daemon=True).start()
base, bad, seen = f'http://127.0.0.1:{server.server_port}/', [], 0
with sync_playwright() as p:
    page = p.chromium.launch().new_page(viewport={'width': 390, 'height': 844})
    page.route('**/config.js', lambda r: r.fulfill(content_type='text/javascript', body=re.sub(r"ENDPOINT: '[^']*'", f"ENDPOINT: '{END}'", (ROOT / 'site/config.js').read_text())))
    page.route(END + '**', lambda r: r.fulfill(json=dict(ok=True, textsLive=True, requireEmail=False, bills=bills, hearings=hearings)))
    page.on('pageerror', lambda e: bad.append(f'error: {e}'))
    page.goto(base + '#bills'); page.wait_for_selector('#bill-list a')
    shots = {('SB 293', 0), ('SB 293', 1), ('HB 474', 4)}
    page.screenshot(path=str(ROOT / 'test/shots/real-list.png'), full_page=True)
    for b in bills:
        slug = b['id'].replace(' ', '-')
        for day in range(6):
            page.goto(f'{base}#bill/{slug}' + (f'/{day}' if day else ''))
            want = b['lessons'][day - 1]['headline'] if day else b['title']
            page.wait_for_function('t => document.getElementById("bill-title").textContent === t', arg=want, timeout=5000)
            seen += 1
            if page.evaluate('document.documentElement.scrollWidth > innerWidth'): bad.append(f'{b["id"]} day {day} is wider than the phone')
            if not day and page.locator('.matches a').count() != len(b['matches']): bad.append(f'{b["id"]} matching bills are not all listed')
            if (b['id'], day) in shots: page.screenshot(path=str(ROOT / f'test/shots/real-{slug}-{day}.png'), full_page=True)
    page.goto(f'{base}#bill/SB-293')
    if page.locator('.hearing').count() != 1: bad.append('a hearing on a matching bill does not show on the bill we teach')
    if 'This hearing is on HB 1139, a bill with the same idea as SB 293.' not in page.locator('.hearing').inner_text(): bad.append('the hearing does not say which bill it is for')
    if not page.locator('.matches a').first.get_attribute('href').endswith('/HB00167I.htm'): bad.append('matching bill link is wrong')
print(f'{seen} screens opened')
print('\n'.join(bad) or 'All good')
raise SystemExit(bool(bad))
