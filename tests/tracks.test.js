import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS, createTrack } from '../src/tracks.js';

const asPoints = pairs => pairs.map(([x, y]) => ({ x, y }));
const rectangle = asPoints([[120, 120], [860, 120], [860, 480], [120, 480]]);

test('built-in paths are closed, uniformly sampled and fully inside the world', () => {
  assert.deepEqual(TRACKS.map(t => t.id), ['ridge', 'canyon', 'harbor']);
  for (const track of TRACKS) {
    const { points, width, start } = track;
    assert.ok(Math.abs(start.angle) < 0.001);
    let s = 0;
    for (const [i, p] of points.entries()) {
      const next = points[(i + 1) % points.length];
      const margin = Math.min(p.x, p.y, 1000 - p.x, 620 - p.y);
      assert.ok(margin >= 30 + width / 2);
      assert.ok(track.contains(p.x, p.y));
      const projection = track.project(p.x, p.y);
      assert.ok(projection.distance < 1e-7);
      assert.ok(Math.abs(projection.s - s) < 1e-7);
      const step = Math.hypot(next.x - p.x, next.y - p.y);
      assert.ok(Math.abs(step - 5) < 0.05);
      s += step;
    }
    assert.equal(s, track.length);
  }
});

test('sensor readings and collision checks agree on both sides of every bend', () => {
  for (const track of TRACKS) {
    const { points, width } = track;
    const radius = width / 2;
    for (const [i, p] of points.entries()) {
      const a = points[(i + points.length - 1) % points.length];
      const b = points[(i + 1) % points.length];
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      for (const dir of [-1, 1]) {
        const ray = angle + dir * Math.PI / 2;
        const offset = d => [p.x + d * Math.cos(ray), p.y + d * Math.sin(ray)];
        assert.ok(track.contains(...offset(radius - 1)));
        assert.ok(!track.contains(...offset(radius + 1)));
        assert.ok(Math.abs(track.raycast(p.x, p.y, ray, 180) - radius) < 1);
        const projection = track.project(...offset(radius * 0.6));
        assert.ok(Math.abs(projection.distance - radius * 0.6) < 0.1);
      }
    }
    const { x, y, angle } = track.start;
    assert.equal(track.raycast(x, y, angle, 120), 120);
    assert.equal(track.raycast(0, 0, angle, 120), 0);
    assert.equal(track.raycast(x, y, angle, 0), 0);
    assert.equal(track.contains(-1, y), false);
    assert.ok(track.project(0, 0).distance > radius);
  }
});

test('custom courses normalize duplicated points and preserve drawing direction', () => {
  const closed = [rectangle[0], ...rectangle, rectangle[0]];
  const track = createTrack({ controlPoints: closed });
  assert.equal(track.width, 80);
  assert.equal(track.id, 'custom');
  assert.deepEqual(track.controlPoints, rectangle);
  assert.notEqual(track.controlPoints[0], rectangle[0]);
  assert.ok(track.contains(track.start.x, track.start.y));
  const reverse = createTrack({ controlPoints: [rectangle[0], ...rectangle.slice(1).reverse()] });
  assert.ok(Math.abs(track.length - reverse.length) < 0.01);
  assert.ok(Math.cos(track.start.angle - reverse.start.angle) < -0.999);
  assert.equal(track.contains(490, 300), false);
});

test('bad controls, short courses, tight bends, clipping and crossings are rejected', () => {
  const draw = (pairs, width = 80) => createTrack({ width, controlPoints: asPoints(pairs) });
  assert.throws(() => createTrack(), /控制点/);
  assert.throws(() => createTrack({ controlPoints: rectangle, width: 0 }), /宽度/);
  assert.throws(() => createTrack({ controlPoints: Array(130).fill(rectangle[0]) }), /控制点/);
  assert.throws(() => draw([[0, 2], [1, 4], [2, 3], [NaN, 4]]), /画布/);
  assert.throws(() => draw([[1, 2], [8, 9], [11, 8], [4, 7]]), /太短/);
  assert.throws(() => draw([[100, 0], [500, 0], [900, 0], [900, 500], [100, 500]]), /画布/);
  assert.throws(() => draw([[200, 100], [800, 500], [800, 100], [200, 500]]), /交叉/);
  assert.throws(() => draw([[150, 80], [250, 180], [850, 180], [650, 350], [100, 550]]), /过急/);
});
