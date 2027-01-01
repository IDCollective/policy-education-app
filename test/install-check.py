"""Checks putting the app on a phone: install button, saved topics, opening from the icon, no signal. Run: python3 test/install-check.py"""
import json, re, subprocess, time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SITE, SHOTS = ROOT / 'site', ROOT / 'test/shots'
URL = 'http://localhost:8797/'
IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1'
ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'
server = subprocess.Popen(['node', str(ROOT / 'test/dev-server.mjs'), '8797'])
errors = []

def phone(browser, agent, standalone=False, **kw):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, user_agent=agent, has_touch=True, is_mobile=True, reduced_motion='reduce', **kw)
    if standalone: ctx.add_init_script("Object.defineProperty(navigator, 'standalone', { get: () => true })")
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    return ctx, page

def at(page, step): page.wait_for_selector(f'#step-{step}:not([hidden])')

def pick(page):
    page.wait_for_selector('#picks .pick')
    for b in page.locator('#picks button:text-is("Pick for me")').all(): b.click()
    page.click('#next-pick')

def sign_up(page, topics, number):
    if page.is_visible('#step-start'): page.click('#step-start .cut'); page.click('#step-support .cut')
    for topic in topics: page.click(f'.topic[data-id={topic}]')
    page.click('#next-topics'); pick(page); page.click('#step-how .cut'); page.click('#step-texts .cut')
    page.fill('#first', 'Zelda'); page.fill('#last', 'Q'); page.fill('#phone', number); page.fill('#email', 'zelda@example.org'); page.check('#ok')
    page.click('#send'); at(page, 'in')

def mine(page): return page.locator('.bill-group.mine h2').all_inner_texts()

def shot(page, name):
    page.evaluate('document.fonts.ready'); page.wait_for_timeout(150); page.screenshot(path=SHOTS / f'app-{name}.png', full_page=name.startswith('page'))

def fits(page, where):
    assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), where

