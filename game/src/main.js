// Solstice Ridge GP — bootstrap and the game loop.
// The loop runs on a fixed 1/60 step so the race plays the same on any
// machine. With ?shot=start|mid|finish the game instead stages one
// deterministic scene from the real race and holds that frame: that is how
// the screenshots in screenshots/ were taken, by this code, in a browser.
import { VIEW } from './config.js';
import { Race } from './race.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || 1);
const race = new Race(seed);
const renderer = new Renderer(canvas);
renderer.snapTo(race.player.x, race.player.y, 0.8);
const input = new Input(canvas);
const sound = new Sound();
input.onFirstGesture = () => sound.unlock();

const STEP = 1 / 60;
let paused = false;

if (params.has('shot')) {
  // Staged screenshot mode: play the real race forward, then hold the frame.
  const cam = stageShot(params.get('shot'), race);
  renderer.draw(race, cam);
  // Keep repainting the same held frame, so a headless capture always lands
  // on the staged scene even if it waits a beat.
  const repaint = () => {
    renderer.draw(race, cam);
    requestAnimationFrame(repaint);
  };
  requestAnimationFrame(repaint);
} else {
  let last = performance.now();
  let acc = 0;
  const frame = (now) => {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;

    if (input.pressed('m')) sound.muted = !sound.muted;
    if (input.pressed('p') && race.state === 'racing') paused = !paused;

    if (race.state === 'title') {
      const click = input.takeClick();
      if ((click && renderer.startButton
        && click.x >= renderer.startButton.x && click.x <= renderer.startButton.x + renderer.startButton.w
        && click.y >= renderer.startButton.y && click.y <= renderer.startButton.y + renderer.startButton.h)
        || input.pressed('enter')) {
        race.startCountdown();
      }
    }
    if (race.state === 'finished' && input.pressed('r')) race.reset();
    if ((race.state === 'racing') && input.pressed('r')) race.resetPlayerToTrack();

    if (!paused) {
      acc += dt;
      while (acc >= STEP) {
        race.update(STEP, input, sound);
        acc -= STEP;
      }
      sound.update(race.player.speed, race.player.skid, race.state === 'racing');
    }
    renderer.draw(race, null);
  };
  requestAnimationFrame(frame);
}
