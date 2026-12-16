import { RAY_ANGLES } from './engine.js';

// Race geometry and the camera share simulation coordinates. Only the camera
// knows about device pixels. All paint apart from cars and telemetry is cached.
const W = 1000, H = 620;
const cameras = new WeakMap();
const traces = new WeakMap();
const TAU = Math.PI * 2;
const themes = {
  ridge: {
    floor: [14, 40, 35], tint: [12, 29, 19], land: '#284e3e', verge: '#345746',
    canopy: ['#0b2c26', '#103a30', '#1b4a38', '#265c43', '#3d7654'],
    accent: '#99df8b',
  },
  canyon: {
    floor: [52, 31, 29], tint: [51, 27, 17], land: '#7a4d39', verge: '#9e6946',
    canopy: ['#422826', '#603829', '#784833', '#985f3e', '#b78355'],
    accent: '#ffc476',
  },
  harbor: {
    floor: [10, 33, 51], tint: [9, 30, 38], land: '#235368', verge: '#41778a',
    canopy: ['#0a2939', '#143c4d', '#1a4855', '#235d66', '#358086'],
    accent: '#8ce2f4',
  },
};

function surface(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext('2d');
}

function randomStream(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function box(c, color, x, y, w, h) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}

function line(c, path, color, width) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(path);
}

function glow(c, x, y, r, color) {
  const light = c.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, color);
  light.addColorStop(1, color.slice(0, 7) + '00');
  box(c, light, x - r, y - r, 2 * r, 2 * r);
}

