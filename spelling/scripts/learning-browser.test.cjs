const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require(process.env.ROMEO_PLAYWRIGHT_PATH || 'playwright');

const origin = process.env.ROMEO_TEST_ORIGIN || 'http://127.0.0.1:8766';
const artifacts = process.env.ROMEO_QA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'romeo-learning-'));
fs.mkdirSync(artifacts, { recursive: true });

async function geometry(page, cut) {
  return page.evaluate(index => {
    const letters = [...document.querySelectorAll('#learnPhonics .learn-letter')].map(el => el.getBoundingClientRect());
    const left = letters[index - 1], right = letters[index];
    return { x: (left.right + right.left) / 2, y: left.top + left.height / 2, h: left.height };
  }, cut);
}

async function drawSplit(page, cut, offset = 0) {
  const g = await geometry(page, cut);
  await page.mouse.move(g.x + offset, g.y - g.h * 0.65);
  await page.mouse.down();
  await page.mouse.move(g.x - offset, g.y + g.h * 0.65, { steps: 10 });
  await page.mouse.up();
  await page.evaluate(() => studentSplitWrites);
}

async function cuts(page) {
  return page.evaluate(() => currentLearnDraft().cuts);
}

async function pixels(page) {
  return page.evaluate(() => {
    const canvas = document.getElementById('learnInk');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) count++;
    return count;
  });
}

async function mark(page) {
  const g = await geometry(page, 2);
  await page.getByRole('button', { name: '标记', exact: true }).click();
  await page.mouse.move(g.x - 25, g.y + g.h / 2 + 20);
  await page.mouse.down();
  await page.mouse.move(g.x + 45, g.y + g.h / 2 + 20, { steps: 12 });
  await page.mouse.up();
}

