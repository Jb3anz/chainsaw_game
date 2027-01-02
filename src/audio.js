// Procedural Web Audio sound engine for Chainsaw Cut
// Zero external dependencies; unlocks automatically on first user gesture.

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;
    this.pinkBuffer = null;
    this.crackleBuffer = null;
    this.driveCurve = null;
    this.idleOsc = null;
    this.idleGain = null;
    this.idleLfo = null;
    this.started = false;
    this.intensity = 0; // last requested engine intensity (restored on unmute)
    this.bogUntil = 0;  // keep RPM load-sag dip audible even during continuous flight modulation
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
    const sr = this.ctx.sampleRate;
    const length = Math.floor(sr * 1.4);

    // White noise (bright metallic transients & spark hiss)
    const white = this.ctx.createBuffer(1, length, sr);
    const wd = white.getChannelData(0);
    for (let i = 0; i < length; i++) wd[i] = Math.random() * 2 - 1;
    this.noiseBuffer = white;

    // Pink noise (warm wood grain, wind swooshes, exhaust rumble)
    const pink = this.ctx.createBuffer(1, length, sr);
    const pd = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    this.pinkBuffer = pink;

    // Sparse crackle impulses (realistic wood splintering & sparks)
    const crackle = this.ctx.createBuffer(1, length, sr);
    const cd = crackle.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const r = Math.random();
      if (r > 0.9945) cd[i] = (Math.random() * 2 - 1) * (0.65 + Math.random() * 0.35);
      else if (r > 0.986) cd[i] = (Math.random() * 2 - 1) * 0.18;
      else cd[i] = 0;
    }
    this.crackleBuffer = crackle;

    // Warm soft-clipping 2-stroke exhaust saturation curve
    const curve = new Float32Array(1024);
    const k = 3.2;
    for (let i = 0; i < 1024; i++) {
      const x = (i * 2) / 1023 - 1;
      curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
    }
    this.driveCurve = curve;
  }

  _panNode(pan = 0) {
    if (!this.ctx.createStereoPanner) return this.out;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-0.9, Math.min(0.9, pan || 0));
    p.connect(this.out);
    return p;
  }

  _setupIdleEngine() {
    const t = this.ctx.currentTime;

    // Primary cylinder sawtooth + detuned twin harmonic + sub-octave square punch
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(48, t);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(96.6, t);
    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.32, t);

    const sub = this.ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.setValueAtTime(24, t);
    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.38, t);

    // Exhaust saturation shaper -> resonant lowpass
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.driveCurve;
    shaper.oversample = '2x';

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(175, t);
    filter.Q.setValueAtTime(2.6, t);

    // Combustion exhaust air-chug noise modulated by cylinder firing LFO
    const exNoise = this.ctx.createBufferSource();
    exNoise.buffer = this.pinkBuffer;
    exNoise.loop = true;
    const exBp = this.ctx.createBiquadFilter();
    exBp.type = 'bandpass';
    exBp.frequency.setValueAtTime(290, t);
    exBp.Q.setValueAtTime(1.1, t);
    const exGain = this.ctx.createGain();
    exGain.gain.setValueAtTime(0.18, t);

    // High-RPM spinning chain-tooth whirr (comes alive when revving & flipping!)
    const chainNoise = this.ctx.createBufferSource();
    chainNoise.buffer = this.noiseBuffer;
    chainNoise.loop = true;
    const chainBp = this.ctx.createBiquadFilter();
    chainBp.type = 'bandpass';
    chainBp.frequency.setValueAtTime(1600, t);
    chainBp.Q.setValueAtTime(2.4, t);
    const chainGain = this.ctx.createGain();
    chainGain.gain.setValueAtTime(0, t);

    // Two-stroke "brap-put-put" amplitude chug whose rate climbs smoothly with RPM
    const chug = this.ctx.createGain();
    chug.gain.setValueAtTime(0.68, t);
    const chugLfo = this.ctx.createOscillator();
    chugLfo.type = 'sawtooth';
    chugLfo.frequency.setValueAtTime(14, t);
    const chugSmooth = this.ctx.createBiquadFilter();
    chugSmooth.type = 'lowpass';
    chugSmooth.frequency.setValueAtTime(42, t);
    const chugDepth = this.ctx.createGain();
    chugDepth.gain.setValueAtTime(0.32, t);
    chugLfo.connect(chugSmooth);
    chugSmooth.connect(chugDepth);
    chugDepth.connect(chug.gain);

    // Subtle pitch wobble (mechanical idle irregularity)
    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(10.5, t);
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.setValueAtTime(5.5, t);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    lfoGain.connect(osc2.frequency);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, t);

    osc.connect(shaper);
    osc2.connect(osc2Gain).connect(shaper);
    sub.connect(subGain).connect(shaper);
    shaper.connect(filter);
    exNoise.connect(exBp).connect(exGain).connect(filter);
    filter.connect(chug);
    chug.connect(gain);
    chainNoise.connect(chainBp).connect(chainGain).connect(gain);
    gain.connect(this.out);

    osc.start(t);
    osc2.start(t);
    sub.start(t);
    exNoise.start(t);
    chainNoise.start(t);
    lfo.start(t);
    chugLfo.start(t);

    this.idleOsc = osc;
    this.idleOsc2 = osc2;
    this.idleSub = sub;
    this.idleFilter = filter;
    this.idleExBp = exBp;
    this.idleExGain = exGain;
    this.idleChainBp = chainBp;
    this.idleChainGain = chainGain;
    this.idleGain = gain;
    this.idleLfo = lfo;
    this.idleLfoGain = lfoGain;
    this.chugLfo = chugLfo;
    this.chugDepth = chugDepth;
  }

  bogEngine(strength = 0.25) {
    // Realistic brief RPM sag when chainsaw teeth bite into solid wood
    if (!this.ctx || !this.idleOsc || this.muted || this.intensity <= 0.05) return;
    const t = this.ctx.currentTime;
    this.bogUntil = t + 0.135;
    const sag = Math.min(0.42, Math.max(0.08, strength));
    const baseFreq = 44 + this.intensity * 78;
    const sagFreq = baseFreq * (1 - sag);
    this.idleOsc.frequency.cancelScheduledValues(t);
    this.idleOsc.frequency.setTargetAtTime(sagFreq, t, 0.018);
    this.idleOsc.frequency.setTargetAtTime(baseFreq, t + 0.09, 0.08);
    if (this.idleOsc2) {
      this.idleOsc2.frequency.setTargetAtTime(sagFreq * 2.01, t, 0.018);
      this.idleOsc2.frequency.setTargetAtTime(baseFreq * 2.01, t + 0.09, 0.08);
    }
    if (this.idleSub) {
      this.idleSub.frequency.setTargetAtTime(sagFreq * 0.5, t, 0.018);
      this.idleSub.frequency.setTargetAtTime(baseFreq * 0.5, t + 0.09, 0.08);
    }
    if (this.idleFilter) {
      const f = 155 + this.intensity * 620;
      this.idleFilter.frequency.setTargetAtTime(f * 0.65, t, 0.018);
      this.idleFilter.frequency.setTargetAtTime(f, t + 0.09, 0.09);
    }
  }

  playRevBlip(power = 0.5) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(66, t);
    osc.frequency.exponentialRampToValueAtTime(145 + power * 115, t + 0.075);
    osc.frequency.exponentialRampToValueAtTime(74, t + 0.22);

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.driveCurve;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.frequency.setValueAtTime(420, t);
    bp.frequency.exponentialRampToValueAtTime(1300 + power * 900, t + 0.07);
    bp.frequency.exponentialRampToValueAtTime(360, t + 0.23);
    bp.Q.setValueAtTime(1.8, t);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.085 + power * 0.045, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(shaper).connect(bp).connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.25);

    // Exhaust pop puff
    const ex = this.ctx.createBufferSource();
    ex.buffer = this.pinkBuffer;
    const ebp = this.ctx.createBiquadFilter();
    ebp.type = 'bandpass';
    ebp.frequency.setValueAtTime(520 + power * 420, t);
    ebp.Q.setValueAtTime(1.2, t);
    const eg = this.ctx.createGain();
    eg.gain.setValueAtTime(0.07, t);
    eg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    ex.connect(ebp).connect(eg).connect(this.out);
    ex.start(t);
    ex.stop(t + 0.18);
  }

  setEngineIntensity(intensity) {
    // intensity: 0 = off/menu, 0.28 = idle purr, 1 = mid-air scream, 1.3+ = fury/bonus frenzy
    this.intensity = intensity;
    if (!this.ctx || !this.idleGain) return;
    const t = this.ctx.currentTime;
    if (this.muted || intensity <= 0.01) {
      this.idleGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }
    const cl = Math.min(1.5, Math.max(0, intensity));
    const targetFreq = 44 + cl * 78;
    const targetFilter = 155 + cl * 620;
    const targetVol = 0.016 + cl * 0.036;
    if (t >= (this.bogUntil || 0)) {
      this.idleOsc.frequency.setTargetAtTime(targetFreq, t, 0.045);
      if (this.idleOsc2) this.idleOsc2.frequency.setTargetAtTime(targetFreq * 2.01, t, 0.045);
      if (this.idleSub) this.idleSub.frequency.setTargetAtTime(targetFreq * 0.5, t, 0.045);
      this.idleFilter.frequency.setTargetAtTime(targetFilter, t, 0.045);
    }
    this.idleGain.gain.setTargetAtTime(targetVol, t, 0.055);
    if (this.idleExBp) this.idleExBp.frequency.setTargetAtTime(240 + cl * 540, t, 0.06);
    if (this.idleExGain) this.idleExGain.gain.setTargetAtTime(0.14 + cl * 0.18, t, 0.06);
    // Spinning chain teeth whirr ramps up sharply once past idle
    const chainLvl = Math.max(0, (cl - 0.35) * 0.36);
    if (this.idleChainBp) this.idleChainBp.frequency.setTargetAtTime(1400 + cl * 2100, t, 0.05);
    if (this.idleChainGain) this.idleChainGain.gain.setTargetAtTime(chainLvl, t, 0.05);
    // Chug smooths out slightly at screamingly high RPM just like a real 2-stroke
    if (this.chugLfo) this.chugLfo.frequency.setTargetAtTime(11 + cl * 26, t, 0.07);
    if (this.chugDepth) this.chugDepth.gain.setTargetAtTime(Math.max(0.12, 0.36 - cl * 0.16), t, 0.08);
    if (this.idleLfoGain) this.idleLfoGain.gain.setTargetAtTime(Math.max(2.2, 6.2 - cl * 2.5), t, 0.08);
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

  playPowerReady() {
    // Crisp centrifugal clutch snap + metallic ring when Power Slash locks in
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(290, t + 0.065);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(880, t);
    bp.Q.setValueAtTime(2.2, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(bp).connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.1);

    [880, 1318.5].forEach((f, i) => {
      const ch = this.ctx.createOscillator();
      ch.type = 'triangle';
      ch.frequency.setValueAtTime(f, t + i * 0.018);
      ch.frequency.exponentialRampToValueAtTime(f * 1.03, t + 0.11);
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.09 - i * 0.025, t + i * 0.018);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      ch.connect(cg).connect(this.out);
      ch.start(t + i * 0.018);
      ch.stop(t + 0.17);
    });
  }

  playLaunch(power = 0.6, opts = {}) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const dbl = !!opts.doubleFlip;
    const fury = !!opts.fury;
    const p = Math.min(1.2, Math.max(0.2, power));

    // 1. Elastic springy push-off thump from the road
    const kick = this.ctx.createOscillator();
    kick.type = 'sine';
    kick.frequency.setValueAtTime(125 + p * 35, t);
    kick.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    const kg = this.ctx.createGain();
    kg.gain.setValueAtTime(0.18 + p * 0.08, t);
    kg.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    kick.connect(kg).connect(this.out);
    kick.start(t);
    kick.stop(t + 0.14);

    // 2. Wide low-body air displacement swoosh (pink noise)
    const bodyNoise = this.ctx.createBufferSource();
    bodyNoise.buffer = this.pinkBuffer;
    const bodyBp = this.ctx.createBiquadFilter();
    bodyBp.type = 'bandpass';
    bodyBp.frequency.setValueAtTime(180 + p * 120, t);
    bodyBp.frequency.exponentialRampToValueAtTime(760 + p * 340, t + 0.11);
    bodyBp.frequency.exponentialRampToValueAtTime(210, t + 0.34);
    bodyBp.Q.setValueAtTime(1.1, t);
    const bng = this.ctx.createGain();
    bng.gain.setValueAtTime(0.001, t);
    bng.gain.linearRampToValueAtTime(0.22 + p * 0.08, t + 0.045);
    bng.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    bodyNoise.connect(bodyBp).connect(bng).connect(this.out);
    bodyNoise.start(t);
    bodyNoise.stop(t + 0.37);

    // 3. Sharp spinning blade-edge Doppler whistle (cuts right through the mix!)
    const edgeNoise = this.ctx.createBufferSource();
    edgeNoise.buffer = this.noiseBuffer;
    const edgeBp = this.ctx.createBiquadFilter();
    edgeBp.type = 'bandpass';
    edgeBp.frequency.setValueAtTime(780 + p * 320, t + 0.01);
    edgeBp.frequency.exponentialRampToValueAtTime((dbl ? 3200 : 2300) + (fury ? 500 : 0), t + 0.13);
    edgeBp.frequency.exponentialRampToValueAtTime(640, t + 0.31);
    edgeBp.Q.setValueAtTime(3.6, t);
    const eng = this.ctx.createGain();
    eng.gain.setValueAtTime(0.001, t + 0.01);
    eng.gain.linearRampToValueAtTime(dbl ? 0.16 : 0.11, t + 0.06);
    eng.gain.exponentialRampToValueAtTime(0.001, t + 0.33);
    edgeNoise.connect(edgeBp).connect(eng).connect(this.out);
    edgeNoise.start(t + 0.01);
    edgeNoise.stop(t + 0.35);

    // 4. Aggressive 2-stroke exhaust bark & rev chirp (waveshaped sawtooth)
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(76, t);
    osc.frequency.exponentialRampToValueAtTime(220 + p * 125 + (dbl ? 55 : 0), t + 0.105);
    osc.frequency.exponentialRampToValueAtTime(118, t + 0.29);
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.driveCurve;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.exponentialRampToValueAtTime(1650 + p * 700, t + 0.11);
    lp.frequency.exponentialRampToValueAtTime(480, t + 0.3);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.095 + p * 0.04, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.31);
    osc.connect(shaper).connect(lp).connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.32);

    // 5. Metallic chain zip shimmer on double flips / fury
    if (dbl || fury) {
      const zip = this.ctx.createOscillator();
      zip.type = 'triangle';
      zip.frequency.setValueAtTime(540, t + 0.02);
      zip.frequency.exponentialRampToValueAtTime(1280, t + 0.18);
      const zg = this.ctx.createGain();
      zg.gain.setValueAtTime(0.001, t + 0.02);
      zg.gain.linearRampToValueAtTime(0.055, t + 0.06);
      zg.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      zip.connect(zg).connect(this.out);
      zip.start(t + 0.02);
      zip.stop(t + 0.24);
    }
  }

  playFlipWhoosh(speed = 1.0, flipIndex = 1) {
    // Crisp Doppler air-slice each time the spinning chainsaw blade whips upside-down mid-air!
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const s = Math.min(1.5, Math.max(0.7, speed));
    const lift = Math.min(1.45, 1 + (flipIndex - 1) * 0.16);

    const n = this.ctx.createBufferSource();
    n.buffer = this.pinkBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(280 * lift, t);
    bp.frequency.exponentialRampToValueAtTime(1450 * s * lift, t + 0.085);
    bp.frequency.exponentialRampToValueAtTime(320, t + 0.22);
    bp.Q.setValueAtTime(2.6, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(0.16, t + 0.055);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.23);
    n.connect(bp).connect(ng).connect(this.out);
    n.start(t);
    n.stop(t + 0.24);

    // Tight steel blade whistle overtone
    const wh = this.ctx.createOscillator();
    wh.type = 'sine';
    wh.frequency.setValueAtTime(240 * lift, t);
    wh.frequency.exponentialRampToValueAtTime(520 * lift, t + 0.075);
    wh.frequency.exponentialRampToValueAtTime(200 * lift, t + 0.19);
    const wg = this.ctx.createGain();
    wg.gain.setValueAtTime(0.001, t);
    wg.gain.linearRampToValueAtTime(0.032, t + 0.05);
    wg.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    wh.connect(wg).connect(this.out);
    wh.start(t);
    wh.stop(t + 0.21);
  }

  playWoodCrack(pan = 0) {
    // Chunky partial bark-gouge & creaking wood split for armored / tough multi-hit logs
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const dest = this._panNode(pan);

    this.bogEngine(0.28);

    const grit = this.ctx.createBufferSource();
    grit.buffer = this.crackleBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, t);
    bp.Q.setValueAtTime(1.3, t);
    const gg = this.ctx.createGain();
    gg.gain.setValueAtTime(0.32, t);
    gg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    grit.connect(bp).connect(gg).connect(dest);
    grit.start(t);
    grit.stop(t + 0.17);

    const knock = this.ctx.createOscillator();
    knock.type = 'triangle';
    knock.frequency.setValueAtTime(215, t);
    knock.frequency.exponentialRampToValueAtTime(92, t + 0.09);
    const kg = this.ctx.createGain();
    kg.gain.setValueAtTime(0.26, t);
    kg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    knock.connect(kg).connect(dest);
    knock.start(t);
    knock.stop(t + 0.12);

    const rip = this.ctx.createOscillator();
    rip.type = 'sawtooth';
    rip.frequency.setValueAtTime(108, t);
    rip.frequency.exponentialRampToValueAtTime(64, t + 0.1);
    const rbp = this.ctx.createBiquadFilter();
    rbp.type = 'bandpass';
    rbp.frequency.setValueAtTime(640, t);
    const rg = this.ctx.createGain();
    rg.gain.setValueAtTime(0.14, t);
    rg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    rip.connect(rbp).connect(rg).connect(dest);
    rip.start(t);
    rip.stop(t + 0.12);
  }

  playSlice(combo = 1, isGolden = false, pan = 0, isPower = false) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const dest = this._panNode(pan);
    // Smooth pentatonic ASMR harmonic scale — feels hypnotic and escalating when shredding a chain!
    const pentatonic = [1.0, 1.122, 1.26, 1.498, 1.682, 2.0, 2.245, 2.52, 2.997, 3.364, 3.78];
    const pitchScale = pentatonic[Math.min(pentatonic.length - 1, Math.max(0, combo - 1))];

    // Brief tactile engine RPM load-sag as teeth bite through solid timber
    this.bogEngine(isPower ? 0.30 : 0.20);
    this._chainsawRip(t, pitchScale, dest, isPower || isGolden);

    // 1. Warm fibrous wood tear body (pink noise sweeping downward)
    const tear = this.ctx.createBufferSource();
    tear.buffer = this.pinkBuffer;
    const tbp = this.ctx.createBiquadFilter();
    tbp.type = 'bandpass';
    tbp.frequency.setValueAtTime(760 * Math.min(pitchScale, 1.65), t);
    tbp.frequency.exponentialRampToValueAtTime(280, t + 0.13);
    tbp.Q.setValueAtTime(1.4, t);
    const tng = this.ctx.createGain();
    tng.gain.setValueAtTime(isPower ? 0.32 : 0.25, t);
    tng.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    tear.connect(tbp).connect(tng).connect(dest);
    tear.start(t);
    tear.stop(t + 0.16);

    // 2. Crisp splintering wood crackle transient
    const spl = this.ctx.createBufferSource();
    spl.buffer = this.crackleBuffer;
    const sbp = this.ctx.createBiquadFilter();
    sbp.type = 'highpass';
    sbp.frequency.setValueAtTime(1850, t);
    const sng = this.ctx.createGain();
    sng.gain.setValueAtTime(isGolden || isPower ? 0.34 : 0.26, t);
    sng.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    spl.connect(sbp).connect(sng).connect(dest);
    spl.start(t);
    spl.stop(t + 0.2);

    // 3. Resonant hollow wooden "THOCK!" knock body
    const knock = this.ctx.createOscillator();
    knock.type = 'triangle';
    const kBase = (isGolden ? 340 : 255) * (0.94 + Math.random() * 0.12);
    knock.frequency.setValueAtTime(kBase, t);
    knock.frequency.exponentialRampToValueAtTime(kBase * 0.48, t + 0.085);
    const kng = this.ctx.createGain();
    kng.gain.setValueAtTime(0.24, t);
    kng.gain.exponentialRampToValueAtTime(0.001, t + 0.105);
    knock.connect(kng).connect(dest);
    knock.start(t);
    knock.stop(t + 0.115);

    // 4. Musical pentatonic marimba pop (escalating Candy-Crush dopamine!)
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const base = isGolden ? 392 : 293.66;
    osc.frequency.setValueAtTime(base * pitchScale, t);
    osc.frequency.exponentialRampToValueAtTime(base * 0.92 * pitchScale, t + 0.16);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.20, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + 0.21);

    // 5. Low sub-bass chest thump scaled by power/gold
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isPower ? 132 : 118, t);
    sub.frequency.exponentialRampToValueAtTime(38, t + 0.105);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(isGolden || isPower ? 0.34 : 0.22, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.125);
    sub.connect(sg).connect(dest);
    sub.start(t);
    sub.stop(t + 0.135);

    // 6. Bright harmonic overtone sparkle (golden fifth chime!)
    const ch = this.ctx.createOscillator();
    ch.type = 'triangle';
    ch.frequency.setValueAtTime((isGolden ? 1046 : 587.33) * pitchScale, t + 0.01);
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(isGolden ? 0.12 : 0.048, t + 0.01);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    ch.connect(cg).connect(dest);
    ch.start(t + 0.01);
    ch.stop(t + 0.2);

    if (isGolden) {
      const ch2 = this.ctx.createOscillator();
      ch2.type = 'sine';
      ch2.frequency.setValueAtTime(1567.98 * Math.min(pitchScale, 2.0), t + 0.032);
      const cg2 = this.ctx.createGain();
      cg2.gain.setValueAtTime(0.085, t + 0.032);
      cg2.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      ch2.connect(cg2).connect(dest);
      ch2.start(t + 0.032);
      ch2.stop(t + 0.28);
    }
  }

  // "BRRR-KRACK-THWACK": waveshaped chattering teeth bite, then wood splitting apart + micro-splinters
  _chainsawRip(t, ps, dest = null, heavy = false) {
    const out = dest || this.out;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(128 * Math.min(ps, 1.55), t);
    osc.frequency.exponentialRampToValueAtTime(64, t + 0.125);
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.driveCurve;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(heavy ? 980 : 780, t);
    bp.Q.setValueAtTime(1.25, t);
    const g = this.ctx.createGain();
    for (let i = 0; i < 8; i++) g.gain.setValueAtTime(i % 2 ? 0.032 : (heavy ? 0.15 : 0.12), t + i * 0.013);
    g.gain.setValueAtTime(heavy ? 0.13 : 0.1, t + 0.105);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.155);
    osc.connect(shaper).connect(bp).connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 0.165);

    // Delayed snap split ("THWACK") + micro wood-chip clatter pops
    const tw = t + 0.088;
    const snap = this.ctx.createBufferSource();
    snap.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(2200 + Math.random() * 600, tw);
    hp.Q.setValueAtTime(1.5, tw);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(heavy ? 0.28 : 0.22, tw);
    ng.gain.exponentialRampToValueAtTime(0.001, tw + 0.055);
    snap.connect(hp).connect(ng).connect(out);
    snap.start(tw);
    snap.stop(tw + 0.065);

    const th = this.ctx.createOscillator();
    th.type = 'sine';
    th.frequency.setValueAtTime(heavy ? 182 : 158, tw);
    th.frequency.exponentialRampToValueAtTime(48, tw + 0.095);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(heavy ? 0.28 : 0.21, tw);
    tg.gain.exponentialRampToValueAtTime(0.001, tw + 0.115);
    th.connect(tg).connect(out);
    th.start(tw);
    th.stop(tw + 0.125);

    // Tiny staggered splinter snaps as log halves tumble apart
    [0.035, 0.072, 0.128].forEach((delay, idx) => {
      const st = tw + delay;
      const pn = this.ctx.createBufferSource();
      pn.buffer = this.noiseBuffer;
      const pbp = this.ctx.createBiquadFilter();
      pbp.type = 'bandpass';
      pbp.frequency.setValueAtTime(1500 + idx * 620 + Math.random() * 400, st);
      pbp.Q.setValueAtTime(3.2, st);
      const pg = this.ctx.createGain();
      pg.gain.setValueAtTime(0.065 - idx * 0.015, st);
      pg.gain.exponentialRampToValueAtTime(0.001, st + 0.028);
      pn.connect(pbp).connect(pg).connect(out);
      pn.start(st);
      pn.stop(st + 0.034);
    });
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

  playSlideScrape(speed = 1.0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const s = Math.min(1.4, Math.max(0.45, speed));

    // Gritty blade-on-road drag swoosh (pink noise)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.pinkBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(680 * s, t);
    bp.frequency.exponentialRampToValueAtTime(240, t + 0.34);
    bp.Q.setValueAtTime(1.5, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.11 * Math.min(1.2, s), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    noise.connect(bp).connect(g).connect(this.out);
    noise.start(t);
    noise.stop(t + 0.38);

    // Metallic spark hiss & crackle ticks
    const sp = this.ctx.createBufferSource();
    sp.buffer = this.crackleBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2800, t);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.12 * Math.min(1.2, s), t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    sp.connect(hp).connect(sg).connect(this.out);
    sp.start(t);
    sp.stop(t + 0.3);
  }

  playLand(intensity = 0.8, isDouble = false) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const p = Math.min(1.3, Math.max(0.4, intensity));

    // Grounded impact thump
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155 + p * 25, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.11);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18 + p * 0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.14);

    // Crisp metallic blade-tip stab bite!
    const bite = this.ctx.createOscillator();
    bite.type = 'triangle';
    bite.frequency.setValueAtTime(620, t);
    bite.frequency.exponentialRampToValueAtTime(210, t + 0.055);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.095, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    bite.connect(bg).connect(this.out);
    bite.start(t);
    bite.stop(t + 0.07);

    // Dust puff noise
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.pinkBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(580, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.12 * p, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    noise.connect(lp).connect(ng).connect(this.out);
    noise.start(t);
    noise.stop(t + 0.11);

    // Celebratory harmonic chime when sticking a 720° double flip upright!
    if (isDouble) {
      [783.99, 1046.5, 1318.5].forEach((f, i) => {
        const ch = this.ctx.createOscillator();
        ch.type = 'triangle';
        const st = t + i * 0.032;
        ch.frequency.setValueAtTime(f, st);
        const cg = this.ctx.createGain();
        cg.gain.setValueAtTime(0.095 - i * 0.015, st);
        cg.gain.exponentialRampToValueAtTime(0.001, st + 0.24);
        ch.connect(cg).connect(this.out);
        ch.start(st);
        ch.stop(st + 0.26);
      });
    }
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

  playPerfectLaunch() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [659.25, 987.77, 1318.5];
    notes.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = i === 2 ? 'sine' : 'triangle';
      const st = t + i * 0.022;
      osc.frequency.setValueAtTime(f, st);
      osc.frequency.exponentialRampToValueAtTime(f * 1.04, st + 0.16);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.14 - i * 0.02, st + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.24);
      osc.connect(g).connect(this.out);
      osc.start(st);
      osc.stop(st + 0.25);
    });
  }

  playFuryStart() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    // Deep roar + ascending golden brass-synth chord
    const sub = this.ctx.createOscillator();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(75, t);
    sub.frequency.exponentialRampToValueAtTime(220, t + 0.28);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.exponentialRampToValueAtTime(2400, t + 0.26);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.16, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    sub.connect(lp).connect(sg).connect(this.out);
    sub.start(t);
    sub.stop(t + 0.58);

    const chord = [440, 554.37, 659.25, 880, 1108.73];
    chord.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const st = t + i * 0.032;
      osc.frequency.setValueAtTime(f, st);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.11, st + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.58);
      osc.connect(g).connect(this.out);
      osc.start(st);
      osc.stop(st + 0.6);
    });
  }

  // ---- Suspenseful Gacha Chest Opening Audio Suite ----
  playChestTap(step = 1, rarity = 'common') {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const s = Math.max(1, Math.min(3, step));
    const rarBoost = rarity === 'legendary' ? 1.24 : rarity === 'epic' ? 1.14 : rarity === 'rare' ? 1.06 : 1.0;

    // 1. Hollow oak chest knock / thud
    const knock = this.ctx.createOscillator();
    knock.type = 'triangle';
    knock.frequency.setValueAtTime((135 + s * 28), t);
    knock.frequency.exponentialRampToValueAtTime(52, t + 0.11);
    const kg = this.ctx.createGain();
    kg.gain.setValueAtTime(0.001, t);
    kg.gain.linearRampToValueAtTime(0.24 + s * 0.04, t + 0.008);
    kg.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    knock.connect(kg).connect(this.out);
    knock.start(t);
    knock.stop(t + 0.14);

    // 2. Forged brass latch crack/clink (filtered noise burst)
    if (this.noiseBuffer) {
      const ns = this.ctx.createBufferSource();
      ns.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((1200 + s * 520) * rarBoost, t);
      bp.Q.value = 3.2;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.18 + s * 0.05, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.08 + s * 0.02);
      ns.connect(bp).connect(ng).connect(this.out);
      ns.start(t);
      ns.stop(t + 0.12 + s * 0.02);
    }

    // 3. Escalating tension harmonic chime (hints at treasure leaking out!)
    const baseFreqs = [330, 415.3, 523.25];
    const f = baseFreqs[s - 1] * rarBoost;
    [1, 1.5].forEach((mult, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      const st = t + 0.025 + idx * 0.03;
      osc.frequency.setValueAtTime(f * mult, st);
      osc.frequency.exponentialRampToValueAtTime(f * mult * 1.03, st + 0.22);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime((0.09 + s * 0.025) * (idx === 0 ? 1 : 0.6), st + 0.014);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.26 + s * 0.08);
      osc.connect(g).connect(this.out);
      osc.start(st);
      osc.stop(st + 0.36 + s * 0.08);
    });
  }

  playGachaRiser(durSec = 0.65, rarity = 'common') {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const d = Math.max(0.35, Math.min(1.4, durSec));
    const rarTop = rarity === 'legendary' ? 1320 : rarity === 'epic' ? 1046 : rarity === 'rare' ? 880 : 660;

    // 1. Filtered noise air-suck / power charge whoosh
    const buf = this.pinkBuffer || this.noiseBuffer;
    if (buf) {
      const ns = this.ctx.createBufferSource();
      ns.buffer = buf;
      ns.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(220, t);
      bp.frequency.exponentialRampToValueAtTime(3600, t + d);
      bp.Q.value = 1.8;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.01, t);
      ng.gain.exponentialRampToValueAtTime(0.24, t + d * 0.92);
      ng.gain.linearRampToValueAtTime(0.001, t + d + 0.04);
      ns.connect(bp).connect(ng).connect(this.out);
      ns.start(t);
      ns.stop(t + d + 0.05);
    }

    // 2. Twin detuned ascending tension sweep
    [-8, 8].forEach((det) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.detune.value = det;
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(rarTop, t + d);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(420, t);
      lp.frequency.exponentialRampToValueAtTime(3200, t + d);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.075, t + d * 0.9);
      g.gain.linearRampToValueAtTime(0.001, t + d + 0.03);
      osc.connect(lp).connect(g).connect(this.out);
      osc.start(t);
      osc.stop(t + d + 0.05);
    });

    // 3. Accelerating low heartbeat thumps building anticipation!
    const beats = [0, 0.24, 0.42, 0.56, 0.67, 0.77, 0.85, 0.92];
    beats.forEach((pct, idx) => {
      if (pct >= 0.98) return;
      const bt = t + pct * d;
      const hb = this.ctx.createOscillator();
      hb.type = 'sine';
      hb.frequency.setValueAtTime(78 + idx * 8, bt);
      hb.frequency.exponentialRampToValueAtTime(36, bt + 0.07);
      const hg = this.ctx.createGain();
      hg.gain.setValueAtTime(0.001, bt);
      hg.gain.linearRampToValueAtTime(0.14 + idx * 0.018, bt + 0.008);
      hg.gain.exponentialRampToValueAtTime(0.001, bt + 0.08);
      hb.connect(hg).connect(this.out);
      hb.start(bt);
      hb.stop(bt + 0.09);
    });
  }

  playChestBurst(rarity = 'common') {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;

    // 1. Punchy sub-bass lid pop
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(165, t);
    sub.frequency.exponentialRampToValueAtTime(34, t + 0.34);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.32, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    sub.connect(sg).connect(this.out);
    sub.start(t);
    sub.stop(t + 0.40);

    // 2. Crisp shimmering air-burst (sparkles escaping)
    if (this.noiseBuffer) {
      const ns = this.ctx.createBufferSource();
      ns.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1800;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.22, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      ns.connect(hp).connect(ng).connect(this.out);
      ns.start(t);
      ns.stop(t + 0.34);
    }

    // 3. Rarity-scaled brass/bell fanfare chord!
    const chords = {
      common:    [523.25, 659.25, 783.99],
      rare:      [523.25, 659.25, 783.99, 1046.5],
      epic:      [523.25, 659.25, 783.99, 987.77, 1318.5],
      legendary: [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0],
    };
    const notes = chords[rarity] || chords.common;
    const step = rarity === 'legendary' ? 0.048 : 0.042;
    notes.forEach((f, i) => {
      const st = t + 0.02 + i * step;
      const osc = this.ctx.createOscillator();
      osc.type = (rarity === 'legendary' || rarity === 'epic') ? (i % 2 === 0 ? 'triangle' : 'sine') : 'triangle';
      osc.frequency.setValueAtTime(f, st);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(rarity === 'legendary' ? 0.13 : 0.11, st + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, st + (rarity === 'legendary' ? 1.15 : 0.72));
      osc.connect(g).connect(this.out);
      osc.start(st);
      osc.stop(st + (rarity === 'legendary' ? 1.2 : 0.75));
    });

    // Extra cascading bell sparkles on Epic & Legendary
    if (rarity === 'epic' || rarity === 'legendary') {
      const spark = rarity === 'legendary' ? [1567.98, 1975.5, 2093, 2637, 3136] : [1318.5, 1567.98, 2093];
      spark.forEach((f, i) => {
        const st = t + 0.18 + i * 0.07;
        const b = this.ctx.createOscillator();
        b.type = 'sine';
        b.frequency.setValueAtTime(f, st);
        const bg = this.ctx.createGain();
        bg.gain.setValueAtTime(0.001, st);
        bg.gain.linearRampToValueAtTime(0.065, st + 0.01);
        bg.gain.exponentialRampToValueAtTime(0.001, st + 0.55);
        b.connect(bg).connect(this.out);
        b.start(st);
        b.stop(st + 0.58);
      });
    }
  }

  playLootReveal(rarity = 'common') {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    // Crisp card-flip swoosh
    if (this.noiseBuffer) {
      const ns = this.ctx.createBufferSource();
      ns.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900, t);
      bp.frequency.exponentialRampToValueAtTime(2800, t + 0.09);
      bp.Q.value = 1.6;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.11, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      ns.connect(bp).connect(ng).connect(this.out);
      ns.start(t);
      ns.stop(t + 0.12);
    }

    const motifs = {
      common:    [587.33, 783.99],
      rare:      [659.25, 880, 1174.66],
      epic:      [783.99, 987.77, 1318.5, 1567.98],
      legendary: [880, 1108.73, 1318.5, 1760, 2217.46],
    };
    const notes = motifs[rarity] || motifs.common;
    notes.forEach((f, i) => {
      const st = t + 0.03 + i * 0.055;
      const osc = this.ctx.createOscillator();
      osc.type = i >= notes.length - 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, st);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(rarity === 'legendary' ? 0.12 : 0.10, st + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, st + (rarity === 'legendary' ? 0.65 : 0.38));
      osc.connect(g).connect(this.out);
      osc.start(st);
      osc.stop(st + (rarity === 'legendary' ? 0.7 : 0.42));
    });
  }
}

window.soundEngine = new SoundEngine();
