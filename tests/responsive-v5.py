from pathlib import Path
import functools,http.server,threading,json,os
from playwright.sync_api import sync_playwright
R=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(R)))
threading.Thread(target=server.serve_forever,daemon=True).start()
out=R/'docs/v5-screenshots';out.mkdir(exist_ok=True)
report=[]
with sync_playwright() as p:
 b=p.chromium.launch(headless=True,args=['--no-sandbox'],**({'executable_path':os.environ['CHROME']} if os.environ.get('CHROME') else {}))
 for w,h in [(320,568),(390,844),(768,1024),(844,390),(1366,768),(1440,900)]:
  page=b.new_page(viewport={'width':w,'height':h},has_touch=w<850)
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(f'http://127.0.0.1:{server.server_port}/#local')
  page.locator('[data-a=setup]').click();page.locator('[data-a=start]').click()  # the first seat starts without a hand-off screen
  def check(label):
   page.wait_for_function('Array.from(document.images).every(i=>i.complete&&i.naturalWidth>0)')
   result=page.evaluate('''() => ({overflow:document.documentElement.scrollWidth>innerWidth+1,faces:[...document.querySelectorAll('.face')].map(i=>{const r=i.getBoundingClientRect(),p=i.parentElement.getBoundingClientRect();return {src:i.getAttribute('src'),natural:[i.naturalWidth,i.naturalHeight],ratioError:Math.abs(r.width/r.height-i.naturalWidth/i.naturalHeight),outsideParent:r.left<p.left-1||r.right>p.right+1||r.top<p.top-1||r.bottom>p.bottom+1,fit:getComputedStyle(i).objectFit}})})''')
   assert not result['overflow'],(w,h,label,'horizontal overflow')
   assert all(x['ratioError']<.01 and not x['outsideParent'] and x['fit']=='contain' for x in result['faces']),(w,h,label,result)
   assert not errors,errors
   report.append({'viewport':[w,h],'screen':label,'faces':len(result['faces']),'pass':True})
  check('market');page.screenshot(path=str(out/f'board-{w}x{h}.png'),full_page=True)
  page.locator('.market .dev').first.click();check('card-dialog');page.screenshot(path=str(out/f'card-{w}x{h}.png'),full_page=True);page.locator('[data-a=clear]').click()
  page.locator('[data-a=noble-inspect]').first.click();check('noble-dialog');page.screenshot(path=str(out/f'noble-{w}x{h}.png'),full_page=True);page.locator('[data-a=close]').click()
  # Complete a local round so a reserved card is displayed for its owner.
  for _ in range(4):
   page.locator('[data-a=deck][data-level="1"]').click();page.locator('[data-a=reserve]').click();page.locator('[data-a=reveal]').click()
  assert page.locator('.reserve-slots .dev').count()==1
  check('reserved-card');page.locator('.opponent').first.click();check('opponent-detail');page.locator('[data-a=close]').click()
  page.close()
 b.close()
server.shutdown()
(R/'docs/responsive-v5.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print(f'PASS {len(report)} screen checks across 6 viewport sizes; real WebP assets, preserved aspect ratios, no horizontal overflow, reserved cards and detail dialogs.')
