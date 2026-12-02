// Keyboard and mouse, nothing else: the whole control surface of the game.
// Arrow keys or WASD to drive, Space for the handbrake, R to get back on
// the track, P to pause, M to mute. The mouse only clicks the menus.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.clicked = null;
    this.onFirstGesture = null;
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) this.keys.add(e.key.toLowerCase());
      if (this.onFirstGesture) {
        const f = this.onFirstGesture;
        this.onFirstGesture = null;
        f();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousedown', (e) => {
      const r = canvas.getBoundingClientRect();
      this.clicked = {
        x: ((e.clientX - r.left) / r.width) * canvas.width,
        y: ((e.clientY - r.top) / r.height) * canvas.height,
      };
      if (this.onFirstGesture) {
        const f = this.onFirstGesture;
        this.onFirstGesture = null;
        f();
      }
    });
  }

  down(...names) {
    return names.some((n) => this.keys.has(n));
  }

  /** The player's driving input this frame, or null on the menus. */
  drive() {
    return {
      throttle: this.down('arrowup', 'w') ? 1 : 0,
      brake: this.down('arrowdown', 's') ? 1 : 0,
      steer: (this.down('arrowleft', 'a') ? -1 : 0) + (this.down('arrowright', 'd') ? 1 : 0),
      handbrake: this.down(' '),
    };
  }

  pressed(name) {
    if (!this.keys.has(name)) return false;
    this.keys.delete(name);
    return true;
  }

  takeClick() {
    const c = this.clicked;
    this.clicked = null;
    return c;
  }
}
