"""Tap and drag-and-drop checks for cards, decks and trade-good tokens (mouse on desktop, touch on phones).

Covers: tap a token to pick / drag it to your tokens; drag or tap your token to put it back or to return it;
tap a card or deck to open the enlarged view; drag a card to your area to buy (payment choice when there is one),
to the reservation area to reserve; drag a deck to reserve; on a landscape phone, dragging to the bottom edge
scrolls the page so drop zones below the fold can be reached.

Run:  python tests/interaction-v5.py      (CHROME=/path/to/chrome to use an installed browser; needs node and playwright)
"""
from pathlib import Path
import functools,http.server,threading,json,os,subprocess,sys
from playwright.sync_api import sync_playwright
R=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
  def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(R)))
threading.Thread(target=server.serve_forever,daemon=True).start()
URL=f'http://127.0.0.1:{server.server_port}/'
FIXTURES=r"""
import {card,createGame,applyCommand,assertInvariants,TOKEN_COLORS} from './engine/dist/index.js';
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
const ps=n=>Array.from({length:n},(_,i)=>({id:'p'+i,name:'플레이어 '+(i+1)}));
function give(s,i,a){for(const c of TOKEN_COLORS){const v=a[c]??0;s.bank[c]-=v;s.players[i].tokens[c]+=v;}}
function putMarket(s,id,slot){const l=card(id).level;if(s.market[l].includes(id))return;const k=s.decks[l].indexOf(id);[s.decks[l][k],s.market[l][slot]]=[s.market[l][slot],s.decks[l][k]];}
function detach(s,id){const l=card(id).level;const k=s.decks[l].indexOf(id);if(k>=0){s.decks[l].splice(k,1);return;}const m=s.market[l].indexOf(id);s.market[l][m]=s.decks[l].shift()??null;}
const out={};
{const s=createGame(ps(2),{random:rng(3),firstPlayer:0});putMarket(s,'white-L1-01',0);give(s,0,{blue:3});assertInvariants(s);out.action=s;}
{let s=createGame(ps(2),{random:rng(4),firstPlayer:0});give(s,0,{white:3,blue:3,green:2,gold:1});s=applyCommand(s,'p0',{expectedVersion:0,action:{type:'takeDifferent',colors:['red','black','green']}}).state;out.ret=s;}
{const s=createGame(ps(2),{random:rng(5),firstPlayer:0});detach(s,'red-L1-01');s.players[0].reserved.push({cardId:'red-L1-01',source:'market'});give(s,0,{white:3,gold:1});assertInvariants(s);out.reserved=s;}
console.log(JSON.stringify(Object.fromEntries(Object.entries(out).map(([k,s])=>[k,{state:s,elapsed:0,log:[],mode:'local',bots:{}}]))));
"""
S=json.loads(subprocess.run(['node','--input-type=module','-e',FIXTURES],cwd=R,capture_output=True,text=True,check=True).stdout)

def center(pg,sel):
  pg.locator(sel).first.scroll_into_view_if_needed();b=pg.locator(sel).first.bounding_box();return (b['x']+b['width']/2,b['y']+b['height']/2)
class Mouse:
  def __init__(s,pg):s.pg=pg
  def tap(s,sel):s.pg.locator(sel).first.click()
  def drag(s,src,dst):
    (x0,y0),(x1,y1)=center(s.pg,src),center(s.pg,dst);m=s.pg.mouse;m.move(x0,y0);m.down()
    for i in range(1,13):m.move(x0+(x1-x0)*i/12,y0+(y1-y0)*i/12)
    m.up();s.pg.wait_for_timeout(400)  # a click right after a drop is swallowed for 300 ms by design
class Touch:
  def __init__(s,pg):s.pg=pg;s.cdp=pg.context.new_cdp_session(pg)
  def _t(s,typ,x=None,y=None):s.cdp.send('Input.dispatchTouchEvent',{'type':typ,'touchPoints':[] if typ=='touchEnd' else [{'x':x,'y':y,'id':1}]})
  def tap(s,sel):
    x,y=center(s.pg,sel);s._t('touchStart',x,y);s._t('touchEnd');s.pg.wait_for_timeout(250)
  def drag(s,src,dst):
    (x0,y0),(x1,y1)=center(s.pg,src),center(s.pg,dst);s._t('touchStart',x0,y0)
    for i in range(1,13):s._t('touchMove',x0+(x1-x0)*i/12,y0+(y1-y0)*i/12);s.pg.wait_for_timeout(16)
    s._t('touchEnd');s.pg.wait_for_timeout(400)
