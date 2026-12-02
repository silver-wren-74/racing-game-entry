// Everything the eye sees: the terrain, the track, the cars, the particles
// and the HUD — drawn on one canvas, with a camera that chases the player
// and a minimap that keeps the whole circuit readable at a glance.
import { VIEW, TRACK, CORNERS, RACE } from './config.js';
import { CIRCUIT, finishLine } from './track.js';
import { mulberry32 } from './rng.js';

const rng = mulberry32(20261203);

// Decoration scattered once, deterministically: trees that stay off the
// asphalt, tyre stacks guarding the outsides of the corners.
const TREES = [];
const TYRES = [];
{
  const { samples, count } = CIRCUIT;
  for (let i = 0; i < 260; i += 1) {
    const x = rng() * 2600;
    const y = rng() * 1800;
    let clear = true;
    for (let k = 0; k < count; k += 9) {
      const p = samples[k];
      if (Math.hypot(p.x - x, p.y - y) < TRACK.halfWidth + 95) {
        clear = false;
        break;
      }
    }
    if (clear) TREES.push({ x, y, r: 13 + rng() * 12, shade: 0.75 + rng() * 0.4 });
  }
  for (let i = 0; i < count; i += 4) {
    const p = samples[i];
    if (Math.abs(p.curve) > 0.0011) {
      const side = Math.sign(p.curve);
      const nx = -Math.sin(p.angle) * side;
      const ny = Math.cos(p.angle) * side;
      TYRES.push({ x: p.x + nx * (TRACK.halfWidth + 26), y: p.y + ny * (TRACK.halfWidth + 26) });
    }
  }
}

