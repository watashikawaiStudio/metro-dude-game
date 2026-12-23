export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.comp = null;
    this.drive = null;
    this.noiseBuf = null;
    this.muted = false;
    this.volume = 0.72;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineFilt = null;
    this.engineGain = null;
    this.sirenOsc = null;
    this.sirenGain = null;
    this.chopperOsc = null;
    this.chopperNoise = null;
    this.chopperFilt = null;
    this.chopperGain = null;
    this.chopperLfo = null;
    this.chopperLfoGain = null;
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

    // Master dynamics compressor keeps rapid gunfire & explosions punchy without clipping
    this.comp = this.ctx.createDynamicsCompressor();
    this.comp.threshold.value = -10;
    this.comp.knee.value = 14;
    this.comp.ratio.value = 6;
    this.comp.attack.value = 0.002;
    this.comp.release.value = 0.14;

    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.comp.connect(this.master);
    this.master.connect(this.ctx.destination);

    // Pre-baked soft-clipping saturator curve for authentic gunshot crack
    this.drive = this.ctx.createWaveShaper();
    const curve = new Float32Array(512);
    for (let i = 0; i < 512; i++) {
      const x = (i / 255.5) - 1;
      curve[i] = Math.tanh(x * 2.8);
    }
    this.drive.curve = curve;
    this.drive.connect(this.comp);

    // Pre-generate reusable 1.8s broadband noise buffer (zero GC spikes during firefights!)
    const nLen = Math.floor(this.ctx.sampleRate * 1.8);
    this.noiseBuf = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
    const ch = this.noiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0;
    for (let i = 0; i < nLen; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.85 * b0 + w * 0.15;
      b1 = 0.50 * b1 + w * 0.50;
      ch[i] = w * 0.62 + b1 * 0.28 + b0 * 0.10;
    }

    // Multi-harmonic Vehicle / Bike / Boat / Heli Turbine Loop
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
    this.engineGain.connect(this.comp);
    this.engineOsc1.start();
    this.engineOsc2.start();

    // Police Siren Loop
    this.sirenOsc = this.ctx.createOscillator();
    this.sirenOsc.type = 'triangle';
    this.sirenGain = this.ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.sirenOsc.connect(this.sirenGain);
    this.sirenGain.connect(this.comp);
    this.sirenOsc.start();

    // Realistic Helicopter Rotor Blade "Thump-Thump" Loop (AM-modulated filtered noise + sub thrum)
    this.chopperOsc = this.ctx.createOscillator();
    this.chopperOsc.type = 'sawtooth';
    this.chopperNoise = this.ctx.createBufferSource();
    this.chopperNoise.buffer = this.noiseBuf;
    this.chopperNoise.loop = true;
    this.chopperFilt = this.ctx.createBiquadFilter();
    this.chopperFilt.type = 'bandpass';
    this.chopperFilt.frequency.value = 175;
    this.chopperFilt.Q.value = 1.1;
    const cSubFilt = this.ctx.createBiquadFilter();
    cSubFilt.type = 'lowpass';
    cSubFilt.frequency.value = 120;
    this.chopperGain = this.ctx.createGain();
    this.chopperGain.gain.value = 0;
    this.chopperOsc.connect(cSubFilt);
    cSubFilt.connect(this.chopperGain);
    this.chopperNoise.connect(this.chopperFilt);
    this.chopperFilt.connect(this.chopperGain);
    this.chopperGain.connect(this.comp);
    this.chopperOsc.start();
    this.chopperNoise.start();

    // Minigun Electric Rotary Spin Loop
    this.spinOsc = this.ctx.createOscillator();
    this.spinOsc.type = 'sawtooth';
    const spinFilt = this.ctx.createBiquadFilter();
    spinFilt.type = 'bandpass';
    spinFilt.frequency.value = 520;
    this.spinGain = this.ctx.createGain();
    this.spinGain.gain.value = 0;
    this.spinOsc.connect(spinFilt);
    spinFilt.connect(this.spinGain);
    this.spinGain.connect(this.comp);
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

  updateContinuous(time, vehicleMode, speedRatio, sirenVol, chopperVol, minigunSpin = 0, heliRpm = 0) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (vehicleMode === 'heli') {
      // Jet turbine whine scales with collective & airspeed
      const rpm = Math.max(0.25, heliRpm || 0.7);
      const tf = 260 + rpm * 340 + speedRatio * 120;
      this.engineOsc1.frequency.setTargetAtTime(tf, now, 0.06);
      this.engineOsc2.frequency.setTargetAtTime(tf * 1.498, now, 0.06);
      this.engineFilt.frequency.setTargetAtTime(950 + rpm * 900, now, 0.08);
      this.engineGain.gain.setTargetAtTime(0.022 + rpm * 0.026, now, 0.07);
    } else if (vehicleMode) {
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
      this.sirenGain.gain.setTargetAtTime(sirenVol * 0.058, now, 0.05);
    } else {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.08);
    }

    if (chopperVol > 0.01) {
      const bladeHz = 18 + (heliRpm || 0.8) * 24;
      const chopPulse = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(time * bladeHz), 2);
      this.chopperOsc.frequency.setTargetAtTime(34 + (heliRpm || 0.8) * 22, now, 0.025);
      this.chopperFilt.frequency.setTargetAtTime(140 + (heliRpm || 0.8) * 180, now, 0.04);
      this.chopperGain.gain.setTargetAtTime(chopperVol * 0.14 * chopPulse, now, 0.02);
    } else {
      this.chopperGain.gain.setTargetAtTime(0, now, 0.08);
    }

    if (minigunSpin > 0.05) {
      this.spinOsc.frequency.setTargetAtTime(90 + minigunSpin * 280, now, 0.04);
      this.spinGain.gain.setTargetAtTime(minigunSpin * 0.055, now, 0.04);
    } else {
      this.spinGain.gain.setTargetAtTime(0, now, 0.06);
    }
  }

  tone(f0, f1, dur, type = 'sine', vol = 0.14, delay = 0) {
    if (!this.ctx || !this.comp) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, f1), now + dur);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    osc.connect(g);
    g.connect(this.comp);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  noise(dur, vol = 0.18, filterFreq = 1200, filterType = 'lowpass', delay = 0, saturated = false, q = 0.8) {
    if (!this.ctx || !this.noiseBuf) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const offset = Math.random() * Math.max(0.05, this.noiseBuf.duration - dur - 0.05);
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(filterFreq, now);
    if (filterType === 'lowpass') {
      f.frequency.exponentialRampToValueAtTime(Math.max(160, filterFreq * 0.28), now + dur);
    }
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + Math.min(0.004, dur * 0.15));
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    src.connect(f);
    f.connect(g);
    g.connect(saturated && this.drive ? this.drive : this.comp);
    src.start(now, offset, dur + 0.02);
  }

  // Multi-layer Physical Gunshot Synthesizer:
  // 1) Low-end chest punch, 2) Saturated supersonic crack transient,
  // 3) Metallic bolt/slide clack, 4) Urban outdoor reverberant tail!
  fireAcoustic({
    punchF0 = 190, punchF1 = 42, punchDur = 0.09, punchVol = 0.28,
    crackFreq = 2600, crackDur = 0.045, crackVol = 0.34,
    tailFreq = 1250, tailDur = 0.24, tailVol = 0.16,
    mechDelay = 0.042, mechFreq = 2100, mechVol = 0.075,
    pumpRack = false,
  }) {
    if (!this.ctx) return;
    const jitter = 0.96 + Math.random() * 0.08;
    // Layer 1: Chest-thumping sub/mid punch
    this.tone(punchF0 * jitter, punchF1 * jitter, punchDur, 'triangle', punchVol);
    this.tone(punchF0 * 0.55 * jitter, Math.max(22, punchF1 * 0.7), punchDur * 1.25, 'sine', punchVol * 0.72);
    // Layer 2: Saturated supersonic muzzle crack
    this.noise(crackDur, crackVol, crackFreq * jitter, 'bandpass', 0, true, 0.9);
    // Layer 3: Outdoor urban echo tail
    if (tailVol > 0.005) {
      this.noise(tailDur, tailVol, tailFreq, 'lowpass', 0.012, false, 0.65);
    }
    // Layer 4: Crisp mechanical slide/bolt clack
    if (mechVol > 0.005) {
      this.noise(0.026, mechVol, mechFreq * jitter, 'bandpass', mechDelay, false, 3.2);
    }
    // Optional shotgun pump rack ("chk-chk!")
    if (pumpRack) {
      this.noise(0.055, 0.13, 1850, 'bandpass', 0.22, false, 2.4);
      this.tone(540, 320, 0.045, 'square', 0.045, 0.22);
      this.noise(0.055, 0.14, 2400, 'bandpass', 0.34, false, 2.6);
      this.tone(720, 980, 0.045, 'square', 0.05, 0.34);
    }
  }

  uiClick() { this.tone(620, 820, 0.05, 'triangle', 0.07); }
  wheelTick() { this.tone(480, 620, 0.032, 'sine', 0.055); }
  footstep(onDirt = false, sprint = false) {
    this.noise(0.045, sprint ? 0.075 : 0.045, onDirt ? 560 : 980);
    this.tone(onDirt ? 95 : 128, 52, 0.04, 'triangle', sprint ? 0.055 : 0.032);
  }
  warningKlaxon() {
    this.tone(740, 520, 0.18, 'sawtooth', 0.11);
    this.tone(740, 520, 0.18, 'sawtooth', 0.10, 0.21);
  }

  // Distinct High-Impact Acoustics for All 15 Weapons!
  punch() {
    this.noise(0.065, 0.26, 1500, 'lowpass', 0, true);
    this.tone(210, 68, 0.095, 'triangle', 0.26);
  }
  bat() {
    this.tone(360, 118, 0.14, 'triangle', 0.24);
    this.tone(780, 520, 0.11, 'sine', 0.12);
    this.noise(0.09, 0.22, 1300, 'bandpass', 0, false, 1.4);
  }
  pistol() {
    this.fireAcoustic({
      punchF0: 215, punchF1: 48, punchDur: 0.09, punchVol: 0.28,
      crackFreq: 2450, crackDur: 0.042, crackVol: 0.36,
      tailFreq: 1350, tailDur: 0.26, tailVol: 0.15,
      mechDelay: 0.046, mechFreq: 2600, mechVol: 0.09,
    });
  }
  glock() {
    this.fireAcoustic({
      punchF0: 255, punchF1: 62, punchDur: 0.072, punchVol: 0.24,
      crackFreq: 3100, crackDur: 0.034, crackVol: 0.34,
      tailFreq: 1650, tailDur: 0.20, tailVol: 0.13,
      mechDelay: 0.035, mechFreq: 3100, mechVol: 0.085,
    });
  }
  silenced() {
    // Authentic suppressed "pffft-clack!" (compressed gas hiss + crisp slide click)
    this.tone(420, 120, 0.045, 'sine', 0.11);
    this.noise(0.055, 0.16, 1950, 'bandpass', 0, false, 1.8);
    this.noise(0.025, 0.10, 3400, 'highpass', 0.028, false, 1.0);
  }
  magnum() {
    // Thunderous .50 AE Hand Cannon boom with long canyon echo!
    this.fireAcoustic({
      punchF0: 158, punchF1: 30, punchDur: 0.22, punchVol: 0.44,
      crackFreq: 1850, crackDur: 0.075, crackVol: 0.48,
      tailFreq: 1100, tailDur: 0.56, tailVol: 0.26,
      mechDelay: 0.065, mechFreq: 1950, mechVol: 0.11,
    });
  }
  uzi() {
    this.fireAcoustic({
      punchF0: 290, punchF1: 86, punchDur: 0.052, punchVol: 0.20,
      crackFreq: 3450, crackDur: 0.028, crackVol: 0.28,
      tailFreq: 1700, tailDur: 0.14, tailVol: 0.10,
      mechDelay: 0.024, mechFreq: 3500, mechVol: 0.09,
    });
  }
  mp5() {
    this.fireAcoustic({
      punchF0: 240, punchF1: 68, punchDur: 0.062, punchVol: 0.23,
      crackFreq: 2700, crackDur: 0.034, crackVol: 0.30,
      tailFreq: 1450, tailDur: 0.18, tailVol: 0.12,
      mechDelay: 0.030, mechFreq: 2800, mechVol: 0.085,
    });
  }
  shotgun() {
    this.fireAcoustic({
      punchF0: 142, punchF1: 28, punchDur: 0.24, punchVol: 0.45,
      crackFreq: 1400, crackDur: 0.088, crackVol: 0.48,
      tailFreq: 950, tailDur: 0.52, tailVol: 0.26,
      mechDelay: 0.055, mechFreq: 1600, mechVol: 0.07,
      pumpRack: true,
    });
  }
  buckshot() {
    this.fireAcoustic({
      punchF0: 126, punchF1: 24, punchDur: 0.28, punchVol: 0.50,
      crackFreq: 1620, crackDur: 0.095, crackVol: 0.52,
      tailFreq: 1050, tailDur: 0.62, tailVol: 0.30,
      mechDelay: 0.050, mechFreq: 1850, mechVol: 0.10,
      pumpRack: true,
    });
  }
  m4() {
    this.fireAcoustic({
      punchF0: 235, punchF1: 58, punchDur: 0.072, punchVol: 0.28,
      crackFreq: 3150, crackDur: 0.042, crackVol: 0.36,
      tailFreq: 1550, tailDur: 0.28, tailVol: 0.16,
      mechDelay: 0.032, mechFreq: 2950, mechVol: 0.095,
    });
  }
  ak47() {
    // Raw, heavy 7.62x39mm bark with bold metallic bolt clatter
    this.fireAcoustic({
      punchF0: 175, punchF1: 42, punchDur: 0.105, punchVol: 0.36,
      crackFreq: 2100, crackDur: 0.054, crackVol: 0.42,
      tailFreq: 1180, tailDur: 0.36, tailVol: 0.20,
      mechDelay: 0.040, mechFreq: 2250, mechVol: 0.12,
    });
  }
  scar() {
    // High-velocity 7.62 NATO marksman crack + deep bass resonance
    this.fireAcoustic({
      punchF0: 168, punchF1: 34, punchDur: 0.16, punchVol: 0.40,
      crackFreq: 2750, crackDur: 0.064, crackVol: 0.45,
      tailFreq: 1320, tailDur: 0.48, tailVol: 0.24,
      mechDelay: 0.052, mechFreq: 2450, mechVol: 0.11,
    });
  }
  minigunShot() {
    this.fireAcoustic({
      punchF0: 170, punchF1: 52, punchDur: 0.045, punchVol: 0.28,
      crackFreq: 2400, crackDur: 0.032, crackVol: 0.34,
      tailFreq: 1200, tailDur: 0.14, tailVol: 0.11,
      mechDelay: 0.018, mechFreq: 2200, mechVol: 0.06,
    });
  }
  rpg() {
    // Ignition thump + whooshing solid-fuel rocket booster tail
    this.tone(135, 38, 0.28, 'triangle', 0.34);
    this.noise(0.14, 0.38, 1650, 'bandpass', 0, true, 1.1);
    this.noise(0.62, 0.28, 920, 'lowpass', 0.05, false, 0.7);
  }

  playWeapon(sfxKey) {
    if (typeof this[sfxKey] === 'function') this[sfxKey]();
    else this.pistol();
  }

  reload() {
    // 3-stage tactical reload: mag release -> mag seat -> bolt/slide rack!
    this.noise(0.035, 0.10, 2200, 'bandpass', 0.0, false, 3.0);
    this.tone(440, 290, 0.055, 'square', 0.065, 0.0);
    this.noise(0.048, 0.13, 1500, 'bandpass', 0.34, false, 2.2);
    this.tone(320, 480, 0.065, 'triangle', 0.085, 0.34);
    this.noise(0.055, 0.14, 2850, 'bandpass', 0.64, false, 2.8);
    this.tone(680, 1020, 0.075, 'square', 0.075, 0.64);
  }

  wastedSting(busted = false) {
    // Dramatic GTA-style slow-mo low bass impact & haunting chord
    this.tone(busted ? 110 : 92, 26, 1.35, 'sawtooth', 0.28);
    this.tone(busted ? 165 : 138, 38, 1.45, 'triangle', 0.22, 0.04);
    this.noise(0.65, 0.22, 340, 'lowpass', 0, false, 0.7);
  }

  respawnChime() {
    // Bright calm California recovery chord as player walks out of hospital / precinct
    this.tone(392, 392, 0.55, 'sine', 0.09, 0.05);
    this.tone(493.88, 493.88, 0.65, 'sine', 0.08, 0.14);
    this.tone(587.33, 587.33, 0.75, 'triangle', 0.07, 0.24);
  }

  hitTick(headshot = false) {
    if (headshot) {
      this.tone(1850, 2450, 0.075, 'triangle', 0.16);
      this.tone(2600, 1980, 0.09, 'sine', 0.12, 0.045);
    } else {
      this.tone(1380, 880, 0.045, 'triangle', 0.11);
    }
  }
  splat() { this.noise(0.11, 0.16, 720); this.tone(185, 68, 0.09, 'sine', 0.12); }
  explosion() {
    this.noise(0.88, 0.52, 480, 'lowpass', 0, true, 0.7);
    this.tone(118, 20, 0.72, 'sawtooth', 0.36);
    this.noise(0.55, 0.30, 1950, 'bandpass', 0.02, true, 0.8);
  }
  crash() {
    this.noise(0.28, 0.30, 1100, 'lowpass', 0, true);
    this.tone(132, 38, 0.22, 'square', 0.18);
  }
  alarm() {
    this.tone(920, 620, 0.24, 'square', 0.12, 0);
    this.tone(920, 620, 0.24, 'square', 0.12, 0.28);
    this.tone(920, 620, 0.24, 'square', 0.12, 0.56);
  }
  cash() {
    this.tone(880, 880, 0.08, 'sine', 0.13, 0);
    this.tone(1318, 1318, 0.16, 'sine', 0.14, 0.07);
  }
  horn() {
    this.tone(349, 345, 0.28, 'sawtooth', 0.10);
    this.tone(440, 436, 0.28, 'sawtooth', 0.10);
  }
  stunt() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f * 1.02, 0.18, 'triangle', 0.14, i * 0.075));
  }
  bounce() { this.tone(320, 180, 0.06, 'triangle', 0.08); }
}
