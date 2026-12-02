// Every sound the game makes is synthesised in code — an engine hum that
// climbs with speed, tyre noise when the car slides, beeps for the lights
// and a little fanfare at the finish. No audio files, no network.
export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.skidGain = null;
  }

  unlock() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 620;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);
      this.engineOsc.start();
      const noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const band = this.ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 900;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      src.connect(band);
      band.connect(this.skidGain);
      this.skidGain.connect(this.ctx.destination);
      src.start();
    } catch {
      this.ctx = null;
    }
  }

  update(speed, skid, racing) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rev = 55 + Math.abs(speed) * 0.32;
    this.engineOsc.frequency.setTargetAtTime(rev, t, 0.06);
    this.engineGain.gain.setTargetAtTime(racing ? 0.05 : 0.015, t, 0.1);
    this.skidGain.gain.setTargetAtTime(Math.min(0.09, skid * 0.09), t, 0.05);
  }

  beep(freq, seconds) {
    if (!this.ctx || this.muted) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'square';
    o.frequency.value = freq;
    o.connect(g);
    g.connect(this.ctx.destination);
    g.gain.setValueAtTime(0.12, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + seconds);
    o.start();
    o.stop(this.ctx.currentTime + seconds);
  }

  fanfare() {
    if (!this.ctx || this.muted) return;
    [523, 659, 784, 1047].forEach((f, i) => {
      setTimeout(() => this.beep(f, 0.3), i * 130);
    });
  }
}
