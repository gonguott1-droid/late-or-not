from playwright.sync_api import sync_playwright
import json
spy = """window.__said=[];Object.defineProperty(window,'speechSynthesis',{value:{speak:u=>window.__said.push(u.text),cancel:()=>{}},configurable:true});window.SpeechSynthesisUtterance=function(t){this.text=t};
window.__hid=false;Object.defineProperty(document,'hidden',{get:()=>window.__hid,configurable:true});
HTMLMediaElement.prototype.play=function(){return Promise.resolve()};"""
stub = """window.__reqs=[];
window.google={script:{url:{getLocation:cb=>setTimeout(()=>cb({parameter:{}}),0)},run:(function(){
  let ok=null; const api={withSuccessHandler(f){ok=f;return api;},withFailureHandler(){return api;},
   getPlan(req){window.__reqs.push(JSON.parse(JSON.stringify(req)));const o=ok;setTimeout(()=>o(window.__plan()),100);}, setupReport(){}, diagnose(){}, stationLists(){}}; return api;})()}};
"""
plan = """window.__no='7001';window.__dep=1;
window.__plan=()=>({mode:'am',now:Date.now(),origin:{name:'철산',line:'7'},errors:[],slow:[],whatIf:[],appUrl:'',quota:[],stage:{kind:'start',label:'철산역 근처'},
 options:[{name:'성균관대 경로',group:'성균관대',arrive:50,leaveIn:window.__dep,warn:[],legs:[
  {kind:'walk',title:'철산역까지 도보',dep:0,arr:1},
  {kind:'subway',title:'7호선 철산 → 가산디지털단지',dep:window.__dep,arr:window.__dep+4,line:'7',from:'철산',to:'가산디지털단지',trainNo:window.__no,terminal:'장암',source:'pos'},
  {kind:'subway',title:'1호선 가산디지털단지 → 성균관대',dep:9,arr:35,line:'1',from:'가산디지털단지',to:'성균관대',trainNo:'K9',terminal:'천안',express:true,source:'pos'},
  {kind:'bus',title:'62-1번 성균관대역 → 시험소',dep:38,arr:45,from:'성균관대역',to:'시험소',vehId:'B1',source:'live'},
  {kind:'walk',title:'시험소까지 도보',dep:45,arr:50}],
  approach:{kind:'subway',mode:'wait',line:'7',label:'7호선',toward:'장암',target:'철산',stations:['온수','천왕','광명사거리','철산'],
   items:[{pos:2.6,stops:0.4,eta:window.__dep,per:2,mine:true,no:window.__no,terminal:'장암'},{pos:0.5,stops:2.5,eta:6,per:2,next:true,no:'7002',terminal:'도봉산',express:true},{pos:1.4,stops:1.6,eta:4,per:2,no:'7003',terminal:'장암'}]}}]});"""
