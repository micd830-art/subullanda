from pathlib import Path
from playwright.sync_api import sync_playwright
import functools, threading, http.server, base64, io, json
from PIL import Image
R=Path(__file__).resolve().parents[1]
# Sandbox prevents real URL navigation. Embed resized asset copies and use a storage mock.
assets={}
for folder in ['cards','nobles','backs','icons','tokens']:
 for path in (R/'assets'/folder).iterdir():
  if path.suffix not in ('.png','.webp'): continue
  im=Image.open(path).convert('RGBA');im.thumbnail((480,480));buf=io.BytesIO();im.save(buf,format='WEBP',quality=85)
  assets['assets/'+folder+'/'+path.name]='data:image/webp;base64,'+base64.b64encode(buf.getvalue()).decode()
html=(R/'index.html').read_text()
import re
html=re.sub(r'src="(assets/[^"\n]+)"',lambda m:'src="${__asset(`'+m.group(1)+'`)}"',html)
html=html.replace('src="${src}"','src="${__asset(src)}"')
head='<script>const __assets='+json.dumps(assets)+';const __asset=p=>__assets[p]||p;</script>'
def load(pg,storage=None):
 mock='<script>Object.defineProperty(window,"localStorage",{configurable:true,value:{_data:'+json.dumps(storage or {})+',getItem(k){return this._data[k]??null},setItem(k,v){this._data[k]=String(v)}}});</script>'
 pg.set_content(html.replace('<head>','<head>'+head+mock,1),timeout=30000)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for mobile in (False,True):
  label='mobile' if mobile else 'desktop'; pg=b.new_page(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 900},is_mobile=mobile,has_touch=mobile,device_scale_factor=1)
  errors=[]; pg.on('pageerror',lambda e:errors.append(str(e)))
  load(pg); pg.locator('[data-a=solo-setup]').wait_for(timeout=10000)
  pg.evaluate('document.fonts.ready'); pg.wait_for_function('Array.from(document.images).every(i=>i.complete&&i.naturalWidth>0)'); pg.screenshot(path=str(R/f'docs/screenshots/home-{label}.png'),full_page=True)
  pg.locator('[data-a=solo-setup]').click(); pg.locator('[data-ai-name="0"]').fill('나'); pg.locator('[data-ai-name="1"]').fill('청연'); pg.locator('[data-ai-name="2"]').fill('매화'); pg.locator('[data-ai-name="3"]').fill('윤재'); pg.locator('[data-ai-all]').select_option('normal'); pg.locator('[data-ai-level="1"]').select_option('hard'); pg.locator('[data-ai-level="2"]').select_option('expert')
  pg.screenshot(path=str(R/f'docs/screenshots/setup-{label}.png'),full_page=True)
  pg.locator('[data-a=start]').click(); pg.wait_for_function("document.querySelector('.personal.current') !== null",timeout=30000)
  pg.wait_for_function("Array.from(document.images).every(i=>i.complete&&i.naturalWidth>0)",timeout=10000)
  assert pg.locator('.market .dev').count()==12; assert pg.locator('.nobles .noble').count()==5; assert pg.locator('.opponent').count()==3; assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth')
  pg.screenshot(path=str(R/f'docs/screenshots/game-{label}.png'),full_page=True)
  pg.locator('.market .dev').first.click(); pg.locator('.large-card .face').wait_for(); pg.screenshot(path=str(R/f'docs/screenshots/card-{label}.png'),full_page=True); pg.locator('[data-a=clear]').click()
  pg.locator('[data-a=noble-inspect]').first.click(); pg.locator('.large-noble .face').wait_for(); pg.locator('[data-a=close]').click()
  source=pg.locator('[data-a=gem][data-color=white]'); dest=pg.locator('[data-drop=take]'); source.scroll_into_view_if_needed(); r=source.bounding_box();d=dest.bounding_box(); x=r['x']+r['width']/2;y=r['y']+r['height']/2;xx=d['x']+d['width']/2;yy=d['y']+d['height']/2
  if mobile:
   c=pg.context.new_cdp_session(pg);c.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]});c.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':(x+xx)/2,'y':(y+yy)/2}]});c.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':xx,'y':yy}]});c.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  else:
   pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(xx,yy,steps=12);pg.mouse.up()
  assert pg.locator('.ghost-count').count()==1, 'drag failed';pg.wait_for_timeout(350);pg.locator('[data-a=clear]').click()
  get=lambda:pg.evaluate("JSON.parse(localStorage.getItem('joseon-splendor-ui-v1'))")
  before=get();pg.locator('[data-a=deck][data-level="1"]').click();pg.locator('[data-a=reserve]').click();pg.wait_for_function("document.querySelector('.personal.current') !== null",timeout=30000)
  after=get();assert after['state']['completedTurns']>=before['state']['completedTurns']+4;assert len(after['state']['players'][0]['reserved'])==1
  pg.locator('.opponent').first.click();pg.screenshot(path=str(R/f'docs/screenshots/opponent-{label}.png'),full_page=True);pg.locator('[data-a=close]').click()
  pg.locator('[data-a=settings]').click();pg.locator('[data-a=leave]').click();pg.locator('[data-a=leave-confirm]').click();stored=get();snapshot=pg.evaluate("localStorage._data");pg.close();pg=b.new_page(viewport={"width":390 if mobile else 1440,"height":844 if mobile else 900},is_mobile=mobile,has_touch=mobile,device_scale_factor=1);pg.on("pageerror",lambda e:errors.append(str(e)));load(pg,snapshot);pg.locator('[data-a=resume]').click();pg.wait_for_function("document.querySelector('.personal.current') !== null",timeout=30000);assert get()['state']==stored['state'];assert pg.locator('.reserve-slots .dev').count()==1
  assert not errors,errors;print(label+': assets, market, nobles, opponents, card/noble preview, drag, AI turn cycle, reserve, mock-storage resume passed',flush=True);pg.close()
 b.close()

