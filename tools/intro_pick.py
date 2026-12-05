exec(open('/tmp/board.py').read().split('res = []')[0])
slow = stub.replace("setTimeout(()=>o(window.__plan()),100)", "setTimeout(()=>o(window.__plan()),window.__delay||100)")
sp = spy.replace("HTMLMediaElement.prototype.play=function(){return Promise.resolve()};","")
res=[]
def ok(n,c,x=''): res.append(('PASS ' if c else 'FAIL ')+n+(' · '+str(x) if x else ''))
def open_with(b, pre, rm=None):
    ctx=b.new_context(viewport={'width':390,'height':844}, reduced_motion=rm or 'no-preference'); ctx.add_init_script("window.__delay=3000;"+pre+sp+slow+plan); pg=ctx.new_page(); pg.goto('file:///home/claude/commute/Index.html'); pg.wait_for_timeout(600); return ctx,pg
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required'])
    ctx,pg=open_with(b,""); a_len=pg.evaluate("document.getElementById('introV').src.length"); ok('기본: 여자 주인공 재생', not pg.evaluate("document.getElementById('introV').paused")); a_head=pg.evaluate("document.getElementById('introV').src.length"); ctx.close()
    ctx,pg=open_with(b,"localStorage.setItem('cm:intro-char','\"b\"');"); ok('남자 주인공 고르면 다른 영상', pg.evaluate("document.getElementById('introV').src.length")!=a_head and not pg.evaluate("document.getElementById('introV').paused")); ctx.close()
    ctx,pg=open_with(b,"localStorage.setItem('cm:intro-char','\"off\"');"); ok('안 보기면 바로 숨김', pg.evaluate("document.getElementById('intro').hidden")); pg.wait_for_timeout(3000); ok('안 보기여도 화면 정상', pg.is_visible('.hero')); ctx.close()
    ctx,pg=open_with(b,"",rm='reduce'); v=pg.evaluate("(v=>[v.paused,v.currentTime,v.duration])(document.getElementById('introV'))"); ok('동작 줄이기: 도장 장면에서 정지', v[0] and v[2] and v[1]>v[2]-0.2, v); ctx.close()
    ctx,pg=open_with(b,"window.__delay=100;"); pg.wait_for_timeout(1500); pg.click('#set summary'); pg.click('#introChar label:nth-child(2)'); ok('설정에서 고르면 저장', pg.evaluate("localStorage.getItem('cm:intro-char')")=='"b"'); pg.reload(); pg.wait_for_timeout(500); ok('다시 열어도 선택 유지', pg.evaluate("document.querySelector('input[name=introChar][value=b]').checked")); 
    pg.click('#set summary') if not pg.is_visible('#introChar') else None
    pg.query_selector('#introChar').screenshot(path='/tmp/intro_pick.png'); ctx.close()
    b.close()
print('\n'.join(res))
