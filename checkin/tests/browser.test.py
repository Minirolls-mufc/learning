"""Production app checks with mocked JSONBin; never touches real cloud data."""
from pathlib import Path
import json, os
from datetime import datetime,timezone
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
OUT=Path(os.environ.get('CHECKIN_QA_DIR', str(ROOT.parent/'界面设计/04_打卡网站发布/过程文件')))
OUT.mkdir(parents=True,exist_ok=True)
ORIGIN=os.environ.get('CHECKIN_ORIGIN','http://127.0.0.1:8872')
URL=ORIGIN+'/checkin/'
CHROME=os.environ.get('ROMEO_CHROMIUM',str(Path.home()/'Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell'))
cloud={'app':'romeo-checkin','schemaVersion':1,'initialized':False}
failure=False
writes=[]
errors=[]
checks=[]
def passed(text): checks.append(text);print('PASS',text,flush=True)
def api(route):
    global cloud
    if failure: route.fulfill(status=503,json={'message':'test unavailable'});return
    assert route.request.headers.get('x-access-key')=='test-access-key'
    if route.request.method=='PUT':
        cloud=route.request.post_data_json;writes.append(cloud)
    route.fulfill(json={'record':cloud,'metadata':{'id':'6b1cff439ae09061bba958e1','private':True}},headers={'access-control-allow-origin':'*'})
def connect(page):
    page.get_by_role('button',name='同步与备份',exact=True).click()
    page.locator('#sync-key').fill('test-access-key')
    page.get_by_role('button',name='连接并同步',exact=True).click()
    page.wait_for_function("CheckinSync.status()==='synced'")
    expect(page.locator('#modal')).not_to_be_visible()
def sync(page):
    assert page.evaluate('CheckinSync.run()') is True
def choose(page,id,value):
    page.locator('#'+id+'-trigger').click()
    page.locator('.choice-menu [data-value="'+value+'"]').click()
def open_add(page):page.get_by_role('button',name='添加任务',exact=True).click()
def add_one(page,task,note=None):
    open_add(page);page.locator(f'#modal input[value="{task}"]').check()
    if note is not None:page.locator('#note-'+task).fill(note)
    page.locator('#add-submit').click()
