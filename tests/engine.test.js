import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GENOME_SIZE, HIDDEN, INPUTS, MAX_SPEED, RAY_LENGTH, Simulation, validateGenome,
} from '../src/engine.js';
import { TRACKS } from '../src/tracks.js';

// A periodic straight section isolates scoring and collision from track geometry.
function corridor(direction = 1) {
  return {
    start: { x: 0, y: 0, angle: 0 }, length: 180, width: 60,
    project(x, y) {
      return { index: 0, s: ((x * direction) % 180 + 180) % 180, distance: Math.abs(y) };
    },
    raycast() { return RAY_LENGTH; },
  };
}

function runGeneration(sim) {
  const initial = sim.generation;
  const limit = Math.ceil((sim.track.length / 48 + 3) * 60);
  for (let n = 0; n < limit && sim.generation === initial; n++) sim.step();
  assert.equal(sim.generation, initial + 1, 'a race must have a bounded duration');
}

test('genome import validates shape, type and bounds and copies caller data', () => {
  const valid = new Array(GENOME_SIZE).fill(0);
  assert.equal(validateGenome(valid), true);
  assert.equal(validateGenome(Float32Array.from(valid)), true);
  for (const invalid of [null, {}, valid.slice(1), new Array(GENOME_SIZE),
    ...[Infinity, NaN, 8.001, -9, '1'].map(value => [value, ...valid.slice(1)])]) {
    assert.equal(validateGenome(invalid), false);
  }
  assert.throws(() => new Simulation(corridor(), { genome: [] }), TypeError);
  assert.throws(() => new Simulation(corridor(), { population: 0 }), RangeError);
  const sim = new Simulation(corridor(), { population: 1, genome: valid });
  valid[0] = 2;
  assert.equal(sim.leader.genome[0], 0);
});

test('a network reads the rays and produces both steering and throttle', () => {
  const g = new Float64Array(GENOME_SIZE);
  g[0] = 0.75;
  g[(INPUTS + 1) * HIDDEN] = -0.5;
  g[GENOME_SIZE - 1] = 1;
  const sim = new Simulation(corridor(), { population: 1, genome: g });
  const { leader } = sim;
  assert.equal(leader.inputs[0], 1);
  assert.equal(leader.inputs[INPUTS - 1], leader.speed / MAX_SPEED);
  assert.equal(leader.steer, Math.tanh(-0.5 * Math.tanh(0.75)));
  assert.equal(leader.throttle, (1 + Math.tanh(1)) * 0.5);
  sim.step();
  assert.ok(leader.angle < 0);
  assert.ok(sim.best.progress > 0 && sim.best.progress < 1);
  assert.equal(sim.elapsed, 1 / 60);
});

test('a full forward lap is scored once, then replay preserves the controller', () => {
  const sim = new Simulation(corridor(), { population: 1, genome: new Float64Array(GENOME_SIZE) });
  runGeneration(sim);
  assert.deepEqual(sim.history, [{ generation: 1, best: 1, mean: 1 }]);
  assert.equal(sim.best.progress, 1);
  const firstTime = sim.best.time;
  assert.ok(firstTime > sim.track.length / MAX_SPEED);
  runGeneration(sim);
  assert.equal(sim.best.time, firstTime);
  assert.equal(sim.best.generation, 1);
});

test('reversing across the start, jumping ahead or hitting the wall cannot earn a lap', () => {
  const shortcut = corridor();
  shortcut.project = () => ({ index: 0, s: 70, distance: 0 });
  const collision = corridor();
  collision.project = () => ({ index: 0, s: 1, distance: 29 });
  for (const track of [corridor(-1), shortcut, collision]) {
    const sim = new Simulation(track, { population: 1, genome: new Float64Array(GENOME_SIZE) });
    runGeneration(sim);
    assert.equal(sim.history[0].best, 0);
  }
});

test('restarting a seeded run reproduces selection and mutation, including elite retention', () => {
  const options = { population: 12, seed: 42 };
  const a = new Simulation(TRACKS[0], options);
  const b = new Simulation(TRACKS[0], options);
  const c = new Simulation(TRACKS[0], { ...options, seed: 43 });
  assert.notDeepEqual(a.leader.genome, c.leader.genome);
  for (let i = 0; i < 3; i++) {
    const original = a.cars.map(car => Array.from(car.genome).join(','));
    runGeneration(a);
    runGeneration(b);
    assert.deepEqual(a.history, b.history);
    assert.deepEqual(a.cars, b.cars);
    assert.deepEqual(a.leader.genome, a.best.genome);
    assert.ok(a.cars.some(car => !original.includes(Array.from(car.genome).join(','))));
    assert.ok(a.cars.every(car => validateGenome(car.genome)));
    const { best, mean } = a.history[i];
    assert.ok(mean >= 0 && mean <= best && best <= 1);
    if (i) assert.ok(best >= a.history[i - 1].best);
  }
});

test('default training learns a lap on the starter circuit and exports a reproducible driver', () => {
  const sim = new Simulation(TRACKS[0]);
  runGeneration(sim);
  assert.ok(sim.best.progress > 0 && sim.best.progress < 1);
  for (let i = 0; i < 9 && sim.best.progress < 1; i++) runGeneration(sim);
  assert.equal(sim.best.progress, 1);
  const genome = JSON.parse(JSON.stringify(Array.from(sim.best.genome)));
  const replay = new Simulation(TRACKS[0], { population: 1, genome, seed: 33 });
  runGeneration(replay);
  assert.equal(replay.best.progress, 1);
  assert.equal(replay.best.time, sim.best.time);
});
