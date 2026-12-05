"""v6 solo checks: home buttons, the Joseon-style rules, turn timer + timeout stand-in, pause, AI levels on a slow phone.

Run:  python tests/solo-v6.py   (serves the folder itself; CHROME=/path/to/chrome to pick a browser)
The phone check throttles the CPU 4x and records long tasks while hard/expert AIs think: the search runs in ~12 ms
slices, so no single task should block the page for long.
"""
import os, sys, threading, functools, http.server, socketserver, json
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
fails = []
def check(ok, label):
    print(('    OK   ' if ok else '    FAIL ') + label)
    if not ok: fails.append(label)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_address[1]}/index.html'

def fresh(ctx):
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL); pg.evaluate('localStorage.clear()'); pg.goto('about:blank'); pg.goto(URL); pg.wait_for_selector('.home-menu')
    return pg, errs

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    print('home + rules:')
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    pg, errs = fresh(ctx)
    for a in ('settings', 'rules'):
        btn = pg.locator(f'.home-menu [data-a="{a}"]')
        check(btn.count() == 1 and 'quiet' not in (btn.get_attribute('class') or ''), f'start screen has a real "{btn.inner_text()}" button')
    pg.click('.home-menu [data-a="settings"]'); check(pg.locator('#countdown').count() == 1 and pg.locator('#aispeed').count() == 1, 'settings: countdown voice and AI speed options'); pg.click('[data-a="close"]')
    pg.click('.home-menu [data-a="rules"]'); pg.wait_for_selector('.rules-dialog')
    check(pg.locator('.rules-dialog .rsec').count() == 10, 'rules: ten sections')
    text = pg.inner_text('.rules-dialog')
    for word in ('자개', '청금석', '옥', '산호', '흑옥', '금', '보너스', '귀인', '명성 3점', '예약', '15점', '10개'):
        check(word in text, f'rules mention {word}')
    check(text.count('하오') + text.count('시오') + text.count('이오') > 25, 'rules written in the hao-style voice')
    check(pg.locator('.rules-dialog .goods img').count() == 6 and pg.locator('.ana-card img').count() == 1 and pg.locator('.ana-noble img').count() == 1, 'rules show the six goods, a card and a noble tile')
    pg.click('[data-a="rjump"][data-id="r-noble"]'); pg.wait_for_timeout(700)
    top = pg.evaluate("document.getElementById('r-noble').getBoundingClientRect().top - document.querySelector('.rules-head').getBoundingClientRect().bottom")
    check(-4 < top < 40, f'section chip scrolls to its section ({top:.0f}px under the sticky head)')
    check(pg.evaluate("(()=>{const d=document.querySelector('.rules-dialog');return d.scrollWidth<=d.clientWidth+1})()"), 'rules dialog has no sideways overflow on a phone')
    pg.click('[data-a="close"]'); ctx.close()

    print('timer, timeout stand-in, pause:')
    ctx = b.new_context(viewport={'width': 1280, 'height': 820})
    pg, errs = fresh(ctx)
    pg.evaluate("localStorage.setItem('joseon-ai-setup',JSON.stringify({count:2,names:['나','AI 1','AI 2','AI 3'],levels:['easy','easy','easy'],timer:30}))"); pg.reload()
    pg.click('[data-a="solo-setup"]'); check(pg.locator('select[data-timer]').input_value() == '30', 'setup keeps the chosen time limit')
    pg.click('[data-a="start"]'); pg.wait_for_selector('.personal.current', timeout=20000); pg.wait_for_timeout(600)
    check(pg.locator('#turn-timer:not([hidden])').count() == 1 and '내 차례' in pg.inner_text('#turn-timer'), 'timer bar shows on my turn')
    pg.wait_for_timeout(1500); pg.click('[data-a="pause"]'); pg.wait_for_timeout(300)
    c1 = pg.inner_text('#clock'); left1 = pg.inner_text('#turn-timer') if pg.locator('#turn-timer:not([hidden])').count() else ''
    pg.wait_for_timeout(2200); c2 = pg.inner_text('#clock')
    check(pg.locator('.dialog [data-a="resume-game"]').count() == 1 and c1 == c2, f'pause stops the clock ({c1} -> {c2})')
    pg.click('[data-a="resume-game"]'); pg.wait_for_timeout(300)
    check(pg.locator('#turn-timer:not([hidden])').count() == 1, 'timer resumes after pause')
    v0 = pg.evaluate("JSON.parse(localStorage.getItem('joseon-splendor-ui-v1')).state.version")
    pg.wait_for_function("document.querySelector('.toast')?.innerText.includes('시간 초과')", timeout=40000, polling=200)
    check(True, 'after 30 s the AI moved for me with a "시간 초과" notice')
    pg.wait_for_timeout(1500)
    v1 = pg.evaluate("JSON.parse(localStorage.getItem('joseon-splendor-ui-v1')).state.version")
    check(v1 > v0, f'state advanced ({v0} -> {v1})')
    pg.click('[data-a="settings"]'); pg.click('[data-a="leave"]')
    check(pg.locator('[data-a="leave-confirm"]').count() == 1 and pg.locator('[data-a="end-game"]').count() == 1, 'leave dialog offers 잠시 나가기 and 게임 끝내기')
    pg.click('[data-a="end-game"]'); pg.wait_for_selector('.home-menu')
    check(pg.locator('[data-a="resume"][disabled]').count() == 1, '게임 끝내기 clears the saved game')
    check(not errs, 'no page errors' + ('' if not errs else ': ' + errs[0]))
    ctx.close()

    print('hard/expert AI on a 4x slower CPU (phone):')
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    pg, errs = fresh(ctx)
    pg.evaluate("localStorage.setItem('joseon-ai-setup',JSON.stringify({count:4,names:['나','AI 1','AI 2','AI 3'],levels:['hard','expert','expert'],timer:0}))")
    pg.evaluate("localStorage.setItem('joseon-splendor-prefs',JSON.stringify({sound:false,aiSpeed:'fast'}))"); pg.reload()
    cdp = ctx.new_cdp_session(pg); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    pg.evaluate("window.__long=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__long.push(e.duration)}).observe({type:'longtask',buffered:false})")
    pg.click('[data-a="solo-setup"]'); pg.click('[data-a="start"]')
    # resign at once so the three AIs play on; watch 12 AI moves
    pg.wait_for_timeout(500); pg.evaluate("window.__t0=performance.now()")
    pg.click('[data-a="settings"]'); pg.click('[data-a="resign"]'); pg.click('[data-a="resign-confirm"]')
    n = 0
    for i in range(90):
        pg.wait_for_timeout(1000)
        n = pg.evaluate("(()=>{const s=JSON.parse(localStorage.getItem('joseon-splendor-ui-v1')||'null');return s?s.log.length:-1})()")
        if n >= 13: break
    print('         log entries', n)
    if n < 13: print('         debug:', pg.evaluate("[document.querySelector('.ai-error')?.innerText, document.querySelector('.self-actions')?.innerText, document.querySelector('.scrim .dialog h2')?.innerText, localStorage.getItem('joseon-splendor-ui-v1')?.slice(0,300)]"))
    secs = pg.evaluate("(performance.now()-window.__t0)/1000")
    longs = pg.evaluate("window.__long")
    worst = max(longs) if longs else 0
    print(f'         12 AI moves in {secs:.1f}s; long tasks: {len(longs)}, worst {worst:.0f} ms (4x throttled)')
    check(secs < 40, 'AI keeps a steady pace on a slow phone')
    check(worst < 200, 'no task blocks the page for 200 ms or more while the AI thinks')
    check(not errs, 'no page errors' + ('' if not errs else ': ' + errs[0]))
    ctx.close(); b.close()
srv.shutdown()
print('PASS all v6 solo checks' if not fails else f'FAIL {len(fails)} check(s)')
sys.exit(1 if fails else 0)