res = []
def ok(n, c, x=''): res.append(('PASS ' if c else 'FAIL ') + n + (' · ' + str(x) if x else ''))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); errs = []
    for W in (390, 1440):
        ctx = b.new_context(viewport={'width': W, 'height': 900}); ctx.add_init_script(spy + stub + plan); pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.clock.install(); pg.goto('file:///home/claude/commute/Index.html'); pg.clock.run_for(1500)
        r = pg.evaluate("[...document.querySelectorAll('.hero-acts button')].map(b=>{const r=b.getBoundingClientRect();return [b.textContent,Math.round(r.top),Math.round(r.width)]})")
        ok(f'[{W}] 놓쳤어요·탔어요 나란히', len(r) == 2 and r[0][1] == r[1][1] and '탔어요' in r[1][0], r)
        ok(f'[{W}] 첫 차에 행선', '장암행' in pg.inner_text('.hero .lead'), pg.inner_text('.hero .lead'))
        ok(f'[{W}] 환승 성공 확률 없음', '환승 성공' not in pg.inner_text('body'))
        ok(f'[{W}] 경로 자세히에 급행 표시', '천안행 급행' in pg.eval_on_selector('#legs', 'e=>e.textContent'))
        # 선로 위: 흐린 열차 아래쪽이 선 위에
        g = pg.evaluate("(()=>{const ln=document.querySelector('.ap-line').getBoundingClientRect();return [...document.querySelectorAll('.ap-v')].map(d=>{const s=d.querySelector('svg').getBoundingClientRect();return [d.className, Math.round(s.bottom-ln.top), Math.round(s.bottom-ln.bottom)]})})()")
        ok(f'[{W}] 다른 열차도 선로 위', all(-3 <= x[1] <= 8 for x in g), g)
        pg.query_selector('.ap').screenshot(path=f'/tmp/board_ap_{W}.png')
        pg.click('.ap'); pg.clock.run_for(300)
        sh = pg.inner_text('#apSheetL')
        ok(f'[{W}] 자세히: 행선 표시', '장암행' in sh and '도봉산행 급행' in sh, sh.replace('\n', ' / '))
        ok(f'[{W}] 자세히: 급행 색', pg.evaluate("!!document.querySelector('#apSheetL .dst.exp')"))
        pg.query_selector('#apSheet .sheet, #apSheet > *').screenshot(path=f'/tmp/board_sheet_{W}.png')
        pg.keyboard.press('Escape'); pg.click('#apSheetX') if pg.is_visible('#apSheetX') else None; pg.clock.run_for(200)
        n0 = len(pg.evaluate('__reqs'))
        pg.click('.boardbtn'); pg.clock.run_for(600)
        st = pg.evaluate('__reqs')[-1].get('stage')
        ok(f'[{W}] 탔어요 → 탄 열차로 요청', st and st['kind'] == 'on7' and st['from'] == '철산' and st['trainNo'] == '7001' and st['arrAt'] > 0, st)
        pg.clock.run_for(16000)
        st2 = pg.evaluate('__reqs')[-1].get('stage')
        ok(f'[{W}] 다음 갱신에도 유지', st2 and st2.get('trainNo') == '7001', st2)
        # 내릴 시각이 지나면 가산 환승 단계로
        pg.clock.run_for(8 * 60000)
        st3 = pg.evaluate('__reqs')[-1].get('stage')
        ok(f'[{W}] 내리면 가산 환승 단계로', st3 and st3['kind'] == 'gasan', st3)
        ctx.close()
    # 방금 떠난 차 탔어요
    ctx = b.new_context(viewport={'width': 390, 'height': 900}); ctx.add_init_script(spy + stub + plan); pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.clock.install(); pg.goto('file:///home/claude/commute/Index.html'); pg.clock.run_for(1500)
    pg.clock.run_for(70000)   # 출발 시각 지남
    pg.evaluate("window.__no='7002';window.__dep=5"); pg.clock.run_for(16000)
    ok('다음 차로 바뀌면 "방금 떠난 … 탔어요"', pg.is_visible('.gonebtn'), pg.inner_text('.hero')[:120])
    pg.click('.gonebtn'); pg.clock.run_for(600)
    st = pg.evaluate('__reqs')[-1].get('stage'); ok('떠난 차 번호로 요청', st and st.get('trainNo') == '7001', st)
    ctx.close()
    # 백그라운드 이어폰 안내
    ctx = b.new_context(viewport={'width': 390, 'height': 900}); ctx.add_init_script(spy + stub + plan.replace('window.__dep=1', 'window.__dep=8')); pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.clock.install(); pg.goto('file:///home/claude/commute/Index.html'); pg.clock.run_for(1500)
    pg.click('#set summary'); pg.click('label.sw:has(#optRemote)'); pg.clock.run_for(500)
    pg.evaluate("window.__hid=true;document.dispatchEvent(new Event('visibilitychange'))")
    s0 = len(pg.evaluate('__said')); r0 = len(pg.evaluate('__reqs'))
    pg.clock.run_for(65000)
    said = pg.evaluate('__said')[s0:]; reqs = len(pg.evaluate('__reqs')) - r0
    ok('화면 꺼져도 1분쯤마다 말함', any('나가세요' in x or '남았어요' in x for x in said), said)
    ok('화면 꺼져도 계속 갱신', reqs >= 1, reqs)
    pg.click('label.sw:has(#optRemote)', force=True) if False else None
    ctx.close()
    # 이어폰 안내 꺼져 있으면 백그라운드에서 안 부름
    ctx = b.new_context(viewport={'width': 390, 'height': 900}); ctx.add_init_script(spy + stub + plan); pg = ctx.new_page()
    pg.clock.install(); pg.goto('file:///home/claude/commute/Index.html'); pg.clock.run_for(1500)
    pg.evaluate("window.__hid=true;document.dispatchEvent(new Event('visibilitychange'))"); r0 = len(pg.evaluate('__reqs')); pg.clock.run_for(65000)
    ok('이어폰 안내 꺼져 있으면 화면 꺼진 동안 안 부름', len(pg.evaluate('__reqs')) == r0)
    ok('JS 오류 없음', not errs, errs)
    b.close()
print('\n'.join(res))
