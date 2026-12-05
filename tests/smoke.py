from pathlib import Path
from playwright.sync_api import sync_playwright
R=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for mobile in (False,True):
  pg=b.new_page(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 900},is_mobile=mobile,has_touch=mobile,device_scale_factor=1)
  errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
  pg.set_content((R/'index.html').read_text());pg.evaluate("location.hash='#local'");pg.locator('[data-a=setup]').click(timeout=5000);pg.locator('[data-a=start]').click();pg.wait_for_timeout(100)
  assert pg.locator('.market .dev').count()==12
  assert pg.locator('.opponent').count()==3
  assert pg.locator('.reserve-slots .blank').count()==3
  assert pg.locator('[data-a=gem][data-color=white]').get_attribute('aria-label').startswith('자개')
  pg.screenshot(path=str(R/('mobile.png' if mobile else 'desktop.png')),full_page=True)
  assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth')
  a=pg.locator('[data-a=gem][data-color=white]');dest=pg.locator('[data-drop=take]');r=a.bounding_box();d=dest.bounding_box();x=r['x']+r['width']/2;y=r['y']+r['height']/2;xx=d['x']+d['width']/2;yy=d['y']+d['height']/2
  if mobile:
   c=pg.context.new_cdp_session(pg);c.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]});c.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':(x+xx)/2,'y':(y+yy)/2}]});c.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':xx,'y':yy}]});c.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  else:
   pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(xx,yy,steps=12);pg.mouse.up()
  assert pg.locator('.ghost-count').count()==1, 'drag failed'
  pg.wait_for_timeout(350)
  for color in ['blue','green']:pg.locator(f'[data-a=gem][data-color={color}]').click()
  pg.locator('[data-a=take]').click();pg.locator('[data-a=reveal]').click()
  pg.locator('[data-a=deck][data-level="1"]').click();pg.locator('[data-a=reserve]').click();pg.locator('[data-a=reveal]').click()
  # All opponents' reserved faces must be hidden; inspect one with a reservation.
  q=pg.locator('.opponent').filter(has_text='▱ 1/3');q.click();assert pg.locator('.dialog .detail-cards .deck').count()==1;assert pg.locator('.dialog .detail-cards .dev').count()==0
  pg.locator('[data-a=close]').click();assert not errors,errors
  print('mobile' if mobile else 'desktop','passed: layout, drag, token take, reservation, privacy')
  pg.close()
 b.close()
