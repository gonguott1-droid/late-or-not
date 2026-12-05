exec(open('/tmp/board.py').read().split('res = []')[0])
geo = """window.__geo=null;Object.defineProperty(navigator,'geolocation',{value:{watchPosition:(ok)=>{window.__geo=ok;return 1},getCurrentPosition:()=>{}},configurable:true});
window.__fix=(lat,lng,speed)=>window.__geo({coords:{latitude:lat,longitude:lng,speed:speed,accuracy:10}});"""
slow = stub.replace("setTimeout(()=>o(window.__plan()),100)", "setTimeout(()=>o(window.__plan()),window.__delay||100)")
res=[]
def ok(n,c,x=''): res.append(('PASS ' if c else 'FAIL ')+n+(' · '+str(x) if x else ''))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); errs=[]
    ctx = b.new_context(viewport={'width':390,'height':900}); ctx.add_init_script(spy+geo+slow+plan.replace('window.__dep=1','window.__dep=9')); pg=ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.clock.install(); pg.goto('file:///home/claude/commute/Index.html'); pg.clock.run_for(1500)
    pg.evaluate("__fix(37.47,126.86,10)"); pg.clock.run_for(500)
    ok('빠르게 움직이면 moving', pg.evaluate('__reqs').pop().get('moving') is True)
    pg.clock.run_for(30000); pg.evaluate("__fix(37.4801,126.86,0)"); pg.clock.run_for(500)
    ok('30초 뒤 잠깐 멈춰도 유지', pg.evaluate('__reqs').pop().get('moving') is True)
    pg.clock.run_for(70000); pg.evaluate("__fix(37.4901,126.86,0)"); pg.clock.run_for(500)
    ok('90초 넘게 멈추면 해제', pg.evaluate('__reqs').pop().get('moving') is False)
    # 계산 중에 위치가 크게 바뀌면 끝나자마자 다시
    pg.evaluate("window.__delay=3000"); pg.clock.run_for(40000)
    n0 = len(pg.evaluate('__reqs'))
    pg.evaluate("window.__delay=3000"); pg.evaluate("document.querySelector('#reload, [data-reload], .reload') ? 0 : 0")
    # 계산 시작 (갱신 주기 기다림)
    for _ in range(40):
        pg.clock.run_for(1000)
        if len(pg.evaluate('__reqs')) > n0: break
    n1 = len(pg.evaluate('__reqs'))
    pg.clock.run_for(500); pg.evaluate("__fix(37.52,126.86,0)")   # 계산 중 위치 변경
    pg.clock.run_for(3000)
    ok('계산 중 위치 변경 → 끝나자마자 다시 계산', len(pg.evaluate('__reqs')) == n1 + 1, [n0, n1, len(pg.evaluate('__reqs'))])
    ok('JS 오류 없음', not errs, errs)
    b.close()
print('\n'.join(res))
