/* ==================== LEARN MODULE ==================== */
let learnDrafts = new Map(), learnSavedSplits = {};
let learnTool = 'split', learnReference = false, learnGesture = null;
let learnResizeObserver = null, learnSpeakTimer = null, learnChangingWord = false;

// Icon paths from the bundled Lucide icon library.
const LEARN_ICONS = {
  split: ['M22 2 2 22'],
  mark: ['M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z', 'm15 5 4 4'],
  undo: ['M9 14 4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11'],
  clear: ['M10 11v6', 'M14 11v6', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M3 6h18', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'],
  reference: ['M12 7v14', 'M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z']
};

function learnIcon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LEARN_ICONS[name].map(d => `<path d="${d}"></path>`).join('')}</svg>`;
}

function parseChunks(rawWord) {
  return rawWord.split('/').filter(Boolean);
}

function startLearn(id) {
  const routeKey = currentRouteKey();
  const tx = db.transaction('wordSets', 'readonly');
  tx.objectStore('wordSets').get(id).onsuccess = (e) => {
    if (routeKey !== currentRouteKey()) return;
    const data = e.target.result;
    if (!data) return replaceRoute('learn');
    currentSetDate = id; learnList = data.words; learnIndex = 0;
    renderLearnUI();
  };
}

async function exitLearn() {
  if (!await confirmSessionExit('退出学习？', '已保存的划分会保留，本轮重点标记将清除。', '继续学习')) return;
  if (!await flushLearnSplit()) return;
  releaseLearnSurface();
  void syncStudentSplits();
  clearNavigationGuard();
  navigateTo('home', { replace: true, skipGuard: true });
}

async function exitPracticeSession() {
  if (!await confirmSessionExit('退出练习？', '本次未完成的练习不会计入记录。', '继续练习')) return;
  clearNavigationGuard();
  navigateTo('home', { replace: true, skipGuard: true });
}

let sessionExitRequest = null;

function confirmSessionExit(title, detail, continueLabel) {
  if (sessionExitRequest) return sessionExitRequest;
  const previousFocus = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.className = 'session-exit-dialog';
  dialog.setAttribute('aria-labelledby', 'sessionExitTitle');
  dialog.setAttribute('aria-describedby', 'sessionExitDetail');
  dialog.innerHTML = `<form method="dialog">
    <h2 id="sessionExitTitle"></h2>
    <p id="sessionExitDetail"></p>
    <div class="btn-row">
      <button class="btn btn-outline" id="sessionContinue" value="cancel" autofocus></button>
      <button class="btn btn-primary" value="exit">确认退出</button>
    </div>
  </form>`;
  dialog.querySelector('h2').textContent = title;
  dialog.querySelector('p').textContent = detail;
  dialog.querySelector('#sessionContinue').textContent = continueLabel;
  sessionExitRequest = new Promise(resolve => {
    dialog.addEventListener('close', () => {
      const confirmed = dialog.returnValue === 'exit';
      dialog.remove();
      sessionExitRequest = null;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
      resolve(confirmed);
    }, { once: true });
  });
  document.body.appendChild(dialog);
  dialog.showModal();
  return sessionExitRequest;
}

async function renderLearnUI() {
  releaseLearnSurface();
  learnDrafts = new Map(); learnTool = 'split'; learnReference = false;
  const routeKey = currentRouteKey();
  setNavigationGuard('退出学习？');
  document.getElementById('headerBtn').innerHTML = `<button class="btn btn-gray btn-sm" onclick="exitLearn()">🏃 退出</button>`;
  document.getElementById('app').innerHTML = `<div id="learnContainer"></div>`;
  try {
    await studentSplitWrites;
    const state = await getStudentSplitState();
    if (routeKey !== currentRouteKey()) return;
    learnSavedSplits = state.words;
    loadLearnWord();
  } catch (error) {
    document.getElementById('learnContainer').innerHTML = `<p role="alert">学生划分读取失败，请重试。</p><button class="btn btn-outline" onclick="renderLearnUI()">重新加载</button>`;
  }
}

function releaseLearnSurface() {
  clearTimeout(learnSpeakTimer);
  learnResizeObserver?.disconnect();
  learnResizeObserver = null; learnGesture = null;
}

function currentLearnDraft() {
  const key = normalizeWordKey(learnList[learnIndex]);
  if (!learnDrafts.has(key)) {
    const saved = learnSavedSplits[key];
    learnDrafts.set(key, { cuts: saved ? [...saved.b] : null, marks: [], history: [], version: 0, unsaved: false, saving: false, write: Promise.resolve() });
  }
  return learnDrafts.get(key);
}

function loadLearnWord() {
  releaseLearnSurface();
  if (learnIndex >= learnList.length) {
    void syncStudentSplits();
    clearNavigationGuard();
    document.getElementById('headerBtn').innerHTML = '';
    document.getElementById('app').innerHTML = `<div class="card" style="text-align:center;padding:50px 20px;margin-top:40px">
      <div style="font-size:70px;margin-bottom:12px">🎓</div>
      <h2 style="font-family:'Fredoka One',cursive;font-size:30px;margin-bottom:8px">学习完成！</h2>
      <p style="color:var(--text-2);font-size:16px;font-weight:600">所有单词都学过啦，可以去练习了！</p>
      <div style="height:20px"></div>
      <button class="btn btn-primary" onclick="navigateTo('home',{replace:true})">🏠 返回首页</button>
      <button class="btn btn-yellow" onclick="navigateTo('practice',{replace:true})">✏️ 开始练习</button>
    </div>`;
    return;
  }
  learnReference = false;
  learnCovered = false; learnInStepMode = false;
  const cleanWord = displayWord(learnList[learnIndex]);
  currentLearnDraft();
  document.getElementById('learnContainer').innerHTML = `
    <div class="learn-progress">单词 ${learnIndex + 1} / ${learnList.length}</div>
    <div class="learn-toolbar" role="toolbar" aria-label="单词拆分与标记">
      <div class="learn-tool-pair" role="group" aria-label="画笔工具">
        <button type="button" class="learn-tool" id="learnSplitTool" aria-label="划分" title="划分" onclick="setLearnTool('split')">${learnIcon('split')}<span>划分</span></button>
        <button type="button" class="learn-tool" id="learnMarkTool" aria-label="标记" title="标记" onclick="setLearnTool('mark')">${learnIcon('mark')}<span>标记</span></button>
      </div>
      <button type="button" class="learn-tool learn-icon-tool" id="learnUndo" aria-label="撤销" title="撤销" onclick="undoLearnEdit()">${learnIcon('undo')}</button>
      <button type="button" class="learn-tool learn-icon-tool" id="learnClear" aria-label="清空" title="清空" onclick="clearLearnEdits()">${learnIcon('clear')}</button>
      <button type="button" class="learn-tool learn-reference-tool" id="learnReference" aria-label="查看参考" title="查看参考" onclick="toggleLearnReference()">${learnIcon('reference')}<span>参考</span></button>
    </div>
    <div class="learn-word-card learn-editor-card">
      <div class="learn-drawing-stage" id="learnDrawingStage">
        <div class="phonics-display" id="learnPhonics"></div>
        <canvas id="learnInk" aria-label="单词划分和标记画板"></canvas>
      </div>
    </div>
    <div class="learn-save-status" id="learnSaveStatus" role="status" aria-live="polite"></div>
    <div style="text-align:center;margin-bottom:16px">
      <button class="btn btn-outline" id="learnSpeak" style="display:inline-flex;width:auto;padding:12px 28px;border-radius:30px;font-size:16px">🔊 <span style="font-weight:800">听发音</span></button>
    </div>
    <div id="learnStepHint" class="learn-step-hint">👂 先听发音，记住整个单词</div>
    <div class="learn-controls" id="learnControls"></div>
  `;
  document.getElementById('learnSpeak').onclick = () => speak(cleanWord);
  const canvas = document.getElementById('learnInk');
  canvas.addEventListener('pointerdown', learnPointerDown);
  canvas.addEventListener('pointermove', learnPointerMove);
  canvas.addEventListener('pointerup', learnPointerUp);
  canvas.addEventListener('pointercancel', cancelLearnGesture);
  canvas.addEventListener('lostpointercapture', cancelLearnGesture);
  renderLearnPhonics(Infinity);
  learnRevealedCount = learnChunks.length;
  renderLearnInitControls();
  learnResizeObserver = new ResizeObserver(resizeLearnDrawing);
  learnResizeObserver.observe(document.getElementById('learnDrawingStage'));
  document.fonts?.ready.then(() => { if (canvas.isConnected) resizeLearnDrawing(); });
  learnSpeakTimer = setTimeout(() => { if (canvas.isConnected) speak(cleanWord); }, 350);
}

async function changeLearnWord(delta) {
  if (learnChangingWord) return;
  learnChangingWord = true;
  try {
    if (!await flushLearnSplit()) return;
    void syncStudentSplits();
    learnIndex += delta;
    loadLearnWord();
  } finally { learnChangingWord = false; }
}

function learnWordNavigation() {
  return `<div class="btn-row" style="margin-top:10px">
    ${learnIndex > 0 ? `<button class="btn btn-outline" style="flex:1;margin-bottom:0" onclick="changeLearnWord(-1)">‹ 上一词</button>` : '<div style="flex:1"></div>'}
    <button class="btn btn-primary" style="flex:2;margin-bottom:0" onclick="changeLearnWord(1)">下一词 ›</button>
  </div>`;
}

function renderLearnInitControls() {
  learnInStepMode = false;
  document.getElementById('learnControls').innerHTML = `
    <div class="btn-row" style="margin-top:4px">
      <button class="btn btn-yellow" style="flex:1;margin-bottom:0" id="toggleBtn" onclick="learnToggle()">🙈 隐藏</button>
      <button class="btn btn-green" style="flex:1;margin-bottom:0" onclick="learnStartStep()">👁 逐步展示</button>
    </div>${learnWordNavigation()}`;
}

function learnToggle() {
  learnCovered = !learnCovered;
  if (learnCovered) {
    renderLearnPhonics(0);
    document.getElementById('learnStepHint').textContent = '词已隐藏，凭记忆说出来';
    const btn = document.getElementById('toggleBtn');
    btn.textContent = '👁 展示'; btn.className = 'btn btn-outline'; btn.style.cssText = 'flex:1;margin-bottom:0';
  } else {
    learnInStepMode = false;
    renderLearnPhonics(Infinity);
    document.getElementById('learnStepHint').textContent = '👂 先听发音，记住整个单词';
    const btn = document.getElementById('toggleBtn');
    btn.textContent = '🙈 隐藏'; btn.className = 'btn btn-yellow'; btn.style.cssText = 'flex:1;margin-bottom:0';
  }
}

function learnStartStep() {
  learnInStepMode = true; learnCovered = true; learnRevealedCount = 0;
  renderLearnPhonics(0);
  document.getElementById('learnStepHint').textContent = '点击"+1展示"逐步揭示每个部分';
  renderLearnStepControls();
}

function renderLearnStepControls() {
  const allDone = learnRevealedCount >= learnChunks.length;
  const leftBtn = (allDone && !learnCovered)
    ? `<button class="btn btn-yellow" style="flex:1;margin-bottom:0" onclick="learnStepHide()">🙈 隐藏</button>`
    : `<button class="btn btn-outline" style="flex:1;margin-bottom:0" onclick="learnStepShowAll()">👁 展示</button>`;
  const rightBtn = !allDone
    ? `<button class="btn btn-green" style="flex:1;margin-bottom:0" onclick="learnRevealNext()">+1 展示 (${learnRevealedCount}/${learnChunks.length})</button>`
    : `<span style="flex:1;text-align:center;font-size:13px;font-weight:700;color:var(--green);padding:10px 0">✅ 展示完毕</span>`;
  document.getElementById('learnControls').innerHTML = `<div class="btn-row" style="margin-top:4px">${leftBtn}${rightBtn}</div>${learnWordNavigation()}`;
}

function learnStepShowAll() {
  learnInStepMode = false; learnCovered = false; learnRevealedCount = learnChunks.length;
  renderLearnPhonics(Infinity);
  document.getElementById('learnStepHint').textContent = '👂 先听发音，记住整个单词';
  renderLearnInitControls();
}

function learnStepHide() {
  learnCovered = true; learnRevealedCount = 0;
  renderLearnPhonics(0);
  document.getElementById('learnStepHint').textContent = '点击"+1展示"逐步揭示每个部分';
  renderLearnStepControls();
}

function renderLearnPhonics(visibleCount) {
  const container = document.getElementById('learnPhonics');
  if (!container) return;
  const draft = currentLearnDraft();
  learnChunks = learnReference ? parseChunks(learnList[learnIndex]) : StudentSplits.chunks(displayWord(learnList[learnIndex]), draft.cuts || []);
  container.replaceChildren();
  learnChunks.forEach((chunk, i) => {
    Array.from(chunk).forEach(letter => {
      const span = document.createElement('span');
      span.className = `learn-letter phonics-chunk${learnChunks.length > 1 ? ` color-${i % 2}` : ''}${i >= visibleCount ? ' hidden-chunk' : ''}`;
      span.textContent = letter;
      container.appendChild(span);
    });
  });
  resizeLearnDrawing();
  updateLearnToolbar();
}

function learnRevealNext() {
  if (learnRevealedCount < learnChunks.length) {
    learnRevealedCount++;
    renderLearnPhonics(learnRevealedCount);
  }
  if (learnRevealedCount >= learnChunks.length) {
    learnCovered = false;
    document.getElementById('learnStepHint').textContent = '✅ 全部展示，可以隐藏再试试';
    drawLearnInk(); updateLearnToolbar();
  }
  renderLearnStepControls();
}

function setLearnTool(tool) {
  if (!['split', 'mark'].includes(tool)) return;
  cancelLearnGesture(); learnTool = tool;
  updateLearnToolbar();
}

function toggleLearnReference() {
  cancelLearnGesture(); learnReference = !learnReference;
  learnCovered = false; learnInStepMode = false;
  renderLearnPhonics(Infinity);
  learnRevealedCount = learnChunks.length;
  document.getElementById('learnStepHint').textContent = learnReference ? '参考划分' : '👂 先听发音，记住整个单词';
  renderLearnInitControls();
}

function updateLearnToolbar() {
  const draft = currentLearnDraft(), locked = learnCovered || learnReference;
  ['split', 'mark'].forEach(tool => {
    const button = document.getElementById(tool === 'split' ? 'learnSplitTool' : 'learnMarkTool');
    button.disabled = locked;
    button.classList.toggle('active', learnTool === tool);
    button.setAttribute('aria-pressed', String(learnTool === tool));
  });
  document.getElementById('learnUndo').disabled = locked || !draft.history.length;
  document.getElementById('learnClear').disabled = locked;
  const reference = document.getElementById('learnReference');
  reference.disabled = learnCovered;
  reference.setAttribute('aria-pressed', String(learnReference));
  reference.classList.toggle('active', learnReference);
  reference.querySelector('span').textContent = learnReference ? '我的划分' : '参考';
  const canvas = document.getElementById('learnInk');
  canvas.style.pointerEvents = locked ? 'none' : 'auto';
  canvas.style.cursor = 'crosshair';
  const status = document.getElementById('learnSaveStatus');
  status.classList.toggle('save-error', draft.unsaved && !draft.saving);
  status.textContent = draft.saving ? '正在保存划分…' : draft.unsaved ? '划分保存失败，点击重试' : draft.cuts !== null ? '划分已保存' : '';
  status.onclick = draft.unsaved && !draft.saving ? () => persistLearnSplit() : null;
}

function learnGeometry() {
  const canvas = document.getElementById('learnInk');
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  const letters = [...document.querySelectorAll('#learnPhonics .learn-letter')].map(span => span.getBoundingClientRect());
  const gaps = letters.slice(0, -1).map((letter, i) => ({
    index: i + 1, x: ((letter.right + letters[i + 1].left) / 2 - rect.left) / rect.width,
    width: Math.min(letter.width, letters[i + 1].width) / rect.width
  }));
  const first = letters[0];
  return { rect, gaps, left: first ? (first.left - rect.left) / rect.width : 0,
    width: first ? (letters[letters.length - 1].right - first.left) / rect.width : 1,
    top: first ? (first.top - rect.top) / rect.height : 0.3, height: first ? first.height / rect.height : 0.4 };
}

function resizeLearnDrawing() {
  const canvas = document.getElementById('learnInk'), word = document.getElementById('learnPhonics');
  if (!canvas || !canvas.isConnected) return;
  const stage = document.getElementById('learnDrawingStage');
  word.style.fontSize = '76px';
  const available = Math.max(1, stage.clientWidth - 36);
  if (word.scrollWidth > available) word.style.fontSize = `${76 * available / word.scrollWidth}px`;
  const ratio = window.devicePixelRatio || 1;
  const width = Math.round(stage.clientWidth * ratio), height = Math.round(stage.clientHeight * ratio);
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  drawLearnInk();
}

function drawLearnInk() {
  const geometry = learnGeometry();
  if (!geometry) return;
  const canvas = document.getElementById('learnInk'), ctx = canvas.getContext('2d');
  const { width, height } = geometry.rect;
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (learnCovered) return;
  const draft = currentLearnDraft();
  const cuts = learnReference ? parseChunks(learnList[learnIndex]).slice(0, -1).reduce((out, chunk) => [...out, (out[out.length - 1] || 0) + Array.from(chunk).length], []) : draft.cuts || [];
  ctx.strokeStyle = '#6b7280'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
  cuts.forEach(index => {
    const gap = geometry.gaps.find(gap => gap.index === index);
    if (!gap) return;
    const y = geometry.top * height;
    ctx.beginPath(); ctx.moveTo(gap.x * width, y - 14); ctx.lineTo(gap.x * width, y - 3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(gap.x * width, y + geometry.height * height + 3); ctx.lineTo(gap.x * width, y + geometry.height * height + 14); ctx.stroke();
  });
  if (learnReference) return;
  ctx.strokeStyle = '#27313f'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
  const strokes = draft.marks.map(points => points.map(point => ({
    x: geometry.left + point.x * geometry.width, y: geometry.top + point.y * geometry.height
  })));
  if (learnGesture) strokes.push(learnGesture.points);
  strokes.forEach(points => {
    if (!points.length) return;
    ctx.beginPath(); ctx.moveTo(points[0].x * width, points[0].y * height);
    points.slice(1).forEach(point => ctx.lineTo(point.x * width, point.y * height));
    ctx.stroke();
  });
}

function learnPointerPosition(event) {
  const rect = event.currentTarget.getBoundingClientRect();
  return { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) };
}

function learnPointerDown(event) {
  if (learnGesture || learnCovered || learnReference || event.button !== 0) return;
  event.preventDefault();
  event.currentTarget.setPointerCapture(event.pointerId);
  learnGesture = { id: event.pointerId, tool: learnTool, points: [learnPointerPosition(event)] };
}

function learnPointerMove(event) {
  if (!learnGesture || event.pointerId !== learnGesture.id) return;
  event.preventDefault();
  learnGesture.points.push(learnPointerPosition(event));
  drawLearnInk();
}

function learnPointerUp(event) {
  if (!learnGesture || event.pointerId !== learnGesture.id) return;
  const gesture = learnGesture;
  gesture.points.push(learnPointerPosition(event));
  learnGesture = null;
  const draft = currentLearnDraft();
  if (gesture.tool === 'mark') {
    const rect = event.currentTarget.getBoundingClientRect();
    const first = gesture.points[0];
    if (gesture.points.some(p => Math.hypot((p.x - first.x) * rect.width, (p.y - first.y) * rect.height) > 2)) {
      draft.history.push({ cuts: draft.cuts === null ? null : [...draft.cuts], marks: [...draft.marks] });
      const geometry = learnGeometry();
      draft.marks.push(gesture.points.map(point => ({
        x: (point.x - geometry.left) / geometry.width, y: (point.y - geometry.top) / geometry.height
      })));
    }
  } else {
    const geometry = learnGeometry(), { width, height } = geometry.rect;
    const points = gesture.points.map(p => ({ x: p.x * width, y: p.y * height }));
    const gaps = geometry.gaps.map(gap => ({ ...gap, x: gap.x * width, width: gap.width * width }));
    const first = points[0];
    const isTap = points.every(p => Math.hypot(p.x - first.x, p.y - first.y) < 8);
    const existing = (draft.cuts || []).map(index => gaps.find(gap => gap.index === index))
      .find(gap => gap && Math.abs(gap.x - first.x) <= Math.max(5, Math.min(12, gap.width * 0.3)));
    const lineTop = geometry.top * height - 18, lineBottom = (geometry.top + geometry.height) * height + 18;
    const remove = isTap && existing && first.y >= lineTop && first.y <= lineBottom;
    const cut = remove ? existing.index : StudentSplits.gapForStroke(points, gaps, { top: geometry.top * height, height: geometry.height * height });
    if (cut !== null && (remove || !(draft.cuts || []).includes(cut))) {
      draft.history.push({ cuts: draft.cuts === null ? null : [...draft.cuts], marks: [...draft.marks] });
      draft.cuts = remove ? draft.cuts.filter(value => value !== cut) : [...(draft.cuts || []), cut].sort((a, b) => a - b);
      persistLearnSplit();
      renderLearnPhonics(Infinity);
      learnRevealedCount = learnChunks.length;
    }
  }
  drawLearnInk(); updateLearnToolbar();
}

function cancelLearnGesture() {
  learnGesture = null;
  drawLearnInk();
}

function undoLearnEdit() {
  const draft = currentLearnDraft();
  if (learnCovered || learnReference || !draft.history.length) return;
  const previous = draft.history.pop();
  const cutsChanged = JSON.stringify(previous.cuts) !== JSON.stringify(draft.cuts);
  draft.cuts = previous.cuts; draft.marks = previous.marks;
  if (cutsChanged) persistLearnSplit();
  renderLearnPhonics(Infinity); learnRevealedCount = learnChunks.length;
}

function clearLearnEdits() {
  if (learnCovered || learnReference) return;
  const draft = currentLearnDraft();
  draft.history.push({ cuts: draft.cuts === null ? null : [...draft.cuts], marks: [...draft.marks] });
  draft.cuts = []; draft.marks = [];
  persistLearnSplit();
  renderLearnPhonics(Infinity); learnRevealedCount = learnChunks.length;
}

function persistLearnSplit() {
  const draft = currentLearnDraft(), key = normalizeWordKey(learnList[learnIndex]);
  const version = ++draft.version;
  draft.unsaved = true; draft.saving = true;
  draft.write = saveStudentSplit(key, draft.cuts || []).then(() => {
    if (version === draft.version) { draft.unsaved = false; draft.saving = false; }
  }).catch(() => {
    if (version === draft.version) { draft.unsaved = true; draft.saving = false; }
  }).finally(() => {
    if (learnIndex < learnList.length && normalizeWordKey(learnList[learnIndex]) === key && document.getElementById('learnSaveStatus')) updateLearnToolbar();
  });
  return draft.write;
}

async function flushLearnSplit() {
  if (learnIndex >= learnList.length) return true;
  const draft = currentLearnDraft();
  await draft.write;
  if (draft.unsaved) await persistLearnSplit();
  if (draft.unsaved) { updateLearnToolbar(); return false; }
  return true;
}
