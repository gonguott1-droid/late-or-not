exec(open('/tmp/board.py').read().split('res = []')[0])
from PIL import Image
res=[]
def ok(n,c,x=''): res.append(('PASS ' if c else 'FAIL ')+n+(' · '+str(x) if x else ''))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    shots={}
    for name in ('Index.before_iface.html','Index.html'):
        ctx = b.new_context(viewport={'width':390,'height':900}, device_scale_factor=2); ctx.add_init_script(spy+stub+plan); pg=ctx.new_page()
        pg.clock.install(); pg.goto('file:///home/claude/commute/'+name); pg.clock.run_for(3000)
        pg.add_style_tag(content='*,*::before,*::after{animation:none!important;transition:none!important}')
        pg.query_selector('.hero').screenshot(path='/tmp/cmp_hero_'+('b' if 'before' in name else 'a')+'.png')
        if name=='Index.html':
            ok('줌 허용', 'maximum-scale' not in pg.evaluate("document.querySelector('meta[name=viewport]').content"))
            ok('시트 스크롤 가둠', pg.evaluate("getComputedStyle(document.querySelector('#apSheet .sh')).overscrollBehaviorY")=='contain')
            ok('머리글 밑 여백', pg.evaluate("getComputedStyle(document.documentElement).scrollPaddingTop")=='120px')
            pg.click('#set summary'); pg.click('label.sw:has(#optMotion)'); pg.clock.run_for(200)
            an = pg.evaluate("getComputedStyle(document.querySelector('.live'),'::after').animationName")
            ok('움직이는 효과 끄면 멈춤', pg.evaluate("document.body.classList.contains('still')") and an=='none', an)
            pg.reload(); pg.clock.run_for(2000)
            ok('끈 상태 유지', pg.evaluate("document.body.classList.contains('still')"))
        ctx.close()
    a=Image.open('/tmp/cmp_hero_b.png'); c=Image.open('/tmp/cmp_hero_a.png')
    W=a.width+c.width+60; H=max(a.height,c.height)+40
    im=Image.new('RGB',(W,H),(233,237,241)); im.paste(a,(20,20)); im.paste(c,(a.width+40,20)); im.save('/tmp/iface_before_after.png')
    b.close()
print('\n'.join(res))