def held_drag(pg,I,src,dst_sel,h):
  # touch-drag from a visible source to the bottom edge, hold while the page auto-scrolls, then drop on the target
  pg.evaluate('scrollTo(0,0)');x0,y0=center(pg,src);pg.evaluate('scrollTo(0,0)');b0=pg.locator(src).first.bounding_box();x0,y0=b0['x']+b0['width']/2,b0['y']+b0['height']/2
  I._t('touchStart',x0,y0)
  for i in range(1,9):I._t('touchMove',x0,y0+(h-12-y0)*i/8);pg.wait_for_timeout(16)
  for i in range(80):I._t('touchMove',x0,h-12);pg.wait_for_timeout(16)
  b=pg.locator(dst_sel).first.bounding_box();tx,ty=b['x']+b['width']/2,min(b['y']+b['height']/2,h-60)
  for i in range(1,9):I._t('touchMove',x0+(tx-x0)*i/8,h-12+(ty-(h-12))*i/8);pg.wait_for_timeout(16)
  I._t('touchEnd');pg.wait_for_timeout(400)
def landscape(pg,I,load,st,errs,ctx,h):
  R={};load('action')
  I.tap('.bank [data-color=red]');R['gem tap -> pick']=pg.locator('.bank [data-color=red].picked').count()==1
  I.tap('.self-resources [data-a=own-token][data-color=red]');R['own token tap -> unpick']=pg.locator('.bank [data-color=red].picked').count()==0
  I.tap('.market [data-id="white-L1-01"]');R['card tap -> zoom']=pg.locator('.dialog .large-card').count()==1
  pg.locator('.dialog [data-a=clear], .dialog [data-a=close]').first.click();pg.wait_for_timeout(150)
  held_drag(pg,I,'.bank [data-color=green]','.self-resources .stack-grid',h);R['gem drag past the fold (auto-scroll) -> pick']=pg.locator('.bank [data-color=green].picked').count()==1
  load('action');held_drag(pg,I,'.market [data-id="white-L1-01"]','.self-resources .stack-grid',h);s=st();R['card drag past the fold (auto-scroll) -> buy']=s['players'][0]['purchased']==['white-L1-01']
  load('action');mid=pg.locator('.market .dev').nth(5).get_attribute('data-id');held_drag(pg,I,f'.market [data-id="{mid}"]','.reserve-zone',h);s=st();R['card drag past the fold (auto-scroll) -> reserve']=[r['cardId'] for r in s['players'][0]['reserved']]==[mid]
  R['errors']=errs;ctx.close();return R
