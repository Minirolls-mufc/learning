/* Local-first records. Credentials are stored separately and never exported. */
(function (root) {
  'use strict';
  const TYPES = ['categories', 'templates', 'items'];
  const ORDER = ['math-en', 'math-zh', 'chinese', 'english', 'sport'];
  const clone = value => JSON.parse(JSON.stringify(value));
  const stamp = r => Number(r?._updatedAt) || 0;
  const compare = (a, b) => stamp(a) - stamp(b) || String(a?._actor || '').localeCompare(String(b?._actor || ''));
  const core = r => Object.fromEntries(Object.entries(r).filter(([key]) => !key.startsWith('_')));
  function validDate(value) {
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number(value.slice(0,4))<1)return false;
    const date=new Date(value+'T12:00:00Z');return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
  }
  function validate(data) {
    if (!data || data.version !== 1 || data.categorySchema !== 2) throw new Error('备份数据版本不兼容');
    for (const type of TYPES) {
      if (!Array.isArray(data[type]) || data[type].length > 25000) throw new Error('数据格式不正确');
      const seen = new Set();
      for (const r of data[type]) {
        if (!r || typeof r.id !== 'string' || !r.id || r.id.length > 160 || seen.has(r.id)) throw new Error('记录编号不正确');
        seen.add(r.id);
        if (type !== 'items' && (typeof r.name !== 'string' || !r.name.trim() || r.name.length > 100)) throw new Error('任务或分类名称不正确');
        if (type === 'items') {
          if (!validDate(r.period) || typeof r.templateId !== 'string' || typeof r.title !== 'string' || !['todo', 'done'].includes(r.status)) throw new Error('任务记录不正确');
          if (r.status === 'done' && (!validDate(r.completedDate) || !Number.isFinite(r.duration) || r.duration <= 0 || r.duration > 1440)) throw new Error('打卡耗时不正确');
        }
        if (r.iconId != null && (typeof r.iconId !== 'string' || r.iconId.length > 80)) throw new Error('图标格式不正确');
        if (r.note != null && (typeof r.note !== 'string' || r.note.length > 2000)) throw new Error('备注格式不正确');
      }
    }
    return data;
  }
  function normalize(input) {
    const value = clone(validate(input));
    value.tombstones ||= {};
    for (const type of TYPES) {
      value.tombstones[type] ||= {};
      value[type] = value[type].map((r, i) => ({ ...r, _updatedAt: stamp(r), _createdAt: Number(r._createdAt) || 0, _actor: String(r._actor || ''), _order: Number.isFinite(r._order) ? r._order : i }));
    }
    return value;
  }
  function pack(input) {
    const state = normalize(input);
    return { version: 1, categorySchema: 2, categories: state.categories, templates: state.templates, items: state.items, tombstones: state.tombstones };
  }
  function merge(localInput, remoteInput) {
    const local = normalize(localInput), remote = normalize(remoteInput);
    const out = { version: 1, categorySchema: 2, tombstones: {} };
    for (const type of TYPES) {
      const records = new Map(remote[type].map(r => [r.id, r]));
      for (const r of local[type]) if (!records.has(r.id) || compare(r, records.get(r.id)) > 0) records.set(r.id, r);
      const tombstones = { ...remote.tombstones[type] };
      for (const [id, tombstone] of Object.entries(local.tombstones[type])) if (!tombstones[id] || compare(tombstone, tombstones[id]) > 0) tombstones[id] = tombstone;
      out.tombstones[type] = tombstones;
      out[type] = [...records.values()].filter(r => !tombstones[r.id] || compare(r, tombstones[r.id]) > 0).sort((a, b) => {
        if (type === 'categories') {
          const ra = ORDER.indexOf(a.id), rb = ORDER.indexOf(b.id);
          const delta = (ra < 0 ? 100 : ra) - (rb < 0 ? 100 : rb);
          if (delta) return delta;
        }
        return a._createdAt - b._createdAt || a._order - b._order || a.id.localeCompare(b.id);
      });
    }
    return out;
  }
  // Shared definition by stable ID; record-specific dates, notes and minutes stay separate.
  function taskDefinition(state, task) {
    if (!task.templateId) return task;
    const template = state.templates.find(t => t.id === task.templateId);
    if (template) return template;
    const archived = state.tombstones?.templates?.[task.templateId]?.snapshot;
    if (archived?.id === task.templateId && typeof archived.name === 'string' && archived.name.trim()) return archived;
    return { id: task.templateId, name: task.title, category: task.category, iconId: task.iconId, icon: task.icon };
  }
  function create(seed, options = {}) {
    const storage = options.storage || root.localStorage;
    const key = options.key || 'romeo_checkin_v1';
    const actorKey = key + '_device';
    let actor = storage.getItem(actorKey);
    if (!actor) { actor = options.actor || root.crypto.randomUUID(); storage.setItem(actorKey, actor); }
    let current;
    const raw = storage.getItem(key);
    if (raw) {
      try { current = normalize(JSON.parse(raw)); }
      catch { throw new Error('本机数据无法读取，请先保留当前浏览器数据再联系维护者'); }
    } else current = normalize(seed);
    let clock = Math.max(0, ...TYPES.flatMap(type => current[type].map(stamp)));
    const tick = () => clock = Math.max((options.now || Date.now)(), clock + 1);
    function accept(next) { const normalized = normalize(next); storage.setItem(key, JSON.stringify(normalized)); current = normalized; return clone(current); }
    function save(nextInput) {
      const next = normalize(nextInput);
      for (const type of TYPES) {
        const previous = new Map(current[type].map(r => [r.id, r]));
        const nextIds = new Set(next[type].map(r => r.id));
        next.tombstones[type] = { ...current.tombstones[type], ...next.tombstones[type] };
        next[type] = next[type].map((r, i) => {
          const before = previous.get(r.id);
          if (before && JSON.stringify(core(before)) === JSON.stringify(core(r))) return { ...r, _updatedAt: before._updatedAt, _createdAt: before._createdAt, _actor: before._actor, _order: before._order };
          const now = tick();
          return { ...r, _updatedAt: now, _actor: actor, _createdAt: before?._createdAt ?? now, _order: before?._order ?? i };
        });
        for (const [id, before] of previous) if (!nextIds.has(id)) {
          const tombstone = { _updatedAt: tick(), _actor: actor };
          if (type === 'templates') tombstone.snapshot = { id, name: before.name, category: before.category, iconId: before.iconId ?? null, icon: before.icon || '' };
          next.tombstones[type][id] = tombstone;
        }
      }
      return accept(next);
    }
    // Keep cloud timestamps in the local logical clock before the next edit.
    function replace(next) {
      clock = Math.max(clock, ...TYPES.flatMap(type => next[type].map(stamp)), ...TYPES.flatMap(type => Object.values(next.tombstones?.[type] || {}).map(stamp)));
      return accept(next);
    }
    accept(current);
    return { get: () => clone(current), save, replace, actor, key };
  }
  const api = { create, merge, normalize, pack, validate, compare, taskDefinition, validDate };
  root.CheckinStore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
