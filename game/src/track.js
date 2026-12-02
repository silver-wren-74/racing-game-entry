// The circuit itself: a closed Catmull-Rom spline through the control
// points, sampled into a dense centreline with a tangent, a curvature and a
// distance-along-track at every sample. Everything else — cars, laps, the
// AI's racing line, the minimap — reads from this one table.
import { TRACK_POINTS, TRACK } from './config.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildCentreline() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const raw = [];
  const steps = 24;
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let k = 0; k < steps; k += 1) raw.push(catmullRom(p0, p1, p2, p3, k / steps));
  }
  // Resample to an even spacing so "distance along track" is honest.
  const spaced = [raw[0]];
  let carry = 0;
  for (let i = 1; i <= raw.length; i += 1) {
    const a = raw[i - 1];
    const b = raw[i % raw.length];
    let d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let x = a[0];
    let y = a[1];
    while (carry + d >= TRACK.sampleStep) {
      const t = (TRACK.sampleStep - carry) / d;
      x += (b[0] - x) * t;
      y += (b[1] - y) * t;
      spaced.push([x, y]);
      d = Math.hypot(b[0] - x, b[1] - y);
      carry = 0;
    }
    carry += d;
  }
  const samples = spaced.map(([x, y], i) => ({ x, y, s: i * TRACK.sampleStep, angle: 0, curve: 0 }));
  const count = samples.length;
  for (let i = 0; i < count; i += 1) {
    const a = samples[(i - 1 + count) % count];
    const b = samples[(i + 1) % count];
    samples[i].angle = Math.atan2(b.y - a.y, b.x - a.x);
  }
  for (let i = 0; i < count; i += 1) {
    const a = samples[(i - 4 + count) % count];
    const b = samples[(i + 4) % count];
    let turn = b.angle - a.angle;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    samples[i].curve = turn / (8 * TRACK.sampleStep);
  }
  return { samples, length: count * TRACK.sampleStep, count };
}

export const CIRCUIT = buildCentreline();

/** The sample nearest (x, y), searched in a window around `hint` so a car
 *  moving along the track never pays a full scan. */
export function nearestSample(x, y, hint) {
  const { samples, count } = CIRCUIT;
  const window = 48;
  let best = hint;
  let bestD = Infinity;
  const scan = (i) => {
    const p = samples[((i % count) + count) % count];
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bestD) {
      bestD = d;
      best = ((i % count) + count) % count;
    }
  };
  for (let k = -window; k <= window; k += 1) scan(hint + k);
  if (bestD > 120 * 120) {
    for (let i = 0; i < count; i += 1) scan(i);
  }
  return best;
}

/** Distance from (x, y) to the centreline, signed: positive outside the
 *  racing direction's left side. Also returns the nearest sample index. */
export function trackDistance(x, y, hint) {
  const i = nearestSample(x, y, hint);
  const p = CIRCUIT.samples[i];
  const dx = x - p.x;
  const dy = y - p.y;
  const side = dx * -Math.sin(p.angle) + dy * Math.cos(p.angle);
  return { index: i, signed: side, abs: Math.abs(side) };
}

/** Where the start/finish line sits: sample 0, square across the track. */
export function finishLine() {
  const p = CIRCUIT.samples[0];
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  const hw = TRACK.halfWidth;
  return { x1: p.x - nx * hw, y1: p.y - ny * hw, x2: p.x + nx * hw, y2: p.y + ny * hw, angle: p.angle };
}

/** The fastest speed the tyres will hold through the corner starting at
 *  sample `index`, looking ahead along the track. The budget is set below
 *  the tyres' absolute limit, so a car holding this speed still has
 *  steering in hand for a nudge or a slide — aiming at the absolute limit
 *  leaves nothing for either and the car runs wide. */
export function cornerSpeedLimit(index, lookAheadPx) {
  let worst = 0;
  const steps = Math.ceil(lookAheadPx / TRACK.sampleStep);
  for (let k = 0; k < steps; k += 1) {
    const c = Math.abs(CIRCUIT.samples[(index + k) % CIRCUIT.count].curve);
    if (c > worst) worst = c;
  }
  if (worst < 0.0004) return Infinity;
  return Math.sqrt(480 / worst);
}

/** Grid slots: two rows behind the finish line, staggered left/right. */
export function gridSlot(slot) {
  const back = 46 + Math.floor(slot / 2) * 52;
  const side = slot % 2 === 0 ? -30 : 30;
  let i = CIRCUIT.count - Math.round(back / TRACK.sampleStep);
  i = ((i % CIRCUIT.count) + CIRCUIT.count) % CIRCUIT.count;
  const p = CIRCUIT.samples[i];
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  return { x: p.x + nx * side, y: p.y + ny * side, angle: p.angle };
}
