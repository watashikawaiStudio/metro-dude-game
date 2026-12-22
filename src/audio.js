export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.volume = 0.72;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineFilt = null;
    this.engineGain = null;
    this.sirenOsc = null;
    this.sirenGain = null;
    this.chopperOsc = null;
    this.chopperGain = null;
    this.spinOsc = null;
    this.spinGain = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(this.ctx.destination);

    // Multi-harmonic Vehicle / Bike / Boat Engine Loop
    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc2.type = 'triangle';
    this.engineFilt = this.ctx.createBiquadFilter();
    this.engineFilt.type = 'lowpass';
    this.engineFilt.frequency.value = 340;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc1.connect(this.engineFilt);
    this.engineOsc2.connect(this.engineFilt);
    this.engineFilt.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc1.start();
    this.engineOsc2.start();

    // Police Siren Loop
    this.sirenOsc = this.ctx.createOscillator();
    this.sirenOsc.type = 'triangle';
    this.sirenGain = this.ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.sirenOsc.connect(this.sirenGain);
    this.sirenGain.connect(this.master);
    this.sirenOsc.start();

    // Police Chopper Loop
    this.chopperOsc = this.ctx.createOscillator();
    this.chopperOsc.type = 'sawtooth';
    const cFilt = this.ctx.createBiquadFilter();
    cFilt.type = 'lowpass';
    cFilt.frequency.value = 140;
    this.chopperGain = this.ctx.createGain();
    this.chopperGain.gain.value = 0;
    this.chopperOsc.connect(cFilt);
    cFilt.connect(this.chopperGain);
    this.chopperGain.connect(this.master);
    this.chopperOsc.start();

    // Minigun Electric Rotary Spin Loop
    this.spinOsc = this.ctx.createOscillator();
    this.spinOsc.type = 'sawtooth';
    this.spinGain = this.ctx.createGain();
    this.spinGain.gain.value = 0;
    this.spinOsc.connect(this.spinGain);
    this.spinGain.connect(this.master);
    this.spinOsc.start();
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master && !this.muted) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) {
      this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  updateContinuous(time, vehicleMode, speedRatio, sirenVol, chopperVol, minigunSpin = 0) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (vehicleMode) {
      let baseF = 54, spanF = 132, filtF = 340;
      if (vehicleMode === 'moto') { baseF = 88; spanF = 240; filtF = 620; }
      else if (vehicleMode === 'sport') { baseF = 68; spanF = 195; filtF = 480; }
      else if (vehicleMode === 'boat') { baseF = 42; spanF = 95; filtF = 220; }
      const f = baseF + speedRatio * spanF;
      this.engineOsc1.frequency.setTargetAtTime(f, now, 0.05);
      this.engineOsc2.frequency.setTargetAtTime(f * (vehicleMode === 'moto' ? 1.5 : 0.502), now, 0.05);
      this.engineFilt.frequency.setTargetAtTime(filtF + speedRatio * 360, now, 0.06);
      this.engineGain.gain.setTargetAtTime(0.052 + speedRatio * 0.055, now, 0.06);
    } else {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
    }
    if (sirenVol > 0.01) {
      const wail = 640 + Math.sin(time * 5.8) * 240;
      this.sirenOsc.frequency.setTargetAtTime(wail, now, 0.03);
      this.sirenGain.gain.setTargetAtTime(sirenVol * 0.065, now, 0.05);
    } else {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.08);
    }
    if (chopperVol > 0.01) {
      this.chopperOsc.frequency.setTargetAtTime(44 + Math.sin(time * 32) * 14, now, 0.02);
      this.chopperGain.gain.setTargetAtTime(chopperVol * 0.08 * (0.65 + 0.35 * Math.sin(time * 28)), now, 0.03);
    } else {
      this.chopperGain.gain.setTargetAtTime(0, now, 0.08);
    }
    if (minigunSpin > 0.05) {
      this.spinOsc.frequency.setTargetAtTime(90 + minigunSpin * 260, now, 0.04);
      this.spinGain.gain.setTargetAtTime(minigunSpin * 0.045, now, 0.04);
    } else {
      this.spinGain.gain.setTargetAtTime(0, now, 0.06);
    }
  }

  tone(f0, f1, dur, type = 'sine', vol = 0.14) {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  noise(dur, vol = 0.18, lowpass = 1200) {
    if (!this.ctx || !this.master) return;
    const len = Math.max(64, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lowpass;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start();
  }

  uiClick() { this.tone(620, 820, 0.05, 'triangle', 0.07); }
  wheelTick() { this.tone(480, 620, 0.032, 'sine', 0.055); }
  footstep(onDirt = false, sprint = false) {
    this.noise(0.045, sprint ? 0.075 : 0.045, onDirt ? 560 : 920);
    this.tone(onDirt ? 95 : 125, 55, 0.04, 'triangle', sprint ? 0.05 : 0.03);
  }
  warningKlaxon() {
    this.tone(740, 520, 0.18, 'sawtooth', 0.11);
    setTimeout(() => this.tone(740, 520, 0.18, 'sawtooth', 0.10), 210);
  }

  // Distinct Acoustics for All 15 Weapons!
  punch() { this.noise(0.07, 0.24, 1800); this.tone(240, 82, 0.09, 'triangle', 0.20); }
  bat() { this.tone(310, 92, 0.16, 'square', 0.19); this.noise(0.08, 0.18, 1050); }
  pistol() { this.noise(0.10, 0.25, 2500); this.tone(230, 54, 0.085, 'sawtooth', 0.16); }
  glock() { this.noise(0.08, 0.23, 3000); this.tone(290, 74, 0.068, 'sawtooth', 0.14); }
  silenced() { this.noise(0.055, 0.11, 1400); this.tone(520, 140, 0.05, 'sine', 0.08); }
  magnum() { this.noise(0.24, 0.38, 2100); this.tone(175, 36, 0.20, 'sawtooth', 0.30); }
  uzi() { this.noise(0.055, 0.18, 3600); this.tone(390, 120, 0.042, 'square', 0.10); }
  mp5() { this.noise(0.065, 0.21, 2800); this.tone(320, 96, 0.05, 'sawtooth', 0.12); }
  shotgun() { this.noise(0.28, 0.36, 1450); this.tone(155, 34, 0.22, 'sawtooth', 0.28); }
  buckshot() { this.noise(0.32, 0.42, 1680); this.tone(135, 30, 0.26, 'sawtooth', 0.32); }
  m4() { this.noise(0.070, 0.23, 3200); this.tone(310, 90, 0.055, 'sawtooth', 0.14); }
  ak47() { this.noise(0.095, 0.27, 2350); this.tone(215, 62, 0.082, 'sawtooth', 0.19); }
  scar() { this.noise(0.15, 0.32, 2900); this.tone(250, 48, 0.13, 'sawtooth', 0.24); }
  minigunShot() { this.noise(0.045, 0.22, 2700); this.tone(185, 68, 0.04, 'sawtooth', 0.15); }
  rpg() { this.noise(0.38, 0.24, 1150); this.tone(140, 68, 0.30, 'sawtooth', 0.16); }

  playWeapon(sfxKey) {
    if (typeof this[sfxKey] === 'function') this[sfxKey]();
    else this.pistol();
  }

  reload() {
    this.tone(420, 310, 0.07, 'square', 0.08);
    setTimeout(() => this.tone(680, 960, 0.09, 'square', 0.09), 220);
  }
  hitTick(headshot = false) {
    if (headshot) {
      this.tone(1800, 2300, 0.075, 'triangle', 0.15);
      setTimeout(() => this.tone(2500, 1950, 0.09, 'sine', 0.11), 45);
    } else {
      this.tone(1380, 880, 0.045, 'triangle', 0.10);
    }
  }
  splat() { this.noise(0.11, 0.15, 720); this.tone(185, 68, 0.09, 'sine', 0.11); }
  explosion() {
    this.noise(0.75, 0.42, 460);
    this.tone(112, 22, 0.62, 'sawtooth', 0.32);
    this.noise(0.45, 0.24, 1800);
  }
  crash() { this.noise(0.24, 0.26, 980); this.tone(128, 42, 0.2, 'square', 0.15); }
  alarm() {
    this.tone(920, 620, 0.26, 'square', 0.13);
    setTimeout(() => this.tone(920, 620, 0.26, 'square', 0.13), 290);
    setTimeout(() => this.tone(920, 620, 0.26, 'square', 0.13), 580);
  }
  cash() {
    this.tone(880, 880, 0.08, 'sine', 0.13);
    setTimeout(() => this.tone(1318, 1318, 0.16, 'sine', 0.14), 70);
  }
  horn() {
    this.tone(349, 345, 0.28, 'sawtooth', 0.10);
    this.tone(440, 436, 0.28, 'sawtooth', 0.10);
  }
  stunt() {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, f * 1.02, 0.18, 'triangle', 0.14), i * 75));
  }
  bounce() { this.tone(320, 180, 0.06, 'triangle', 0.08); }
}
