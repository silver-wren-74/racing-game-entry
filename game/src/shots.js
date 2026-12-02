// The staged screenshots: each one plays the real race forward from the
// grid for a fixed number of steps, every car driven by the same AI that
// drives the rivals in a live race, so the frame is what a real race looks
// like — never a mock-up — and the same seed always gives the same frame.
import { CIRCUIT } from './track.js';

const STEP = 1 / 60;
const START_SECONDS = 2.0;
const MID_SECONDS = 18;
const FINISH_LIMIT_SECONDS = 260;

function simulate(race, seconds) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    // No human input: race.update hands every car, the player included, to
    // the AI driver, so the staged race is a real race.
    race.update(STEP, null, null);
    if (race.player.finished) break;
  }
}

// The player car needs the autopilot during staging: race.update drives the
// player from input when one is given, so staging passes null and lets the
// AI take the wheel — see race.js: input null means driveAI for everyone.
export function stageShot(name, race) {
  race.reset();
  if (name === 'start') {
    race.goNow();
    simulate(race, START_SECONDS);
    // Wide on the start straight: the chequered line, the pack pulling
    // away, the hairpin ahead, the HUD live.
    return { x: 1050, y: 1360, zoom: 0.7 };
  }
  if (name === 'finish') {
    race.goNow();
    simulate(race, FINISH_LIMIT_SECONDS);
    // The player has crossed the line; the results card is up. Frame the
    // car below the card, still on the asphalt it just raced on.
    const p = race.player;
    return { x: p.x, y: p.y - 370, zoom: 0.7 };
  }
  // Mid-race: lap two, in the pack, through the Esses.
  race.goNow();
  simulate(race, MID_SECONDS);
  const p = race.player;
  return { x: p.x, y: p.y, zoom: 0.95 };
}
