"""Incremental DOM, scroll retention and backdated completion; mock cloud only."""
from pathlib import Path
from datetime import datetime,timezone
import json,os
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
OUT=Path(os.environ.get('CHECKIN_HISTORY_QA_DIR',str(ROOT.parent/'界面设计/07_局部更新与补打卡/过程文件')));OUT.mkdir(parents=True,exist_ok=True)
URL=os.environ.get('CHECKIN_ORIGIN','http://127.0.0.1:8872')+'/checkin/'
CHROME=os.environ.get('ROMEO_CHROMIUM',str(Path.home()/'Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell'))
cloud={'app':'romeo-checkin','schemaVersion':1,'initialized':False};checks=[];errors=[]
def passed(message):checks.append(message);print('PASS',message,flush=True)
def api(route):
    global cloud
    if route.request.method=='PUT':cloud=route.request.post_data_json
    route.fulfill(json={'record':cloud,'metadata':{'private':True}},headers={'access-control-allow-origin':'*'})
def connect(page):
    page.get_by_role('button',name='同步与备份',exact=True).click();page.locator('#sync-key').fill('test-access-key')
    page.get_by_role('button',name='连接并同步',exact=True).click();page.wait_for_function("CheckinSync.status()==='synced'")
def sync(page):assert page.evaluate('CheckinSync.run()') is True
def screenshot(page,name):page.screenshot(path=str(OUT/name),animations='disabled',style='.toast{visibility:hidden}')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=CHROME,headless=True)
    ctx=browser.new_context(viewport={'width':1194,'height':834},service_workers='block')
    ctx.route('https://api.jsonbin.io/**',api)
    page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
    page.clock.install(time=datetime(2026,12,13,10,tzinfo=timezone.utc));page.goto(URL)
    page.evaluate('''()=>{for(let i=0;i<30;i++)state.templates.push({id:'extra-'+i,name:'补充练习 '+i,category:'math-en',active:true});state.items=state.templates.map((t,i)=>({id:'scroll-'+i,templateId:t.id,period:periodFor(today()),title:t.name,category:t.category,categoryName:category(t.category).name,note:'滚动位置测试 '+i,status:'todo',duration:null,completedDate:null}));persist();render()}''')
    connect(page)
    page.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
    for width,height in [(1194,834),(390,844)]:
        page.set_viewport_size({'width':width,'height':height});page.evaluate("navigate('home');document.querySelector('.home-main').scrollTop=500")
        visible=page.evaluate('''()=>{const c=document.querySelector('.home-main'),box=c.getBoundingClientRect();const rows=[...c.querySelectorAll('.task-card:not(.done)')].filter(e=>{const r=e.getBoundingClientRect();return r.top>=box.top&&r.bottom<=box.bottom});window.savedContainer=c;window.savedRow=rows[0];return rows.map(e=>e.dataset.taskId)}''')
        assert len(visible)>=3
        target=visible[2]
        page.locator('[data-task-id="'+target+'"] .task-note .text-btn').click();page.locator('#task-note').fill('只修改这一条备注')
        page.get_by_role('button',name='保存备注',exact=True).click()
        assert page.evaluate("savedContainer===document.querySelector('.home-main')&&savedRow.isConnected")
        assert abs(page.locator('.home-main').evaluate('(e)=>e.scrollTop')-500)<1
        page.locator('[data-task-id="'+target+'"] .task-hit').click();page.locator('#duration').fill('9')
        page.get_by_role('button',name='确认完成',exact=True).click()
        assert page.evaluate("savedContainer===document.querySelector('.home-main')&&savedRow.isConnected")
        assert abs(page.locator('.home-main').evaluate('(e)=>e.scrollTop')-500)<1
        page.evaluate("window.domChanges=0;window.observer=new MutationObserver(m=>domChanges+=m.filter(x=>x.type!=='attributes').length);observer.observe(document.getElementById('main'),{subtree:true,childList:true,characterData:true})")
        sync(page);page.evaluate('observer.disconnect()');assert page.evaluate('domChanges')==0
        assert abs(page.locator('.home-main').evaluate('(e)=>e.scrollTop')-500)<1
        page.evaluate("navigate('manage');document.querySelector('.manage-scroll').scrollTop=600;window.savedManage=document.querySelector('.manage-scroll')")
        target=page.evaluate('''()=>{const c=document.querySelector('.manage-scroll'),r=c.getBoundingClientRect();return [...c.querySelectorAll('.template-row')].filter(e=>{const b=e.getBoundingClientRect();return b.top>=r.top&&b.bottom<=r.bottom})[2].dataset.templateId}''')
        page.locator('[data-template-id="'+target+'"] .template-actions button').nth(0).click();page.locator('#template-name').fill('在原位置修改 '+str(width))
        page.get_by_role('button',name='保存任务',exact=True).click()
        assert page.evaluate("savedManage===document.querySelector('.manage-scroll')")
        assert abs(page.locator('.manage-scroll').evaluate('(e)=>e.scrollTop')-600)<1
        page.locator('[data-template-id="'+target+'"] .template-actions button').nth(1).click()
        assert abs(page.locator('.manage-scroll').evaluate('(e)=>e.scrollTop')-600)<1
        page.locator('[data-template-id="'+target+'"] .template-actions button').nth(2).click();page.get_by_role('button',name='删除任务',exact=True).click()
        assert abs(page.locator('.manage-scroll').evaluate('(e)=>e.scrollTop')-600)<1
        sync(page);assert abs(page.locator('.manage-scroll').evaluate('(e)=>e.scrollTop')-600)<1
        page.evaluate("navigate('home')");assert page.locator('.home-main').evaluate('(e)=>e.scrollTop')>400
        page.evaluate("navigate('manage')");assert page.locator('.manage-scroll').evaluate('(e)=>e.scrollTop')>500
        screenshot(page,'保持滚动_'+str(width)+'.png')
    passed('iPad与手机上编辑、打卡、停用、删除、同步及切换页面保留位置；容器和未改动行保持同一DOM节点，无变化同步零重绘')
    page.set_viewport_size({'width':1194,'height':834});page.evaluate("navigate('home');document.querySelector('.home-main').scrollTop=500;window.savedContainer=document.querySelector('.home-main');window.savedRow=[...savedContainer.querySelectorAll('.task-card')].find(e=>e.getBoundingClientRect().top>=savedContainer.getBoundingClientRect().top)")
    incoming=page.evaluate("[...document.querySelectorAll('.home-main .task-card:not(.done)')].filter(e=>e.getBoundingClientRect().top>=document.querySelector('.home-main').getBoundingClientRect().top)[1].dataset.taskId")
    other_ctx=browser.new_context(service_workers='block');other_ctx.route('https://api.jsonbin.io/**',api)
    other=other_ctx.new_page();other.clock.install(time=datetime(2026,12,13,10,tzinfo=timezone.utc));other.goto(URL);connect(other)
    other.evaluate("openNote('"+incoming+"')");other.locator('#task-note').fill('另一设备在后台更新此备注');other.get_by_role('button',name='保存备注',exact=True).click();sync(other);sync(page)
    assert page.evaluate("savedContainer===document.querySelector('.home-main')&&savedRow.isConnected")
    assert abs(page.locator('.home-main').evaluate('(e)=>e.scrollTop')-500)<1
    expect(page.locator('[data-task-id="'+incoming+'"] .task-note-text')).to_have_text('另一设备在后台更新此备注')
    other_ctx.close()
    ctx.close();cloud={'app':'romeo-checkin','schemaVersion':1,'initialized':False}
    a_ctx=browser.new_context(viewport={'width':1194,'height':834},service_workers='block')
    b_ctx=browser.new_context(viewport={'width':1024,'height':768},service_workers='block')
    for context in [a_ctx,b_ctx]:context.route('https://api.jsonbin.io/**',api)
    a=a_ctx.new_page();b=b_ctx.new_page()
    for page in [a,b]:
        page.on('pageerror',lambda e:errors.append(str(e)));page.clock.install(time=datetime(2026,12,13,10,tzinfo=timezone.utc));page.goto(URL)
    connect(a);a.evaluate("navigate('records','calendar');selectDate('2026-12-12')")
    a.get_by_role('button',name='补打卡',exact=True).click();a.locator('#modal input[value="math"]').check();a.locator('#note-math').fill('昨天忘记打卡的备注');a.locator('#add-submit').click()
    expect(a.locator('#completion-date')).to_have_value('2026-12-12');a.locator('#duration').fill('12')
    a.get_by_role('button',name='选择完成日期',exact=True).click();expect(a.locator('.date-menu')).to_be_visible()
    a.get_by_role('button',name='2026年12月12日',exact=True).click();a.get_by_role('button',name='确认完成',exact=True).click()
    id=a.evaluate('state.items[0].id');sync(a);connect(b)
    assert a.evaluate("completedOn('2026-12-12').length")==1
    assert a.evaluate("statsFor('math').currentAvg")==12
    a.locator('[data-record-id="'+id+'"]').get_by_role('button',name='修改数学口算完成记录',exact=True).click()
    for invalid in ['2026-02-30','2026-12-14']:
        a.locator('#completion-date').fill(invalid);a.get_by_role('button',name='保存修改',exact=True).click()
        expect(a.locator('#modal')).to_be_visible();assert a.evaluate('state.items[0].completedDate')=='2026-12-12'
    a.get_by_role('button',name='选择完成日期',exact=True).click()
    expect(a.get_by_role('button',name='2026年12月14日',exact=True)).to_be_disabled()
    a.get_by_role('button',name='2026年12月6日',exact=True).click();a.get_by_role('button',name='保存修改',exact=True).click()
    sync(a);sync(b)
    for page in [a,b]:
        assert page.evaluate('state.items[0].id')==id
        assert page.evaluate('state.items[0].completedDate')=='2026-12-06'
        assert page.evaluate('state.items[0].duration')==12
        assert page.evaluate('state.items[0].note')=='昨天忘记打卡的备注'
        assert page.evaluate("completedOn('2026-12-12').length")==0
        assert page.evaluate("statsFor('math').currentAvg") is None
        assert page.evaluate("statsFor('math').previousAvg")==12
    expect(a.get_by_role('button',name='12月6日，已完成1项任务',exact=True)).to_be_visible()
    expect(a.get_by_role('button',name='12月12日，没有完成记录',exact=True)).to_be_visible()
    passed('日历补打卡与页面日期选择可用；无效/未来日期拒绝保存，更正日期后星星和周均耗时移至正确日期，双设备保留ID、备注与耗时')
    a.get_by_role('button',name='补打卡',exact=True).click();a.locator('#modal input[value="math"]').check();a.locator('#note-math').fill('第二次补记');a.locator('#add-submit').click()
    a.locator('#duration').fill('18');a.get_by_role('button',name='确认完成',exact=True).click()
    assert a.evaluate("completedOn('2026-12-06').length")==2
    assert a.evaluate("statsFor('math').previousAvg")==15
    a.evaluate("selectDate('2026-12-10')")
    before=a.evaluate("localStorage.getItem(localKey)");count=a.evaluate('state.items.length')
    # Every dismissal path abandons the draft, even after minutes were typed.
    for dismiss in ['picker-close','cancel','escape','outside','reload']:
        a.get_by_role('button',name='补打卡',exact=True).click()
        a.locator('#modal input[value="math"]').check();a.locator('#note-math').fill('放弃的补记')
        if dismiss!='picker-close':
            a.locator('#add-submit').click();a.locator('#duration').fill('8')
            assert a.evaluate('state.items.length')==count
            assert a.evaluate("localStorage.getItem(localKey)")==before
            sync(a);sync(b);assert b.evaluate('state.items.length')==count
        if dismiss=='cancel':a.get_by_role('button',name='取消',exact=True).click()
        elif dismiss=='escape':a.keyboard.press('Escape')
        elif dismiss=='outside':a.mouse.click(2,2)
        elif dismiss=='reload':a.reload();a.evaluate("navigate('records','calendar');selectDate('2026-12-10')")
        else:a.get_by_role('button',name='关闭弹窗',exact=True).click()
        expect(a.locator('#modal')).not_to_be_visible()
        assert a.evaluate('state.items.length')==count
        assert a.evaluate("localStorage.getItem(localKey)")==before
        expect(a.locator('.day-detail .record-item')).to_have_count(0)
        expect(a.locator('.day-detail')).not_to_contain_text('待完成')
    # Existing pending tasks are never rendered as calendar records or overwritten by a draft.
    a.evaluate("state.items.push({id:'existing-todo',templateId:'math',period:'2026-12-10',title:'数学口算',category:'math-zh',categoryName:'中文数学',note:'原有待办',status:'todo',duration:null,completedDate:null});persist();render()")
    expect(a.locator('.day-detail .record-item')).to_have_count(0)
    count=a.evaluate('state.items.length')
    a.get_by_role('button',name='补打卡',exact=True).click()
    for task in ['math','read']:a.locator('#modal input[value="'+task+'"]').check();a.locator('#note-'+task).fill('补记 '+task)
    a.locator('#add-submit').click();expect(a.locator('.backfill-row')).to_have_count(2)
    a.locator('#backfill-duration-0').fill('7');a.get_by_role('button',name='确认补打卡',exact=True).click()
    expect(a.locator('#modal')).to_be_visible();assert a.evaluate('state.items.length')==count
    a.locator('#backfill-duration-1').fill('20');a.get_by_role('button',name='取消',exact=True).click()
    assert a.evaluate('state.items.length')==count
    a.set_viewport_size({'width':390,'height':844})
    a.get_by_role('button',name='补打卡',exact=True).click()
    for task in ['math','read']:a.locator('#modal input[value="'+task+'"]').check();a.locator('#note-'+task).fill('补记 '+task)
    a.locator('#add-submit').click()
    a.get_by_role('button',name='选择完成日期',exact=True).click();box=a.locator('.date-menu').bounding_box()
    assert box['x']>=0 and box['y']>=0 and box['y']+box['height']<=844
    a.keyboard.press('Escape');expect(a.locator('#modal')).to_be_visible()
    a.locator('#completion-date').fill('20261210');expect(a.locator('#completion-date')).to_have_value('2026-12-10')
    a.locator('#backfill-duration-0').fill('7');a.locator('#backfill-duration-1').fill('20')
    screenshot(a,'手机批量补打卡确认.png')
    assert a.evaluate('state.items.length')==count
    # Failed disk writes must keep both app/store state unchanged, with no upload.
    a.evaluate("()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===localKey)throw new Error('quota test');return originalSetItem.call(this,k,v)}}")
    a.once('dialog',lambda dialog:dialog.accept())
    a.get_by_role('button',name='确认补打卡',exact=True).click()
    expect(a.locator('#modal')).to_be_visible()
    assert a.evaluate('state.items.length')==count
    assert a.evaluate('localStore.get().items.length')==count
    a.evaluate('()=>{Storage.prototype.setItem=originalSetItem}')
    a.get_by_role('button',name='确认补打卡',exact=True).click()
    assert a.evaluate('state.items.length')==count+2
    assert a.evaluate("state.items.filter(x=>x.status==='todo').length")==1
    assert a.evaluate("state.items.find(x=>x.id==='existing-todo').note")=='原有待办'
    sync(a);sync(b)
    assert b.evaluate("completedOn('2026-12-10').map(x=>x.duration)")==[7,20]
    a.reload();a.evaluate("navigate('records','calendar');selectDate('2026-12-10')")
    expect(a.locator('.record-item')).to_have_count(2)
    expect(a.locator('.day-detail')).not_to_contain_text('待完成')
    passed('同日重复补记；单条和批量草稿关闭/取消/Esc/点外部/刷新后不保存、不上传；批量填写完整后一次确认保存；原待办不变且日历不展示待完成项')
    assert not errors,errors
    a_ctx.close();b_ctx.close();browser.close()
(OUT/'局部更新与日期验证.json').write_text(json.dumps({'checks':checks,'pageErrors':errors},ensure_ascii=False,indent=2))
print('Completed',len(checks),'scroll and history checks',flush=True)
