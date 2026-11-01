const assert = require('node:assert/strict');
const test = require('node:test');
const Splits = require('../js/student-splits.js');

test('student chunks preserve spelling, apostrophes and explicit unsplit choices', () => {
  assert.deepEqual(Splits.chunks('yes/ter/day', [3, 6]), ['yes', 'ter', 'day']);
  assert.deepEqual(Splits.chunks('yesterday', []), ['yesterday']);
  assert.deepEqual(Splits.chunks("they're", [4]), ['they', "'re"]);
  assert.deepEqual(Splits.boundaries('house', [0, 1, 1, 3, 5, 9, '2', -1]), [1, 3]);
});

test('normalization deduplicates word identities and strips all pen data', () => {
  const normalized = Splits.normalize({
    'Th/ere': { b: [2], t: '2026-11-01T12:00:00Z', marks: [{ x: 1, y: 2 }] },
    'they’re': { b: [], t: '2026-11-01T12:00:00Z' },
    invalid: { b: [1], t: 'invalid' },
    missing: {}
  });
  assert.deepEqual(Object.keys(normalized), ['there', "they're"]);
  assert.deepEqual(normalized.there, { b: [2], t: '2026-11-01T12:00:00.000Z' });
  assert.deepEqual(normalized["they're"].b, []);
});

test('newer local splits survive cloud restore and newer remote splits win', () => {
  const old = { b: [3], t: '2026-11-01T10:00:00.000Z' };
  const recent = { b: [], t: '2026-11-01T11:00:00.000Z' };
  assert.deepEqual(Splits.merge({ yesterday: old }, { yesterday: recent }).yesterday, recent);
  assert.deepEqual(Splits.merge({ yesterday: recent }, { yesterday: old }).yesterday, recent);
  assert.deepEqual(Splits.merge({}, { yesterday: recent }).yesterday, recent);
});

test('compact cloud records round-trip without dropping explicit unsplit choices', () => {
  const words = Splits.normalize({
    yesterday: { b: [3, 6], t: '2026-11-01T12:00:00.000Z' },
    house: { b: [], t: '2026-11-01T12:00:00.001Z' }
  });
  assert.deepEqual(Splits.normalize(Splits.compact(words)), words);
  assert.deepEqual(Splits.compact(words).house, [1793534400001]);
});

test('split gestures snap vertical and slanted lines but reject letters, loops and underlines', () => {
  const gaps = [{ index: 1, x: 40, width: 40 }, { index: 2, x: 80, width: 40 }];
  const rect = { top: 50, height: 80 };
  const stroke = (x1, y1, x2, y2) => [{ x: x1, y: y1 }, { x: x2, y: y2 }];
  assert.equal(Splits.gapForStroke(stroke(40, 40, 40, 140), gaps, rect), 1);
  assert.equal(Splits.gapForStroke(stroke(76, 130, 84, 50), gaps, rect), 2);
  assert.equal(Splits.gapForStroke(stroke(0, 50, 80, 130), gaps, rect), 1);
  assert.equal(Splits.gapForStroke(stroke(60, 40, 60, 140), gaps, rect), null);
  assert.equal(Splits.gapForStroke(stroke(10, 130, 90, 130), gaps, rect), null);
  assert.equal(Splits.gapForStroke(stroke(40, 5, 40, 35), gaps, rect), null);
  assert.equal(Splits.gapForStroke(stroke(40, 88, 40, 94), gaps, rect), null);
  assert.equal(Splits.gapForStroke([{ x: 40, y: 40 }, { x: 100, y: 90 }, { x: 0, y: 90 }, { x: 40, y: 140 }], gaps, rect), null);
});