function polygon(c, color, vertices) {
  c.beginPath();
  for (const [x, y] of vertices) c.lineTo(x, y);
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

// Project a second, parallel path along the circuit normal. Use a wider
// baseline for estimating bend severity, to avoid jitter on gentle turns.
function roadFrames(points) {
  const n = points.length;
  const frames = points.map(({ x, y }, i) => {
    const a = points[(i + n - 1) % n], b = points[(i + 1) % n];
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    return { x, y, angle, nx: -Math.sin(angle), ny: Math.cos(angle) };
  });
  frames.forEach((f, i) => {
    f.turn = Math.sin(frames[(i + 5) % n].angle - frames[(i + n - 5) % n].angle);
  });
  return frames;
}

function ribbon(frames, offset = 0) {
  const path = new Path2D();
  frames.forEach((f, i) => {
    const d = typeof offset === 'function' ? offset(f, i) : offset;
    path.lineTo(f.x + f.nx * d, f.y + f.ny * d);
  });
  path.closePath();
  return path;
}

// Irregular, layered topography drawn once in world space.
function landscape(c, w, h, theme, random) {
  const map = surface(w, h);
  const pixels = map.createImageData(w, h);
  const field = pixels.data;
  const heights = new Float32Array(w);
  const bands = new Float32Array(w);
  for (let x = 0; x < w; ++x) {
    heights[x] = Math.sin(x * .018) * .18 + Math.cos(x * .033) * .04;
    bands[x] = Math.sin(x * .009) * 60 + 10 * Math.cos(x * .049);
  }
  for (let y = 0, p = 0; y < h; ++y) {
    const level = .5 + .14 * Math.sin(.016 * y) + .043 * Math.cos(.038 * y);
    const shift = Math.sin(y * .021) * 53;
    for (let x = 0; x < w; ++x) {
      const z = level + heights[x] + Math.sin((x + y + shift + bands[x]) * .013) * .19;
      const distance = Math.abs(z * 16 - Math.round(z * 16));
      const relief = Math.max(0, 1 - distance * 13) * 10 + (random() - .5) * 5;
      for (let channel = 0; channel < 3; ++channel) {
        field[p++] = theme.floor[channel] + z * theme.tint[channel] + relief;
      }
      field[p++] = 255;
    }
  }
  map.putImageData(pixels, 0, 0);
  c.drawImage(map.canvas, (W - w) / 2, (H - h) / 2);
}

// Pre-draw a small set of irregular tree crowns and rock formations. Their
// highlights all face the same light source, even as the silhouettes vary.
function scenerySprite(theme, random) {
  const c = surface(112, 112);
  c.translate(56, 56);
  const rock = theme === themes.canyon;
  const colors = theme.canopy;
  glow(c, 8, 10, 46, '#020911cf');
  glow(c, 1, 3, 41, '#010b13d0');
  const levels = rock ? 1 : 3;
  for (let layer = 0; layer < levels; layer++) {
    const num = rock ? 8 : 22;
    const radius = 35 - 9 * layer;
    const points = [];
    const rotation = random() * TAU;
    for (let i = 0; i < num; ++i) {
      const theta = i / num * TAU + rotation;
      const rr = radius * (.78 + .28 * random()) * (rock || i % 2 ? 1 : .62);
      points.push([Math.cos(theta) * rr, Math.sin(theta) * rr]);
    }
    polygon(c, colors[0], points);
    for (let i = 0; i < num; ++i) {
      const a = points[i], b = points[(i + 1) % num];
      const exposure = -(a[0] + a[1] + b[0] + b[1]) / (radius * 3);
      const index = Math.max(0, Math.min(4, Math.round(1.25 + exposure * 1.5 + layer * .58 + random() - .5)));
      polygon(c, colors[index], [[-4, -4], a, b]);
    }
    c.translate(-1, -2);
  }
  return c.canvas;
}

function scatter(c, center, width, w, h, theme, random) {
  // A low-resolution road mask is enough to keep every plant off the tarmac.
  const mask = surface(Math.ceil(w / 3), Math.ceil(h / 3));
  const ox = (w - W) / 2, oy = (h - H) / 2;
  mask.scale(1 / 3, 1 / 3);
  mask.translate(ox, oy);
  mask.lineJoin = 'round';
  line(mask, center, '#fff', width + 48);
  const { data } = mask.getImageData(0, 0, mask.canvas.width, mask.canvas.height);
  const sprites = Array.from({ length: 12 }, () => scenerySprite(theme, random));
  const harbor = theme === themes.harbor;
  const step = theme === themes.canyon ? 16 : 12;
  for (let v = 0; v < h; v += step) {
    for (let u = 0; u < w; u += step) {
      const x = u - ox + step * random(), y = v - oy + step * random();
      const maskIndex = Math.floor((y + oy) / 3) * mask.canvas.width + Math.floor((x + ox) / 3);
      if (data[maskIndex * 4 + 3]) continue;
      const density = .45 + .28 * Math.sin(.025 * x - .016 * y) +
        .28 * Math.sin(.047 * y + .029 * x) + .24 * Math.cos(.062 * x - .042 * y);
      if (harbor && density < .65) {
        box(c, '#9eddf120', x, y, 3 + 11 * random(), .8);
      } else if (random() < density) {
        const d = (1.15 + random() * 1.75) * step;
        c.drawImage(sprites[Math.floor(random() * sprites.length)], x - d / 2, y - d / 2, d, d);
      }
    }
  }
}

function paintRoad(c, track, frames, path, theme, random) {
  const width = track.width, radius = width / 2;
  c.lineJoin = 'round';
  c.lineCap = 'butt';
  // The verge, boundary wall and safety strip wrap both sides of the track.
  for (const [pad, color] of [
    [21, '#030f1666'], [18, theme.land], [16, '#0c2228'], [14.5, '#8fa1a2'],
    [13.5, '#425661'], [12, theme.verge], [7.5, '#15272b'], [6, '#536266'],
    [3, '#233039'], [0, '#b3c3c8'], [-1.7, '#2a333e'], [-5, '#303a45'],
    [-11, '#323c47'], [-18, '#333e49'],
  ]) line(c, path, color, width + pad * 2);

  // A faint rubbered-in racing line cuts the inside of each bend.
  for (const side of [-1, 1]) {
    for (let k = 0; k < 8; ++k) {
      const phase = random() * TAU;
      const tire = ribbon(frames, (f, i) => f.turn * radius * .66 +
        side * 5 + 5 * Math.sin(i / frames.length * TAU * 4 + phase));
      line(c, tire, '#0f192513', 1.5 + random() * 2);
    }
    const fence = ribbon(frames, side * (radius + 15));
    c.setLineDash([1.5, 8]);
    line(c, fence, '#10212bcc', 3);
    c.setLineDash([12, 94]);
    line(c, fence, theme.accent, 2);
    c.setLineDash([]);
    // Kerbs follow the inside apex. White segments underneath the red paint
    // keep the joins solid at small scales.
    const d = side * (radius + 2.4);
    const curb = new Path2D();
    for (let i = 0; i < frames.length; i++) {
      const a = frames[i], b = frames[(i + 1) % frames.length];
      const x = a.x + a.nx * d, y = a.y + a.ny * d;
      if (i === 0 || side * frames[(i + frames.length - 1) % frames.length].turn < .24) curb.moveTo(x, y);
      if (side * a.turn >= .24) curb.lineTo(b.x + b.nx * d, b.y + b.ny * d);
    }
    line(c, curb, '#e1e8df', 6.2);
    c.setLineDash([10, 10]);
    line(c, curb, '#e2524d', 6.2);
    c.setLineDash([]);
  }
  const asphalt = surface(180, 180);
  const img = asphalt.createImageData(180, 180);
  for (let i = 0; i < img.data.length; i += 4) {
    const value = random() > .5 ? 255 : 0;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = value;
    img.data[i + 3] = random() * 10;
  }
  asphalt.putImageData(img, 0, 0);
  line(c, path, c.createPattern(asphalt.canvas, 'repeat'), width);
}

function startGrid(c, track, frames, theme) {
  const r = track.width * .5;
  c.save();
  c.translate(track.start.x, track.start.y);
  c.rotate(track.start.angle);
  const size = (track.width - 4) / 16;
  for (let row = 0; row < 16; row++) {
    for (let col = 0; col < 2; col++) {
      box(c, (row + col) % 2 ? '#dce0dc' : '#111b24', (col - 1) * size, 2 - r + row * size, size + .15, size + .15);
    }
  }
  c.restore();
  const gridCount = Math.min(10, Math.floor(frames.length / 10));
  for (let i = 0; i < gridCount; i++) {
    const f = frames[frames.length - 4 - i * 5];
    c.save();
    c.translate(f.x, f.y);
    c.rotate(f.angle);
    const shift = (i % 2 ? 1 : -1) * r * .42;
    box(c, '#e6efea88', -1, shift - 7, 1.3, 14);
    box(c, '#e6efea88', -11, shift - 7, 11, 1.2);
    box(c, '#e6efea88', -11, shift + 6, 11, 1.2);
    box(c, theme.accent + '99', 3, shift - 2, 1.1, 4);
    c.restore();
  }
}

function paddock(c, track, theme) {
  // The built-in tracks reserve space beside the start. A custom loop may
  // double back into this area, so leave its infield untouched.
  if (!Object.hasOwn(themes, track.id)) return;
  const y = track.start.y - track.width / 2 - 66;
  const x = track.start.x - 28;
  const length = track.id === 'harbor' ? 124 : 176;
  c.save();
  c.translate(x, y);
  box(c, '#07151b80', 1, 5, length + 8, 46);
  box(c, '#28363c', 0, 0, length, 46);
  box(c, '#829398', 0, 42, length, 1);
  for (let i = 4; i < length - 3; i += 12) {
    box(c, '#a1b1b7', i, 33, 1, 9);
    box(c, '#101b24', i + 2, 28, 8, 6);
    box(c, '#bdedff', i + 2, 28, 8, 1.3);
    glow(c, i + 6, 30, 10, '#8bdef044');
  }
  const roof = c.createLinearGradient(0, 0, 0, 26);
  roof.addColorStop(0, '#83939b');
  roof.addColorStop(.15, '#5f727a');
  roof.addColorStop(1, '#344958');
  box(c, roof, -1, 0, length + 1, 26);
  for (let i = 1; i < length; ++i) {
    if (i % 3 === 0) box(c, '#091c2b35', i, 0, .65, 26);
    if (i % 24 === 0) box(c, '#253944', i, 0, 1.2, 26);
  }
  for (let i = 6; i < length - 14; i += 24) {
    box(c, '#1a2b35', i, 7, 13, 8);
    box(c, '#71858a', i, 7, 13, 1);
    box(c, '#425963', i + 1, 9, 10, 5);
  }
  box(c, '#152632', -1, 25, length + 1, 3);
  box(c, theme.accent, 0, 25, length, 1.2);
  c.restore();
}

function floodlights(c, frames, track) {
  const count = Math.round(track.length / 245);
  for (let i = 0; i < count; i++) {
    const f = frames[Math.floor(i * frames.length / count)];
    const side = i === 0 ? 1 : f.turn > 0 ? -1 : 1;
    const d = side * (track.width / 2 + 18);
    c.save();
    c.translate(f.x + f.nx * d, f.y + f.ny * d);
    c.rotate(f.angle);
    glow(c, 0, -side * 20, 63, '#a0d3fc20');
    box(c, '#041221', -7, -3, 14, 6);
    box(c, '#445962', -7, -1, 14, 2);
    glow(c, 0, 0, 23, '#7cceff50');
    for (let x = -5; x <= 5; x += 5) {
      glow(c, x, 0, 7, '#bdefffab');
      box(c, '#edffff', x - 1.5, -1.1, 3, 2.2);
    }
    c.restore();
  }
}

function scenery(track, scale, w, h) {
  const c = surface(Math.ceil(w * scale), Math.ceil(h * scale));
  c.scale(scale, scale);
  c.translate((w - W) / 2, (h - H) / 2);
  const theme = Object.hasOwn(themes, track.id) ? themes[track.id] : themes.ridge;
  const random = randomStream(Math.round(track.length));
  const frames = roadFrames(track.points);
  const center = ribbon(frames);
  landscape(c, w, h, theme, random);
  scatter(c, center, track.width, w, h, theme, random);
  paddock(c, track, theme);
  paintRoad(c, track, frames, center, theme, random);
  startGrid(c, track, frames, theme);
  floodlights(c, frames, track);
  const shade = c.createRadialGradient(500, 310, 290, 500, 310, 620);
  shade.addColorStop(0, '#02081800');
  shade.addColorStop(1, '#030b17a8');
  box(c, shade, (W - w) / 2, (H - h) / 2, w, h);
  return c.canvas;
}

function formulaSprite(paint, leader = false) {
  const c = surface(144, 104);
  c.translate(72, 52);
  c.scale(4, 4);
  if (leader) glow(c, 0, 0, 13, '#c1fa6178');
  box(c, '#09101b', -9, -3, 18, 7);
  for (const side of [-1, 1]) {
    for (const x of [-7, 6]) {
      box(c, '#0c1119', x - 2.4, side * 4.3 - 1.4, 4.8, 2.8);
      box(c, '#7c8899', x - 1.7, side * 4.3 - .4, 3.4, .5);
      box(c, '#090f18', x - 1, Math.min(0, side * 4), 1.5, 4);
    }
  }
  polygon(c, paint, [
    [-10, -1.4], [-5, -2], [-3, -3.5], [3, -3.5], [5, -1.5], [10, -1],
    [10, 1], [5, 1.5], [3, 3.5], [-3, 3.5], [-5, 2], [-10, 1.4],
  ]);
  box(c, '#fcffffac', -4, -2.7, 7, .75);
  box(c, '#112842', -1.5, -1.6, 4.6, 3.2);
  box(c, '#7390a4', 1, -1.25, 1.2, 2);
  box(c, paint, -11, -4.6, 2.4, 9.2);
  box(c, paint, 9.4, -4.8, 1.9, 9.6);
  box(c, '#fff', 9.6, -1, 1.6, 2);
  box(c, '#ff6439', -11.3, -.9, 1.6, 1.8);
  return c.canvas;
}

function drawCar(c, car, sprite, size, alpha) {
  c.save();
  c.globalAlpha = alpha;
  c.translate(car.x, car.y);
  c.rotate(car.angle);
  c.drawImage(sprite, -18 * size, -13 * size, 36 * size, 26 * size);
  c.restore();
}

function rays(c, car) {
  const fan = new Path2D();
  const beams = new Path2D();
  fan.moveTo(car.x, car.y);
  for (let i = 0; i < RAY_ANGLES.length; i++) {
    const a = car.angle + RAY_ANGLES[i], d = car.rays[i];
    const x = car.x + Math.cos(a) * d, y = car.y + Math.sin(a) * d;
    fan.lineTo(x, y);
    beams.moveTo(car.x, car.y);
    beams.lineTo(x, y);
    glow(c, x, y, 7, '#bdff62aa');
    c.beginPath();
    c.arc(x, y, 2.25, 0, TAU);
    c.fillStyle = '#d4ff8b';
    c.fill();
  }
  c.fillStyle = '#b7ff610d';
  c.fill(fan);
  line(c, beams, '#c1fa6128', 3.8);
  line(c, beams, '#d0ff82c9', 1.15);
}

function trace(c, car, isLeader) {
  let points = traces.get(car);
  if (!points) {
    points = [];
    traces.set(car, points);
  }
  const last = points.at(-1);
  if (!last || (last.x - car.x) ** 2 + (last.y - car.y) ** 2 >= 9) {
    points.push({ x: car.x, y: car.y });
    if (points.length > 18) points.shift();
  }
  if (points.length < 2) return;
  const path = new Path2D();
  let tail = points.at(-1), length = 0;
  path.moveTo(tail.x, tail.y);
  for (let i = points.length - 2; i >= 0; i--) {
    const next = points[i];
    length += Math.hypot(next.x - tail.x, next.y - tail.y);
    if (length > (isLeader ? 94 : 56)) break;
    path.lineTo(next.x, next.y);
    tail = next;
  }
  const fade = c.createLinearGradient(car.x, car.y, tail.x, tail.y);
  fade.addColorStop(0, isLeader ? '#c1fa61da' : '#87bcff78');
  fade.addColorStop(1, isLeader ? '#c1fa6100' : '#87bcff00');
  line(c, path, fade, isLeader ? 4 : 2.3);
}

function camera(canvas, track) {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const width = Math.round(canvas.clientWidth * dpr);
  const height = Math.round(canvas.clientHeight * dpr);
  if (!width || !height) return null;
  const prior = cameras.get(canvas);
  if (prior?.track === track && prior.width === width && prior.height === height) return prior;

  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d', { alpha: false });
  c.imageSmoothingQuality = 'high';
  const zoom = Math.min(width / W, height / H);
  // Round the overscan to buckets so a small resize can reuse the same forest.
  // Bound the extent even during a transition through a very narrow element.
  const extent = n => Math.min(2560, Math.ceil((n + 1) / 64) * 64);
  const w = extent(width / zoom), h = extent(height / zoom);
  const resolution = Math.min(3, Math.max(1.5, Math.ceil(2 * zoom) / 2));
  const reuse = prior?.track === track && prior.w === w && prior.h === h &&
    prior.resolution === resolution;
  const backdrop = reuse ? prior.backdrop : scenery(track, resolution, w, h);
  box(c, '#030b17', 0, 0, width, height);
  c.translate((width - W * zoom) / 2, (height - H * zoom) / 2);
  c.scale(zoom, zoom);
  const view = {
    track, c, width, height, backdrop, w, h, resolution,
    leader: prior?.leader ?? formulaSprite('#c1fa61', true),
    rivals: prior?.rivals ?? ['#99cfff', '#b6b3ff', '#91a3ff', '#c4deef'].map(paint => formulaSprite(paint)),
  };
  cameras.set(canvas, view);
  return view;
}

export function renderRace(canvas, track, sim, { sensors = true, trails = true } = {}) {
  const view = camera(canvas, track);
  if (!view) return;
  const { c, backdrop, w, h } = view;
  c.drawImage(backdrop, (W - w) / 2, (H - h) / 2, w, h);
  if (!sim?.leader) return;
  const leader = sim.leader;
  for (const car of sim.cars) {
    if (!car.alive) continue;
    if (trails) trace(c, car, car === leader);
    else traces.delete(car);
  }
  for (let i = 0; i < sim.cars.length; i++) {
    const car = sim.cars[i];
    if (car === leader || !car.alive) continue;
    drawCar(c, car, view.rivals[i % view.rivals.length], .89, .77);
  }
  if (sensors) rays(c, leader);
  glow(c, leader.x, leader.y, 23, '#c1fa6155');
  drawCar(c, leader, view.leader, 1.14, 1);
}
