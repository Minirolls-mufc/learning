/* Student memory splits are independent of curriculum phonics annotations. */
(function (root) {
  const wordKey = word => String(word || '').replace(/\//g, '').replace(/[‘’]/g, "'").toLowerCase();

  function boundaries(word, values) {
    const length = Array.from(wordKey(word)).length;
    return [...new Set((Array.isArray(values) ? values : [])
      .filter(value => Number.isInteger(value) && value > 0 && value < length))].sort((a, b) => a - b);
  }

  function normalize(raw) {
    return Object.fromEntries(Object.entries(raw || {}).flatMap(([word, record]) => {
      const key = wordKey(word);
      const cuts = Array.isArray(record) ? record.slice(1) : record?.b;
      const time = Array.isArray(record) ? record[0] : record?.t;
      const timestamp = typeof time === 'number' ? time : Date.parse(time);
      if (!key || !Array.isArray(cuts) || !Number.isFinite(new Date(timestamp).getTime())) return [];
      return [[key, { b: boundaries(key, cuts), t: new Date(timestamp).toISOString() }]];
    }));
  }

  function compact(raw) {
    return Object.fromEntries(Object.entries(normalize(raw))
      .map(([word, record]) => [word, [Date.parse(record.t), ...record.b]]));
  }

  function merge(remote, local) {
    const words = new Map(Object.entries(normalize(remote)));
    Object.entries(normalize(local)).forEach(([key, record]) => {
      if (!words.has(key) || record.t >= words.get(key).t) words.set(key, record);
    });
    return Object.fromEntries(words);
  }

  function chunks(word, splits) {
    const letters = Array.from(String(word || '').replace(/\//g, ''));
    const cuts = [...boundaries(word, splits), letters.length];
    let start = 0;
    return cuts.map(end => {
      const chunk = letters.slice(start, end).join('');
      start = end;
      return chunk;
    }).filter(Boolean);
  }

  // Accept upright or diagonal strokes near a gap; loops and underlines are ignored.
  function gapForStroke(points, gaps, wordRect) {
    if (points.length < 2 || !gaps.length) return null;
    const first = points[0], last = points[points.length - 1];
    const dx = Math.abs(last.x - first.x), dy = Math.abs(last.y - first.y);
    const minLength = Math.max(16, wordRect.height * 0.35);
    if (dy < minLength || dy < dx * 0.8) return null;
    let distance = 0;
    for (let i = 1; i < points.length; i++) distance += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    if (distance > Math.hypot(dx, dy) * 1.55) return null;
    const top = Math.min(first.y, last.y), bottom = Math.max(first.y, last.y);
    const middle = wordRect.top + wordRect.height / 2;
    if (top > middle || bottom < middle) return null;
    const ratio = (middle - first.y) / (last.y - first.y);
    const x = first.x + (last.x - first.x) * ratio;
    const nearest = gaps.reduce((best, gap) => Math.abs(gap.x - x) < Math.abs(best.x - x) ? gap : best);
    const tolerance = Math.max(2, Math.min(12, nearest.width * 0.25));
    return Math.abs(nearest.x - x) <= tolerance ? nearest.index : null;
  }

  const api = { wordKey, boundaries, normalize, compact, merge, chunks, gapForStroke };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StudentSplits = api;
})(typeof globalThis === 'object' ? globalThis : this);
