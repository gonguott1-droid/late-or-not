from playwright.sync_api import sync_playwright
res=[]
def ok(n,c,x=''): res.append(('PASS ' if c else 'FAIL ')+n+(' · '+str(x) if x else ''))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':390,'height':844}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.route('https://script.google.com/**', lambda r: r.fulfill(status=200, content_type='text/html', body='<p>앱</p>'))
    pg.goto('file:///home/claude/repo/late-or-not/index.html'); pg.wait_for_timeout(300)
    ok('처음엔 주소 넣기 화면', pg.is_visible('#setup')); pg.screenshot(path='/tmp/wrap_setup.png')
    pg.fill('#url','https://example.com'); pg.click('#setup button'); ok('잘못된 주소 안내', '모양이 아니에요' in pg.inner_text('#err'))
    pg.fill('#url','https://script.google.com/macros/s/AKfy-test_123/exec'); pg.click('#setup button'); pg.wait_for_timeout(800)
    ok('저장 후 앱을 띄움', pg.evaluate("document.getElementById('app').src").endswith('/exec') and pg.is_visible('#app'))
    ok('권한 넘김', 'geolocation' in pg.get_attribute('#app','allow'))
    pg.reload(); pg.wait_for_timeout(800); ok('다시 열면 바로 앱', pg.is_hidden('#setup') and pg.evaluate("document.getElementById('app').classList.contains('ready')"))
    pg.goto('file:///home/claude/repo/late-or-not/index.html?reset'); pg.wait_for_timeout(300); ok('?reset 이면 다시 주소 넣기', pg.is_visible('#setup'))
    ok('JS 오류 없음', not errs, errs)
    b.close()
print('\n'.join(res))