async function main() {
  const browser = await chromium.launch({ headless: true, ...(process.env.ROMEO_CHROMIUM ? { executablePath: process.env.ROMEO_CHROMIUM } : {}) });
  try {
    const context = await browser.newContext({ viewport: { width: 1100, height: 850 }, acceptDownloads: true, hasTouch: true });
    const page = await context.newPage();
    const errors = [], cloudRequests = [];
    let nativeExitDialogs = 0;
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => {
      if (dialog.type() === 'confirm') nativeExitDialogs++;
      return dialog.accept();
    });
    await page.route('https://api.jsonbin.io/**', route => { cloudRequests.push(route.request().method()); return route.abort(); });
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('https://fonts.gstatic.com/**', route => route.abort());
    await page.goto(`${origin}/spelling/?preview=1#/learn/set/Writing-01-Function-Words`);
    await page.locator('#learnInk').waitFor();
    await page.evaluate(async () => {
      const tx = db.transaction('wordSets', 'readwrite');
      tx.objectStore('wordSets').put({ id: '__learning_qa__', words: ['yes/ter/day', 'be/cau/se', "they're", 'ac/ci/den/tal/ly', 'yes/ter/day'] });
      await transactionDone(tx);
      clearNavigationGuard(); navigateRoute('learn', 'set', '__learning_qa__');
    });
    await page.waitForFunction(() => document.querySelector('#learnPhonics')?.textContent === 'yesterday');
    assert.equal(await page.locator('.learn-letter.color-0').count(), 0);
    await drawSplit(page, 3);
    await drawSplit(page, 6, 3);
    assert.deepEqual(await cuts(page), [3, 6]);
    assert.deepEqual(await page.evaluate(() => learnChunks), ['yes', 'ter', 'day']);
    const g = await geometry(page, 3);
    await page.mouse.click(g.x, g.y - g.h / 2 - 8);
    assert.deepEqual(await cuts(page), [6]);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    assert.deepEqual(await cuts(page), [3, 6]);

    // A line inside a letter must not become a new split.
    const letter = await page.locator('.learn-letter').nth(1).boundingBox();
    await page.mouse.move(letter.x + letter.width / 2, letter.y - 10);
    await page.mouse.down();
    await page.mouse.move(letter.x + letter.width / 2, letter.y + letter.height + 10, { steps: 10 });
    await page.mouse.up();
    assert.deepEqual(await cuts(page), [3, 6]);
    await mark(page);
    assert.equal(await page.evaluate(() => currentLearnDraft().marks.length), 1);
    const inkBefore = await pixels(page);
    await page.screenshot({ path: path.join(artifacts, 'desktop-student.png'), fullPage: true });

    await page.getByRole('button', { name: '隐藏', exact: false }).click();
    assert.equal(await pixels(page), 0);
    assert.equal(await page.getByRole('button', { name: '标记', exact: true }).isDisabled(), true);
    await page.locator('#toggleBtn').click();
    assert.equal(await pixels(page), inkBefore);
    await page.getByRole('button', { name: '逐步展示', exact: false }).click();
    await page.getByRole('button', { name: '+1 展示 (0/3)', exact: true }).click();
    assert.equal(await page.locator('.learn-letter:not(.hidden-chunk)').count(), 3);
    assert.equal(await pixels(page), 0);
    await page.getByRole('button', { name: '+1 展示 (1/3)', exact: true }).click();
    await page.getByRole('button', { name: '+1 展示 (2/3)', exact: true }).click();
    assert.ok(await pixels(page) > 0);
    await page.getByRole('button', { name: '下一词', exact: false }).click();
    await page.waitForFunction(() => document.querySelector('#learnPhonics')?.textContent === 'because');
    await page.getByRole('button', { name: '上一词', exact: false }).click();
    await page.waitForFunction(() => document.querySelector('#learnPhonics')?.textContent === 'yesterday');
    assert.equal(await page.evaluate(() => currentLearnDraft().marks.length), 1);

    await page.getByRole('button', { name: '清空', exact: true }).click();
    assert.deepEqual(await cuts(page), []);
    assert.equal(await page.evaluate(() => currentLearnDraft().marks.length), 0);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    assert.deepEqual(await cuts(page), [3, 6]);
    assert.equal(await page.evaluate(() => currentLearnDraft().marks.length), 1);
    await page.evaluate(() => studentSplitWrites);
    const downloadWait = page.waitForEvent('download');
    await page.evaluate(() => exportAllData());
    const download = await downloadWait;
    const backup = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    assert.deepEqual(backup.studentSplits.yesterday.b, [3, 6]);
    assert.equal(JSON.stringify(backup).includes('marks'), false);
    assert.equal(JSON.stringify(backup).includes('history'), false);
    assert.deepEqual(Object.keys(backup.studentSplits.yesterday).sort(), ['b', 't']);
    await page.reload();
    await page.locator('#learnInk').waitFor();
    assert.deepEqual(await cuts(page), [3, 6]);
    assert.equal(await page.evaluate(() => currentLearnDraft().marks.length), 0);

    // Student and manager splits remain distinct across reload and reference views.
    const gap = await geometry(page, 3);
    await page.mouse.click(gap.x, gap.y - gap.h / 2 - 8);
    assert.deepEqual(await cuts(page), [6]);
    await page.getByRole('button', { name: '查看参考', exact: true }).click();
    assert.deepEqual(await page.evaluate(() => learnChunks), ['yes', 'ter', 'day']);
    assert.equal(await page.getByRole('button', { name: '划分', exact: true }).isDisabled(), true);
    await page.getByRole('button', { name: '查看参考', exact: true }).click();
    assert.deepEqual(await page.evaluate(() => learnChunks), ['yester', 'day']);

    // Touch/pen events, narrow screens and long words use the same canvas geometry.
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByRole('button', { name: '划分', exact: true }).click();
    const touchGap = await geometry(page, 3);
    const touch = await context.newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: touchGap.x, y: touchGap.y - touchGap.h * .65 }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touchGap.x, y: touchGap.y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touchGap.x, y: touchGap.y + touchGap.h * .65 }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.deepEqual(await cuts(page), [3, 6]);
    await mark(page);
    await page.screenshot({ path: path.join(artifacts, 'mobile-student.png'), fullPage: true });
    const overflow = await page.evaluate(() => {
      const word = document.getElementById('learnPhonics').getBoundingClientRect();
      const stage = document.getElementById('learnDrawingStage').getBoundingClientRect();
      return word.left < stage.left || word.right > stage.right || document.documentElement.scrollWidth > innerWidth;
    });
    assert.equal(overflow, false);
    await page.evaluate(async () => { learnIndex = 3; loadLearnWord(); });
    const longOverflow = await page.evaluate(() => {
      const word = document.getElementById('learnPhonics').getBoundingClientRect();
      const stage = document.getElementById('learnDrawingStage').getBoundingClientRect();
      return word.left < stage.left || word.right > stage.right;
    });
    assert.equal(longOverflow, false);
    await page.screenshot({ path: path.join(artifacts, 'mobile-long-word.png'), fullPage: true });
    await page.setViewportSize({ width: 320, height: 700 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.evaluate(() => { learnIndex = 2; loadLearnWord(); });
    assert.equal(await page.locator('#learnPhonics').textContent(), "they're");
    await page.locator('#learnSpeak').click();
    await page.getByRole('button', { name: '退出', exact: false }).click();
    await page.getByRole('dialog').waitFor();
    await page.getByRole('dialog').screenshot({ path: path.join(artifacts, 'exit-confirmation.png') });
    await page.getByRole('button', { name: '继续学习', exact: true }).click();
    assert.equal(await page.locator('#learnPhonics').textContent(), "they're");
    await page.getByRole('button', { name: '下一词', exact: false }).click();
    await page.waitForFunction(() => document.querySelector('#learnPhonics')?.textContent === 'accidentally');
    await page.getByRole('button', { name: '上一词', exact: false }).click();
    await page.waitForFunction(() => document.querySelector('#learnPhonics')?.textContent === "they're");
    await page.getByRole('button', { name: '退出', exact: false }).click();
    await page.getByRole('button', { name: '确认退出', exact: true }).click();
    await page.locator('.hero-title').waitFor();
    assert.equal(await page.evaluate(() => currentRouteKey()), 'home');
    await page.goto(`${origin}/spelling/?preview=1#/practice/set/__learning_qa__`);
    await page.locator('#modeEasyBtn').click();
    await page.locator('#practiceCard').waitFor();
    await page.getByRole('button', { name: '退出', exact: false }).click();
    await page.getByRole('button', { name: '继续练习', exact: true }).click();
    assert.equal(await page.locator('#practiceCard').count(), 1);
    await page.getByRole('button', { name: '退出', exact: false }).click();
    await page.getByRole('button', { name: '确认退出', exact: true }).click();
    await page.locator('.hero-title').waitFor();
    assert.equal(nativeExitDialogs, 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(cloudRequests, []);
    await context.close();
    console.log('ok - drawing, snapping, undo, hide/reveal, reference, persistence, backup, touch, mobile, apostrophes, isolated preview, exit/cancel/next/previous without native dialogs');

    const cloudContext = await browser.newContext({ viewport: { width: 1100, height: 850 } });
    const cloudPage = await cloudContext.newPage();
    const syncErrors = [];
    cloudPage.on('pageerror', error => syncErrors.push(error.message));
    cloudPage.on('dialog', dialog => dialog.accept());
    let cloud = {
      dataVersion: 3, curriculumVersion: 1, revision: 5,
      contentOverrides: { wordSets: { '__cloud_qa__': { id: '__cloud_qa__', words: ['yes/ter/day', 'h/ou/se'] } }, groups: {} },
      wordStats: { house: { c: 2, w: 1, m: 1 } },
      achievement: { totalCorrect: 8 },
      studentSplits: { yesterday: { b: [3], t: '2026-01-01T00:00:00.000Z' } }
    };
    let releaseUpload, firstUpload;
    const uploadStarted = new Promise(resolve => { firstUpload = resolve; });
    const uploadGate = new Promise(resolve => { releaseUpload = resolve; });
    let uploads = 0;
    await cloudPage.route('https://api.jsonbin.io/**', async route => {
      if (route.request().method() === 'PUT') {
        uploads++;
        const uploaded = route.request().postDataJSON().data;
        if (uploads === 1) { firstUpload(); await uploadGate; }
        cloud = uploaded;
        return route.fulfill({ json: { record: { data: cloud } } });
      }
      return route.fulfill({ json: { record: { data: cloud } } });
    });
    await cloudPage.route('https://fonts.googleapis.com/**', route => route.abort());
    await cloudPage.route('https://fonts.gstatic.com/**', route => route.abort());
    await cloudPage.goto(`${origin}/spelling/#/learn/set/__cloud_qa__`);
    await cloudPage.locator('#learnInk').waitFor();
    await cloudPage.locator('#loadingOverlay').waitFor({ state: 'detached' });
    assert.deepEqual(await cuts(cloudPage), [3]);
    await drawSplit(cloudPage, 6);
    assert.deepEqual(await cuts(cloudPage), [3, 6]);
    await cloudPage.evaluate(() => { window.qaUpload = syncToCloud(true); });
    await uploadStarted;
    const removeGap = await geometry(cloudPage, 3);
    await cloudPage.mouse.click(removeGap.x, removeGap.y - removeGap.h / 2 - 8);
    await cloudPage.evaluate(() => studentSplitWrites);
    assert.deepEqual(await cuts(cloudPage), [6]);
    releaseUpload();
    await cloudPage.evaluate(() => window.qaUpload);
    assert.deepEqual(await cloudPage.evaluate(async () => (await getStudentSplitState()).pending.yesterday.b), [6]);
    // Reload against the older uploaded snapshot must keep the newer local edit.
    await cloudPage.reload();
    await cloudPage.locator('#learnInk').waitFor();
    await cloudPage.locator('#loadingOverlay').waitFor({ state: 'detached' });
    assert.deepEqual(await cuts(cloudPage), [6]);
    await cloudPage.evaluate(() => syncToCloud(true));
    assert.deepEqual(cloud.studentSplits.yesterday.slice(1), [6]);
    assert.deepEqual(await cloudPage.evaluate(async () => (await getStudentSplitState()).pending), {});
    assert.equal(cloud.achievement.totalCorrect, 8);
    assert.equal(cloud.wordStats.house.c, 2);
    assert.equal(cloud.contentOverrides.wordSets.__cloud_qa__.words[0], 'yes/ter/day');
    assert.equal(JSON.stringify(cloud).includes('marks'), false);
    await cloudPage.reload();
    await cloudPage.locator('#learnInk').waitFor();
    await cloudPage.locator('#loadingOverlay').waitFor({ state: 'detached' });
    assert.deepEqual(await cuts(cloudPage), [6]);
    // Import/export must preserve the student layer independently of curriculum data.
    const cloudDownloadWait = cloudPage.waitForEvent('download');
    await cloudPage.evaluate(() => exportAllData());
    const cloudDownload = await cloudDownloadWait;
    const cloudBackup = fs.readFileSync(await cloudDownload.path());
    await cloudPage.getByRole('button', { name: '清空', exact: true }).click();
    await cloudPage.evaluate(() => studentSplitWrites);
    await cloudPage.locator('#fileInput').setInputFiles({ name: 'qa-backup.json', mimeType: 'application/json', buffer: cloudBackup });
    await cloudPage.waitForFunction(() => document.querySelector('.hero-title'));
    await cloudPage.evaluate(() => cloudSyncQueue);
    assert.deepEqual(await cloudPage.evaluate(async () => (await getStudentSplitState()).words.yesterday.b), [6]);
    assert.deepEqual(syncErrors, []);
    await cloudContext.close();
    console.log('ok - mocked cloud round-trip, concurrent edits, stale-cloud restore, unchanged curriculum/statistics, backup import');
    console.log(`Screenshots: ${artifacts}`);
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