function fmtTime(t) {
  if (t === null || t === undefined) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function kmh(speed) {
  return Math.round(Math.abs(speed) * 0.32);
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 0, zoom: 0.85 };
  }

  /** Chase the player, looking a little way down the road. */
  follow(car, zoom) {
    const look = 90;
    const tx = car.x + Math.cos(car.angle) * look;
    const ty = car.y + Math.sin(car.angle) * look;
    this.cam.x += (tx - this.cam.x) * 0.08;
    this.cam.y += (ty - this.cam.y) * 0.08;
    this.cam.zoom += (zoom - this.cam.zoom) * 0.05;
  }

  snapTo(x, y, zoom) {
    this.cam.x = x;
    this.cam.y = y;
    this.cam.zoom = zoom;
  }

  draw(race, shotCam) {
    const ctx = this.ctx;
    const { width, height } = VIEW;
    ctx.clearRect(0, 0, width, height);
    if (shotCam) this.snapTo(shotCam.x, shotCam.y, shotCam.zoom);
    else this.follow(race.player, race.state === 'racing' ? 0.85 : 0.8);

    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(this.cam.zoom, this.cam.zoom);
    ctx.translate(-this.cam.x, -this.cam.y);
    this.drawTerrain(ctx);
    this.drawTrack(ctx);
    this.drawSkids(ctx, race);
    this.drawSmoke(ctx, race);
    for (const car of [...race.cars].sort((a, b) => a.y - b.y)) this.drawCar(ctx, car, race.cars);
    this.drawConfetti(ctx, race);
    ctx.restore();

    this.drawHud(ctx, race);
    if (race.state === 'title') this.drawTitle(ctx, race);
    if (race.state === 'countdown') this.drawCountdown(ctx, race);
    if (race.state === 'finished') this.drawResults(ctx, race);
  }

  drawTerrain(ctx) {
    ctx.fillStyle = '#20291f';
    ctx.fillRect(-400, -400, 3400, 2600);
    // Mown patches and a dusty infield, so the grass is not one flat slab.
    ctx.fillStyle = 'rgba(255,255,255,0.02)';
    for (let i = 0; i < 90; i += 1) {
      const x = ((i * 613) % 2600) - 100;
      const y = ((i * 997) % 1800) - 100;
      ctx.beginPath();
      ctx.ellipse(x, y, 140, 85, (i % 5) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#2b2417';
    ctx.beginPath();
    ctx.ellipse(1350, 980, 300, 190, 0.3, 0, Math.PI * 2);
    ctx.fill();
    for (const t of TREES) {
      ctx.fillStyle = `rgba(20,60,28,${t.shade})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(60,140,70,0.5)';
      ctx.beginPath();
      ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    // Grandstand blocks snug against the start straight.
    ctx.fillStyle = '#3a3f4a';
    ctx.fillRect(880, 1496, 560, 52);
    ctx.fillStyle = '#4a5060';
    for (let i = 0; i < 8; i += 1) ctx.fillRect(900 + i * 68, 1506, 52, 12);
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('SOLSTICE RIDGE', 920, 1540);
  }

  trackPath(ctx) {
    const { samples, count } = CIRCUIT;
    ctx.beginPath();
    ctx.moveTo(samples[0].x, samples[0].y);
    for (let i = 1; i < count; i += 1) ctx.lineTo(samples[i].x, samples[i].y);
    ctx.closePath();
  }

  drawTrack(ctx) {
    // Asphalt.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    this.trackPath(ctx);
    ctx.strokeStyle = '#33363d';
    ctx.lineWidth = TRACK.halfWidth * 2;
    ctx.stroke();
    this.trackPath(ctx);
    ctx.strokeStyle = '#3a3d45';
    ctx.lineWidth = TRACK.halfWidth * 2 - 14;
    ctx.stroke();
    // Edge lines and the dashed centre line.
    this.trackPath(ctx);
    ctx.strokeStyle = 'rgba(240,240,230,0.85)';
    ctx.lineWidth = 4;
    ctx.setLineDash([]);
    ctx.stroke();
    this.trackPath(ctx);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 34]);
    ctx.stroke();
    ctx.setLineDash([]);
    // Red-white curbs where the track bites.
    const { samples, count } = CIRCUIT;
    for (let i = 0; i < count; i += 1) {
      const p = samples[i];
      if (Math.abs(p.curve) < 0.0009) continue;
      const side = Math.sign(p.curve);
      const nx = -Math.sin(p.angle) * side;
      const ny = Math.cos(p.angle) * side;
      ctx.fillStyle = Math.floor(i / 6) % 2 === 0 ? '#d23b2e' : '#f2ede2';
      ctx.beginPath();
      ctx.arc(p.x + nx * (TRACK.halfWidth - 2), p.y + ny * (TRACK.halfWidth - 2), 7, 0, Math.PI * 2);
      ctx.fill();
    }
    // Tyre stacks on the corner exits.
    for (const t of TYRES) {
      ctx.fillStyle = '#15161a';
      ctx.beginPath();
      ctx.arc(t.x, t.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2a2c33';
      ctx.beginPath();
      ctx.arc(t.x, t.y, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    // The start/finish line: a chequered band across the asphalt.
    const f = finishLine();
    const cols = 8;
    for (let i = 0; i < cols; i += 1) {
      for (let j = 0; j < 2; j += 1) {
        ctx.fillStyle = (i + j) % 2 === 0 ? '#f5f5f0' : '#111';
        const t0 = i / cols;
        const t1 = (i + 1) / cols;
        const x1 = f.x1 + (f.x2 - f.x1) * t0;
        const y1 = f.y1 + (f.y2 - f.y1) * t0;
        const x2 = f.x1 + (f.x2 - f.x1) * t1;
        const y2 = f.y1 + (f.y2 - f.y1) * t1;
        const px = Math.cos(f.angle) * (j === 0 ? -7 : 0);
        const py = Math.sin(f.angle) * (j === 0 ? -7 : 0);
        ctx.beginPath();
        ctx.moveTo(x1 + px, y1 + py);
        ctx.lineTo(x2 + px, y2 + py);
        ctx.lineTo(x2 + px + Math.cos(f.angle) * 7, y2 + py + Math.sin(f.angle) * 7);
        ctx.lineTo(x1 + px + Math.cos(f.angle) * 7, y1 + py + Math.sin(f.angle) * 7);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Corner names, painted on the runoff where a driver would see them,
    // on a dark pill so they read over grass, asphalt or the HUD alike.
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    for (const c of CORNERS) {
      const p = samples[Math.floor(c.at * count)];
      const w = ctx.measureText(c.label).width + 24;
      const lx = p.x - w / 2;
      const ly = p.y - TRACK.halfWidth - 58;
      ctx.fillStyle = 'rgba(10,12,16,0.55)';
      ctx.beginPath();
      ctx.roundRect(lx, ly, w, 32, 8);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(c.label, p.x, ly + 23);
    }
    ctx.textAlign = 'left';
  }

  drawSkids(ctx, race) {
    ctx.strokeStyle = 'rgba(12,12,14,0.5)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (const s of race.skids) {
      ctx.globalAlpha = Math.min(1, s.life / 2);
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  drawSmoke(ctx, race) {
    for (const s of race.smoke) {
      ctx.globalAlpha = 0.35 * (s.life / s.max);
      ctx.fillStyle = '#cfd4da';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * (1.6 - s.life / s.max), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawConfetti(ctx, race) {
    for (const c of race.confetti) {
      ctx.globalAlpha = Math.min(1, c.life / 1.2);
      ctx.fillStyle = c.color;
      ctx.fillRect(c.x - 3, c.y - 2, 6, 4);
    }
    ctx.globalAlpha = 1;
  }

  drawCar(ctx, car, others) {
    const d = car.def;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Soft shadow, so the car sits on the road.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(2, 3, 21, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    // Four wheels, visible from above.
    ctx.fillStyle = '#0c0c0e';
    const wheelY = d.shape === 'open' ? 11 : 10;
    for (const [wx, wy] of [[-11, -wheelY], [11, -wheelY], [-11, wheelY], [11, wheelY]]) {
      ctx.fillRect(wx - 5, wy - 3.5, 10, 7);
    }
    // The body: an open-wheeler is a long nose and a wide rear wing, a coupe
    // is a closed roof — the silhouettes tell the cars apart at a glance.
    ctx.fillStyle = d.color;
    if (d.shape === 'open') {
      ctx.beginPath();
      ctx.moveTo(24, 0);
      ctx.lineTo(10, -7);
      ctx.lineTo(-14, -8);
      ctx.lineTo(-20, -5);
      ctx.lineTo(-20, 5);
      ctx.lineTo(-14, 8);
      ctx.lineTo(10, 7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = d.dark;
      ctx.fillRect(-24, -13, 5, 26);
    } else {
      ctx.beginPath();
      ctx.moveTo(22, -4);
      ctx.quadraticCurveTo(24, 0, 22, 4);
      ctx.lineTo(-18, 8);
      ctx.quadraticCurveTo(-23, 0, -18, -8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = d.dark;
      ctx.fillRect(-22, -11, 4, 22);
    }
    // Cockpit and the driver's number, readable from above.
    ctx.fillStyle = '#101418';
    ctx.beginPath();
    ctx.ellipse(2, 0, 7, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(-6, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(d.number), -6, 0.5);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    // A slide reads without sound: the nose points one way, the smoke and
    // the skid marks say the rest. A little speed shimmer at full chat.
    if (Math.abs(car.speed) > 480) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i += 1) {
        const yy = -10 + i * 10;
        ctx.beginPath();
        ctx.moveTo(-30 - i * 4, yy);
        ctx.lineTo(-44 - i * 4, yy);
        ctx.stroke();
      }
    }
    ctx.restore();
    // Name tag above the car, so the field is people, not coloured blobs —
    // skipped when the pack is nose-to-tail, where the tags would pile up.
    const crowded = others && others.some((o) => o !== car && Math.hypot(o.x - car.x, o.y - car.y) < 70);
    if (!crowded) {
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillText(d.name.toUpperCase(), car.x, car.y - 26);
      ctx.textAlign = 'left';
    }
  }

  drawHud(ctx, race) {
    const { width } = VIEW;
    const p = race.player;
    ctx.textBaseline = 'alphabetic';
    // Top-left: lap and race time.
    ctx.fillStyle = 'rgba(10,12,16,0.62)';
    ctx.fillRect(16, 14, 250, 74);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(`LAP ${Math.min(p.lap, RACE.laps)}/${RACE.laps}`, 30, 46);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.fillText(fmtTime(race.time), 30, 74);
    // Top-centre: position, big enough to read at a glance.
    const pos = race.positionOf(p);
    ctx.fillStyle = 'rgba(10,12,16,0.62)';
    ctx.fillRect(width / 2 - 90, 14, 180, 74);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`P${pos}`, width / 2, 50);
    ctx.font = '16px sans-serif';
    ctx.fillStyle = '#c9d1d9';
    ctx.fillText(`of ${RACE.cars}`, width / 2, 74);
    ctx.textAlign = 'left';
    // Top-right: best lap and last lap.
    ctx.fillStyle = 'rgba(10,12,16,0.62)';
    ctx.fillRect(width - 266, 14, 250, 74);
    ctx.fillStyle = '#c9d1d9';
    ctx.font = '16px sans-serif';
    ctx.fillText('BEST', width - 252, 38);
    ctx.fillText('LAST', width - 252, 70);
    ctx.fillStyle = '#fff';
    ctx.font = '20px sans-serif';
    ctx.fillText(fmtTime(race.bestLap), width - 190, 40);
    ctx.fillText(fmtTime(race.lapTimes.length ? race.lapTimes[race.lapTimes.length - 1] : null), width - 190, 72);
    // Bottom-right: the speed readout, the biggest number on screen.
    ctx.fillStyle = 'rgba(10,12,16,0.62)';
    ctx.fillRect(width - 236, 620, 220, 84);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 52px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(kmh(p.speed)), width - 66, 678);
    ctx.font = '18px sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.fillText('km/h', width - 30, 678);
    ctx.textAlign = 'left';
    if (p.offTrack) {
      ctx.fillStyle = '#ff6b5e';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('OFF TRACK', width - 220, 610);
    }
    // Bottom-left: the minimap — the whole circuit, readable in one look.
    this.drawMinimap(ctx, race);
    // Centre message (FINAL LAP / FINISH).
    if (race.message) {
      ctx.font = 'bold 44px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd166';
      ctx.fillText(race.message, width / 2, 150);
      ctx.textAlign = 'left';
    }
    // Controls hint, out of the way at the bottom centre.
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('↑ accelerate · ↓ brake · ← → steer · SPACE handbrake · R reset · P pause · M mute', width / 2, 706);
    ctx.textAlign = 'left';
  }

  drawMinimap(ctx, race) {
    const x0 = 16;
    const y0 = 566;
    const w = 200;
    const h = 138;
    ctx.fillStyle = 'rgba(10,12,16,0.62)';
    ctx.fillRect(x0, y0, w, h);
    const sx = w / 2600;
    const sy = h / 1800;
    const s = Math.min(sx, sy);
    const ox = x0 + (w - 2600 * s) / 2;
    const oy = y0 + (h - 1800 * s) / 2;
    const { samples, count } = CIRCUIT;
    ctx.beginPath();
    ctx.moveTo(ox + samples[0].x * s, oy + samples[0].y * s);
    for (let i = 1; i < count; i += 1) ctx.lineTo(ox + samples[i].x * s, oy + samples[i].y * s);
    ctx.closePath();
    ctx.strokeStyle = '#8b9096';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#e8e8e8';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.def.color;
      ctx.beginPath();
      ctx.arc(ox + car.x * s, oy + car.y * s, car === race.player ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  drawTitle(ctx, race) {
    const { width, height } = VIEW;
    ctx.fillStyle = 'rgba(8,10,14,0.55)';
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 76px sans-serif';
    ctx.fillText('SOLSTICE RIDGE GP', width / 2, 210);
    ctx.fillStyle = '#fff';
    ctx.font = '28px sans-serif';
    ctx.fillText('Four cars. Three laps. One ridge-top circuit.', width / 2, 258);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#c9d1d9';
    ctx.fillText('Brake early for the hairpin. Carry speed through the Esses.', width / 2, 296);
    ctx.fillText('The field stays close — the win is decided on the last lap.', width / 2, 326);
    // Start button.
    ctx.fillStyle = '#ff7a1a';
    ctx.fillRect(width / 2 - 130, 380, 260, 64);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('START RACE', width / 2, 421);
    ctx.font = '16px sans-serif';
    ctx.fillStyle = '#c9d1d9';
    ctx.fillText('or press ENTER — Arrow keys / WASD to drive, SPACE to drift', width / 2, 480);
    ctx.textAlign = 'left';
    this.startButton = { x: width / 2 - 130, y: 380, w: 260, h: 64 };
  }

  drawCountdown(ctx, race) {
    const { width } = VIEW;
    const cx = width / 2;
    const cy = 300;
    ctx.fillStyle = 'rgba(10,12,16,0.66)';
    ctx.fillRect(cx - 150, cy - 60, 300, 120);
    for (let i = 0; i < 3; i += 1) {
      const lit = race.lights > i;
      ctx.fillStyle = lit ? '#ff3b30' : '#3a3f47';
      ctx.beginPath();
      ctx.arc(cx - 80 + i * 80, cy, 30, 0, Math.PI * 2);
      ctx.fill();
      if (lit) {
        ctx.fillStyle = 'rgba(255,59,48,0.35)';
        ctx.beginPath();
        ctx.arc(cx - 80 + i * 80, cy, 40, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(race.lights < 3 ? 'READY...' : 'GO!', cx, cy + 92);
    ctx.textAlign = 'left';
  }

  drawResults(ctx, race) {
    const { width } = VIEW;
    const p = race.player;
    const pos = race.positionOf(p);
    // A card in the middle, not a blackout: the track and the car that just
    // crossed the line stay visible around it.
    ctx.fillStyle = 'rgba(8,10,14,0.55)';
    ctx.fillRect(0, 0, width, VIEW.height);
    ctx.fillStyle = 'rgba(10,12,16,0.88)';
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(width / 2 - 270, 120, 540, 430, 16);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText(pos === 1 ? 'YOU WIN!' : 'FINISH!', width / 2, 190);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(`P${pos} of ${RACE.cars} — ${fmtTime(p.finishTime)}`, width / 2, 246);
    ctx.font = '22px sans-serif';
    ctx.fillStyle = '#c9d1d9';
    ctx.fillText(`Best lap ${fmtTime(race.bestLap)}`, width / 2, 288);
    const order = [...race.cars].sort((a, b) => b.progress() - a.progress());
    ctx.font = '22px sans-serif';
    order.forEach((car, i) => {
      ctx.fillStyle = car === p ? '#ff7a1a' : '#fff';
      const t = car.finished ? fmtTime(car.finishTime) : 'racing';
      ctx.fillText(`${i + 1}.  ${car.def.name}  #${car.def.number}   ${t}`, width / 2, 340 + i * 34);
    });
    ctx.fillStyle = '#c9d1d9';
    ctx.font = '18px sans-serif';
    ctx.fillText('Press R to race again', width / 2, 520);
    ctx.textAlign = 'left';
  }
}