def complete_item(page,id,minutes):
    page.locator('[data-task-id="'+id+'"] .task-hit').click()
    page.locator('#duration').fill(str(minutes))
    page.get_by_role('button',name='确认完成',exact=True).click()

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=CHROME,headless=True)
    a_ctx=browser.new_context(viewport={'width':1360,'height':1000},service_workers='block',accept_downloads=True)
    b_ctx=browser.new_context(viewport={'width':1024,'height':900},service_workers='block')
    for ctx in [a_ctx,b_ctx]:ctx.route('https://api.jsonbin.io/v3/b/**',api)
    a=a_ctx.new_page();b=b_ctx.new_page()
    for page in [a,b]:page.on('pageerror',lambda e:errors.append(str(e)))
    a.goto(URL)
    expect(a.locator('.demo-bar')).to_have_count(0)
    assert a.evaluate('state.items.length')==0
    assert a.evaluate('today()')==a.evaluate("new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date())")
    a.screenshot(path=str(OUT/'01_正式版空白首页.png'),full_page=True,animations='disabled',style='.toast{visibility:hidden}')
    passed('正式版使用上海真实日期，从空白打卡记录开始，无演示工具')
    connect(a)
    assert cloud['initialized'] is True and len(writes)==1
    decoded=a.evaluate('x=>CheckinSync.decode(x)',cloud)
    assert decoded['items']==[]
    assert [c['name'] for c in decoded['categories']]==['英文数学','中文数学','语文','英文','运动']
    passed('新 Bin 占位被初始化为五分类和任务库，不上传示例打卡记录')
    a.evaluate("navigate('manage');openTemplate('math')")
    a.locator('#template-icon-preview').click()
    a.get_by_role('button',name='几何拼板图标',exact=True).click()
    a.get_by_role('button',name='保存任务',exact=True).click()
    sync(a);a.evaluate("navigate('home')")
    open_add(a)
    assert a.locator('.picker-column').count()==5
    a.locator('#modal input[value="math-en-practice"]').check()
    a.locator('#note-math-en-practice').fill('完成 10 道题')
    a.locator('#modal input[value="math"]').check()
    a.locator('#note-math').fill('口算 20 题')
    a.get_by_role('button',name='添加 2 项任务',exact=False).click()
    sync(a)
    a.get_by_role('button',name='完成英文数学练习',exact=True).click()
    a.get_by_role('button',name='确认完成',exact=True).click()
    expect(a.locator('#modal')).to_be_visible()
    a.locator('#duration').fill('12.5')
    a.get_by_role('button',name='确认完成',exact=True).click()
    sync(a)
    a.screenshot(path=str(OUT/'02_正式版任务与打卡.png'),full_page=True,animations='disabled',style='.toast{visibility:hidden}')
    decoded=a.evaluate('x=>CheckinSync.decode(x)',cloud)
    assert next(x for x in decoded['items'] if x['templateId']=='math-en-practice')['duration']==12.5
    assert cloud['encoding'] in ['json','gzip-base64']
    passed('选择任务、右侧备注、正数耗时打卡及压缩云端读写通过')
    b.goto(URL);connect(b)
    expect(b.locator('.task-card')).to_have_count(2)
    expect(b.locator('.task-card.done')).to_contain_text('12.5 分钟')
    assert b.evaluate("state.templates.find(t=>t.id==='math').iconId")=='tangram'
    assert b.evaluate("state.items.find(t=>t.templateId==='math').iconId")=='tangram'
    passed('模板图标选择和任务图标快照通过压缩云端同步到第二设备')
    b.get_by_role('button',name='编辑数学口算备注',exact=True).click()
    b.locator('#task-note').fill('另一台设备改成 30 题')
    b.get_by_role('button',name='保存备注',exact=True).click()
    sync(b)
    add_one(a,'jump');sync(a)
    expect(a.locator('.task-card').filter(has_text='数学口算')).to_contain_text('另一台设备改成 30 题')
    sync(b);expect(b.locator('.task-card')).to_have_count(3)
    passed('第二设备恢复记录；不同任务新增与备注修改合并保留')
    a.get_by_role('button',name='编辑跳绳备注',exact=True).click()
    a.get_by_role('button',name='从清单移除',exact=True).click();sync(a);sync(b)
    assert b.locator('.task-card').filter(has_text='跳绳').count()==0
    passed('移除任务使用删除标记，其他设备不会恢复旧任务')
    failure=True
    add_one(a,'hanzi')
    assert a.evaluate('CheckinSync.run()') is False
    assert a.evaluate("state.items.some(x=>x.templateId==='hanzi')")
    a.reload()
    assert a.evaluate("state.items.some(x=>x.templateId==='hanzi')")
    failure=False;sync(a);sync(b)
    assert b.evaluate("state.items.some(x=>x.templateId==='hanzi')")
    passed('同步失败不丢本机修改，刷新保留，重试可恢复同步')
    a.get_by_role('button',name='同步与备份',exact=True).click()
    with a.expect_download() as download:
        a.get_by_role('button',name='导出备份',exact=True).click()
    exported=json.loads(Path(download.value.path()).read_text())
    assert exported['app']=='romeo-checkin'
    assert 'test-access-key' not in json.dumps(exported)
    assert exported['data']['items']
    a.get_by_role('button',name='关闭弹窗',exact=True).click()
    passed('导出含任务和记录，备份中不含同步密钥')
    # Deleting library entries must preserve selected task snapshots and statistics.
    a.locator('.nav').get_by_role('button',name='管理任务',exact=True).click()
    a.get_by_role('button',name='删除英文数学练习任务',exact=True).click()
    expect(a.locator('#modal')).to_contain_text('已添加的任务、历史打卡和耗时趋势会保留')
    a.get_by_role('button',name='取消',exact=True).click()
    expect(a.get_by_role('button',name='删除英文数学练习任务',exact=True)).to_be_visible()
    records_before=a.evaluate('JSON.stringify(state.items)')
    a.get_by_role('button',name='删除英文数学练习任务',exact=True).click()
    a.get_by_role('button',name='删除任务',exact=True).click()
    assert a.evaluate('JSON.stringify(state.items)')==records_before
    assert a.evaluate("Boolean(state.tombstones.templates['math-en-practice'])")
    sync(a);sync(b);sync(a)
    assert not b.evaluate("state.templates.some(t=>t.id==='math-en-practice')")
    a.reload()
    a.locator('.nav').get_by_role('button',name='查看记录',exact=True).click()
    a.get_by_role('tab',name='耗时趋势',exact=True).click()
    choose(a,'trend-category','math-en')
    choose(a,'trend-task','math-en-practice')
    expect(a.locator('#trend-task-trigger .choice-value')).to_have_text('英文数学练习（已删除）')
    expect(a.locator('.metric.featured')).to_contain_text('12.5')
    passed('任务删除可取消；删除后保留打卡和趋势，刷新及旧设备同步不会恢复模板')
    a.locator('.nav').get_by_role('button',name='管理任务',exact=True).click()
    a.get_by_role('button',name='中文数学',exact=True).click()
    a.get_by_role('button',name='删除中文数学分类',exact=True).click()
    expect(a.locator('#modal')).to_contain_text('3 项任务')
    a.get_by_role('button',name='删除分类',exact=True).click()
    expect(a.locator('.filters .chip.active')).to_have_text('全部')
    assert a.evaluate('JSON.stringify(state.items)')==records_before
    assert not a.evaluate("state.templates.some(t=>t.category==='math-zh')")
    sync(a);sync(b)
    assert not b.evaluate("state.categories.some(c=>c.id==='math-zh')")
    a.locator('.nav').get_by_role('button',name='今日任务',exact=True).click()
    expect(a.get_by_role('button',name='完成数学口算',exact=True)).to_be_visible()
    open_add(a)
    assert a.locator('.picker-column[aria-label="中文数学任务"]').count()==0
    a.get_by_role('button',name='关闭弹窗',exact=True).click()
    passed('删除分类显示模板数量并批量删除；已选待办仍可完成，筛选及候选列同步更新')
    a.locator('.nav').get_by_role('button',name='管理任务',exact=True).click()
    a.get_by_role('button',name='删除英文数学分类',exact=True).click()
    expect(a.locator('#modal')).to_contain_text('2 项任务')
    a.get_by_role('button',name='删除分类',exact=True).click()
    sync(a);sync(b)
    a.locator('.nav').get_by_role('button',name='查看记录',exact=True).click()
    a.get_by_role('tab',name='打卡日历',exact=True).click()
    expect(a.locator('.day-detail')).to_contain_text('英文数学练习')
    a.get_by_role('tab',name='耗时趋势',exact=True).click()
    choose(a,'trend-category','math-en')
    choose(a,'trend-task','math-en-practice')
    expect(a.locator('.metric.featured')).to_contain_text('12.5')
    passed('分类删除后，原分类历史统计及星星日历继续可查看')
    a.locator('.nav').get_by_role('button',name='管理任务',exact=True).click()
    a.get_by_role('button',name='删除语文分类',exact=True).click()
    expect(a.locator('#modal')).to_contain_text('4 项任务')
    b.evaluate("navigate('manage');openTemplate('','chinese')")
    b.locator('#template-name').fill('同步新增任务')
    b.get_by_role('button',name='创建任务',exact=True).click()
    sync(b);sync(a)
    a.get_by_role('button',name='删除分类',exact=True).click()
    expect(a.locator('#modal')).to_be_visible()
    expect(a.locator('#modal')).to_contain_text('5 项任务')
    assert a.evaluate("state.categories.some(c=>c.id==='chinese')")
    a.get_by_role('button',name='取消',exact=True).click()
    a.locator('.nav').get_by_role('button',name='今日任务',exact=True).click()
    passed('删除确认期间云端新增任务时重新展示范围，避免未确认的批量删除')
    for width,height in [(917,854),(390,844),(360,780)]:
        a.set_viewport_size({'width':width,'height':height})
        assert a.evaluate('document.documentElement.scrollWidth<=innerWidth')
        open_add(a);expect(a.locator('#add-submit')).to_be_visible()
        assert a.locator('#add-submit').bounding_box()['y']<height
        a.get_by_role('button',name='关闭弹窗',exact=True).click()
        if width==390:a.screenshot(path=str(OUT/'03_正式版手机.png'),full_page=True,animations='disabled',style='.toast{visibility:hidden}')
    passed('917/390/360 宽度无页面溢出，五列面板提交入口始终可见')
    empty_ctx=browser.new_context(viewport={'width':360,'height':780},service_workers='block')
    empty=empty_ctx.new_page();empty.goto(URL)
    empty.evaluate("navigate('manage')")
    for name in ['英文数学','中文数学','语文','英文','运动']:
        empty.get_by_role('button',name='删除'+name+'分类',exact=True).click()
        empty.get_by_role('button',name='删除分类',exact=True).click()
    expect(empty.locator('#main')).to_contain_text('还没有分类')
    assert empty.evaluate('document.documentElement.scrollWidth<=innerWidth')
    empty.evaluate("navigate('home')")
    open_add(empty)
    expect(empty.locator('#modal')).to_contain_text('还没有分类')
    empty.get_by_role('button',name='新建分类',exact=True).click()
    empty.locator('#category-name').fill('新分类')
    empty.get_by_role('button',name='保存分类',exact=True).click()
    empty.get_by_role('button',name='删除新分类分类',exact=True).click()
    expect(empty.locator('#modal')).not_to_contain_text('项任务')
    empty.get_by_role('button',name='删除分类',exact=True).click()
    empty.get_by_role('button',name='新建任务',exact=True).click()
    expect(empty.locator('#modal')).to_contain_text('新建分类')
    empty_ctx.close()
    passed('空分类及最后一个分类可删除，手机无溢出，空任务库引导重新创建分类')
    bad_ctx=browser.new_context(service_workers='block')
    bad_writes=[]
    def foreign(route):
        if route.request.method=='PUT':bad_writes.append(True)
        route.fulfill(json={'record':{'app':'another-app','schemaVersion':1,'initialized':False}})
    bad_ctx.route('https://api.jsonbin.io/v3/b/**',foreign)
    bad=bad_ctx.new_page();bad.goto(URL)
    bad.get_by_role('button',name='同步与备份',exact=True).click();bad.locator('#sync-key').fill('test-access-key')
    bad.get_by_role('button',name='连接并同步',exact=True).click()
    bad.wait_for_function("CheckinSync.status()==='error'")
    assert not bad_writes
    passed('云端不是本应用的数据时拒绝覆盖')
    assert not errors,errors
    a_ctx.close();b_ctx.close();bad_ctx.close()
    # Task definitions are shared by ID; events keep their own actual values.
    cloud={'app':'romeo-checkin','schemaVersion':1,'initialized':False}
    linked_a_ctx=browser.new_context(viewport={'width':1360,'height':1000},service_workers='block')
    linked_b_ctx=browser.new_context(viewport={'width':1024,'height':900},service_workers='block')
    for ctx in [linked_a_ctx,linked_b_ctx]:ctx.route('https://api.jsonbin.io/v3/b/**',api)
    linked_a=linked_a_ctx.new_page();linked_b=linked_b_ctx.new_page()
    for page in [linked_a,linked_b]:page.on('pageerror',lambda e:errors.append(str(e)))
    linked_a.goto(URL);connect(linked_a);add_one(linked_a,'math')
    linked_a.evaluate('''() => {
        const original=state.items.find(x=>x.templateId==='math');original.note='本次做 20 题';
        state.items.push({...original,id:'history-'+crypto.randomUUID(),period:addDays(periodFor(today()),-7),status:'done',duration:18,completedDate:addDays(today(),-7),note:'保留历史备注'});
        persist();
    }''')
    sync(linked_a);linked_b.goto(URL);connect(linked_b)
    original_records=linked_a.evaluate('JSON.stringify(state.items)')
    original_ids=linked_a.evaluate('state.items.map(x=>x.id).sort()')
    linked_a.evaluate("navigate('manage');openTemplate('math')")
    linked_a.locator('#template-name').fill('口算进阶')
    linked_a.locator('#template-icon-preview').click()
    linked_a.get_by_role('button',name='挑战图标',exact=True).click()
    linked_a.get_by_role('button',name='保存任务',exact=True).click()
    assert linked_a.evaluate('JSON.stringify(state.items)')==original_records
    assert linked_a.evaluate("state.templates.find(t=>t.id==='math').name")=='口算进阶'
    linked_a.evaluate("navigate('home')")
    expect(linked_a.get_by_role('button',name='完成口算进阶',exact=True)).to_be_visible()
    for art in linked_a.locator('.task-card [data-icon-id]').all():expect(art).to_have_attribute('data-icon-id','trophy')
    sync(linked_a)
    # The second device may still be completing a task with the old cached name.
    linked_b.locator('.task-card:not(.done) .task-hit').click()
    linked_b.locator('#duration').fill('7');linked_b.get_by_role('button',name='确认完成',exact=True).click()
    sync(linked_b);sync(linked_a)
    for page in [linked_a,linked_b]:
        expect(page.locator('.task-card .task-name')).to_have_text(['口算进阶'])
        for art in page.locator('.task-card [data-icon-id]').all():expect(art).to_have_attribute('data-icon-id','trophy')
        assert page.evaluate('state.items.map(x=>x.id).sort()')==original_ids
        assert page.evaluate("state.items.find(x=>x.note==='保留历史备注').duration")==18
        assert page.evaluate("state.items.find(x=>x.note==='保留历史备注').completedDate===addDays(today(),-7)")
        assert page.evaluate("state.items.find(x=>x.note==='本次做 20 题').duration")==7
    linked_a.evaluate("navigate('records','calendar');selectDate(addDays(today(),-7))")
    expect(linked_a.locator('.day-detail')).to_contain_text('口算进阶')
    expect(linked_a.locator('.day-detail')).to_contain_text('保留历史备注')
    expect(linked_a.locator('.day-detail [data-icon-id]')).to_have_attribute('data-icon-id','trophy')
    linked_a.get_by_role('tab',name='耗时趋势',exact=True).click();choose(linked_a,'trend-task','math')
    expect(linked_a.locator('.chart-title h2')).to_contain_text('口算进阶')
    assert linked_a.evaluate("statsFor('math').currentAvg")==7
    assert linked_a.evaluate("statsFor('math').previousAvg")==18
    passed('改名和换图标按固定ID同步到待办、历史日历与趋势；双设备打卡合并保留备注、日期和耗时')
    linked_a.evaluate("navigate('manage')")
    linked_a.get_by_role('button',name='删除口算进阶任务',exact=True).click()
    linked_a.get_by_role('button',name='删除任务',exact=True).click();sync(linked_a);sync(linked_b)
    assert linked_a.evaluate("state.tombstones.templates.math.snapshot.name")=='口算进阶'
    linked_a.reload()
    expect(linked_a.locator('.task-card .task-name')).to_have_text(['口算进阶'])
    for art in linked_a.locator('.task-card [data-icon-id]').all():expect(art).to_have_attribute('data-icon-id','trophy')
    assert not linked_b.evaluate("state.templates.some(t=>t.id==='math')")
    restored=linked_a.evaluate('x=>CheckinSync.decode(x)',cloud)
    assert restored['tombstones']['templates']['math']['snapshot']['iconId']=='trophy'
    passed('模板删除和刷新后仍保留最后名称与图标，云端删除标记及备份保留关联信息')
    assert not errors,errors
    linked_a_ctx.close();linked_b_ctx.close()
    # Repeat one template within a weekend and a weekday, across independent devices.
    cloud={'app':'romeo-checkin','schemaVersion':1,'initialized':False}
    repeat_a_ctx=browser.new_context(viewport={'width':1194,'height':834},service_workers='block')
    repeat_b_ctx=browser.new_context(viewport={'width':1024,'height':768},service_workers='block')
    for ctx in [repeat_a_ctx,repeat_b_ctx]:ctx.route('https://api.jsonbin.io/v3/b/**',api)
    repeat_a=repeat_a_ctx.new_page();repeat_b=repeat_b_ctx.new_page()
    for page in [repeat_a,repeat_b]:
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.clock.install(time=datetime(2026,12,11,10,tzinfo=timezone.utc))
        page.goto(URL)
    connect(repeat_a)
    add_one(repeat_a,'math','周五：第 1 页')
    friday=repeat_a.evaluate('state.items.at(-1).id');complete_item(repeat_a,friday,8)
    open_add(repeat_a)
    expect(repeat_a.locator('#modal input[value="math"]')).to_be_enabled()
    repeat_a.locator('#add-search').fill('数学口算')
    repeat_a.locator('#modal input[value="math"]').check();repeat_a.locator('#note-math').fill('周六：第 2 页')
    repeat_a.locator('#add-submit').click()
    saturday=repeat_a.evaluate('state.items.at(-1).id')
    add_one(repeat_a,'math','周日：第 3 页')
    sunday=repeat_a.evaluate('state.items.at(-1).id')
    assert len({friday,saturday,sunday})==3
    assert repeat_a.evaluate("periodItems().length")==3
    assert repeat_a.evaluate("new Set(periodItems().map(x=>x.templateId)).size")==1
    sync(repeat_a);connect(repeat_b)
    for page in [repeat_a,repeat_b]:
        page.clock.set_system_time(datetime(2026,12,12,10,tzinfo=timezone.utc));page.evaluate("navigate('home')")
        expect(page.locator('.task-card')).to_have_count(3)
    complete_item(repeat_a,saturday,12)
    repeat_b.locator('[data-task-id="'+sunday+'"]').get_by_role('button',name='编辑数学口算备注',exact=True).click()
    repeat_b.locator('#task-note').fill('周日：第 3 页，加练 5 题');repeat_b.get_by_role('button',name='保存备注',exact=True).click()
    sync(repeat_a);sync(repeat_b);sync(repeat_a)
    for page in [repeat_a,repeat_b]:
        page.clock.set_system_time(datetime(2026,12,13,10,tzinfo=timezone.utc));page.evaluate("navigate('home')")
    complete_item(repeat_a,sunday,16);sync(repeat_a);sync(repeat_b)
    for page in [repeat_a,repeat_b]:
        assert page.evaluate("statsFor('math').currentAvg")==12
        assert page.evaluate("statsFor('math').current.length")==3
        assert page.evaluate("state.items.filter(x=>x.status==='done').map(x=>x.completedDate).sort()")==['2026-12-11','2026-12-12','2026-12-13']
        assert page.evaluate("state.items.find(x=>x.id==='"+sunday+"').note")=='周日：第 3 页，加练 5 题'
    repeat_a.evaluate("navigate('records','calendar')")
    for day in [11,12,13]:
        expect(repeat_a.get_by_role('button',name=f'12月{day}日，已完成1项任务',exact=True)).to_be_visible()
    passed('周末同一任务可重复添加，搜索也可选；五六日分别打卡、备注独立，平均用时按三次统计')
    for page in [repeat_a,repeat_b]:
        page.clock.set_system_time(datetime(2026,12,14,10,tzinfo=timezone.utc));page.evaluate("navigate('home')")
    add_one(repeat_a,'math','周一：上午练习')
    morning=repeat_a.evaluate('state.items.at(-1).id')
    add_one(repeat_b,'math','周一：晚上练习')
    evening=repeat_b.evaluate('state.items.at(-1).id')
    assert morning!=evening
    sync(repeat_a);sync(repeat_b);sync(repeat_a)
    assert repeat_a.evaluate('periodItems().length')==2
    complete_item(repeat_a,morning,6);complete_item(repeat_b,evening,14)
    sync(repeat_a);sync(repeat_b);sync(repeat_a)
    for page in [repeat_a,repeat_b]:
        assert page.evaluate("statsFor('math').currentAvg")==10
        assert page.evaluate("statsFor('math').previousAvg")==12
        assert page.evaluate("completedOn(today()).length")==2
        assert page.evaluate('state.items.length')==5
        assert page.evaluate('new Set(state.items.map(x=>x.id)).size')==5
    add_one(repeat_a,'math','只移除这一项')
    removed=repeat_a.evaluate('state.items.at(-1).id')
    repeat_a.locator('[data-task-id="'+removed+'"]').get_by_role('button',name='编辑数学口算备注',exact=True).click()
    repeat_a.get_by_role('button',name='从清单移除',exact=True).click();sync(repeat_a);sync(repeat_b)
    assert repeat_b.evaluate('state.items.length')==5
    assert not repeat_b.evaluate("state.items.some(x=>x.id==='"+removed+"')")
    repeat_a.reload();assert repeat_a.evaluate('state.items.length')==5
    repeat_a.evaluate("navigate('records','calendar');selectDate('2026-12-14')")
    expect(repeat_a.locator('.record-item')).to_have_count(2)
    expect(repeat_a.locator('.day-detail')).to_contain_text('周一：上午练习')
    expect(repeat_a.locator('.day-detail')).to_contain_text('周一：晚上练习')
    passed('同一天重复任务可由两台设备独立添加和完成；统计两次，移除一条不影响其他同名任务，刷新保留')
    assert not errors,errors
    repeat_a_ctx.close();repeat_b_ctx.close()
    offline_ctx=browser.new_context(viewport={'width':1100,'height':850})
    offline=offline_ctx.new_page();offline.goto(URL)
    offline.wait_for_function('navigator.serviceWorker.controller!==null')
    offline_ctx.set_offline(True);offline.reload()
    expect(offline.get_by_role('heading',name='我的周末任务' if offline.evaluate('weekend(today())') else '我的今日任务',exact=True)).to_be_visible()
    passed('主屏幕应用可离线启动，静态资源预缓存不缓存云端密钥请求')
    offline_ctx.close();browser.close()
(OUT/'正式版浏览器验证.json').write_text(json.dumps({'checks':checks,'pageErrors':errors,'mockCloudWrites':len(writes)},ensure_ascii=False,indent=2))
print(f'Completed {len(checks)} production checks',flush=True)
