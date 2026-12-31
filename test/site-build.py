"""One-off image maker: washes from the design files, share.png. Writes into site/img and site/index.html is untouched."""
import base64, re, pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
IMG = ROOT / 'site/img'
WASHES = {'start': 'Main', 'support': 'Support', 'topics': 'Topics', 'speak': 'Speak',
          'dates': 'Dates', 'how': 'Texts', 'you': 'Details', 'in': 'Confirmed'}
FONTS = [('Caveat', 'caveat-latin-700', 700), ('Gochi Hand', 'gochi-hand-latin-400', 400)]

def font_css():
    out = ''
    for family, stem, weight in FONTS:
        data = base64.b64encode((ROOT / f'site/fonts/{stem}-normal.woff2').read_bytes()).decode()
        out += f"@font-face{{font-family:'{family}';font-weight:{weight};src:url(data:font/woff2;base64,{data})}}"
    return out

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    for name, design in WASHES.items():
        src = (ROOT / f'design/{design}.dc.html').read_text()
        svg = re.search(r'<svg[^>]*width="390" height="844".*?</svg>', src, re.S).group(0).replace('class="bloom" ', '')
        pg.set_content('<style>body{margin:0;background:transparent}svg{display:block;position:static!important}</style>' + svg)
        png = base64.b64encode(pg.screenshot(omit_background=True)).decode()
        url = pg.evaluate("""async (png) => {
            const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode();
            const c = document.createElement('canvas'); c.width = 780; c.height = 1688;
            c.getContext('2d').drawImage(i, 0, 0, 780, 1688);
            return c.toDataURL('image/webp', 0.68); }""", png)
        data = base64.b64decode(url.split(',')[1])
        (IMG / f'wash-{name}.webp').write_bytes(data)
        print(name, len(data))

    main = (ROOT / 'design/Main.dc.html').read_text()
    art = re.search(r'<svg role="img".*?</svg>', main, re.S).group(0)
    wash = base64.b64encode((IMG / 'wash-start.webp').read_bytes()).decode()
    share = f"""<style>{font_css()}
body{{margin:0;width:1200px;height:630px;overflow:hidden;background:#FAF9F7;position:relative;color:#1D2A1F}}
div,h1,p,.t{{position:absolute;margin:0}}</style>
<div style="left:560px;top:-250px;width:700px;height:1100px;background:url(data:image/webp;base64,{wash}) center/cover"></div>
<div style="left:-10px;top:-10px;width:760px;height:660px;background:#1E4A20;clip-path:polygon(0 0,94% 0,97% 8%,93% 17%,98% 27%,94% 38%,99% 49%,95% 60%,98% 71%,94% 82%,97% 92%,95% 100%,0 100%)"></div>
<h1 style="left:70px;top:90px;width:620px;font:700 122px/.92 Caveat;color:#FAF9F7;transform:rotate(-2deg)">Talk to your legislators about AI</h1>
<p style="left:80px;top:520px;font:40px 'Gochi Hand';color:#FFF7D6;transform:rotate(-2deg)">first visit is January 19</p>
<div style="left:770px;top:110px;width:360px;box-sizing:border-box;padding:20px 20px 12px;background:#fff;box-shadow:5px 11px 0 rgba(0,0,0,.08);transform:rotate(4deg)">
{art.replace('width="168" height="138"', 'width="320" height="263"').replace('height: 138px', 'height: 263px')}
<p style="position:static;text-align:center;font:40px 'Gochi Hand';margin-top:10px">come with us</p></div>
<svg class="t" width="230" height="64" viewBox="0 0 120 34" style="left:838px;top:80px;transform:rotate(-7deg)"><polygon points="3,0 117,3 120,17 116,34 4,31 0,17" fill="#8CC63E" opacity=".86"/></svg>
<p style="right:36px;top:540px;font:700 42px Caveat;color:#1E4A20;white-space:nowrap">Intentional Data Collective</p>"""
    pg = b.new_page(viewport={'width': 1200, 'height': 630})
    pg.set_content(share)
    pg.evaluate('document.fonts.ready')
    pg.screenshot(path=str(IMG / 'share.png'))
    b.close()
