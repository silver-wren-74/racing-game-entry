// One car: its body, its speed and the arcade physics that move it.
// A car is a point with a heading and a velocity split into forward and
// lateral parts, so a slide reads as a slide: the nose points one way while
// the car travels another.
import { PHYSICS, TRACK } from './config.js';
import { CIRCUIT, trackDistance } from './track.js';

export class Car {
  constructor(def, slot) {
    this.def = def;
    this.slot = slot;
    this.x = 0;
    this.y = 0;
    this.angle = 0;
    this.speed = 0;        // forward speed, px/s
    this.lateral = 0;      // sideways slide, px/s
    this.sample = 0;       // nearest centreline sample
    this.offTrack = false;
    this.drifting = false;
    this.steer = 0;
    this.distance = 0;     // distance along the track this lap
    this.total = 0;        // monotonic distance from the start line (negative on the grid)
    this.lap = 1;
    this.checkpoints = 0;  // bitmask of the lap's quarter checkpoints
    this.finished = false;
    this.finishTime = null;
    this.skid = 0;         // how hard the tyres are sliding right now
  }

  reset(x, y, angle, sample) {
    this.x = x;
    this.y = y;
    this.angle = angle;
    this.speed = 0;
    this.lateral = 0;
    this.sample = sample;
    this.offTrack = false;
    this.drifting = false;
    this.distance = 0;
    this.total = 0;
    this.lap = 1;
    this.checkpoints = 0;
    this.finished = false;
    this.finishTime = null;
    this.skid = 0;
  }

  // drive: { throttle 0..1, brake 0..1, steer -1..1, handbrake bool }
  step(dt, drive) {
    const p = PHYSICS;
    this.steer = drive.steer;
    // Steering bites less the faster you go; the handbrake loosens the rear.
    const speedRatio = Math.min(1, Math.abs(this.speed) / p.maxSpeed);
    const steerRate = p.steerLow + (p.steerHigh - p.steerLow) * speedRatio;
    const turn = drive.steer * steerRate * (this.speed >= 0 ? 1 : -1);
    // The tyres only hold so much sideways load: enter a corner too fast
    // and the car washes wide instead of turning. Braking early pays.
    const lateralLoad = Math.abs(this.speed * turn);
    const gripFactor = lateralLoad > p.maxLateralG
      ? Math.max(0.25, p.maxLateralG / lateralLoad)
      : 1;
    this.angle += turn * gripFactor * dt * (drive.handbrake ? 1.35 : 1);
    this.drifting = drive.handbrake || (lateralLoad > p.maxLateralG * 0.92 && Math.abs(this.speed) > 240);

    if (drive.throttle > 0) this.speed += p.accel * drive.throttle * dt;
    if (drive.brake > 0) {
      this.speed -= (this.speed > 20 ? p.brake : p.accel * 0.6) * drive.brake * dt;
    }
    if (drive.throttle <= 0 && drive.brake <= 0) this.speed -= this.speed * 0.35 * dt;
    this.speed = Math.max(-p.reverseMax, Math.min(p.maxSpeed, this.speed));

    // The slide: lateral velocity decays by grip, and the handbrake lets it live.
    const grip = drive.handbrake ? p.driftGrip : p.grip;
    this.lateral -= this.lateral * grip * dt;
    this.lateral += -turn * this.speed * dt * (drive.handbrake ? 0.9 : 0.45);
    this.skid = Math.min(1, Math.abs(this.lateral) / 260 + (this.drifting ? 0.45 : 0));

    const fx = Math.cos(this.angle);
    const fy = Math.sin(this.angle);
    const nx = -fy;
    const ny = fx;
    const vx = fx * this.speed + nx * this.lateral;
    const vy = fy * this.speed + ny * this.lateral;

    let nextX = this.x + vx * dt;
    let nextY = this.y + vy * dt;

    // Where the car is on the track, and what the grass does to it.
    const prevSample = this.sample;
    const near = trackDistance(nextX, nextY, this.sample);
    this.sample = near.index;
    let delta = near.index - prevSample;
    if (delta > CIRCUIT.count / 2) delta -= CIRCUIT.count;
    if (delta < -CIRCUIT.count / 2) delta += CIRCUIT.count;
    this.total += delta * TRACK.sampleStep;
    this.offTrack = near.abs > TRACK.halfWidth - 10;
    if (this.offTrack) {
      this.speed -= this.speed * p.offTrackDrag * dt;
      if (Math.abs(this.speed) > p.offTrackMax) {
        this.speed = Math.sign(this.speed) * p.offTrackMax;
      }
      nextX = this.x + (fx * this.speed + nx * this.lateral) * dt;
      nextY = this.y + (fy * this.speed + ny * this.lateral) * dt;
    }
    // The edge is a soft wall: kiss it, lose speed, slide back on.
    if (near.abs > TRACK.halfWidth + 6) {
      const over = near.abs - (TRACK.halfWidth + 6);
      const sgn = Math.sign(near.signed) || 1;
      const px = -Math.sin(CIRCUIT.samples[this.sample].angle);
      const py = Math.cos(CIRCUIT.samples[this.sample].angle);
      nextX -= px * sgn * over;
      nextY -= py * sgn * over;
      this.speed *= 1 - (1 - p.wallBounce) * 0.5;
      this.lateral *= 0.5;
    }
    this.x = nextX;
    this.y = nextY;
    this.distance = CIRCUIT.samples[this.sample].s;
  }

  /** Whole-race progress: monotonic distance from the start line, so the
   *  grid (behind the line) ranks behind a car that has just crossed it. */
  progress() {
    return this.total;
  }
}
