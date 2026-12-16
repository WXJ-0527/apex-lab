// Coordinates are in simulation units, independent of canvas resolution.
const WORLD_W = 1000;
const WORLD_H = 620;
const SAMPLE = 5;
const CELL = 2;
const COLS = WORLD_W / CELL + 1;
const ROWS = WORLD_H / CELL + 1;

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Periodic cubic B-spline. Its convex hull property keeps a hand-drawn
// course inside the bounds of the vertices, even at tight corners.
function smooth(controls) {
  const path = [];
  const n = controls.length;
  for (let i = 0; i < n; i++) {
    const a = controls[(i + n - 1) % n];
    const b = controls[i];
    const c = controls[(i + 1) % n];
    const d = controls[(i + 2) % n];
    const steps = Math.ceil(Math.max(distance(a, b), distance(b, c), distance(c, d)) / 2);
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      const w0 = (1 - t) ** 3 / 6;
      const w1 = (4 - 6 * t * t + 3 * t ** 3) / 6;
      const w2 = (1 + 3 * t + 3 * t * t - 3 * t ** 3) / 6;
      const w3 = t ** 3 / 6;
      path.push({
        x: w0 * a.x + w1 * b.x + w2 * c.x + w3 * d.x,
        y: w0 * a.y + w1 * b.y + w2 * c.y + w3 * d.y,
      });
    }
  }
  return path;
}

// Equal arc-length samples make the progress metric independent of how
// densely the control points were placed in different parts of a lap.
function sample(path, width) {
  path.push(path[0]);
  const arc = [0];
  for (let i = 1; i < path.length; i++) {
    arc.push(arc[i - 1] + distance(path[i - 1], path[i]));
  }
  const length = arc.at(-1);
  if (length < 5 * width) throw new Error('赛道太短，请画一个更大的闭环');
  if (length > 6000) throw new Error('赛道太长，请减少弯道');
  const count = Math.round(length / SAMPLE);
  let j = 0;
  return Array.from({ length: count }, (_, i) => {
    const s = i * length / count;
    while (arc[j + 1] <= s) j++;
    const t = (s - arc[j]) / (arc[j + 1] - arc[j]);
    const a = path[j], b = path[j + 1];
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  });
}

function checkClearance(points, width) {
  // Points close in arc length naturally share asphalt. Test separated
  // sections for crossings and hairpins too narrow for this road width.
  const skip = Math.ceil(1.6 * width / SAMPLE);
  for (let i = 0; i < points.length; i++) {
    const { x, y } = points[i];
    if (Math.min(x, WORLD_W - x, y, WORLD_H - y) < width / 2) {
      throw new Error('赛道超出画布，请把控制点往内移动');
    }
    for (let j = i + skip; j < points.length && j <= i + points.length - skip; j++) {
      const dx = x - points[j].x, dy = y - points[j].y;
      if (dx * dx + dy * dy < width * width) {
        throw new Error('赛道有交叉或弯道过窄，请拉开间距');
      }
    }
  }
  // On sharper turns the inside curb folds over itself, and the nearest
  // position along the course can suddenly jump from one side to the other.
  for (let i = 0; i < points.length; i++) {
    const a = points[(i + points.length - 1) % points.length];
    const b = points[i], c = points[(i + 1) % points.length];
    const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
    const cosine = dot / (distance(a, b) * distance(b, c));
    if (cosine < 1 - 2 * (SAMPLE / width) ** 2) {
      throw new Error('弯道过急，请拉开控制点或减小路宽');
    }
  }
}

