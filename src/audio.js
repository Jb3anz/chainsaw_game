// Procedural Web Audio sound engine for Chainsaw Cut
// Zero external dependencies; unlocks automatically on first user gesture.

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;
    this.idleOsc = null;
    this.idleGain = null;
    this.idleLfo = null;
    this.started = false;
    this.intensity = 0; // last requested engine intensity (restored on unmute)
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      // master bus: a limiter-style compressor so stacked slices / explosions never clip, then a trim
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.22;
      const trim = this.ctx.createGain(); trim.gain.value = 0.9;
      comp.connect(trim); trim.connect(this.ctx.destination);
      this.out = comp;
      this._createNoiseBuffer();
      this._setupIdleEngine();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.started = true;
  }

  setMuted(muted) {
    this.muted = muted;
    // Re-apply the *current* intensity (0 on menus) instead of forcing the drone on.
    this.setEngineIntensity(this.intensity);
    if (this.musicGain && this.ctx) this.musicGain.gain.setTargetAtTime(muted ? 0 : 0.6, this.ctx.currentTime, 0.05);
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _createNoiseBuffer() {
    const length = Math.floor(this.ctx.sampleRate * 1.2);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  _setupIdleEngine() {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(48, t);
    const sub = this.ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.setValueAtTime(24, t);
    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.35, t);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(160, t);
    filter.Q.setValueAtTime(3.2, t);

    // Two-stroke "purr": amplitude chug whose rate climbs with the revs
    const chug = this.ctx.createGain();
    chug.gain.setValueAtTime(0.72, t);
    const chugLfo = this.ctx.createOscillator();
    chugLfo.type = 'sine';
    chugLfo.frequency.setValueAtTime(14, t);
    const chugDepth = this.ctx.createGain();
    chugDepth.gain.setValueAtTime(0.28, t);
    chugLfo.connect(chugDepth);
    chugDepth.connect(chug.gain);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, t);

    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(11, t);
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.setValueAtTime(6, t);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    osc.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    filter.connect(chug);
    chug.connect(gain);
    gain.connect(this.out);

    osc.start(t);
    sub.start(t);
    lfo.start(t);
    chugLfo.start(t);

    this.idleOsc = osc;
    this.idleSub = sub;
    this.idleFilter = filter;
    this.idleGain = gain;
    this.idleLfo = lfo;
    this.chugLfo = chugLfo;
  }

  setEngineIntensity(intensity) {
    // intensity: 0 = off/menu, 0.25 = idle, 1 = mid-air rev, 1.3 = bonus frenzy
    this.intensity = intensity;
    if (!this.ctx || !this.idleGain) return;
    const t = this.ctx.currentTime;
    if (this.muted || intensity <= 0.01) {
      this.idleGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }
    const targetFreq = 44 + intensity * 68;
    const targetFilter = 140 + intensity * 520;
    const targetVol = 0.012 + intensity * 0.028;
    this.idleOsc.frequency.setTargetAtTime(targetFreq, t, 0.05);
    this.idleFilter.frequency.setTargetAtTime(targetFilter, t, 0.05);
    this.idleGain.gain.setTargetAtTime(targetVol, t, 0.06);
    if (this.idleSub) this.idleSub.frequency.setTargetAtTime(targetFreq * 0.5, t, 0.05);
    if (this.chugLfo) this.chugLfo.frequency.setTargetAtTime(11 + intensity * 20, t, 0.08);
  }

  playClick() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(860, t + 0.06);
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  playLaunch(power = 0.6) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;

    // Whoosh noise
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(240 + power * 180, t);
    filter.frequency.exponentialRampToValueAtTime(1150, t + 0.14);
    filter.frequency.exponentialRampToValueAtTime(280, t + 0.3);
    filter.Q.setValueAtTime(2.0, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(0.14, t + 0.05);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    noise.connect(filter).connect(ng).connect(this.out);
    noise.start(t);
    noise.stop(t + 0.32);

    // Saw rev chirp
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, t);
    osc.frequency.exponentialRampToValueAtTime(195 + power * 90, t + 0.11);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.28);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(700, t);
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.29);
    osc.connect(lp).connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  playSlice(combo = 1, isGolden = false) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    // Smooth pentatonic ASMR harmonic scale — feels musical and hypnotic when shredding a stack!
    const pentatonic = [1.0, 1.122, 1.26, 1.498, 1.682, 2.0, 2.245, 2.52, 2.997, 3.364, 3.78];
    const pitchScale = pentatonic[Math.min(pentatonic.length - 1, Math.max(0, combo - 1))];
    this._chainsawRip(t, pitchScale);

    // Crisp woody ASMR crunch noise
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1150 * pitchScale, t);
    bp.frequency.exponentialRampToValueAtTime(520, t + 0.13);
    bp.Q.setValueAtTime(1.8, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.20, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    noise.connect(bp).connect(ng).connect(this.out);
    noise.start(t);
    noise.stop(t + 0.15);

    // Warm resonant wooden marimba pop
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const base = isGolden ? 392 : 293.66;
    osc.frequency.setValueAtTime(base * pitchScale, t);
    osc.frequency.exponentialRampToValueAtTime(base * 0.92 * pitchScale, t + 0.15);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    osc.connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.2);

    // Soft bright harmonic overtone sparkle
    const ch = this.ctx.createOscillator();
    ch.type = 'triangle';
    ch.frequency.setValueAtTime((isGolden ? 1046 : 587.33) * pitchScale, t + 0.01);
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(isGolden ? 0.10 : 0.045, t + 0.01);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    ch.connect(cg).connect(this.out);
    ch.start(t + 0.01);
    ch.stop(t + 0.19);
  }

  // "brrr-THWACK": chattering saw buzz, then a woody crack and a thump
  _chainsawRip(t, ps) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(120 * Math.min(ps, 1.5), t);
    osc.frequency.exponentialRampToValueAtTime(70, t + 0.13);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(760, t);
    bp.Q.setValueAtTime(1.1, t);
    const g = this.ctx.createGain();
    for (let i = 0; i < 8; i++) g.gain.setValueAtTime(i % 2 ? 0.035 : 0.12, t + i * 0.014);
    g.gain.setValueAtTime(0.1, t + 0.112);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(bp).connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.17);

    const tw = t + 0.11; // THWACK
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1700, tw);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.24, tw);
    ng.gain.exponentialRampToValueAtTime(0.001, tw + 0.06);
    noise.connect(hp).connect(ng).connect(this.out);
    noise.start(tw);
    noise.stop(tw + 0.07);

    const th = this.ctx.createOscillator();
    th.type = 'sine';
    th.frequency.setValueAtTime(160, tw);
    th.frequency.exponentialRampToValueAtTime(52, tw + 0.1);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.22, tw);
    tg.gain.exponentialRampToValueAtTime(0.001, tw + 0.12);
    th.connect(tg).connect(this.out);
    th.start(tw);
    th.stop(tw + 0.13);
  }

  // Engine stalling on a whiff
  playSputter() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(96, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.55);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(320, t);
    const g = this.ctx.createGain();
    [[0, 0.12], [0.07, 0.01], [0.13, 0.1], [0.2, 0.01], [0.3, 0.08], [0.36, 0.01], [0.47, 0.05]].forEach(([dt, v]) => g.gain.setValueAtTime(v, t + dt));
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
    osc.connect(lp).connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.6);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.09, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    noise.connect(bp).connect(ng).connect(this.out);
    noise.start(t);
    noise.stop(t + 0.32);
  }

  // ---------- Light upbeat background loop (scheduled ahead of time, no assets) ----------
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.muted ? 0 : 0.6;
    this.musicGain.connect(this.out);
    this.musicStep = 0;
    this.musicNext = this.ctx.currentTime + 0.15;
    this.musicTimer = setInterval(() => this._musicTick(), 80);
  }

  stopMusic() {
    if (!this.musicOn) return;
    this.musicOn = false;
    clearInterval(this.musicTimer);
    const g = this.musicGain;
    if (g && this.ctx) {
      g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      setTimeout(() => { try { g.disconnect(); } catch (e) {} }, 900);
    }
  }

  _musicTick() {
    if (!this.ctx || !this.musicOn) return;
    const now = this.ctx.currentTime;
    if (this.musicNext < now - 0.3) this.musicNext = now + 0.05; // tab was throttled: don't burst
    const eighth = 60 / 118 / 2;
    while (this.musicNext < now + 0.3) {
      this._musicNote(this.musicStep, this.musicNext);
      this.musicStep++;
      this.musicNext += eighth;
    }
  }

  _musicNote(i, t) {
    const roots = [130.81, 110.0, 87.31, 98.0];                    // C  Am  F  G
    const chords = [[523.25, 659.25, 783.99], [440, 523.25, 659.25], [523.25, 698.46, 880], [493.88, 587.33, 783.99]];
    const bar = Math.floor(i / 8) % 4;
    const step = i % 8;
    const out = this.musicGain;
    const note = (type, f, vol, dur, at = t) => {
      const o = this.ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f, at);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, at);
      g.gain.exponentialRampToValueAtTime(0.001, at + dur);
      o.connect(g).connect(out);
      o.start(at);
      o.stop(at + dur + 0.02);
    };
    if (step === 0 || step === 4) note('triangle', roots[bar], 0.07, 0.34);
    if (step === 3 || step === 7) note('triangle', roots[bar] * 2, 0.035, 0.18);
    const pat = [0, 1, 2, 1, 0, 2, 1, 2];
    note('sine', chords[bar][pat[step]], 0.028, 0.2);
    if (step % 2 === 1) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(6000, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.018, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      n.connect(hp).connect(g).connect(out);
      n.start(t);
      n.stop(t + 0.05);
    }
  }

  playSlideScrape() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(720, t);
    bp.frequency.exponentialRampToValueAtTime(280, t + 0.24);
    bp.Q.setValueAtTime(1.4, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    noise.connect(bp).connect(g).connect(this.out);
    noise.start(t);
    noise.stop(t + 0.28);
  }

  playLand() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.12);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(450, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.08, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    noise.connect(lp).connect(ng).connect(this.out);
    noise.start(t);
    noise.stop(t + 0.09);
  }

  playExplosion() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2600, t);
    lp.frequency.exponentialRampToValueAtTime(90, t + 1.2);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.55, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
    noise.connect(lp).connect(ng).connect(this.out);
    noise.start(t);
    noise.stop(t + 1.35);
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.9);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.6, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
    osc.connect(og).connect(this.out);
    osc.start(t);
    osc.stop(t + 1.0);
    [0.18, 0.31, 0.47].forEach((d, i) => {               // shrapnel clatter
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 2200 - i * 500; bp.Q.value = 2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.12, t + d);
      g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.12);
      n.connect(bp).connect(g).connect(this.out);
      n.start(t + d); n.stop(t + d + 0.14);
    });
  }

  playFail() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;

    // Metallic clang
    [290, 463, 742].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'square' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.58, t + 0.34);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.setValueAtTime(freq * 1.4, t);
      lp.Q.setValueAtTime(4.0, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14 / (i + 1), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(lp).connect(g).connect(this.out);
      osc.start(t);
      osc.stop(t + 0.4);
    });

    // Descending fail sting
    const s = this.ctx.createOscillator();
    s.type = 'triangle';
    s.frequency.setValueAtTime(220, t + 0.08);
    s.frequency.exponentialRampToValueAtTime(75, t + 0.48);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.2, t + 0.08);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
    s.connect(sg).connect(this.out);
    s.start(t + 0.08);
    s.stop(t + 0.54);
  }

  playFinishCross() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const st = t + i * 0.075;
      osc.frequency.setValueAtTime(n, st);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.16, st + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.38);
      osc.connect(g).connect(this.out);
      osc.start(st);
      osc.stop(st + 0.4);
    });
  }

  playBonusSlice(tier = 1) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.playSlice(tier + 2, true);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    const base = 260 * Math.pow(1.12, tier);
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.5, t + 0.16);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc.connect(lp).connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.24);
  }

  playClang() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    [820, 1310, 1980].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.78, t + 0.28);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(f, t);
      bp.Q.setValueAtTime(5, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.16 / (i + 1), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(bp).connect(g).connect(this.out);
      osc.start(t);
      osc.stop(t + 0.34);
    });
  }

  playBoost() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(170, t);
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.32);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.exponentialRampToValueAtTime(2600, t + 0.3);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    osc.connect(lp).connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.42);
  }

  playCloseCall() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    [880, 1318.5].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const st = t + i * 0.07;
      osc.frequency.setValueAtTime(f, st);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.2);
      osc.connect(g).connect(this.out);
      osc.start(st);
      osc.stop(st + 0.22);
    });
  }

  playMinigunShot() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100 + Math.random() * 320, t);
    bp.Q.setValueAtTime(1.4, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.085, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    noise.connect(bp).connect(ng).connect(this.out);
    noise.start(t);
    noise.stop(t + 0.06);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190 + Math.random() * 40, t);
    osc.frequency.exponentialRampToValueAtTime(62, t + 0.05);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.065, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    osc.connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  playSawShot() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320 + Math.random() * 55, t);
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.09);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(980, t);
    bp.Q.setValueAtTime(2.0, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(bp).connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  playVictory() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      const st = t + i * 0.055;
      osc.frequency.setValueAtTime(f, st);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.14, st + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.72);
      osc.connect(g).connect(this.out);
      osc.start(st);
      osc.stop(st + 0.75);
    });
  }
}

window.soundEngine = new SoundEngine();
