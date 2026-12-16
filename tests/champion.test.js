import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation, validateGenome } from '../src/engine.js';
import { TRACKS } from '../src/tracks.js';
import { CHAMPION } from '../src/champion.js';

test('the same frozen champion completes all three circuits without further training', () => {
  assert.ok(validateGenome(CHAMPION.genome));
  for (const track of TRACKS) {
    const sim = new Simulation(track, { population: 1, genome: CHAMPION.genome });
    while (sim.generation === 1) sim.step();
    assert.equal(sim.history[0].best, 1, track.id);
    assert.deepEqual(Array.from(sim.best.genome), CHAMPION.genome);
  }
});
