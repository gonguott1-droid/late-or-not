exec(open('/tmp/board.py').read().split('res = []')[0])
ride = """window.__plan=()=>({mode:'pm',now:Date.now(),origin:{name:'철산',line:'7'},errors:[],slow:[],whatIf:[],appUrl:'',quota:[],stage:{kind:'on1',idx:25,label:'1호선 금정'},
 options:[{name:'집까지',group:'성균관대',arrive:30,onboard:{to:'가산디지털단지',min:12},warn:[],legs:[{kind:'subway',title:'1호선',dep:0,arr:12,onboard:true,line:'1',from:'금정',to:'가산디지털단지',trainNo:'K21',source:'pos'}],
 approach:{kind:'subway',mode:'ride',line:'1',label:'1호선',toward:'가산디지털단지',target:'가산디지털단지',stations:['안양','관악','석수','금천구청','독산','가산디지털단지'],items:[{pos:0,stops:5,eta:12,per:2.4,mine:true,no:'K21'}]}}]});"""
res=[]
def ok(n,c,x=''): res.append(('PASS ' if c else 'FAIL ')+n+(' · '+str(x) if x else ''))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width':390,'height':900}); ctx.add_init_script(spy+stub+ride); pg=ctx.new_page()
    pg.clock.install(); pg.goto('file:///home/claude/commute/Index.html'); pg.clock.run_for(1500)
    pg.click('#set summary'); pg.click('label.sw:has(#optRemote)'); pg.clock.run_for(500)
    pg.evaluate("window.__hid=true;document.dispatchEvent(new Event('visibilitychange'))"); s0=len(pg.evaluate('__said'))
    pg.clock.run_for(4*60000); ok('타는 중 4분: 주기 안내 없음', len(pg.evaluate('__said'))==s0, pg.evaluate('__said')[s0:])
    pg.evaluate("window.__plan=(f=>()=>{const r=f();r.options[0].approach.items[0].stops=1.9;return r})(window.__plan)"); pg.clock.run_for(35000)
    ok('두 정거장 전 안내', any('두 정거장 뒤' in x for x in pg.evaluate('__said')), pg.evaluate('__said')[s0:])
    pg.evaluate("window.__plan=(f=>()=>{const r=f();r.options[0].approach.items[0].stops=0.9;return r})(window.__plan)"); pg.clock.run_for(35000)
    ok('한 정거장 전 안내', any('다음 역' in x for x in pg.evaluate('__said')), pg.evaluate('__said')[s0:])
    b.close()
print('\n'.join(res))
