import sys, json
exec(open('/tmp/board.py').read().split('res = []')[0])
AUD = r"""(() => {
 const lum=c=>{const m=c.match(/[\d.]+/g).map(Number);const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return [.2126*f(m[0])+.7152*f(m[1])+.0722*f(m[2]), m[3]==null?1:m[3]]};
 const bgOf=el=>{for(let e=el;e;e=e.parentElement){const b=getComputedStyle(e).backgroundColor;const a=b.match(/[\d.]+/g);if(a&&(a[3]==null||+a[3]>0.9))return b;}return 'rgb(255,255,255)'};
 const out={small:[],noname:[],contrast:[],overflowX:document.documentElement.scrollWidth>innerWidth};
 document.querySelectorAll('button,a[href],input,select,summary,[role=button]').forEach(e=>{const r=e.getBoundingClientRect();if(!r.width||getComputedStyle(e).visibility==='hidden')return;
  const nm=(e.getAttribute('aria-label')||e.textContent||e.title||(e.labels&&e.labels[0]&&e.labels[0].textContent)||'').trim();
  if(!nm)out.noname.push(e.outerHTML.slice(0,90));
  if(r.width<24||r.height<24)out.small.push([(e.id||e.className||e.tagName)+'',Math.round(r.width),Math.round(r.height)]);});
 document.querySelectorAll('body *').forEach(e=>{if(!e.childNodes.length)return;const t=[...e.childNodes].filter(n=>n.nodeType==3&&n.textContent.trim()).length;if(!t)return;const cs=getComputedStyle(e);if(cs.visibility==='hidden'||!e.getClientRects().length)return;
  if(e.closest('.scene,.sr-only,[hidden],details:not([open]) > :not(summary)'))return;
  const [l1]=lum(cs.color),[l2]=lum(bgOf(e));const r=(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);const fs=parseFloat(cs.fontSize),bold=+cs.fontWeight>=700;const need=(fs>=24||(fs>=18.67&&bold))?3:4.5;
  if(r<need)out.contrast.push([e.tagName+'.'+e.className, e.textContent.trim().slice(0,20), cs.color, bgOf(e), r.toFixed(2)]);});
 return out;})()"""
tag = sys.argv[1]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for dark in (False, True):
      for W in (390, 320):
        ctx = b.new_context(viewport={'width': W, 'height': 900}, color_scheme='dark' if dark else 'light', has_touch=True, is_mobile=True); ctx.add_init_script(spy + stub + plan); pg = ctx.new_page()
        pg.clock.install(); pg.goto('file:///home/claude/commute/Index.html'); pg.clock.run_for(1500)
        a = pg.evaluate(AUD); print(('dark' if dark else 'light'), W, json.dumps(a, ensure_ascii=False))
        if W == 390: pg.screenshot(path=f'/tmp/{tag}_{"d" if dark else "l"}.png', full_page=True)
        ctx.close()
    ctx = b.new_context(viewport={'width': 390, 'height': 900}); ctx.add_init_script(spy + stub + plan); pg = ctx.new_page()
    pg.clock.install(); pg.goto('file:///home/claude/commute/Index.html'); pg.clock.run_for(1500)
    print('viewport', pg.evaluate("document.querySelector('meta[name=viewport]').content"))
    b.close()
