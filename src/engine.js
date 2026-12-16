// Pure fixed-step simulation. Wall-clock time and rendering never enter selection.
export const RAY_ANGLES = Object.freeze([-90, -55, -25, 0, 25, 55, 90].map(d => d * Math.PI / 180));
export const RAY_LENGTH = 165;
export const MAX_SPEED = 200;
export const INPUTS = RAY_ANGLES.length + 1;
export const HIDDEN = 6;
export const OUTPUTS = 2;
const OUTPUT_OFFSET = (INPUTS + 1) * HIDDEN;
export const GENOME_SIZE = OUTPUT_OFFSET + (HIDDEN + 1) * OUTPUTS;

const HZ = 60;
const BODY_RADIUS = 4.5;
const WEIGHT_LIMIT = 8;

export function validateGenome(g) {
  if (!(Array.isArray(g) || ArrayBuffer.isView(g)) || g.length !== GENOME_SIZE) return false;
  for (let i = 0; i < GENOME_SIZE; i++) {
    if (!Number.isFinite(g[i]) || Math.abs(g[i]) > WEIGHT_LIMIT) return false;
  }
  return true;
}

// Mulberry32. Resetting a run with the same seed reproduces the entire population.
function randomSource(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), 1 | state);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function randomGenome(random) {
  const g = new Float64Array(GENOME_SIZE);
  for (let i = 0; i < g.length; i++) g[i] = (2 * random() - 1) * 0.55;
  return g;
}

function mutate(parent, random) {
  const child = parent.slice();
  // Mix local refinement and larger jumps to escape dead ends in tight turns.
  const scale = 0.04 + 0.65 * random() ** 2;
  const rate = 0.12 + random() * 0.36;
  const required = Math.floor(random() * GENOME_SIZE);
  for (let i = 0; i < child.length; i++) {
    if (i !== required && random() >= rate) continue;
    const delta = scale * (random() + random() + random() - 1.5) * 2;
    child[i] = Math.min(WEIGHT_LIMIT, Math.max(-WEIGHT_LIMIT, child[i] + delta));
  }
  return child;
}

function decide(car, track) {
  const { x, y, angle, rays, inputs, hidden, outputs, genome } = car;
  for (let i = 0; i < RAY_ANGLES.length; i++) {
    rays[i] = track.raycast(x, y, angle + RAY_ANGLES[i], RAY_LENGTH);
    inputs[i] = rays[i] / RAY_LENGTH;
  }
  inputs[INPUTS - 1] = car.speed / MAX_SPEED;

  // The genome stores one row per destination neuron, with its bias last.
  let w = 0;
  for (let j = 0; j < HIDDEN; j++) {
    let sum = 0;
    for (let i = 0; i < INPUTS; i++) sum += inputs[i] * genome[w++];
    hidden[j] = Math.tanh(sum + genome[w++]);
  }
  for (let k = 0; k < OUTPUTS; k++) {
    let sum = 0;
    for (let j = 0; j < HIDDEN; j++) sum += hidden[j] * genome[w++];
    outputs[k] = Math.tanh(sum + genome[w++]);
  }
  car.steer = outputs[0];
  car.throttle = outputs[1] = (outputs[1] + 1) * 0.5;
}

function spawn(track, genome) {
  const car = {
    x: track.start.x, y: track.start.y, angle: track.start.angle, speed: 40,
    rays: new Float64Array(RAY_ANGLES.length), inputs: new Float64Array(INPUTS),
    hidden: new Float64Array(HIDDEN), outputs: new Float64Array(OUTPUTS),
    genome, steer: 0, throttle: 0, alive: true, finished: false, progress: 0, time: 0,
    segment: 0, lastS: 0, distance: 0, checkpoint: 0, lastAdvance: 0,
  };
  decide(car, track);
  return car;
}

