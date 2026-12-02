// The AI driver: every non-player car, and the autopilot that drives the
// player car in the staged screenshots. It aims at a point ahead on the
// racing line, brakes for the corner it can see coming, and keeps the field
// close — a rival that pulls too far ahead eases off, one that falls behind
// finds a little more pace.
import { AI, PHYSICS, TRACK } from './config.js';
import { CIRCUIT, cornerSpeedLimit } from './track.js';

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

export function driveAI(car, player, dt) {
  const { samples, count } = CIRCUIT;
  const speed = Math.abs(car.speed);
  // A short lookahead keeps the car on the centreline through the tight
  // corners: aiming far ahead cuts the corner and runs wide on exit.
  const lookAhead = AI.lookAheadBase + speed * AI.lookAheadSpeed;
  const aheadSteps = Math.max(2, Math.round(lookAhead / TRACK.sampleStep));
  const target = samples[(car.sample + aheadSteps) % count];

  // Each car holds its own lateral slot, so the field spreads across the
  // road instead of stacking on one line.
  const line = car.def.offset * 0.4;
  const nx = -Math.sin(target.angle);
  const ny = Math.cos(target.angle);
  const tx = target.x + nx * line;
  const ty = target.y + ny * line;

  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const steer = Math.max(-1, Math.min(1, angleDiff(wantAngle, car.angle) * 2.2));

  // Brake early for the corner ahead: the speed the tyres will hold there.
  const limit = cornerSpeedLimit(car.sample, AI.cornerLookAhead);
  let targetSpeed = Math.min(PHYSICS.maxSpeed * car.def.skill, limit);

  // Rubber-band: keep the field close for a whole race. A rival ahead of
  // the player eases off a little, one behind finds a little more pace —
  // a small fractional swing, never a reversal of the target speed.
  if (player && car !== player) {
    const gap = player.progress() - car.progress();
    const swing = Math.max(-1, Math.min(1, gap / 100)) * AI.rubberBand;
    targetSpeed *= 1 + swing;
  }

  const throttle = speed < targetSpeed ? 1 : 0;
  const brake = speed > targetSpeed + 12 && speed > 30 ? 1 : 0;
  return { throttle, brake, steer, handbrake: false };
}
