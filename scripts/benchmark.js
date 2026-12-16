import { Simulation } from '../src/engine.js';
import { TRACKS } from '../src/tracks.js';

const args = process.argv.slice(2);
const generations = Number(args[0] ?? 10);
const seed = Number(args[1] ?? 42);
const population = 48;

if (args.length > 2 || !Number.isSafeInteger(generations) || generations < 1 ||
    !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
  console.error('Usage: node scripts/benchmark.js [generations >= 1] [seed 0..4294967295]');
  process.exit(1);
}

function benchmark(track) {
  const sim = new Simulation(track, { seed, population });
  while (sim.generation <= generations) sim.step();
  const firstLap = sim.history.find(row => row.best === 1);
  return {
    Track: track.id,
    'Gen 1 best': (sim.history[0].best * 100).toFixed(2) + '%',
    'First lap (gen)': firstLap?.generation ?? '—',
    'Fastest lap': firstLap ? sim.best.time.toFixed(2) + ' s' : '—',
  };
}

console.log(`Seed ${seed} · ${population} drivers · ${generations} generations per circuit`);
console.table(TRACKS.map(benchmark));