function buildGeometry(points, radius) {
  const n = points.length;
  let length = 0;
  const segments = points.map(({ x, y }, i) => {
    const b = points[(i + 1) % n];
    const dx = b.x - x, dy = b.y - y;
    const size = Math.hypot(dx, dy);
    if (size < 1) throw new Error('弯道过急，请调整控制点');
    const s = length;
    length += size;
    return { x, y, ux: dx / size, uy: dy / size, size, s };
  });

  // Cache the nearest segment and road clearance at 2-unit grid vertices.
  // A small band outside the asphalt supports interpolation at its edge.
  const nearest = new Int16Array(COLS * ROWS).fill(-1);
  const clearance = new Float32Array(COLS * ROWS).fill(Infinity);
  const pad = radius + 2 * CELL + SAMPLE;
  for (let i = 0; i < n; i++) {
    const { x, y, ux, uy, size } = segments[i];
    const left = Math.max(0, Math.floor((x - pad) / CELL));
    const right = Math.min(COLS - 1, Math.ceil((x + pad) / CELL));
    const top = Math.max(0, Math.floor((y - pad) / CELL));
    const bottom = Math.min(ROWS - 1, Math.ceil((y + pad) / CELL));
    for (let r = top; r <= bottom; r++) {
      const dy = r * CELL - y;
      for (let c = left; c <= right; c++) {
        const dx = c * CELL - x;
        const u = Math.min(size, Math.max(0, ux * dx + uy * dy));
        const d2 = (dx - u * ux) ** 2 + (dy - u * uy) ** 2;
        const k = r * COLS + c;
        if (d2 < clearance[k]) {
          clearance[k] = d2;
          nearest[k] = i;
        }
      }
    }
  }
  for (let k = 0; k < clearance.length; k++) {
    clearance[k] = Math.max(-2 * CELL, radius - Math.sqrt(clearance[k]));
  }

  function project(x, y) {
    const inBounds = x >= 0 && y >= 0 && x <= WORLD_W && y <= WORLD_H;
    const k = Math.round(y / CELL) * COLS + Math.round(x / CELL);
    const center = inBounds && clearance[k] > -2 * CELL ? nearest[k] : -1;
    const start = center < 0 ? 0 : center + n - 2;
    const end = start + (center < 0 ? n : 5);
    let min = Infinity, index = 0, s = 0;
    for (let j = start; j < end; j++) {
      const i = j % n;
      const a = segments[i];
      const dx = x - a.x, dy = y - a.y;
      const u = Math.min(a.size, Math.max(0, dx * a.ux + dy * a.uy));
      const d2 = (dx - u * a.ux) ** 2 + (dy - u * a.uy) ** 2;
      if (d2 < min) {
        min = d2;
        index = i;
        s = a.s + u;
      }
    }
    if (s >= length) return { index: 0, s: 0, distance: Math.sqrt(min) };
    return { index, s, distance: Math.sqrt(min) };
  }

  function contains(x, y) {
    if (!(x >= 0 && x <= WORLD_W && y >= 0 && y <= WORLD_H)) return false;
    const d = clearance[Math.round(y / CELL) * COLS + Math.round(x / CELL)];
    return Math.abs(d) > CELL ? d > 0 : project(x, y).distance <= radius;
  }

  function raycast(x, y, angle, maxDist) {
    const ux = Math.cos(angle), uy = Math.sin(angle);
    let t = 0;
    // March by the clearance to the road edge. Bilinear interpolation is
    // subpixel-accurate on the straights and avoids axis-aligned sensor noise.
    while (t < maxDist) {
      const gx = (x + t * ux) / CELL, gy = (y + t * uy) / CELL;
      if (gx < 0 || gy < 0 || gx >= COLS - 1 || gy >= ROWS - 1) return t;
      const c = gx | 0, r = gy | 0, k = r * COLS + c;
      const fx = gx - c, fy = gy - r;
      const a = clearance[k] * (1 - fx) + clearance[k + 1] * fx;
      const b = clearance[k + COLS] * (1 - fx) + clearance[k + COLS + 1] * fx;
      const d = a * (1 - fy) + b * fy;
      if (d <= 0) return t;
      t += Math.max(0.5, d);
    }
    return maxDist;
  }

  return { length, project, contains, raycast };
}

export function createTrack({
  id = 'custom', name = '自定义赛道', width = 80, controlPoints,
} = {}) {
  if (!Number.isFinite(width) || width < 48 || width > 110) {
    throw new Error('赛道宽度应在 48 到 110 之间');
  }
  if (!Array.isArray(controlPoints) || controlPoints.length > 129) {
    throw new Error('请设置 4 到 128 个控制点');
  }
  const controls = [];
  for (const p of controlPoints) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) ||
        p.x < 0 || p.x > WORLD_W || p.y < 0 || p.y > WORLD_H) {
      throw new Error('控制点必须位于画布内');
    }
    if (!controls.length || distance(controls.at(-1), p) > 1) {
      controls.push({ x: p.x, y: p.y });
    }
  }
  if (controls.length > 1 && distance(controls[0], controls.at(-1)) <= 1) controls.pop();
  if (controls.length < 4 || controls.length > 128) {
    throw new Error('请设置 4 到 128 个不同的控制点');
  }
  const points = sample(smooth(controls), width);
  checkClearance(points, width);
  const prev = points.at(-1), next = points[1];
  const angle = Math.atan2(next.y - prev.y, next.x - prev.x);
  const start = { ...points[0], angle };
  return {
    id, name, width, start, points, controlPoints: controls,
    ...buildGeometry(points, width / 2),
  };
}

function circuit(id, name, width, vertices) {
  return createTrack({ id, name, width, controlPoints: vertices.map(([x, y]) => ({ x, y })) });
}

export const TRACKS = [
  circuit('ridge', '翠岭环道', 86, [
    [385, 529], [535, 529], [723, 529], [842, 495], [932, 344], [911, 188],
    [823, 94], [707, 82], [623, 134], [554, 263], [454, 270], [376, 163],
    [308, 88], [195, 86], [102, 152], [75, 260], [105, 348], [195, 393],
    [222, 507], [273, 529],
  ]),
  circuit('canyon', '赤岩峡谷', 76, [
    [340, 540], [500, 540], [659, 540], [811, 510], [921, 412], [919, 317],
    [845, 275], [712, 376], [618, 295], [681, 206], [854, 184], [836, 65],
    [659, 76], [551, 112], [494, 204], [483, 361], [402, 391], [325, 337],
    [357, 205], [307, 104], [191, 86], [86, 165], [82, 322], [153, 496], [230, 540],
  ]),
  circuit('harbor', '极光港湾', 70, [
    [405, 526], [548, 526], [660, 526], [716, 429], [843, 462], [924, 433],
    [930, 340], [850, 251], [934, 157], [870, 73], [670, 79], [609, 167],
    [695, 293], [591, 370], [487, 321], [462, 193], [389, 87], [231, 80],
    [96, 118], [70, 232], [149, 302], [270, 216], [339, 312], [222, 408],
    [243, 505], [320, 526],
  ]),
];
