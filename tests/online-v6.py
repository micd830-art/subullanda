"""v6 online room checks with two browsers (desktop host + phone guest) against the local room server.

Start the server first:  npm run dev        (wrangler dev on http://127.0.0.1:8787)
Then run:                python tests/online-v6.py [http://127.0.0.1:8787]

Covers: create room, invite link join, lobby settings (host only), chat (one faint line; tap opens up to five lines,
older ones by scrolling; typing survives board updates), start with AI seats, turns over WebSockets, server turn timer
and stand-in move, reload returns to the same seat, quitting hands the seat to the AI and ends a two-person game.
"""
import sys, os, asyncio
from playwright.async_api import async_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8787').rstrip('/') + '/'
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
SHOTS = os.environ.get('SHOTS')
fails = []
def check(ok, label):
    print(('    OK   ' if ok else '    FAIL ') + label)
    if not ok: fails.append(label)
async def shot(pg, name):
    if SHOTS: await pg.screenshot(path=os.path.join(SHOTS, name + '.png'))
async def my_turn(pg):
    t = await pg.inner_text('.self-actions')
    return not ('상대 차례' in t or '보내는 중' in t or '관전' in t)
async def play_turn(pg):
    for _ in range(3):
        g = await pg.query_selector('.bank-token:not([disabled]):not(.picked)')
        if not g: break
        await g.click(); await pg.wait_for_timeout(50)
    take = await pg.query_selector('[data-a="take"]:not([disabled])')
    if take: await take.click()
    else:
        await pg.keyboard.press('Escape'); ps = await pg.query_selector('[data-a="pass"]')
        if ps: await ps.click()
    await pg.wait_for_timeout(350)
    for _ in range(12):
        if not await pg.query_selector('[data-a="return-confirm"]'): break
        if await pg.query_selector('[data-a="return-confirm"]:not([disabled])'):
            await pg.click('[data-a="return-confirm"]'); await pg.wait_for_timeout(300); break
        own = await pg.query_selector('[data-a="own-token"]:not([disabled])'); await own.click(); await pg.wait_for_timeout(50)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs = []
        A = await b.new_context(viewport={'width': 1280, 'height': 820})
        B = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        pa, pb = await A.new_page(), await B.new_page()
        for pg, n in ((pa, 'host'), (pb, 'guest')):
            pg.on('pageerror', lambda e, n=n: errs.append(f'{n}: {e}'))
        print('room and lobby:')
        await pa.goto(BASE); await pa.click('[data-a="online"]')
        await pa.click('[data-a="create-room"]')
        check('이름' in (await pa.inner_text('.form-error')), 'creating a room asks for a name first')
        await pa.fill('[data-online-name]', '김선비'); await pa.click('[data-a="create-room"]')
        await pa.wait_for_selector('.room-code strong', timeout=8000)
        code = await pa.inner_text('.room-code strong')
        check(len(code) == 5 and pa.url.endswith('#r-' + code), f'room {code} created; address carries the invite hash')
        await pb.goto(BASE + '#r-' + code); await pb.wait_for_selector('[data-online-code]')
        check(await pb.input_value('[data-online-code]') == code, 'invite link fills in the room code')
        await pb.fill('[data-online-name]', '이낭자'); await pb.click('[data-a="join-room"]')
        await pb.wait_for_selector('.seat.me', timeout=8000); await pa.wait_for_timeout(300)
        check(await pa.locator('.seat:not(.empty)').count() == 2, 'host sees the guest join')
        check(await pb.locator('[data-a="lobby-start"]').count() == 0 and await pb.locator('select[data-lobby]').count() == 0, 'only the host can change settings or start')
        await pa.click('[data-a="lobby-size"][data-count="3"]'); await pa.wait_for_timeout(200)
        await pa.select_option('select[data-lobby="ai"]', 'hard'); await pa.select_option('select[data-lobby="timer"]', '30'); await pa.wait_for_timeout(400)
        check('3인' in await pb.inner_text('.lset-read') and '어려움' in await pb.inner_text('.lset-read') and '30초' in await pb.inner_text('.lset-read'), 'guest sees the new settings')
        await shot(pa, 'v6-lobby-host'); await shot(pb, 'v6-lobby-guest')

        print('chat:')
        await pb.click('#chat .chat-ticker'); await pb.wait_for_selector('#chat .chat-panel:not([hidden])')
        for i in range(8):
            await pb.fill('#chat input', f'메시지 {i+1}'); await pb.press('#chat input', 'Enter'); await pb.wait_for_timeout(650)
        await pb.wait_for_timeout(300)
        vis = await pb.evaluate("(()=>{const ol=document.querySelector('#chat .chat-list'),r=ol.getBoundingClientRect();const lis=[...ol.children];const full=lis.filter(li=>{const b=li.getBoundingClientRect();return b.top>=r.top-1&&b.bottom<=r.bottom+1}).length;return {full,total:lis.length,scrollable:ol.scrollHeight>ol.clientHeight+2,atBottom:Math.abs(ol.scrollTop+ol.clientHeight-ol.scrollHeight)<3}})()")
        check(vis['total'] == 8 and vis['full'] <= 5 and vis['full'] >= 4, f"open chat shows at most five lines ({vis['full']} of {vis['total']})")
        check(vis['scrollable'] and vis['atBottom'], 'older lines scroll; the newest is in view')
        await shot(pb, 'v6-chat-open-guest')
        await pb.click('#chat [data-c="close"]')
        await pa.wait_for_timeout(200)
        ticker = await pa.inner_text('#chat .chat-last')
        check('메시지 8' in ticker and await pa.evaluate("document.getElementById('chat').classList.contains('fresh')"), 'host sees only the latest line, highlighted while new')
        op = float(await pa.evaluate("getComputedStyle(document.querySelector('.chat-ticker')).opacity"))
        await shot(pa, 'v6-chat-ticker-host')

        print('game:')
        await pa.click('[data-a="lobby-start"]')
        await pa.wait_for_selector('main.board', timeout=8000); await pb.wait_for_selector('main.board', timeout=8000)
        await pa.wait_for_timeout(800)
        check(await pa.locator('.opponent').count() == 2 and 'AI' in await pa.inner_text('.opponents'), 'three seats; the empty one is an AI')
        # typing in chat survives board updates
        await pa.click('#chat .chat-ticker'); await pa.fill('#chat input', '입력 중')
        moves = 0
        for _ in range(60):
            for pg in (pb,):
                if await my_turn(pg): await play_turn(pg); moves += 1
            await pa.wait_for_timeout(300)
            if moves >= 3: break
        check(await pa.input_value('#chat input') == '입력 중' and await pa.evaluate("document.activeElement===document.querySelector('#chat input')"), 'chat text and focus survive other players’ moves')
        await pa.press('#chat input', 'Enter'); await pa.keyboard.press('Escape')
        for _ in range(60):
            for pg in (pa, pb):
                if await my_turn(pg): await play_turn(pg); moves += 1
            await pa.wait_for_timeout(300)
            if moves >= 10: break
        check(moves >= 10, f'people and AI take turns ({moves} human moves)')
        dims = await pb.evaluate("(()=>{const c=document.querySelector('#chat .chat-ticker').getBoundingClientRect(),p=document.querySelector('.personal').getBoundingClientRect();return {chatTop:c.top,panelBottom:p.bottom}})()")
        check(dims['chatTop'] >= dims['panelBottom'] - 1, 'phone: the chat line sits below my docked panel, covering nothing')
        await shot(pa, 'v6-game-host'); await shot(pb, 'v6-game-guest')

        print('timer, reload, quit:')
        for _ in range(60):
            if await my_turn(pb): break
            if await my_turn(pa): await play_turn(pa)
            await pa.wait_for_timeout(300)
        check(await pb.locator('#turn-timer:not([hidden])').count() == 1, 'guest sees the turn timer on its turn')
        await pb.wait_for_timeout(22000); await shot(pb, 'v6-timer-urgent')
        check('urgent' in (await pb.get_attribute('#turn-timer', 'class')), 'last ten seconds turn the bar red')
        await pa.wait_for_function("document.querySelector('.toast')?.innerText.includes('시간 초과')", timeout=15000, polling=200)
        check(True, 'server moved for the guest when time ran out (host saw the notice)')
        await pb.reload(); await pb.wait_for_selector('main.board', timeout=8000)
        check('이낭자' in await pb.inner_text('.self-title'), 'reload returns the guest to the same seat')
        await pb.click('[data-a="settings"]'); await pb.click('[data-a="leave"]')
        check(await pb.locator('[data-a="leave-pause"]').count() == 1 and await pb.locator('[data-a="leave-quit"]').count() == 1, 'leave dialog: 잠시 나가기 / 종료')
        await pb.click('[data-a="leave-quit"]'); await pb.wait_for_selector('.home-menu', timeout=5000)
        await pa.wait_for_selector('.dialog.result', timeout=8000)
        res = await pa.inner_text('.dialog.result')
        check('나가서' in res and '기권' in res, 'with one person left the game ends; the quitter ranks last')
        await shot(pa, 'v6-result-host')
        check(not errs, 'no page errors' + ('' if not errs else ': ' + '; '.join(errs[:3])))
        await b.close()
asyncio.run(main())
print('PASS all online checks' if not fails else f'FAIL {len(fails)} check(s)')
sys.exit(1 if fails else 0)
