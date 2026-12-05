from pathlib import Path
from playwright.sync_api import sync_playwright
import json
R=Path(__file__).resolve().parents[1]
# Browser navigation is blocked in this environment; use injected storage, explicitly a mock.
def load(pg,initial=None):
 script='<script>Object.defineProperty(window,"localStorage",{configurable:true,value:{_data:'+json.dumps(initial or {},ensure_ascii=False)+',getItem(k){return this._data[k]??null},setItem(k,v){this._data[k]=String(v)},removeItem(k){delete this._data[k]}}});</script>'
 pg.set_content((R/'index.html').read_text().replace('<head>','<head>'+script,1))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for mobile in (False,True):
  pg=b.new_page(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 900},is_mobile=mobile,has_touch=mobile,device_scale_factor=1)
  errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
  load(pg);pg.locator('[data-a=solo-setup]').click();pg.locator('[data-ai-name="0"]').fill('테스트 상인');pg.locator('[data-ai-name="1"]').fill('청옥');pg.locator('[data-ai-all]').select_option('hard');pg.locator('[data-ai-level="2"]').select_option('expert');pg.locator('[data-ai-level="0"]').select_option('easy');pg.screenshot(path=str(R/('setup-mobile.png' if mobile else 'setup-desktop.png')))
  pg.locator('[data-a=start]').click();pg.wait_for_function("document.querySelector('.personal.current') !== null",timeout=20000)
  assert pg.locator('.self-title').inner_text().startswith('테스트 상인'); assert pg.locator('.opponent').count()==3
  assert pg.locator('[data-a=reveal]').count()==0
  pg.screenshot(path=str(R/('solo-mobile.png' if mobile else 'solo-desktop.png')),full_page=True)
  get=lambda:pg.evaluate("JSON.parse(localStorage.getItem('joseon-splendor-ui-v1'))")
  before=get();assert before['bots']=={'p1':'easy','p2':'hard','p3':'expert'}
  # choose legal reserve action (first level deck always has cards in early turns)
  pg.locator('[data-a=deck][data-level="1"]').click();pg.locator('[data-a=reserve]').click();pg.wait_for_function("document.querySelector('.personal.current') !== null",timeout=20000)
  after=get();assert after['state']['completedTurns']>=before['state']['completedTurns']+4;assert len(after['state']['players'][0]['reserved'])==1
  # saved state and time restore across actual navigation
  pg.locator('[data-a=settings]').click();pg.locator('[data-a=leave]').click();pg.locator('[data-a=leave-confirm]').click();stored=get();snapshot=pg.evaluate("localStorage._data");pg.close();pg=b.new_page(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 900},is_mobile=mobile,has_touch=mobile);pg.on('pageerror',lambda e:errors.append(str(e)));load(pg,snapshot);pg.locator('[data-a=resume]').click();pg.wait_for_function("document.querySelector('.personal.current') !== null",timeout=20000)
  assert get()['state']==stored['state'];assert get()['elapsed']>=stored['elapsed'];assert pg.locator('.reserve-slots .dev').count()==1
  assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors,errors
  print(('mobile' if mobile else 'desktop')+': solo setup, mixed levels, AI turn cycle, reserve, mock-storage save/reinitialize/resume passed');pg.close()
 b.close()