function advance(car, track, elapsed) {
  // A bounded cruising speed prevents stationary controllers from surviving forever.
  const targetSpeed = 60 + (MAX_SPEED - 60) * car.throttle;
  car.speed += (targetSpeed - car.speed) * (2.3 / HZ);
  const travel = car.speed / HZ;
  // High speed widens the turning circle, so throttle affects cornering too.
  const turningRadius = 32 + 30 * (car.speed / MAX_SPEED) ** 2;
  car.angle += travel * car.steer / turningRadius;
  car.x += Math.cos(car.angle) * travel;
  car.y += Math.sin(car.angle) * travel;

  const p = track.project(car.x, car.y, car.segment);
  if (p.distance + BODY_RADIUS > track.width / 2) {
    car.alive = false;
    return;
  }
  // Unwrap the start seam in both directions. Reversing across it earns no lap.
  let delta = p.s - car.lastS;
  if (delta > track.length / 2) delta -= track.length;
  if (delta < -track.length / 2) delta += track.length;
  if (Math.abs(delta) > travel * 4 + 4) {
    // Disallow jumps between nearby but disconnected stretches of road.
    car.alive = false;
    return;
  }
  car.segment = p.index;
  car.lastS = p.s;
  car.distance += delta;
  if (car.distance > car.checkpoint + 5) {
    car.checkpoint = car.distance;
    car.lastAdvance = elapsed;
  }
  if (car.distance > car.progress * track.length) {
    car.progress = Math.min(1, car.distance / track.length);
    car.time = elapsed;
  }
  car.finished = car.progress >= 1;
  car.alive = !car.finished && elapsed - car.lastAdvance < 1.5 && elapsed < track.length / 48 + 2;
  if (car.alive) decide(car, track);
}

function rank(a, b) {
  return b.progress - a.progress || a.time - b.time;
}

export class Simulation {
  constructor(track, { seed = 42, population = 48, genome = null } = {}) {
    if (!Number.isInteger(population) || population < 1 || population > 1024) {
      throw new RangeError('Population must be an integer between 1 and 1024');
    }
    if (genome !== null && !validateGenome(genome)) throw new TypeError('Invalid genome');
    this.track = track;
    this.population = population;
    this.random = randomSource(seed);
    this.generation = 1;
    this.best = null;
    this.history = [];
    const founder = genome === null ? null : Float64Array.from(genome);
    const genomes = Array.from({ length: population }, (_, i) => {
      if (!founder) return randomGenome(this.random);
      return i === 0 ? founder : mutate(founder, this.random);
    });
    this._start(genomes);
  }

  _start(genomes) {
    this.cars = genomes.map(g => spawn(this.track, g));
    this.alive = this.population;
    this.leader = this.cars[0];
    this.ticks = 0;
    this.elapsed = 0;
  }

  step() {
    this.elapsed = ++this.ticks / HZ;
    let leader = null;
    for (const car of this.cars) {
      if (!car.alive) continue;
      advance(car, this.track, this.elapsed);
      if (!this.best || rank(car, this.best) < 0) {
        // Genomes are immutable during a race. Mutations always use a copy.
        this.best = {
          genome: car.genome, progress: car.progress, time: car.time, generation: this.generation,
        };
      }
      if (!car.alive) this.alive--;
      else if (!leader || rank(car, leader) < 0) leader = car;
    }
    if (leader) this.leader = leader;
    else this._evolve();
  }

  _evolve() {
    const ranked = this.cars.slice().sort(rank);
    this.history.push({
      generation: this.generation,
      best: ranked[0].progress,
      mean: ranked.reduce((sum, car) => sum + car.progress, 0) / ranked.length,
    });
    const genomes = [];
    const elites = Math.max(1, Math.floor(this.population / 16));
    const pool = Math.max(1, Math.ceil(this.population / 4));
    for (let i = 0; i < this.population; i++) {
      if (i < elites) genomes.push(ranked[i].genome);
      else if (this.random() < 0.08) genomes.push(randomGenome(this.random));
      else {
        const index = Math.floor(this.random() ** 2 * pool);
        genomes.push(mutate(ranked[index].genome, this.random));
      }
    }
    this.generation++;
    this._start(genomes);
  }
}
