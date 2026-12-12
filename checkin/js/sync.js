(function (root) {
  'use strict';
  const BIN_ID = '6b1cff439ae09061bba958e1';
  const URL = 'https://api.jsonbin.io/v3/b/' + BIN_ID;
  const AUTH_KEY = 'romeo_checkin_credentials_v1';
  const MAX_BYTES = 90 * 1024;
  let hooks, queue = Promise.resolve(), timer, status = 'local', lastSyncedAt = '';
  function credentials() { try { return JSON.parse(localStorage.getItem(AUTH_KEY)) || null; } catch { return null; } }
  function setStatus(next, detail = '') { status = next; hooks?.status(next, detail, lastSyncedAt); }
  async function request(method, body) {
    const auth = credentials();
    if (!auth?.key) throw new Error('请先配置同步密钥');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 18000);
    try {
      const response = await fetch(URL + (method === 'GET' ? '/latest' : ''), {
        method, cache: 'no-store', signal: controller.signal,
        headers: { [auth.kind === 'master' ? 'X-Master-Key' : 'X-Access-Key']: auth.key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
      if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? '密钥无效或没有读取、更新权限' : '云端暂时不可用，请稍后重试');
      return response.json();
    } finally { clearTimeout(timeout); }
  }
  async function decode(record) {
    if (!record || record.app !== 'romeo-checkin' || record.schemaVersion !== 1) throw new Error('云端内容不属于每日小任务，本次未覆盖任何数据');
    if (record.initialized === false && !record.data) return null;
    if (record.initialized !== true || !record.data) throw new Error('云端数据格式不完整');
    let data = record.data;
    if (record.encoding === 'gzip-base64') {
      if (!root.DecompressionStream) throw new Error('当前浏览器无法解压云端数据，请升级系统或浏览器');
      if (typeof data !== 'string' || data.length > 2 * 1024 * 1024) throw new Error('云端数据大小异常');
      const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
      const text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      if (text.length > 8 * 1024 * 1024) throw new Error('云端数据大小异常');
      data = JSON.parse(text);
    } else if (record.encoding && record.encoding !== 'json') throw new Error('云端数据编码不兼容');
    return CheckinStore.normalize(data);
  }
  async function encode(data, revision) {
    const plain = JSON.stringify(CheckinStore.pack(data));
    let encoding = 'json', payload = JSON.parse(plain);
    if (root.CompressionStream) {
      const bytes = new Uint8Array(await new Response(new Blob([plain]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      payload = btoa(binary); encoding = 'gzip-base64';
    }
    const record = { app: 'romeo-checkin', schemaVersion: 1, initialized: true, revision, updatedAt: new Date().toISOString(), writeId: crypto.randomUUID(), encoding, data: payload };
    if (new TextEncoder().encode(JSON.stringify(record)).length > MAX_BYTES) throw new Error('云端空间接近上限，请先导出备份；本机记录已保留');
    return record;
  }
  const signature = state => JSON.stringify(CheckinStore.pack(state));
  async function perform() {
    if (!credentials()?.key) { setStatus('local'); return false; }
    if (!navigator.onLine) { setStatus('offline'); return false; }
    setStatus('syncing');
    try {
      const envelope = await request('GET');
      const cloud = await decode(envelope.record);
      const local = hooks.get();
      const merged = cloud ? CheckinStore.merge(local, cloud) : local;
      // Read the newest local state after the network read, preserving edits made in flight.
      hooks.apply(CheckinStore.merge(hooks.get(), merged));
      const snapshot = hooks.get();
      if (!cloud || signature(snapshot) !== signature(cloud)) {
        const record = await encode(snapshot, (Number(envelope.record.revision) || 0) + 1);
        await request('PUT', record);
        // JSONBin has no compare-and-swap; verify concurrent writers and merge again if needed.
        const verified = await request('GET');
        if (verified.record.writeId !== record.writeId) {
          const concurrent = await decode(verified.record);
          if (concurrent) hooks.apply(CheckinStore.merge(hooks.get(), concurrent));
          schedule(); setStatus('pending'); return false;
        }
        if (signature(hooks.get()) !== signature(snapshot)) { schedule(); setStatus('pending'); return false; }
      }
      lastSyncedAt = new Date().toISOString(); setStatus('synced'); return true;
    } catch (error) {
      setStatus(navigator.onLine ? 'error' : 'offline', error.name === 'AbortError' ? '同步超时，本机修改已保留' : error.message || '同步失败，本机修改已保留');
      return false;
    }
  }
  function run() {
    const next = () => navigator.locks?.request ? navigator.locks.request('romeo-checkin-cloud', perform) : perform();
    queue = queue.then(next, next);
    return queue;
  }
  function schedule() {
    if (!credentials()?.key) { setStatus('local'); return; }
    setStatus('pending'); clearTimeout(timer); timer = setTimeout(run, 1300);
  }
  function configure(callbacks) {
    hooks = callbacks;
    window.addEventListener('online', run);
    window.addEventListener('offline', () => setStatus('offline'));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
    window.addEventListener('focus', run);
    // Periodic convergence while the app is open; no background uploads of credentials.
    setInterval(() => { if (!document.hidden && credentials()?.key) run(); }, 5 * 60 * 1000);
    setStatus(credentials()?.key ? 'pending' : 'local');
  }
  root.CheckinSync = {
    binId: BIN_ID, configure, run, schedule, status: () => status, hasKey: () => !!credentials()?.key,
    keyKind: () => credentials()?.kind || 'access',
    setCredentials(kind, key) {
      const current = credentials();
      if (!key && !current?.key) throw new Error('请填写同步密钥');
      localStorage.setItem(AUTH_KEY, JSON.stringify({ kind: kind === 'master' ? 'master' : 'access', key: key || current.key }));
    },
    disconnect() { localStorage.removeItem(AUTH_KEY); clearTimeout(timer); setStatus('local'); },
    decode, encode
  };
})(window);
