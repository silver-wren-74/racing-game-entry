// The race itself: the state machine (title, countdown, racing, finished),
// lap counting through quarter checkpoints and the finish line, positions,
// lap times and the results. No drawing here — render.js reads this.
import { CAR_DEFS, RACE, TRACK } from './config.js';
import { CIRCUIT, gridSlot, trackDistance } from './track.js';
import { Car } from './car.js';
import { driveAI } from './ai.js';
import { mulberry32 } from './rng.js';

const QUARTERS = [0.25, 0.5, 0.75];

export class Race {
  constructor(seed) {
    this.seed = seed;
    this.rng = mulberry32(seed || 1);
    this.cars = CAR_DEFS.map((def, i) => new Car(def, i));
    this.state = 'title';
    this.countdown = 0;
    this.lights = 0;
    this.time = 0;
    this.lapStart = 0;
    this.lapTimes = [];
    this.bestLap = null;
    this.message = null;
    this.messageUntil = 0;
    this.player = this.cars[0];
    this.skids = [];
    this.smoke = [];
    this.confetti = [];
    this.reset();
  }

  reset() {
    this.cars.forEach((car, i) => {
      const slot = gridSlot(i);
      const sample = ((CIRCUIT.count - Math.round((46 + Math.floor(i / 2) * 52) / 8)) % CIRCUIT.count + CIRCUIT.count) % CIRCUIT.count;
      car.reset(slot.x, slot.y, slot.angle, sample);
      // The grid sits behind the line: progress starts negative.
      car.total = -(46 + Math.floor(i / 2) * 52);
    });
    this.state = 'title';
    this.countdown = 0;
    this.lights = 0;
    this.time = 0;
    this.lapStart = 0;
    this.lapTimes = [];
    this.bestLap = null;
    this.message = null;
    this.messageUntil = 0;
    this.skids = [];
    this.smoke = [];
    this.confetti = [];
  }

  startCountdown() {
    this.state = 'countdown';
    this.countdown = 0;
    this.lights = 0;
    this.time = 0;
    this.lapStart = 0;
  }

  // Skip the lights (used by the staged screenshots).
  goNow() {
    this.state = 'racing';
    this.lights = 3;
    this.time = 0;
    this.lapStart = 0;
  }

  positionOf(car) {
    const order = [...this.cars].sort((a, b) => b.progress() - a.progress());
    return order.indexOf(car) + 1;
  }

  update(dt, input, audio) {
    if (this.state === 'countdown') {
      this.countdown += dt;
      this.lights = Math.min(3, Math.floor(this.countdown / RACE.countdownStepSeconds) + 1);
      if (this.countdown >= RACE.countdownStepSeconds * 3) {
        this.state = 'racing';
        if (audio) audio.beep(880, 0.25);
      } else if (this.lights > 0 && this.countdown - dt < (this.lights - 1) * RACE.countdownStepSeconds) {
        if (audio) audio.beep(440, 0.12);
      }
      return;
    }
    if (this.state !== 'racing' && this.state !== 'finished') return;

    if (this.state === 'racing') this.time += dt;

    this.cars.forEach((car) => {
      if (car.finished && car !== this.player) {
        // A finished rival cruises the cool-down lap, out of the way.
        const d = driveAI(car, this.player, dt);
        d.throttle = 0.35;
        car.step(dt, d);
        return;
      }
      const drive = car === this.player && input
        ? input.drive()
        : driveAI(car, this.player, dt);
      const prevSample = car.sample;
      const prevX = car.x;
      const prevY = car.y;
      car.step(dt, drive);
      this.watchLap(car, prevSample);
      if (car.drifting && Math.abs(car.speed) > 180) this.dropSkid(car, prevX, prevY);
      if (car.offTrack && Math.abs(car.speed) > 120) this.dropSmoke(car);
    });

    // The field sorts itself out: bump rivals apart so they cannot stack.
    // A bump never shoves a car off the asphalt: after the push, any car
    // past the edge is pulled back onto it.
    for (let i = 0; i < this.cars.length; i += 1) {
      for (let j = i + 1; j < this.cars.length; j += 1) {
        const a = this.cars[i];
        const b = this.cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.01 && d < 30) {
          const push = (30 - d) / 2;
          const ux = dx / d;
          const uy = dy / d;
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;
        }
      }
    }
    for (const car of this.cars) {
      const near = trackDistance(car.x, car.y, car.sample);
      if (near.abs > TRACK.halfWidth - 8) {
        const over = near.abs - (TRACK.halfWidth - 8);
        const sgn = Math.sign(near.signed) || 1;
        const px = -Math.sin(CIRCUIT.samples[car.sample].angle);
        const py = Math.cos(CIRCUIT.samples[car.sample].angle);
        car.x -= px * sgn * over;
        car.y -= py * sgn * over;
      }
    }

