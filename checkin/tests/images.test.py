"""Image delivery and cache upgrade checks with an isolated local HTTP server."""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread,Lock
from collections import Counter
from urllib.parse import urlsplit
import json,re,os
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
OUT=Path(os.environ.get('CHECKIN_IMAGE_QA_DIR',str(ROOT.parent/'界面设计/06_iPad图片加载优化/过程文件')))
OUT.mkdir(parents=True,exist_ok=True)
CHROME=os.environ.get('ROMEO_CHROMIUM',str(Path.home()/'Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell'))
worker=(ROOT/'sw.js').read_text()
images=json.loads(re.search(r'const IMAGES = (\[.*?\]);',worker).group(1))
control={'next':False,'failImages':False}
hits=Counter();lock=Lock();checks=[]
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(ROOT.parent),**kwargs)
    def log_message(self,*args):pass
    def do_GET(self):
        path=urlsplit(self.path).path
        if path.endswith(('.webp','.png')):
            with lock:hits[path]+=1
        if path=='/checkin/sw.js':
            text=worker.replace("const APP_CACHE = 'romeo-checkin-app-20261213-v10';","const APP_CACHE = 'romeo-checkin-app-20261213-v10-upgrade-test';") if control['next'] else worker
            data=text.encode();self.send_response(200);self.send_header('Content-Type','application/javascript');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data);return
        if control['failImages'] and path.endswith('.webp'):
            self.send_error(503);return
        super().do_GET()
def passed(message):checks.append(message);print('PASS',message,flush=True)
def warm(page):return page.evaluate('''() => new Promise((resolve,reject)=>{
    const channel=new MessageChannel(),timer=setTimeout(()=>reject(new Error('warm timeout')),20000);
    channel.port1.onmessage=e=>{clearTimeout(timer);resolve(e.data.ok)};
    navigator.serviceWorker.controller.postMessage({type:'WARM_IMAGES'},[channel.port2]);
})''')
def decode_visible(page):return page.evaluate('''async()=>{
    const urls=new Set();for(const el of document.querySelectorAll('.asset-icon,.task-art,.category-image,img')){
        const r=el.getBoundingClientRect();if(!r.width||!r.height)continue;
        for(const match of getComputedStyle(el).backgroundImage.matchAll(/url\\(["']?([^"')]+)["']?\\)/g))urls.add(new URL(match[1],location.href).href);
        if(el.tagName==='IMG')urls.add(el.currentSrc||el.src);
    }
    await Promise.all([...urls].map(async url=>{const img=new Image();img.src=url;await img.decode()}));return [...urls];
}''')
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
thread=Thread(target=server.serve_forever,daemon=True);thread.start()
url=f'http://127.0.0.1:{server.server_port}/checkin/'
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=CHROME,headless=True)
        ctx=browser.new_context(viewport={'width':1194,'height':834},device_scale_factor=2,has_touch=True)
        ctx.route('https://api.jsonbin.io/**',lambda r:r.abort())
        page=ctx.new_page();page.goto(url);page.wait_for_function('navigator.serviceWorker.controller!==null')
        assert warm(page)
        cached=page.evaluate("async()=>{const c=await caches.open('romeo-checkin-images-v1');return (await c.keys()).map(r=>new URL(r.url).pathname)}")
        assert all('/checkin/'+path in cached for path in images)
        old_pngs=['soft-3d-icons.png','soft-3d-companion.png','category-icons-3d.png','task-icons-3d-v2.png']
        assert not any(hits['/checkin/assets/'+name] for name in old_pngs)
        assert len([x for x in cached if x.endswith('.webp')])==len([x for x in images if x.endswith('.webp')])
        passed('冷启动仅使用优化WebP（含平板和数学书），原始大PNG不请求；图片独立缓存完成')
        before=hits.copy();page.reload();assert warm(page);decode_visible(page)
        assert hits==before,(hits,before)
        passed('二次打开图片全部命中缓存，没有新增图片下载')
        page.evaluate("async()=>{const c=await caches.open('romeo-checkin-images-v1');await c.put(new URL('__cache_reuse__',location.href),new Response('keep'))}")
        control['next']=True
        page.evaluate("window.cacheUpgradeSeen=false;navigator.serviceWorker.addEventListener('controllerchange',()=>window.cacheUpgradeSeen=true)")
        page.evaluate('async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update()}')
        page.wait_for_function('window.cacheUpgradeSeen===true')
        assert warm(page)
        keys=page.evaluate('caches.keys()')
        assert 'romeo-checkin-app-20261213-v10-upgrade-test' in keys
        assert 'romeo-checkin-images-v1' in keys
        assert page.evaluate("async()=>{const c=await caches.open('romeo-checkin-images-v1');return (await c.match(new URL('__cache_reuse__',location.href)))?.text()}")=='keep'
        assert hits==before,(hits,before)
        page.evaluate("window.stayOnPage='kept';document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_timeout(150)
        assert page.evaluate("window.stayOnPage==='kept'")
        passed('代码更新后返回页面不强制刷新，图片缓存仍复用且不重新下载')
        ctx.set_offline(True);page.reload();expect(page.get_by_role('button',name='添加任务',exact=True)).to_be_visible()
        page.evaluate("navigate('manage');openTemplate('read')")
        page.locator('#template-icon-preview').click();expect(page.locator('.icon-option')).to_have_count(24)
        decoded=decode_visible(page);assert any('.webp' in x for x in decoded)
        expect(page.get_by_role('button',name='平板图标',exact=True)).to_be_visible()
        expect(page.get_by_role('button',name='数学书图标',exact=True)).to_be_visible()
        assert any('tablet-3d.' in x for x in decoded) and any('math-textbook-3d.' in x for x in decoded)
        for icon,label in [('notebook','平板'),('clock','数学书')]:
            page.locator('.icon-option[data-icon="'+icon+'"]').click()
            expect(page.locator('#template-icon-preview')).to_contain_text(label)
            assert page.locator('#template-icon-preview .task-art').get_attribute('data-icon-id')==icon

        page.screenshot(path=str(OUT/'离线图标库.png'),animations='disabled')
        passed('版本更新后离线重开、分类图片及24款图标均可正常解码显示')
        ctx.set_offline(False);ctx.close()
        control['failImages']=True
        failure_ctx=browser.new_context(viewport={'width':1024,'height':768})
        failure=failure_ctx.new_page();failure.goto(url);failure.wait_for_function('navigator.serviceWorker.controller!==null')
        expect(failure.get_by_role('button',name='添加任务',exact=True)).to_be_visible()
        assert warm(failure) is False
        keys=failure.evaluate('caches.keys()');assert 'romeo-checkin-app-20261213-v10-upgrade-test' in keys
        control['failImages']=False;assert warm(failure)
        failure.reload();decode_visible(failure)
        passed('图片请求失败不阻止应用缓存安装；网络恢复后可补全图片缓存')
        failure_ctx.close();browser.close()
finally:server.shutdown();server.server_close()
(OUT/'图片缓存验证.json').write_text(json.dumps({'checks':checks,'imageRequests':dict(hits)},ensure_ascii=False,indent=2))
print('Completed',len(checks),'image delivery checks',flush=True)
