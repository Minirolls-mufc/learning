"""Viewport, custom choice, icon editing and compatibility checks; local data only."""
from pathlib import Path
import os,json
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
OUT=Path(os.environ.get('CHECKIN_UI_QA_DIR',str(ROOT.parent/'界面设计/05_屏幕布局与图标库/过程文件')))
OUT.mkdir(parents=True,exist_ok=True)
URL=os.environ.get('CHECKIN_ORIGIN','http://127.0.0.1:8872')+'/checkin/'
CHROME=os.environ.get('ROMEO_CHROMIUM',str(Path.home()/'Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell'))
checks=[];errors=[]
def passed(message):checks.append(message);print('PASS',message,flush=True)
def choose(page,id,value):
    page.locator('#'+id+'-trigger').click()
    page.locator('.choice-menu [data-value="'+value+'"]').click()
def fit(page):
    assert page.evaluate('document.documentElement.scrollHeight<=innerHeight+1 && document.documentElement.scrollWidth<=innerWidth+1 && scrollY===0')
def screenshot(page,name):page.screenshot(path=str(OUT/name),animations='disabled',style='.toast{visibility:hidden}')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=CHROME,headless=True)
    ctx=browser.new_context(viewport={'width':1360,'height':900},service_workers='block',has_touch=True)
    ctx.route('https://api.jsonbin.io/**',lambda r:r.abort())
    page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(URL)
    # Model old records with no icon IDs; new code must render them without a migration.
    page.evaluate("""() => {state.items=state.templates.map((t,i)=>({id:'qa-'+i,templateId:t.id,period:periodFor(today()),title:t.name,category:t.category,categoryName:category(t.category).name,icon:t.icon,note:i%2?'完成第 12 至 18 页，认真检查每道题':'这次练习 20 分钟',status:i<4?'done':'todo',duration:i<4?12+i*5:null,completedDate:i===0?addDays(today(),-1):i<4?today():null}));persist();render()}""")
    for width,height in [(1360,900),(1194,834),(1024,768),(834,1194),(917,854),(390,844),(360,780),(844,390)]:
        page.set_viewport_size({'width':width,'height':height});page.evaluate("navigate('home')");fit(page)
        assert page.locator('.home-group-heading').all_text_contents()==page.evaluate('state.categories.map(c=>c.name)')
        expect(page.locator('.soft-divider')).to_have_count(0)
        profile=page.locator('.profile-button' if width>680 else '.avatar-button')
        assert profile.is_visible();box=profile.bounding_box();assert box['y']>=0 and box['y']+box['height']<=height
        bounds=page.locator('.home-main').bounding_box();assert bounds['height']>65 and bounds['y']+bounds['height']<=height
        assert page.evaluate("document.querySelector('.home-main').scrollHeight>document.querySelector('.home-main').clientHeight")
        page.locator('.home-main').hover();page.mouse.wheel(0,500);page.wait_for_timeout(70);fit(page)
        assert page.evaluate("document.querySelector('.home-main').scrollTop>0")
        page.evaluate("document.querySelector('.home-main').scrollTop=0")
        row=page.locator('.task-card:not(.done)').first
        assert row.bounding_box()['height']<=72
        name=row.locator('.task-title').bounding_box();note=row.locator('.task-note').bounding_box()
        assert abs(name['y']+name['height']/2-note['y']-note['height']/2)<5
        geometry=page.evaluate('''() => [...document.querySelectorAll('.task-card')].map(row=>{
            const box=row.getBoundingClientRect(),name=row.querySelector('.task-title').getBoundingClientRect(),note=row.querySelector('.task-note').getBoundingClientRect();
            return {x:box.x,width:box.width,height:box.height,nameX:name.x,noteX:note.x,noteY:note.y-box.y,noteHeight:note.height};
        })''')
        for field in ['x','width','height','nameX','noteX','noteY','noteHeight']:
            values=[g[field] for g in geometry];assert max(values)-min(values)<1,(width,field,geometry)
        home_width=geometry[0]['width'];home_x=geometry[0]['x']
        page.evaluate("navigate('manage')");fit(page)
        assert abs(page.locator('.manager-heading').bounding_box()['width']-home_width)<1
        groups=page.locator('.template-group').all()
        for group in groups:
            box=group.bounding_box();assert abs(box['width']-home_width)<1 and abs(box['x']-home_x)<1,(width,home_width,box)
        actions=page.evaluate("[...document.querySelectorAll('.template-actions')].map(e=>({x:e.getBoundingClientRect().x,width:e.getBoundingClientRect().width}))")
        assert max(x['x'] for x in actions)-min(x['x'] for x in actions)<1
        assert max(x['width'] for x in actions)-min(x['width'] for x in actions)<1

        page.locator('.manage-scroll').hover();page.mouse.wheel(0,550);page.wait_for_timeout(70);fit(page)
        assert page.evaluate("document.querySelector('.manage-scroll').scrollTop>0")
        page.evaluate("navigate('records','calendar')");fit(page)
        cal=page.locator('.calendar').bounding_box();assert cal['width']>200
        if width>680:assert page.locator('.day-detail').bounding_box()['width']<=240
        rows=page.locator('.record-item').all()
        for record in rows:
            assert record.bounding_box()['height']<=82
            copy=record.locator('.record-copy').bounding_box();meta=record.locator('.record-meta').bounding_box()
            assert copy['x']+copy['width']<=meta['x']+1
            assert record.locator('.record-name').get_attribute('title')

        if width>680:assert cal['y']+cal['height']<=height
        else:
            page.locator('.calendar-body').hover();page.mouse.wheel(0,500);page.wait_for_timeout(70);fit(page)
        page.evaluate("navigate('records','trends')");fit(page)
        assert page.locator('select').count()==0
        choose(page,'trend-category','chinese')
        assert page.locator('#trend-category').input_value()=='chinese'
        expect(page.locator('#trend-category-trigger')).to_be_focused()
        page.locator('#trend-task-trigger').click()
        menu=page.locator('.choice-menu').bounding_box();assert menu['x']>=0 and menu['y']>=0 and menu['y']+menu['height']<=height+1
        page.keyboard.press('Escape');expect(page.locator('.choice-menu')).to_have_count(0)
        if width in [1360,1194,390]:
            page.evaluate("navigate('home')");screenshot(page,f'首页_{width}x{height}.png')
            page.evaluate("navigate('records','calendar')");screenshot(page,f'日历_{width}x{height}.png')
    passed('8 种尺寸下页面不滚动；待办/完成等宽等高且备注不移位，管理列表与首页等宽，操作列对齐')
    page.set_viewport_size({'width':1024,'height':768});page.evaluate("navigate('home')")
    pending=page.locator('.task-card:not(.done)').first
    pending.scroll_into_view_if_needed()
    page.evaluate("window.originalOrder=[...document.querySelectorAll('.task-card')].map(e=>e.dataset.taskId);window.originalRow=document.querySelector('.task-card:not(.done)');window.originalY=originalRow.getBoundingClientRect().y")
    task_id=pending.get_attribute('data-task-id');note_x=pending.locator('.task-note').bounding_box()['x'];row_width=pending.bounding_box()['width']
    pending.locator('.task-hit').click();page.locator('#duration').fill('7')
    page.get_by_role('button',name='确认完成',exact=True).click()
    completed=page.locator('[data-task-id="'+task_id+'"]')
    assert 'done' in completed.get_attribute('class')
    assert page.evaluate("JSON.stringify(originalOrder)===JSON.stringify([...document.querySelectorAll('.task-card')].map(e=>e.dataset.taskId)) && originalRow.isConnected && Math.abs(originalRow.getBoundingClientRect().y-originalY)<1")
    assert abs(completed.locator('.task-note').bounding_box()['x']-note_x)<1
    assert abs(completed.bounding_box()['width']-row_width)<1
    passed('任务按分类显示标题；完成后顺序、原DOM节点、纵向位置、备注列和行宽保持不变')
    page.evaluate("navigate('manage');openTemplate('read')")
    assert page.locator('select').count()==0
    trigger=page.locator('#template-category-trigger')
    trigger.focus();page.keyboard.press('ArrowDown');page.keyboard.press('Home');page.keyboard.press('Enter')
    assert page.locator('#template-category').input_value()=='math-en'
    trigger.click();page.keyboard.press('Escape');expect(page.locator('#modal')).to_be_visible();expect(page.locator('.choice-menu')).to_have_count(0)
    choose(page,'template-category','chinese')
    page.locator('#template-name').fill('课文朗读')
    expect(page.locator('#template-icon-preview [data-icon-id]')).to_have_attribute('data-icon-id','microphone')
    page.locator('#template-icon-preview').click();expect(page.locator('.icon-option')).to_have_count(24)
    page.get_by_role('button',name='毛笔图标',exact=True).click()
    page.locator('#template-name').fill('课外阅读')
    expect(page.locator('#template-icon-preview [data-icon-id]')).to_have_attribute('data-icon-id','brush')
    screenshot(page,'任务编辑与24款图标库.png')
    page.get_by_role('button',name='保存任务',exact=True).click()
    assert page.evaluate("state.templates.find(t=>t.id==='read').iconId")=='brush'
    page.reload();assert page.evaluate("state.templates.find(t=>t.id==='read').iconId")=='brush'
    # Historical records follow template metadata; their actual event fields stay unchanged.
    assert page.evaluate("CheckinStore.taskDefinition(state,state.items.find(x=>x.templateId==='read')).name")=='课外阅读'
    assert page.evaluate("CheckinIcons.resolve(CheckinStore.taskDefinition(state,state.items.find(x=>x.templateId==='read')))")=='brush'
    # Future additions keep their stable template relation as well.
    page.evaluate("state.items=state.items.filter(x=>x.templateId!=='read');persist();navigate('home');openAdd()")
    page.locator('#modal input[value="read"]').check();page.locator('#add-submit').click()
    assert page.evaluate("state.items.find(x=>x.templateId==='read').iconId")=='brush'
    expect(page.locator('.task-card').filter(has=page.get_by_role('button',name='完成课外阅读',exact=True)).locator('[data-icon-id]')).to_have_attribute('data-icon-id','brush')
    page.evaluate("navigate('manage');openTemplate('read')");page.locator('#template-icon-preview').click()
    page.get_by_role('button',name='使用推荐',exact=True).click();page.get_by_role('button',name='保存任务',exact=True).click()
    assert page.evaluate("state.templates.find(t=>t.id==='read').iconId") is None
    page.evaluate("navigate('home')")
    expect(page.locator('.task-card').filter(has=page.get_by_role('button',name='完成课外阅读',exact=True)).locator('[data-icon-id]')).to_have_attribute('data-icon-id','storybook')
    passed('自定义选择支持键盘和 Esc；24款图标可选、可回到推荐，刷新保留，新任务继承模板图标')
    # Check modal choices live in the modal top layer on touch-size screens.
    page.set_viewport_size({'width':390,'height':844});page.evaluate('openSyncSettings()')
    page.locator('#sync-kind-trigger').click();expect(page.locator('#modal .choice-menu')).to_be_visible()
    screenshot(page,'自定义选项面板.png')
    page.get_by_role('option',name='Master Key',exact=True).click()
    assert page.locator('#sync-kind').input_value()=='master'
    assert page.locator('select').count()==0
    screenshot(page,'同步设置页面选择.png')
    page.get_by_role('button',name='关闭弹窗',exact=True).click()
    page.evaluate("navigate('manage');openTemplate('read')");page.locator('#template-icon-preview').click()
    footer=page.locator('#modal .modal-foot').bounding_box();assert footer['y']+footer['height']<=844
    screenshot(page,'手机图标库.png');page.get_by_role('button',name='关闭弹窗',exact=True).click()
    passed('手机弹窗内选项使用页面面板，密钥类型可切换，图标库滚动时保存入口仍可见')
    page.evaluate("state.items=state.items.slice(0,4);persist();navigate('home')")
    for width,height in [(1194,834),(390,844)]:
        page.set_viewport_size({'width':width,'height':height});page.evaluate("navigate('home')")
        screenshot(page,f'对齐_首页_{width}.png')
        page.evaluate("navigate('manage')");screenshot(page,f'对齐_任务管理_{width}.png')
    assert not errors,errors
    offline_ctx=browser.new_context(viewport={'width':1024,'height':768})
    offline=offline_ctx.new_page();offline.goto(URL)
    offline.wait_for_function('navigator.serviceWorker.controller!==null')
    assert offline.evaluate("[...document.scripts].every(s=>!s.src||new URL(s.src).searchParams.get('v')==='20261213-v11')")
    assert offline.evaluate("new URL(document.querySelector('link[rel=stylesheet]').href).searchParams.get('v')==='20261213-v11'")
    offline.wait_for_function("async()=>Boolean(await caches.match(new URL('assets/optimized/task-icons-3d-v2.94b60a591a17.webp',location.href)))")
    assert offline.evaluate("async()=>Boolean(await caches.match(new URL('assets/optimized/task-icons-3d-v2.94b60a591a17.webp',location.href)))")
    offline_ctx.set_offline(True);offline.reload();offline.evaluate("navigate('manage');openTemplate('read')")
    offline.locator('#template-icon-preview').click();expect(offline.locator('.icon-option')).to_have_count(24)
    assert offline.locator('select').count()==0
    offline_ctx.close()
    passed('脚本和样式带版本标记；新图集和选择组件已缓存，断网重开仍可编辑图标')
    browser.close()
(OUT/'屏幕与图标库验证.json').write_text(json.dumps({'checks':checks,'pageErrors':errors},ensure_ascii=False,indent=2))
print('Completed',len(checks),'UI checks',flush=True)