    this.skids = this.skids.filter((s) => (s.life -= dt) > 0);
    this.smoke = this.smoke.filter((s) => (s.life -= dt) > 0);
    this.confetti = this.confetti.filter((s) => (s.life -= dt) > 0);

    if (this.player.finished && this.state === 'racing') {
      this.state = 'finished';
      this.burstConfetti();
      if (audio) audio.fanfare();
    }
    if (this.message && this.time > this.messageUntil) this.message = null;
  }

  watchLap(car, prevSample) {
    const { count, length } = CIRCUIT;
    // Quarter checkpoints, in lap order.
    QUARTERS.forEach((q, i) => {
      const at = Math.floor(q * count);
      if (prevSample < at && car.sample >= at) car.checkpoints |= 1 << i;
    });
    // Crossing the line: the sample wraps from the end of the lap to 0.
    if (prevSample > count * 0.9 && car.sample < count * 0.1) {
      const all = (1 << QUARTERS.length) - 1;
      if ((car.checkpoints & all) === all) {
        car.checkpoints = 0;
        if (car === this.player) {
          const lapTime = this.time - this.lapStart;
          this.lapTimes.push(lapTime);
          if (this.bestLap === null || lapTime < this.bestLap) this.bestLap = lapTime;
          this.lapStart = this.time;
        }
        car.lap += 1;
        if (car === this.player) {
          if (car.lap === RACE.laps) {
            this.message = 'FINAL LAP';
            this.messageUntil = this.time + 2.5;
          }
          if (car.lap > RACE.laps) {
            car.finished = true;
            car.finishTime = this.time;
          }
        } else if (car.lap > RACE.laps && !car.finished) {
          car.finished = true;
          car.finishTime = this.time;
        }
      }
    }
  }

  dropSkid(car, prevX, prevY) {
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    const nx = -fy;
    const ny = fx;
    for (const side of [-9, 9]) {
      this.skids.push({
        x1: prevX + nx * side, y1: prevY + ny * side,
        x2: car.x + nx * side, y2: car.y + ny * side,
        life: 5,
      });
    }
    if (this.skids.length > 500) this.skids.splice(0, this.skids.length - 500);
    if (this.rng() < 0.5) this.dropSmoke(car);
  }

  dropSmoke(car) {
    this.smoke.push({
      x: car.x - Math.cos(car.angle) * 16,
      y: car.y - Math.sin(car.angle) * 16,
      r: 5 + this.rng() * 5,
      life: 0.7,
      max: 0.7,
    });
  }

  burstConfetti() {
    const p = this.player;
    for (let i = 0; i < 160; i += 1) {
      this.confetti.push({
        x: p.x + (this.rng() - 0.5) * 260,
        y: p.y + (this.rng() - 0.5) * 160,
        vx: (this.rng() - 0.5) * 60,
        vy: 20 + this.rng() * 50,
        color: ['#ff7a1a', '#19c2b8', '#ffd166', '#f472b6', '#a3e635'][i % 5],
        life: 2.5 + this.rng(),
        max: 3.5,
      });
    }
  }

  resetPlayerToTrack() {
    const p = this.player;
    const s = CIRCUIT.samples[p.sample];
    p.x = s.x;
    p.y = s.y;
    p.angle = s.angle;
    p.speed = 0;
    p.lateral = 0;
    // Put progress back where the car actually is on the lap.
    p.total = (p.lap - 1) * CIRCUIT.length + s.s;
    if (p.lap === 1 && p.checkpoints === 0 && s.s > CIRCUIT.length * 0.9) p.total -= CIRCUIT.length;
  }
}