def run(b,w,h,kind):
  m=kind=='touch';ctx=b.new_context(viewport={'width':w,'height':h},device_scale_factor=2 if m else 1,is_mobile=m,has_touch=m)
  pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
  pg.goto(URL)
  def load(k):
    pg.goto('about:blank');pg.goto(URL)  # leave the game first: pagehide saves the open session
    pg.evaluate('s=>localStorage.setItem("joseon-splendor-ui-v1",s)',json.dumps(S[k]));pg.reload();pg.click('[data-a=resume]');pg.wait_for_timeout(150)
    if pg.locator('[data-a=reveal]').count():pg.click('[data-a=reveal]');pg.wait_for_timeout(950)
  st=lambda:pg.evaluate('JSON.parse(localStorage.getItem("joseon-splendor-ui-v1")).state')
  I=Touch(pg) if m else Mouse(pg);R={}
  if h<500: return landscape(pg,I,load,st,errs,ctx,h)
  load('action')
  I.tap('.bank [data-color=red]');R['gem tap -> pick']=pg.locator('.bank [data-color=red].picked').count()==1
  I.drag('.bank [data-color=green]','.self-resources .stack-grid');R['gem drag -> pick']=pg.locator('.bank [data-color=green].picked').count()==1
  I.drag('.self-resources [data-a=own-token][data-color=green]','.bank');R['own token drag -> unpick']=pg.locator('.bank [data-color=green].picked').count()==0
  I.tap('.self-resources [data-a=own-token][data-color=red]');R['own token tap -> unpick']=pg.locator('.bank [data-color=red].picked').count()==0
  I.tap('.market [data-id="white-L1-01"]');R['card tap -> zoom']=pg.locator('.dialog .large-card').count()==1 and pg.locator('.dialog [data-a=buy]').count()==1
  pg.locator('.dialog [data-a=clear], .dialog [data-a=close]').first.click();pg.wait_for_timeout(150)
  I.tap('[data-a=deck][data-level="2"]');R['deck tap -> dialog with reserve']=pg.locator('.dialog [data-a=reserve]').count()==1
  pg.locator('.dialog [data-a=clear], .dialog [data-a=close]').first.click();pg.wait_for_timeout(150)
  I.drag('.market [data-id="white-L1-01"]','.self-resources .stack-grid');s=st();R['card drag -> buy']=s['players'][0]['purchased']==['white-L1-01']
  load('action');mid=pg.locator('.market .dev').nth(5).get_attribute('data-id')
  I.drag(f'.market [data-id="{mid}"]','.reserve-zone');s=st();R['card drag -> reserve']=[r['cardId'] for r in s['players'][0]['reserved']]==[mid]
  load('action');I.drag('[data-a=deck][data-level="2"]','.reserve-zone');s=st();R['deck drag -> reserve']=len(s['players'][0]['reserved'])==1 and s['players'][0]['reserved'][0]['source']=='deck'
  load('ret');I.drag('.self-resources [data-a=own-token][data-color=white]','.bank');I.tap('.self-resources [data-a=own-token][data-color=blue]')
  R['return phase: drag + tap mark tokens']=pg.locator('.self-actions [data-a=return-confirm]:not([disabled])').count()==1
  pg.click('[data-a=return-confirm]');pg.wait_for_timeout(200);s=st();R['return completes']=s['phase']=='action' and sum(s['players'][0]['tokens'].values())==10
  load('reserved');I.tap('.reserve-slots [data-id="red-L1-01"]');R['reserved card tap -> zoom']=pg.locator('.dialog .large-card').count()==1;pg.locator('.dialog [data-a=clear], .dialog [data-a=close]').first.click();pg.wait_for_timeout(150)
  I.drag('.reserve-slots [data-id="red-L1-01"]','.self-resources .stack-grid');R['reserved card drag -> payment choice (gold or white)']=pg.locator('.dialog [data-a=pay]').count()==2 and pg.locator('.dialog button:has-text("구매")').count()==1
  pg.click('.dialog [data-a=pay-confirm]');pg.wait_for_timeout(200);s=st();R['payment confirm -> bought']=s['players'][0]['purchased']==['red-L1-01']
  R['errors']=errs;ctx.close();return R
def keyboard(b):
  # keyboard users keep their place: focus stays on the control, moves into dialogs and back to the opener
  pg=b.new_page(viewport={'width':1366,'height':768});pg.goto(URL+'#local');R={}
  act=lambda:pg.evaluate("(()=>{const a=document.activeElement;return [a.dataset.a||a.tagName,a.dataset.color||a.dataset.id||'',!!a.closest('.dialog')]})()")
  pg.locator('[data-a=setup]').focus();pg.keyboard.press('Enter');pg.wait_for_timeout(150);R['new screen takes focus']=act()[0]!='BODY'
  pg.locator('[data-a=start]').focus();pg.keyboard.press('Enter');pg.wait_for_timeout(300)
  pg.locator('.bank [data-color=red]').focus();pg.keyboard.press('Enter');pg.wait_for_timeout(120);R['focus stays on a picked token']=act()[:2]==['gem','red']
  card=pg.locator('.market .dev').first;cid=card.get_attribute('data-id');card.focus();pg.keyboard.press('Enter');pg.wait_for_timeout(200);R['opening a card moves focus into the dialog']=act()[2] is True
  pg.keyboard.press('Escape');pg.wait_for_timeout(150);R['closing returns focus to the card']=act()[:2]==['card',cid]
  pg.close();return R
failed=0
with sync_playwright() as p:
  b=p.chromium.launch(headless=True,args=['--no-sandbox'],**({'executable_path':os.environ['CHROME']} if os.environ.get('CHROME') else {}))
  for w,h,k in [(1366,768,'mouse'),(390,844,'touch'),(844,390,'touch')]:
    r=run(b,w,h,k);print(f'{w}x{h} {k}:')
    for n,v in r.items():
      if n=='errors':
        if v:failed+=1;print('   FAIL page errors',v)
        continue
      failed+=v is not True;print('   ','OK  ' if v is True else 'FAIL',n)
  r=keyboard(b);print('1366x768 keyboard:')
  for n,v in r.items():failed+=v is not True;print('   ','OK  ' if v is True else 'FAIL',n)
  b.close()
print('PASS all tap, drag-and-drop and keyboard checks' if not failed else f'FAIL {failed} checks');sys.exit(1 if failed else 0)