try:
    time.sleep(2)
    # Every file the app needs without a signal is on the list, and every listed file exists.
    listed = set(re.findall(r"^  '([^']+)'", (SITE / 'sw.js').read_text(), re.M))
    needed = {str(f.relative_to(SITE)) for f in SITE.rglob('*') if f.suffix in ('.woff2', '.webp', '.html', '.css', '.js', '.svg')} - {'404.html', 'sw.js'}
    assert listed - {'./'} == needed, listed ^ needed

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

        # Android: Chrome itself agrees the app can be installed.
        ctx, page = phone(browser, ANDROID)
        page.goto(URL); page.evaluate('navigator.serviceWorker.ready')
        cdp = ctx.new_cdp_session(page)
        problems = [e['errorId'] for e in cdp.send('Page.getInstallabilityErrors')['installabilityErrors'] if e['errorId'] != 'in-incognito']
        assert not problems, problems
        manifest = cdp.send('Page.getAppManifest')
        assert not manifest['errors'] and json.loads(manifest['data'])['name'] == 'AI Policy', manifest
        assert page.is_visible('#step-start [data-install]')
        shot(page, 'page-start-android'); fits(page, 'start')
        page.click('#step-start [data-install]'); assert 'Install app' in page.inner_text('#install'); shot(page, 'steps-android')
        page.click('#install-close'); assert not page.is_visible('#install')
        # With Chrome's own prompt ready, the button opens it.
        page.evaluate("""() => { const e = new Event('beforeinstallprompt'); e.prompt = () => { window.asked = true; }; e.userChoice = Promise.resolve({}); window.dispatchEvent(e); }""")
        page.click('#step-start [data-install]'); assert page.evaluate('window.asked') and not page.is_visible('#install')

        sign_up(page, ['data-centers', 'education'], '5125550142')
        kept = page.evaluate('JSON.stringify({...localStorage})')
        assert 'education' in kept and not re.search('Zelda|5550142|zelda@', kept), kept
        shot(page, 'page-in-android')
        page.reload(); at(page, 'bills'); page.wait_for_selector('.bill-row')
        assert page.url.endswith('#bills') and mine(page) == ['Data centers', 'Education'] and page.locator('.bill-facts', has_text='You follow this').count() > 2
        shot(page, 'page-bills-android'); fits(page, 'bills')
        page.click('.bill-row'); at(page, 'bill'); title = page.inner_text('#bill-title'); fits(page, 'bill')

        # No signal: the app still opens, and every bill can be read.
        page.wait_for_timeout(300); ctx.set_offline(True)
        page.goto(URL + '#bills'); page.reload(); at(page, 'bills'); page.wait_for_timeout(300)
        page.click('.bill-row'); at(page, 'bill'); assert page.inner_text('#bill-title') == title and page.inner_text('.lead'); page.click('#bill-go'); page.wait_for_selector('.bill-words')
        assert page.evaluate("document.fonts.load('700 20px Caveat').then((f) => f.length)") == 1
        ctx.set_offline(False); page.goto(URL + '#bills'); page.reload(); at(page, 'bills')
        # Changes to a page show up on the next open, not a stale copy.
        page.evaluate("caches.open('bills-10').then((c) => c.put(location.origin + '/config.js', new Response('window.STALE = 1', { headers: { 'Content-Type': 'text/javascript' } })))")
        page.reload(); at(page, 'bills'); assert not page.evaluate('window.STALE')
        assert not page.evaluate("caches.open('bills-10').then((c) => c.keys()).then((k) => k.some((r) => r.url.includes('exec')))")
        ctx.close()

        # iPhone: no manifest, steps shown, and the address carries the topics into the separate app storage.
        ctx, page = phone(browser, IPHONE)
        page.goto(URL + '?from=flyer'); assert page.locator('link[rel=manifest]').count() == 0
        page.click('#step-start [data-install]'); shot(page, 'steps-iphone'); assert 'Add to Home Screen' in page.inner_text('#install')
        page.keyboard.press('Escape'); assert not page.is_visible('#install')
        sign_up(page, ['jobs', 'pricing'], '5125550143')
        address = page.url; assert address.endswith('#bills/jobs.pricing'), address
        shot(page, 'page-in-iphone'); page.click('#step-in [data-install]'); assert page.url == address
        ctx.close()
        ctx, page = phone(browser, IPHONE, standalone=True)
        page.goto(address); at(page, 'bills'); page.wait_for_selector('.bill-row'); assert sorted(mine(page)) == ['Jobs', 'Pricing and rent'], mine(page)
        assert page.locator('[data-install]:visible').count() == 0
        page.click('#bills-signup'); at(page, 'topics'); sign_up(page, ['education'], '5125550143')
        # Reopening from the icon uses the old address but keeps the newer topics.
        for back in (address, URL):
            page.goto('about:blank'); page.goto(back); at(page, 'bills'); page.wait_for_selector('.bill-row'); assert mine(page) == ['Education'], mine(page)
        shot(page, 'page-bills-iphone'); ctx.close()

        # Junk in the address or in storage.
        ctx, page = phone(browser, IPHONE, standalone=True)
        for bad in ('#bills/<b>.nope', '#bills/', '#mine', '#in', '#you'):
            page.goto('about:blank'); page.goto(URL + bad); page.wait_for_selector('.step:not([hidden])'); assert mine(page) == []
        page.evaluate("localStorage.setItem('capitol-my-topics', '{bad'); localStorage.setItem('capitol-bills', '[1,{}]')")
        page.goto('about:blank'); page.goto(URL); at(page, 'bills'); page.wait_for_selector('.bill-row'); assert mine(page) == []
        ctx.close()

        # Opened inside Instagram: send them to a real browser. Computers see no phone button.
        ctx, page = phone(browser, IPHONE.replace('Safari/604.1', 'Instagram 410.0'))
        page.goto(URL); page.click('#step-start [data-install]')
        assert 'Safari' in page.inner_text('#install') and page.is_visible('#install-copy'); shot(page, 'steps-instagram'); ctx.close()
        page = browser.new_page(); page.goto(URL); at(page, 'start'); assert not page.is_visible('#step-start [data-install]')
        # Big text on a small phone.
        ctx, page = phone(browser, IPHONE); page.set_viewport_size({'width': 320, 'height': 568})
        page.goto(URL + '#bills/data-centers.education'); at(page, 'bills'); page.wait_for_selector('.bill-row'); page.add_style_tag(content='html{font-size:200%}')
        page.wait_for_timeout(200); fits(page, 'bills at 200%'); shot(page, 'page-bills-big')
        page.click('#step-bills [data-install]'); fits(page, 'steps at 200%'); assert page.evaluate("document.getElementById('install').scrollTop") == 0; shot(page, 'steps-big')
        browser.close()
    assert not errors, errors
    print('Install: all good')
finally:
    server.terminate()
