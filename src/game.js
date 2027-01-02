// Elastic, ASMR-focused Chainsaw Cut game engine
// Features: coiled-spring elastic aiming, squash & stretch, smooth post-landing slide,
// oscillating moving log stacks, golden-hour scalloped pines, rocks, bunting flags, and rich FX!

(function () {
  const { Engine3D, Mat4 } = window;
  const { BIOMES, SAW_SKINS, TRAILS, CUSTOM_PAINTS, CUSTOM_BLADES, CUSTOM_GRIPS, UPGRADES, generateLevel, BIOME_ORDER, WORLD_SIZE, WORLD_INFO, biomeKeyForLevel } = window.GameData;
  const T = window.GameTextures;
  const sound = window.soundEngine;

  const STORAGE_KEY = 'chainsaw_cut_save_v2';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const STEP = 1 / 120;      // fixed physics timestep (frame-rate independent, matches aim preview)
  const FUEL_BASE = 100;

  class ChainsawGame {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.popupLayer = document.getElementById('popup-layer');
      this.engine = new Engine3D(this.canvas);
      this.gl = this.engine.gl;

      this._initTextures();
      this._initSawGeo();
      this.gateFade = 1;
      this.standU = 1;
      this.sawHidden = false;
      this.failT = 0;
      this.warpEl = document.createElement('div');
      this.warpEl.id = 'warp-fx';
      this.warpEl.innerHTML = '<i class="warp-lines"></i><i class="warp-lines b"></i><i class="warp-blur l"></i><i class="warp-blur r"></i>';
      document.body.appendChild(this.warpEl);
      this.streaks = [];
      this._loadSave();
      this._cacheUI();
      this._bindEvents();
      this.qTier = 0; this.applyQuality();
      if (window.Meta) window.Meta.init(this);
      if (window.Tutorial) window.Tutorial.init(this);

      this._winSeq = 0;
      this.state = 'title'; // 'title' | 'ready' | 'aiming' | 'flying' | 'sliding' | 'bonus' | 'failed' | 'complete'
      this.time = 0;
      this.hitstop = 0;
      this.shakeMag = 0;
      this.shakeX = 0;
      this.shakeY = 0;

      // Player chainsaw state: snappy yet clearly readable heroic arc with angular spin & squash/stretch!
      const GRAV = 31.5;
      this.GRAV = GRAV;
      this.slowMo = 1.0;
      this.saw = {
        x: 0, y: 0.72, z: -1.5,
        vx: 0, vy: 0, vz: 0,
        rx: -Math.PI / 2, ry: Math.PI - 0.58, rz: 0,
        angVelX: 0,
        flightT: 0,
        flightDur: 1,
        launchFromStand: true,
        launchRx: -Math.PI / 2,
        launchRy: Math.PI - 0.58,
        landYaw: Math.PI - 0.58,
        targetFlipRx: -Math.PI / 2 - Math.PI * 2,
        flipCount: 1,
        flipWhooshIdx: 0,
        jumpStyle: 'front',
        jumpCutType: 'clean',
        rollTurns: 0,
        yawTurns: 0,
        landWobble: 0,
        landWobbleVel: 0,
        groundY: 0.72,
        // Post-landing kinetic slide!
        slideVx: 0,
        slideVz: 0,
        hopVy: 0,
        bouncesLeft: 0,
        // Elastic squash/stretch springs
        sqX: 1, sqY: 1, sqZ: 1,
        sqVx: 0, sqVy: 0, sqVz: 0,
        leanBack: 0,
        chainPhase: 0,
        vibe: 0,
        failedAngle: 0,
      };
      this._failTimer = null;
      this._aftershockTimer = null;

      // Aiming parameters
      this.aim = {
        active: false,
        pointerId: null,
        startPxX: 0,
        startPxY: 0,
        dx: 0,
        range: 13.5,
        willHitStump: false,
        targetX: 0,
        targetZ: -15,
        charge: 0,
        power: false,
        moved: false,
        holdTime: 0,
        snapBeep: false,
        fromSlide: false,
        airPointerId: null,
        airStartX: 0,
      };
      this.keys = new Set();

      // Fuel, chain, camera punch, pause, fixed-timestep accumulator
      this.fuel = FUEL_BASE;
      this.chain = 0;
      this.chainTimer = 0;
      this.logsCut = 0;
      this.runMaxChain = 0;
      this._frenzyBanner = false;
      this.boost = 0;
      this.cutZoom = 0;
      this.failKind = 'stump';
      this.punch = { x: 0, y: 0, z: 0, fov: 0 };
      this.camRoll = 0;
      this.camRollKick = 0;
      this.impactFlash = 0;
      this.bursts = [];
      this.impactFlashEl = document.getElementById('impact-flash');
      this.aimVignetteEl = document.getElementById('aim-vignette');
      this.paused = false;
      this.contextLost = false;
      this.acc = 0;
      this.inputLockUntil = 0;
      this.customYaw = -1.16;
      this.customDragging = false;
      this.customDragX = 0;
      this.customPointerId = null;
      this.customTab = 'skin';
      this._readoutKey = '';
      this._tmpPos = {};
      // Scratch matrices: no per-frame allocations in the draw path
      this._mRoot = Mat4.create();
      this._mPart = Mat4.create();
      this._mA = Mat4.create();
      this._mB = Mat4.create();

      this.debris = [];
      this.particles = [];
      this.rings = [];
      this.motes = [];
      this.bonusState = null;

      // Ambient drifting sunlit pollen motes
      for (let i = 0; i < 28; i++) {
        this.motes.push({
          x: (Math.random() - 0.5) * 18,
          y: 1.0 + Math.random() * 6.5,
          z: -Math.random() * 75,
          phase: Math.random() * Math.PI * 2,
          spd: 0.35 + Math.random() * 0.55,
          size: 0.10 + Math.random() * 0.10,
        });
      }

      this.cam = {
        x: 0, y: 6.2, z: 8.6,
        tx: 0, ty: 1.7, tz: -20,
        fov: 52,
      };

      this.score = 0;
      this.leapCombo = 0;
      this.levelLogsTotal = 0;
      this.lastEarned = 0;
      this.lastMult = 1;

      this.loadLevel(this.save.level);
      this._updateHUD();
      this._renderSkinsDrawer();

      this.lastTs = performance.now();
      requestAnimationFrame((ts) => this.loop(ts));
    }

    _initSawGeo() {
      const e = this.engine;
      // Sleek sculpted pro-racing chainsaw silhouettes (local frame: -Z front/blade, +Z rear/handle, +Y top)
      const bodyPts = [
        [-0.70, -0.24], [-0.72, 0.06], [-0.56, 0.30], [-0.28, 0.44],
        [0.08, 0.46],  [0.36, 0.36],  [0.58, 0.18],  [0.64, -0.06],
        [0.54, -0.28], [0.22, -0.34], [-0.36, -0.34],
      ];
      const cowlPts = [
        [-0.50, 0.24], [-0.26, 0.48], [0.10, 0.52], [0.36, 0.42],
        [0.44, 0.24],  [-0.44, 0.20],
      ];
      const skirtPts = [
        [-0.64, -0.22], [0.52, -0.22], [0.46, -0.40], [-0.56, -0.40],
      ];
      // Tapered armored steel guide bar: exact root (-0.58) to nose (-2.52) matching BLADE_TIP_L = 3.05!
      const barPts = [
        [-0.58, -0.30], [-0.58, 0.30], [-1.52, 0.275], [-2.52, 0.235],
        [-2.52, -0.235], [-1.52, -0.275],
      ];
      const insetPts = [
        [-0.72, -0.13], [-0.72, 0.13], [-1.52, 0.11], [-2.36, 0.085],
        [-2.36, -0.085], [-1.52, -0.11],
      ];
      this.sg = {
        body:   e.makeExtrude(bodyPts,  0.25, 0.075, 0.80),
        cowl:   e.makeExtrude(cowlPts,  0.19, 0.055, 0.78),
        skirt:  e.makeExtrude(skirtPts, 0.23, 0.055, 0.82),
        panel:  e.makeRoundBox(0.08, 0.52, 0.58, 0.035),
        plate:  e.makeRoundBox(0.06, 0.38, 0.42, 0.025),
        slot:   e.makeRoundBox(0.09, 0.042, 0.38, 0.015),
        cover:  e.makeRoundBox(0.46, 0.10, 0.40, 0.04),
        cap:    e.makeRoundBox(0.18, 0.08, 0.18, 0.03),
        dash:   e.makeRoundBox(0.055, 0.038, 0.22, 0.012),
        conn:   e.makeRoundBox(0.24, 0.56, 0.34, 0.06),
        guard:  e.makeRoundBox(0.62, 0.40, 0.08, 0.025),
        bar:    e.makeExtrude(barPts,   0.046, 0.020, 0.84),
        inset:  e.makeExtrude(insetPts, 0.054, 0.014, 0.86),
        tooth:  e.geo.sharkTooth,
        // Low-slung forward-raked wrap handle hugging the sculpted cowl cleanly
        arch:   e.makeTube([[0,.24,-.48],[0,.60,-.42],[0,.70,-.14],[0,.66,.16],[0,.46,.32],[0,.24,.36]], 0.056),
        // Ergonomic swept pistol grip flowing straight out of the tapered tail
        grip1:  e.makeTube([[0,.24,.44],[0,.36,.74],[0,.34,1.06],[0,.18,1.26],[0,.02,1.28]], 0.060),
        grip2:  e.makeTube([[0,.02,1.28],[0,-.20,1.20],[0,-.32,.96],[0,-.32,.66],[0,-.22,.40]], 0.066),
      };
    }

    _initTextures() {
      const eng = this.engine;
      this.tex = {
        bark: eng.createTexture(T.createBarkTexture('#8d4720', '#4a1f0b', '#c6733b'), true),
        barkDark: eng.createTexture(T.createBarkTexture('#5b321b', '#2b1509', '#7d4b2c'), true),
        barkGold: eng.createTexture(T.createBarkTexture('#d98d1a', '#804706', '#ffd254'), true),
        ring: eng.createTexture(T.createWoodRingTexture('#ffdf8e', '#c96c1d', '#632a0b')),
        ringGold: eng.createTexture(T.createWoodRingTexture('#fff4b8', '#ed9f16', '#8d4c05')),
        ringStump: eng.createTexture(T.createWoodRingTexture('#d2ac7d', '#7f5630', '#3f2410')),
        roadMeadow: eng.createTexture(T.createRoadTexture('meadow'), true),
        roadAutumn: eng.createTexture(T.createRoadTexture('autumn'), true),
        roadSnow: eng.createTexture(T.createRoadTexture('snow'), true),
        roadSunset: eng.createTexture(T.createRoadTexture('sunset'), true),
        checkered: eng.createTexture(T.createCheckeredTexture(), false),
        banner: eng.createTexture(T.createBannerTexture('FINISH'), false),
        hazardRing: eng.createTexture(T.createHazardRingTexture(), false),
        shadow: eng.createTexture(T.createShadowTexture(), false),
        glow: eng.createTexture(T.createGlowTexture(), false),
        fireGlow: eng.createTexture(T.createGlowTexture('rgba(255,248,195,1)', 'rgba(255,152,38,0.62)'), false),
        ringFx: eng.createTexture(T.createRingTexture('#ffe45e'), false),
        ringFxGold: eng.createTexture(T.createRingTexture('#ffad24'), false),
        starburst: eng.createTexture(T.createStarburstTexture(), false),
        slashArc: eng.createTexture(T.createSlashArcTexture(), false),
        ribbon: eng.createTexture(T.createRibbonTexture(), false),
        sparkStreak: eng.createTexture(T.createSparkStreakTexture(), false),
        bonusPads: {},
        ringWhite: eng.createTexture(T.createRingTexture('#ffffff'), false),
        boostPad: eng.createTexture(T.createBoostPadTexture(), true),
        water: eng.createTexture(T.createWaterTexture(), true),
        bridgePlank: eng.createTexture(T.createBridgePlankTexture(), true),
        podiumRing: eng.createTexture(T.createPodiumRingTexture(), false),
        terrain: {
          sunset: eng.createTexture(T.createTerrainTexture('sunset'), true),
          meadow: eng.createTexture(T.createTerrainTexture('meadow'), true),
          summer: eng.createTexture(T.createTerrainTexture('summer'), true),
          autumn: eng.createTexture(T.createTerrainTexture('autumn'), true),
          snow: eng.createTexture(T.createTerrainTexture('snow'), true),
          night: eng.createTexture(T.createTerrainTexture('night'), true),
        },
      };
      for (let i = 1; i <= 5; i++) {
        this.tex.bonusPads[i] = eng.createTexture(T.createBonusPadTexture(`${i}X`), false);
      }
    }

    _loadSave() {
      const defaults = {
        level: 1,
        maxLevel: 1,
        bank: 0,
        best: 0,
        unlocked: ['classic'],
        skin: 'classic',
        upgrades: {},
        stats: { maxChain: 0, topTier: 0, perfects: 0, stars: 0, cleared: 0 },
        levelStars: {},
        custom: { paint: 'default', blade: 'default', grip: 'default' },
        ownedCustom: { paints: ['default', 'cyan'], blades: ['default', 'cyan'], grips: ['default', 'pink'] },
      };
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        this.save = raw ? Object.assign({}, defaults, JSON.parse(raw)) : defaults;
      } catch {
        this.save = defaults;
      }
      this.save.maxLevel = Math.max(this.save.maxLevel || 1, this.save.level || 1);
      this.save.upgrades = Object.assign({}, this.save.upgrades);
      this.save.levelStars = Object.assign({}, this.save.levelStars);
      this.save.stats = Object.assign({ maxChain: 0, topTier: 0, perfects: 0, stars: 0, cleared: 0 }, this.save.stats);
      this.save.custom = Object.assign({ paint: 'default', blade: 'default', grip: 'default' }, this.save.custom);
      this.save.ownedCustom = Object.assign({ paints: ['default', 'cyan'], blades: ['default', 'cyan'], grips: ['default', 'pink'] }, this.save.ownedCustom);
      if (!Array.isArray(this.save.ownedCustom.paints)) this.save.ownedCustom.paints = ['default', 'cyan'];
      if (!Array.isArray(this.save.ownedCustom.blades)) this.save.ownedCustom.blades = ['default', 'cyan'];
      if (!Array.isArray(this.save.ownedCustom.grips)) this.save.ownedCustom.grips = ['default', 'pink'];
      if (!Array.isArray(this.save.unlocked)) this.save.unlocked = ['classic'];
    }

    _persist() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.save)); } catch {}
    }

    getActiveSkin() {
      const base = SAW_SKINS.find((s) => s.id === this.save.skin) || SAW_SKINS[0];
      const c = this.save.custom || {};
      const out = Object.assign({}, base);
      if (c.paint && c.paint !== 'default' && Array.isArray(CUSTOM_PAINTS)) {
        const p = CUSTOM_PAINTS.find((x) => x.id === c.paint);
        if (p && p.rgb) out.body = p.rgb;
      }
      if (c.blade && c.blade !== 'default' && Array.isArray(CUSTOM_BLADES)) {
        const b = CUSTOM_BLADES.find((x) => x.id === c.blade);
        if (b) {
          if (b.blade) out.blade = b.blade;
          if (b.glow) out.glow = b.glow;
          if (b.neon !== undefined) out.neon = b.neon;
        }
      }
      if (c.grip && c.grip !== 'default' && Array.isArray(CUSTOM_GRIPS)) {
        const gr = CUSTOM_GRIPS.find((x) => x.id === c.grip);
        if (gr) {
          if (gr.handle) out.handle = gr.handle;
          if (gr.grip) out.grip = gr.grip;
        }
      }
      return out;
    }

    _impulseSquash(x, y, z) {
      this.saw.sqX = x;
      this.saw.sqY = y;
      this.saw.sqZ = z;
    }

    // ---------- Upgrade-derived stats ----------
    upg(id) { return (this.save.upgrades && this.save.upgrades[id]) || 0; }
    maxFuel() { return FUEL_BASE + 20 * this.upg('tank'); }
    maxRange() { return 19.5 + 1.4 * this.upg('leap'); }
    powerDmg() { return 1 + this.upg('power'); }
    chainWindow() { return 2.8 + 0.35 * this.upg('chain'); }
    leapCost(range) { return this.furyTimer > 0 ? 0 : (9 + range * 0.45) * (this.level && this.level.levelNum === 1 ? 0.55 : 1); }
    _chainMult() { return Math.min(4, 1 + Math.floor(this.chain / 5)) * (this.furyTimer > 0 ? 2 : 1); }

    // Position of a log at an arbitrary absolute time (also used to PREDICT logs in the aim preview)
    _logPos(l, time, out) {
      out.x = l.moveAmp ? l.baseX + Math.sin(time * l.moveSpd + l.movePhase) * l.moveAmp : l.baseX;
      out.z = l.zAmp ? l.baseZ + Math.sin(time * l.zSpd + l.zPhase) * l.zAmp : l.baseZ;
      out.y = l.baseY + Math.sin(time * 2.1 + l.bobPhase) * 0.11;
      out.len = l.len;
      return out;
    }

    // One hit rule for flight AND slide. Sliding sits on the ground, so its window is shifted
    // upwards (the blade stands up from the ground); flying is symmetric around the saw.
    _hits(l, sx, sy, sz, sliding) {
      const pad = 0.12 * this.upg('magnet') + (this.furyTimer > 0 ? 0.52 : 0);
      if (Math.abs(sz - l.z) >= 1.22 + pad) return false;
      if (Math.abs(sx - l.x) >= l.len * (0.60 + 0.08 * this.upg('blade') + (this.furyTimer > 0 ? 0.16 : 0))) return false;
      const dy = l.y - sy;
      return sliding ? (dy > -(1.32 + pad) && dy < 2.15 + pad) : Math.abs(dy) < 1.32 + pad;
    }

    _gapAt(x, z) {
      for (const b of this.level.bridges) {
        if (z <= b.z0 && z >= b.z1 && Math.abs(x) > b.half) return true;
      }
      return false;
    }

    _clearAimMarks() {
      for (const l of this.level.logs) { l.highlight = 0; l.warn = 0; }
    }

    _cacheUI() {
      this.ui = {
        titleScreen: document.getElementById('title-screen'),
        hud: document.getElementById('hud'),
        failModal: document.getElementById('fail-modal'),
        winModal: document.getElementById('win-modal'),
        menuBtn: document.getElementById('menu-btn'),
        skinsBtn: document.getElementById('skins-btn'),
        customizeBtn: document.getElementById('customize-btn'),
        upgradesBtn: document.getElementById('upgrades-btn'),
        titleShopBtn: document.getElementById('title-shop-btn'),
        titleCustomizeBtn: document.getElementById('title-customize-btn'),
        titleUpgradesBtn: document.getElementById('title-upgrades-btn'),
        customizePanel: document.getElementById('customize-panel'),
        customizeClose: document.getElementById('customize-close'),
        customizeBank: document.getElementById('customize-bank'),
        customizeTabs: document.getElementById('customize-tabs'),
        customizeGrid: document.getElementById('customize-grid'),
        titleStack: document.getElementById('title-stack'),
        titleRamboBtn: document.getElementById('title-rambo-btn'),
        ramboHud: document.getElementById('rambo-hud'),
        ramboTimer: document.getElementById('rambo-timer'),
        ramboKills: document.getElementById('rambo-kills'),
        ramboScore: document.getElementById('rambo-score'),
        ramboCombo: document.getElementById('rambo-combo'),
        ramboBossWrap: document.getElementById('rambo-boss-wrap'),
        ramboBossFill: document.getElementById('rambo-boss-fill'),
        ramboFuryWrap: document.getElementById('rambo-fury-wrap'),
        ramboFuryFill: document.getElementById('rambo-fury-fill'),
        ramboWeaponBtn: document.getElementById('rambo-weapon-btn'),
        ramboModal: document.getElementById('rambo-modal'),
        ramboResKills: document.getElementById('rambo-res-kills'),
        ramboResEscaped: document.getElementById('rambo-res-escaped'),
        ramboResEarned: document.getElementById('rambo-res-earned'),
        ramboResBest: document.getElementById('rambo-res-best'),
        ramboRetryBtn: document.getElementById('rambo-retry-btn'),
        ramboReplayBtn: document.getElementById('rambo-replay-btn'),
        ramboMenuBtn: document.getElementById('rambo-menu-btn'),
        cineBars: document.getElementById('cine-bars'),
        cineFlash: document.getElementById('cine-flash'),
        cineCaption: document.getElementById('cine-caption'),
        cineSkipBtn: document.getElementById('cine-skip-btn'),
        titleBankVal: document.getElementById('title-bank-val'),
        titleLevelVal: document.getElementById('title-level-val'),
        titleBiomeTag: document.getElementById('title-biome-tag'),
        lvlPrevBtn: document.getElementById('lvl-prev-btn'),
        lvlNextBtn: document.getElementById('lvl-next-btn'),
        skinsModal: document.getElementById('skins-modal'),
        skinsClose: document.getElementById('skins-close'),
        skinsGrid: document.getElementById('skins-grid'),
        skinsBank: document.getElementById('skins-bank'),
        upgradesModal: document.getElementById('upgrades-modal'),
        upgradesClose: document.getElementById('upgrades-close'),
        upgradesBank: document.getElementById('upgrades-bank'),
        upgradesList: document.getElementById('upgrades-list'),
        upgDot: document.getElementById('upg-dot'),
        titleUpgDot: document.getElementById('title-upg-dot'),
        startBtn: document.getElementById('start-btn'),
        retryBtn: document.getElementById('retry-btn'),
        winMenuBtn: document.getElementById('win-menu-btn'),
        winMapBtn: document.getElementById('win-map-btn'),
        failMapBtn: document.getElementById('fail-map-btn'),
        worldBanner: document.getElementById('world-banner'),
        mapScreen: document.getElementById('map-screen'),
        mapScroll: document.getElementById('map-scroll'),
        mapBackBtn: document.getElementById('map-back-btn'),
        mapPlayBtn: document.getElementById('map-play-btn'),
        mapPlayLabel: document.getElementById('map-play-label'),
        mapWorldName: document.getElementById('map-world-name'),
        mapWorldIcon: document.getElementById('map-world-icon'),
        mapBankVal: document.getElementById('map-bank-val'),
        failMenuBtn: document.getElementById('fail-menu-btn'),
        nextBtn: document.getElementById('next-btn'),
        muteBtn: document.getElementById('mute-btn'),
        scoreVal: document.getElementById('score-val'),
        scoreBadge: document.getElementById('score-badge'),
        levelVal: document.getElementById('level-val'),
        biomeTag: document.getElementById('biome-tag'),
        progressFill: document.getElementById('progress-fill'),
        bankVal: document.getElementById('bank-val'),
        hint: document.getElementById('control-hint'),
        winLogs: document.getElementById('win-logs'),
        winMult: document.getElementById('win-mult'),
        winTotal: document.getElementById('win-total'),
        winLevel: document.getElementById('win-level'),
        winStars: document.getElementById('win-stars'),
        failLevel: document.getElementById('fail-level'),
        failScore: document.getElementById('fail-score'),
        comboBanner: document.getElementById('combo-banner'),
        multiplierHud: document.getElementById('multiplier-hud'),
        fuelWrap: document.getElementById('fuel-wrap'),
        fuelFill: document.getElementById('fuel-fill'),
        fuelVal: document.getElementById('fuel-val'),
        fuelCost: document.getElementById('fuel-cost'),
        chainHud: document.getElementById('chain-hud'),
        chainVal: document.getElementById('chain-val'),
        chainMult: document.getElementById('chain-mult'),
        chainFill: document.getElementById('chain-fill'),
        furyWrap: document.getElementById('fury-wrap'),
        furyFill: document.getElementById('fury-fill'),
        aimReadout: document.getElementById('aim-readout'),
        tierPips: document.getElementById('tier-pips'),
        tierNeed: document.getElementById('tier-need'),
        failTitle: document.getElementById('fail-title'),
        failTip: document.getElementById('fail-tip'),
        winExtra: document.getElementById('win-extra'),
        winBest: document.getElementById('win-best'),
      };
    }

    _openModal(modalEl) {
      this.ui.skinsModal.classList.add('hidden');
      this.ui.upgradesModal.classList.add('hidden');
      modalEl.classList.remove('hidden');
      this.paused = true;
      this.keys.clear();
      if (this.state === 'aiming') {
        this.aim.active = false;
        this.state = 'ready';
        this._clearAimMarks();
        this._setReadout();
      }
    }

    _closeOverlays() {
      this.ui.skinsModal.classList.add('hidden');
      this.ui.upgradesModal.classList.add('hidden');
      if (this.ui.customizePanel) this.ui.customizePanel.classList.add('hidden');
      this.paused = false;
      this.lastTs = performance.now();
    }

    openCustomize(tab) {
      sound.unlock();
      sound.playClick();
      if (this.rambo && window.RamboMode) window.RamboMode.stop(this);
      this.ui.skinsModal.classList.add('hidden');
      this.ui.upgradesModal.classList.add('hidden');
      this.ui.titleScreen.classList.add('hidden');
      this.ui.mapScreen.classList.add('hidden');
      this.ui.hud.classList.add('hidden');
      this.ui.failModal.classList.add('hidden');
      this.ui.winModal.classList.add('hidden');
      this.ui.menuBtn.classList.remove('hidden');
      this.paused = false;
      this.customYaw = -1.16;
      this.customDragging = false;
      this.customTab = tab || this.customTab || 'skin';
      this.state = 'customize';
      if (this.ui.customizePanel) this.ui.customizePanel.classList.remove('hidden');
      this._renderCustomize(this.customTab);
      this._updateHUD();
    }

    closeCustomize() {
      if (this.ui.customizePanel) this.ui.customizePanel.classList.add('hidden');
      this.customDragging = false;
      this.goToMenu();
    }

    _renderCustomize(tab) {
      this.customTab = tab || this.customTab || 'skin';
      if (!this.ui.customizePanel || !this.ui.customizeGrid) return;
      if (this.ui.customizeBank) this.ui.customizeBank.textContent = this.save.bank;
      if (this.ui.customizeTabs) {
        this.ui.customizeTabs.querySelectorAll('.cust-tab').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.tab === this.customTab);
        });
      }
      const grid = this.ui.customizeGrid;
      grid.innerHTML = '';
      const rgb = (arr) => `rgb(${Math.round(arr[0]*255)}, ${Math.round(arr[1]*255)}, ${Math.round(arr[2]*255)})`;

      if (this.customTab === 'skin') {
        SAW_SKINS.forEach((skin) => {
          const owned = this.save.unlocked.includes(skin.id);
          const active = this.save.skin === skin.id;
          const req = skin.req;
          const have = req ? (this.save.stats[req.stat] || 0) : 0;
          const reqMet = (!req || have >= req.n) && (skin.src || 'shop') === 'shop';
          const card = document.createElement('button');
          card.className = 'cust-card' + (active ? ' active' : '') + (!owned && !reqMet ? ' locked' : '');
          card.innerHTML = `
            <span class="cust-swatch" style="background:linear-gradient(135deg, ${rgb(skin.body)} 0%, ${rgb(skin.body)} 55%, ${rgb(skin.blade)} 100%); box-shadow:0 0 12px ${rgb(skin.glow)}66"></span>
            <span class="cust-name">${skin.name}</span>
            <span class="cust-price">${active ? 'ON' : owned ? 'EQUIP' : reqMet ? '🪵 ' + skin.cost : (req ? `${have}/${req.n}` : 'LOCKED')}</span>
          `;
          card.addEventListener('click', () => {
            sound.unlock();
            if (owned) {
              this.save.skin = skin.id;
              this._persist();
              sound.playClick();
              this._renderCustomize('skin');
            } else if (reqMet && this.save.bank >= skin.cost) {
              this.save.bank -= skin.cost;
              this.save.unlocked.push(skin.id);
              this.save.skin = skin.id;
              this._persist();
              this._updateHUD();
              sound.playFinishCross();
              this._spawnBladeSparks(0, 1.8, -3.2, 22);
              this._renderCustomize('skin');
            } else {
              sound.playFail();
              this._shake(card);
            }
          });
          grid.appendChild(card);
        });
        return;
      }

      if (this.customTab === 'trail') {
        const list = TRAILS || [];
        list.forEach((tr) => {
          const owned = this.save.trails && this.save.trails.includes(tr.id);
          const active = this.save.trail === tr.id;
          const canBuy = !owned && tr.cost > 0;
          const card = document.createElement('button');
          card.className = 'cust-card' + (active ? ' active' : '') + (!owned && !canBuy ? ' locked' : '');
          card.innerHTML = `
            <span class="cust-icon">${tr.icon || '✨'}</span>
            <span class="cust-name">${tr.name}</span>
            <span class="cust-price">${active ? 'ON' : owned ? 'EQUIP' : canBuy ? '🪵 ' + tr.cost : (tr.rarity || 'CRATE').toUpperCase()}</span>
          `;
          card.addEventListener('click', () => {
            sound.unlock();
            if (owned) {
              this.save.trail = tr.id;
              this._persist();
              sound.playClick();
              this._renderCustomize('trail');
            } else if (canBuy && this.save.bank >= tr.cost) {
              this.save.bank -= tr.cost;
              if (!Array.isArray(this.save.trails)) this.save.trails = ['none'];
              this.save.trails.push(tr.id);
              this.save.trail = tr.id;
              this._persist();
              this._updateHUD();
              sound.playFinishCross();
              this._spawnBladeSparks(0, 1.8, -3.2, 20);
              this._renderCustomize('trail');
            } else {
              sound.playFail();
              this._shake(card);
            }
          });
          grid.appendChild(card);
        });
        return;
      }

      // paint | blade | grip
      const cfg = {
        paint: { list: CUSTOM_PAINTS || [], ownedKey: 'paints', field: 'paint', colKey: 'rgb' },
        blade: { list: CUSTOM_BLADES || [], ownedKey: 'blades', field: 'blade', colKey: 'glow' },
        grip:  { list: CUSTOM_GRIPS  || [], ownedKey: 'grips',  field: 'grip',  colKey: 'handle' },
      }[this.customTab];
      if (!cfg) return;
      const ownedArr = this.save.ownedCustom[cfg.ownedKey] || ['default'];
      cfg.list.forEach((item) => {
        const owned = item.id === 'default' || item.cost === 0 || ownedArr.includes(item.id);
        const active = (this.save.custom[cfg.field] || 'default') === item.id;
        const primary = item[cfg.colKey] ? rgb(item[cfg.colKey]) : (item.hex && !item.hex.includes('gradient') ? item.hex : '#94a3b8');
        const secondary = item.blade ? rgb(item.blade) : (item.grip ? rgb(item.grip) : primary);
        const card = document.createElement('button');
        card.className = 'cust-card' + (active ? ' active' : '');
        const bgStyle = item.id === 'default'
          ? 'repeating-linear-gradient(45deg,#334155,#334155 6px,#475569 6px,#475569 12px)'
          : (item.hex && item.hex.includes('gradient') ? item.hex : `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)`);
        card.innerHTML = `
          <span class="cust-swatch" style="background:${bgStyle}; box-shadow:0 0 12px ${primary}66"></span>
          <span class="cust-name">${item.name}</span>
          <span class="cust-price">${active ? 'ON' : owned ? 'EQUIP' : '🪵 ' + item.cost}</span>
        `;
        card.addEventListener('click', () => {
          sound.unlock();
          if (owned) {
            this.save.custom[cfg.field] = item.id;
            this._persist();
            sound.playClick();
            this._spawnBladeSparks(0, 1.8, -3.2, 8);
            this._renderCustomize(this.customTab);
          } else if (this.save.bank >= item.cost) {
            this.save.bank -= item.cost;
            if (!this.save.ownedCustom[cfg.ownedKey].includes(item.id)) {
              this.save.ownedCustom[cfg.ownedKey].push(item.id);
            }
            this.save.custom[cfg.field] = item.id;
            this._persist();
            this._updateHUD();
            sound.playFinishCross();
            this._spawnBladeSparks(0, 1.8, -3.2, 22);
            this._renderCustomize(this.customTab);
          } else {
            sound.playFail();
            this._shake(card);
          }
        });
        grid.appendChild(card);
      });
    }

    goToMenu() {
      sound.setEngineIntensity(0);
      sound.stopMusic();
      if (this.rambo && window.RamboMode) window.RamboMode.stop(this);
      this._closeOverlays();
      this.loadLevel(this.save.level);
      this.state = 'title';
      this.ui.hud.classList.add('hidden');
      this.ui.failModal.classList.add('hidden');
      this.ui.winModal.classList.add('hidden');
      this.ui.mapScreen.classList.add('hidden');
      if (this.ui.customizePanel) this.ui.customizePanel.classList.add('hidden');
      this.ui.titleScreen.classList.remove('hidden');
      this.ui.menuBtn.classList.add('hidden');
      this._updateHUD();
      if (window.Meta) window.Meta.onTitle();
    }

    _advanceAfterWin() {
      if (this.state !== 'complete') return;
      this.save.level = this.level.levelNum + 1;
      this.save.maxLevel = Math.max(this.save.maxLevel || 1, this.save.level);
      this._persist();
    }

    // ---------- Candy-Crush style world map ----------
    openMap(celebrate) {
      this._closeOverlays();
      if (this.state !== 'title') {
        // coming from win/fail: park the scene on the title backdrop
        sound.setEngineIntensity(0); sound.stopMusic();
        if (this.rambo && window.RamboMode) window.RamboMode.stop(this);
        this.state = 'title';
        this.ui.hud.classList.add('hidden');
        this.ui.menuBtn.classList.add('hidden');
        this.ui.failModal.classList.add('hidden');
        this.ui.winModal.classList.add('hidden');
        this.loadLevel(this.save.level);
      }
      this.ui.titleScreen.classList.add('hidden');
      this.ui.mapScreen.classList.remove('hidden');
      this._renderMap();
      this._updateHUD();
      const cur = this.ui.mapScroll.querySelector('.map-node.cur');
      const sc = this.ui.mapScroll;
      sc.style.scrollBehavior = 'auto';
      sc.scrollTop = sc.scrollHeight;
      if (cur) {
        const target = cur.offsetTop + cur.offsetParent.offsetTop - sc.clientHeight * 0.55;
        sc.scrollTop = Math.max(0, target + (celebrate ? 420 : 0));
        if (celebrate) { sc.style.scrollBehavior = 'smooth'; setTimeout(() => { sc.scrollTop = Math.max(0, target); }, 350); }
      }
      sc.style.scrollBehavior = 'smooth';
    }

    closeMap() {
      this.ui.mapScreen.classList.add('hidden');
      this.ui.titleScreen.classList.remove('hidden');
      this._updateHUD();
      if (window.Meta) window.Meta.onTitle();
    }

    _renderMap() {
      const ui = this.ui, WS = WORLD_SIZE, maxL = this.save.maxLevel || 1;
      const worlds = Math.min(12, Math.floor((maxL - 1) / WS) + 2);
      const rgb = (c, k = 1) => `rgb(${Math.round(Math.min(1, c[0] * k) * 255)},${Math.round(Math.min(1, c[1] * k) * 255)},${Math.round(Math.min(1, c[2] * k) * 255)})`;
      const H = 1000, STEP = 84;
      const hsh = (n) => { const s = Math.sin(n * 91.7 + 13.1) * 43758.5; return s - Math.floor(s); };
      const decoSets = {
        sunset: ['🍂', '🍁', '🌲', '🛖', '🎃'], meadow: ['🌸', '🌷', '🦋', '🌳', '🐝'],
        summer: ['🌻', '☀️', '🌴', '🍉', '🦜'], autumn: ['🍁', '🌾', '🎃', '🍄', '🦊'],
        snow: ['❄️', '⛄', '🌲', '🏔️', '🐧'], night: ['🌙', '⭐', '🦉', '🏕️', '✨'],
      };
      let html = '';
      for (let w = worlds - 1; w >= 0; w--) {
        const key = BIOME_ORDER[w % BIOME_ORDER.length], b = BIOMES[key], info = WORLD_INFO[key];
        const cycle = Math.floor(w / BIOME_ORDER.length);
        const first = w * WS + 1;
        const bg = `linear-gradient(180deg, ${rgb(b.skyMid, 1)} 0%, ${rgb(b.skyHorizon, 1)} 22%, ${rgb(b.hillColor, 1.05)} 36%, ${rgb(b.groundColor, 1.1)} 100%)`;
        const pts = [];
        for (let i = 0; i < WS; i++) {
          const x = 50 + 28 * Math.sin(i * 0.95 + w * 1.3);
          const y = H - 70 - i * STEP;
          pts.push([x, y]);
        }
        let svg = `<svg class="map-svg" viewBox="0 0 100 ${H}" preserveAspectRatio="none">`;
        for (let i = 0; i < WS - 1; i++) {
          const [x1, y1] = pts[i], [x2, y2] = pts[i + 1], my = (y1 + y2) / 2;
          const done = first + i < maxL;
          svg += `<path d="M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}" fill="none" stroke="rgba(15,29,74,.35)" stroke-width="16" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
          svg += `<path d="M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}" fill="none" stroke="${done ? '#ffd23f' : '#fff8e6'}" stroke-width="9" stroke-linecap="round" ${done ? '' : 'stroke-dasharray="1 14"'} vector-effect="non-scaling-stroke"/>`;
        }
        svg += '</svg>';
        let deco = '';
        for (let d = 0; d < 11; d++) {
          const dx = hsh(w * 31 + d) < 0.5 ? 2 + hsh(w * 7 + d * 3) * 14 : 84 + hsh(w * 5 + d * 9) * 12;
          const dy = 90 + hsh(w * 13 + d * 5) * (H - 150);
          deco += `<span class="map-deco" style="left:${dx}%;top:${dy}px;font-size:${26 + hsh(d + w) * 18}px">${decoSets[key][d % 5]}</span>`;
        }
        let nodes = '';
        for (let i = 0; i < WS; i++) {
          const n = first + i, [x, y] = pts[i];
          const stars = this.save.levelStars[n] || 0;
          const cls = n < maxL ? 'done' : n === maxL ? 'cur' : 'locked';
          const pips = stars ? `<span class="pips">${[0, 1, 2].map((k) => `<i class="${k < stars ? 'on' : ''}">★</i>`).join('')}</span>` : '';
          nodes += `<button class="map-node ${cls} ${i === WS - 1 ? 'boss' : ''}" data-lvl="${n}" style="left:${x}%;top:${y}px">${cls === 'locked' ? '🔒' : n}${pips}${cls === 'cur' ? '<span class="you">🪚</span>' : ''}</button>`;
        }
        html += `<div class="map-world" data-world="${w}" data-key="${key}" style="height:${H}px;background:${bg}">${svg}${deco}<div class="map-banner"><small>WORLD ${w + 1}${cycle ? ' ★' + (cycle + 1) : ''} · ${info.season.toUpperCase()}</small><b>${info.icon} ${b.name}</b></div>${nodes}</div>`;
      }
      ui.mapScroll.innerHTML = html;
      ui.mapBankVal.textContent = this.save.bank;
      const curW = Math.floor((Math.min(this.save.level, maxL) - 1) / WS);
      const ck = BIOME_ORDER[curW % BIOME_ORDER.length];
      ui.mapWorldName.textContent = BIOMES[ck].name;
      ui.mapWorldIcon.textContent = WORLD_INFO[ck].icon;
      ui.mapPlayLabel.textContent = `PLAY LEVEL ${Math.min(this.save.level, maxL)}`;
      ui.mapScroll.querySelectorAll('.map-node').forEach((el) => {
        el.addEventListener('click', () => {
          const n = +el.dataset.lvl;
          sound.unlock();
          if (n > maxL) { sound.playClang(); el.animate([{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 220 }); return; }
          sound.playClick();
          this.save.level = n;
          this._persist();
          this.loadLevel(n);
          this.startPlay();
        });
      });
      // header follows the world in view
      ui.mapScroll.onscroll = () => {
        const mid = ui.mapScroll.scrollTop + ui.mapScroll.clientHeight * 0.4;
        for (const el of ui.mapScroll.querySelectorAll('.map-world')) {
          if (mid >= el.offsetTop && mid < el.offsetTop + el.offsetHeight) {
            const k = el.dataset.key;
            ui.mapWorldName.textContent = BIOMES[k].name; ui.mapWorldIcon.textContent = WORLD_INFO[k].icon; break;
          }
        }
      };
    }

    _hasAffordableUpgrade() {
      return UPGRADES.some((u) => {
        const lvl = this.upg(u.id);
        return lvl < u.costs.length && this.save.bank >= u.costs[lvl];
      });
    }

    _bindEvents() {
      window.addEventListener('resize', () => this.engine.resize());

      this.ui.startBtn.addEventListener('click', () => {
        sound.unlock();
        sound.playClick();
        try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
        this.save.level = Math.min(this.save.level, this.save.maxLevel);
        this.loadLevel(this.save.level);
        this.startPlay();
      });
      this.ui.mapBackBtn.addEventListener('click', () => { sound.unlock(); sound.playClick(); this.closeMap(); });
      this.ui.mapPlayBtn.addEventListener('click', () => {
        sound.unlock(); sound.playClick();
        this.save.level = Math.min(this.save.level, this.save.maxLevel);
        this.loadLevel(this.save.level);
        this.startPlay();
      });
      if (this.ui.winMapBtn) this.ui.winMapBtn.addEventListener('click', () => {
        sound.unlock(); sound.playClick();
        this._advanceAfterWin();
        this.openMap();
      });
      if (this.ui.failMapBtn) this.ui.failMapBtn.addEventListener('click', () => {
        sound.unlock(); sound.playClick();
        this.openMap();
      });

      this.ui.retryBtn.addEventListener('click', () => {
        sound.unlock();
        sound.playClick();
        this.loadLevel(this.level.levelNum);
        this.startPlay();
      });

      this.ui.nextBtn.addEventListener('click', () => {
        sound.unlock();
        sound.playClick();
        if (window.Meta && window.Meta.hasPendingChest()) { window.Meta.showChestPick(() => this.ui.nextBtn.click()); return; }
        this._advanceAfterWin();
        if (this.level.levelNum % WORLD_SIZE === 0 && this.save.level === this.level.levelNum + 1) { this.openMap(true); return; }
        this.loadLevel(this.save.level);
        this.startPlay();
      });

      this.ui.menuBtn.addEventListener('click', () => {
        sound.unlock();
        sound.playClick();
        this.goToMenu();
      });
      if (this.ui.winMenuBtn) this.ui.winMenuBtn.addEventListener('click', () => {
        sound.unlock();
        sound.playClick();
        this._advanceAfterWin();
        this.goToMenu();
      });
      if (this.ui.failMenuBtn) this.ui.failMenuBtn.addEventListener('click', () => {
        sound.unlock();
        sound.playClick();
        this.goToMenu();
      });

      this.ui.lvlPrevBtn.addEventListener('click', () => {
        sound.unlock();
        if (this.save.level <= 1) return;
        sound.playClick();
        this.save.level -= 1;
        this._persist();
        this.loadLevel(this.save.level);
      });
      this.ui.lvlNextBtn.addEventListener('click', () => {
        sound.unlock();
        if (this.save.level >= this.save.maxLevel) return;
        sound.playClick();
        this.save.level += 1;
        this._persist();
        this.loadLevel(this.save.level);
      });

      this.ui.muteBtn.addEventListener('click', () => {
        sound.unlock();
        const muted = sound.toggleMute();
        this.ui.muteBtn.classList.toggle('muted', muted);
      });

      const openShop = () => {
        sound.unlock();
        sound.playClick();
        this._renderSkinsDrawer();
        this._openModal(this.ui.skinsModal);
      };
      const openUpgrades = () => {
        sound.unlock();
        sound.playClick();
        this._renderUpgrades();
        this._openModal(this.ui.upgradesModal);
      };

      this.ui.skinsBtn.addEventListener('click', openShop);
      this.ui.titleShopBtn.addEventListener('click', openShop);
      if (this.ui.customizeBtn) this.ui.customizeBtn.addEventListener('click', () => this.openCustomize());
      if (this.ui.titleCustomizeBtn) this.ui.titleCustomizeBtn.addEventListener('click', () => this.openCustomize());
      if (this.ui.customizeClose) this.ui.customizeClose.addEventListener('click', () => { sound.playClick(); this.closeCustomize(); });
      if (this.ui.customizeTabs) {
        this.ui.customizeTabs.querySelectorAll('.cust-tab').forEach((btn) => {
          btn.addEventListener('click', () => {
            sound.unlock();
            sound.playClick();
            this._renderCustomize(btn.dataset.tab);
          });
        });
      }
      this.ui.upgradesBtn.addEventListener('click', openUpgrades);
      this.ui.titleUpgradesBtn.addEventListener('click', openUpgrades);

      const startRambo = () => {
        sound.unlock();
        sound.playClick();
        if (this.rambo && window.RamboMode) window.RamboMode.stop(this);
        this.loadLevel(this.save.level);
        if (window.RamboMode) window.RamboMode.start(this);
      };
      if (this.ui.titleRamboBtn) this.ui.titleRamboBtn.addEventListener('click', startRambo);
      if (this.ui.ramboRetryBtn) this.ui.ramboRetryBtn.addEventListener('click', startRambo);
      if (this.ui.ramboReplayBtn) this.ui.ramboReplayBtn.addEventListener('click', () => {
        sound.unlock();
        sound.playClick();
        if (this.rambo && window.RamboMode) window.RamboMode.startCutscene(this, true);
      });
      if (this.ui.cineSkipBtn) this.ui.cineSkipBtn.addEventListener('click', () => {
        sound.playClick();
        if (window.RamboMode) window.RamboMode.skipCutscene(this);
      });
      // Secret Easter Egg: tap the CHAINSAW CUT title 5 times to unlock Rambo Mode!
      this._secretTaps = 0;
      if (this.ui.titleStack) {
        this.ui.titleStack.addEventListener('click', () => {
          sound.unlock();
          if (this.save.ramboUnlocked) return;
          this._secretTaps += 1;
          this.ui.titleStack.classList.remove('secret-nudge');
          void this.ui.titleStack.offsetWidth;
          this.ui.titleStack.classList.add('secret-nudge');
          if (this._secretTaps >= 5) {
            this._unlockRambo();
          } else {
            sound.playSlice(this._secretTaps, false);
            this.shakeMag = Math.max(this.shakeMag, 0.08 + this._secretTaps * 0.03);
          }
        });
      }
      if (this.ui.ramboMenuBtn) this.ui.ramboMenuBtn.addEventListener('click', () => {
        sound.unlock();
        sound.playClick();
        this.goToMenu();
      });
      if (this.ui.ramboWeaponBtn) this.ui.ramboWeaponBtn.addEventListener('click', () => {
        sound.unlock();
        if (this.rambo && window.RamboMode) {
          window.RamboMode.setWeapon(this);
        }
      });

      this.ui.skinsClose.addEventListener('click', () => { sound.playClick(); this._closeOverlays(); });
      this.ui.upgradesClose.addEventListener('click', () => { sound.playClick(); this._closeOverlays(); });

      // Click outside modal card closes Shop / Upgrades
      [this.ui.skinsModal, this.ui.upgradesModal].forEach((backdrop) => {
        backdrop.addEventListener('click', (e) => {
          if (e.target === backdrop) { sound.playClick(); this._closeOverlays(); }
        });
      });

      // Allow aiming right away from 'ready' OR entering crisp bullet-time while 'sliding';
      // while FLYING, tapping slams straight down with a shockwave, or dragging steers air-drift!
      this.canvas.addEventListener('pointerdown', (e) => {
        if (this.paused) return;
        if (this.state === 'rambo' && window.RamboMode) { window.RamboMode.pointerDown(this, e); return; }
        if (this.state === 'customize') {
          this.customDragging = true;
          this.customPointerId = e.pointerId;
          this.customDragX = e.clientX;
          this.canvas.setPointerCapture(e.pointerId);
          return;
        }
        if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
        sound.unlock();
        if (this.state === 'flying') {
          this.canvas.setPointerCapture(e.pointerId);
          this.aim.airPointerId = e.pointerId;
          this.aim.airStartX = e.clientX;
          this.aim.airStartY = e.clientY;
          this.aim.airSlamPending = true;
          this.aim.airDownAt = performance.now();
          // Late-flight input buffering so the next aim begins the instant you land!
          const fp = clamp(this.saw.flightT / Math.max(0.25, this.saw.flightDur), 0, 1);
          if (fp >= 0.72) {
            this.bufferedAim = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY };
          } else {
            this.bufferedAim = null;
          }
          return;
        }
        if (this.state !== 'ready' && this.state !== 'sliding') return;
        const wasSliding = this.state === 'sliding';
        this.canvas.setPointerCapture(e.pointerId);
        this.aim.active = true;
        this.aim.fromSlide = wasSliding;
        this.aim.pointerId = e.pointerId;
        this.aim.startPxX = e.clientX;
        this.aim.startPxY = e.clientY;
        this.aim.dx = 0;
        this.aim.range = 13.5;
        this.aim.charge = 0;
        this.aim.holdTime = 0;
        this.aim.power = false;
        this.aim.moved = false;
        this.aim.snapBeep = false;
        this.state = 'aiming';
        this.ui.hint.classList.add('hidden');
        this._impulseSquash(1.16, 0.82, 1.16);
        this._updateAimTarget();
      });

      this.canvas.addEventListener('pointermove', (e) => {
        if (this.state === 'rambo' && window.RamboMode) { window.RamboMode.pointerMove(this, e); return; }
        if (this.state === 'customize' && this.customDragging && e.pointerId === this.customPointerId) {
          const dx = e.clientX - this.customDragX;
          this.customYaw += dx * 0.014;
          this.customDragX = e.clientX;
          return;
        }
        if (this.state === 'flying' && this.aim.airPointerId === e.pointerId) {
          const w = Math.max(320, this.canvas.clientWidth);
          const dxPx = e.clientX - this.aim.airStartX;
          if (Math.abs(dxPx) > 10) this.aim.airSlamPending = false;
          this.saw.vx = clamp(this.saw.vx + (dxPx / w) * 32 * 0.08, -11, 11);
          this.aim.airStartX = e.clientX;
          if (this.bufferedAim && this.bufferedAim.pointerId === e.pointerId) {
            this.bufferedAim.x = e.clientX;
            this.bufferedAim.y = e.clientY;
          }
          return;
        }
        if (this.state !== 'aiming' || !this.aim.active || e.pointerId !== this.aim.pointerId) return;
        const w = Math.max(320, this.canvas.clientWidth);
        const h = Math.max(320, this.canvas.clientHeight);
        if (Math.hypot(e.clientX - this.aim.startPxX, e.clientY - this.aim.startPxY) > 10) this.aim.moved = true;
        const deltaX = (e.clientX - this.aim.startPxX) / (w * 0.21);
        const deltaY = (this.aim.startPxY - e.clientY) / (h * 0.30);
        this.aim.dx = clamp(deltaX * 4.0, -4.4, 4.4);
        this.aim.range = clamp(13.5 + deltaY * 8.5, 6.5, this.maxRange());
        this._updateAimTarget();
      });

      const releaseAim = (e) => {
        if (this.state === 'rambo' && window.RamboMode) { window.RamboMode.pointerUp(this, e); return; }
        if (this.state === 'customize') {
          this.customDragging = false;
          this.customPointerId = null;
          return;
        }
        if (this.state === 'flying' && this.aim.airPointerId === (e && e.pointerId)) {
          const heldMs = performance.now() - (this.aim.airDownAt || 0);
          if (this.aim.airSlamPending && heldMs < 380 && !this.saw.slamming && this.saw.y > 1.15) {
            this._triggerDiveSlam();
          }
          this.aim.airPointerId = null;
          this.aim.airSlamPending = false;
          this.bufferedAim = null;
          return;
        }
        if (this.state !== 'aiming' || !this.aim.active) return;
        if (e && e.pointerId !== undefined && e.pointerId !== this.aim.pointerId) return;
        // Cancel accidental quick mis-taps without wasting fuel!
        if (!this.aim.moved && this.aim.holdTime < 0.14) {
          const resumeSlide = this.aim.fromSlide && Math.hypot(this.saw.slideVx, this.saw.slideVz) > 0.6;
          this.aim.active = false;
          this.aim.fromSlide = false;
          this.aim.charge = 0;
          this.state = resumeSlide ? 'sliding' : 'ready';
          this._clearAimMarks();
          this._setReadout();
          sound.setEngineIntensity(resumeSlide ? 0.72 : 0.28);
          return;
        }
        this.aim.active = false;
        this.launchSaw();
      };
      this.canvas.addEventListener('pointerup', releaseAim);
      this.canvas.addEventListener('pointercancel', releaseAim);

      window.addEventListener('keydown', (e) => {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) || e.code === 'Space') e.preventDefault();
        if (this.paused) return;
        const isConfirm = e.code === 'Space' || e.code === 'Enter';
        // A held Space/Enter must never restart a level, advance, or fire a launch
        if (isConfirm && e.repeat) return;
        this.keys.add(e.code);

        if (isConfirm) {
          sound.unlock();
          if (this.state === 'title') { if (!this.ui.mapScreen.classList.contains('hidden')) this.ui.mapPlayBtn.click(); else this.startPlay(); }
          else if (this.state === 'ready' || this.state === 'sliding' || this.state === 'aiming') {
            if (performance.now() < this.inputLockUntil) return;
            this._updateAimTarget();
            this.launchSaw();
          } else if (this.state === 'failed') {
            this.loadLevel(this.level.levelNum);
            this.startPlay();
          } else if (this.state === 'complete') {
            this.save.level = this.level.levelNum + 1;
            this.save.maxLevel = Math.max(this.save.maxLevel || 1, this.save.level);
            this._persist();
            this.loadLevel(this.save.level);
            this.startPlay();
          }
        }
        if (e.code === 'Escape') {
          const metaTop = [...document.querySelectorAll('.meta-overlay')].pop();
          if (metaTop) {
            const closeBtn = metaTop.querySelector('#rk-close, #wh-close, .btn-ghost');
            if (closeBtn) closeBtn.click();
            else metaTop.click();
          } else if (this.ui.mapScreen && !this.ui.mapScreen.classList.contains('hidden')) {
            sound.playClick();
            this.closeMap();
          } else if (this.state === 'customize') {
            this.closeCustomize();
          } else if (!this.ui.skinsModal.classList.contains('hidden') || !this.ui.upgradesModal.classList.contains('hidden')) {
            this._closeOverlays();
          }
        }
        if (e.code === 'KeyQ' && !e.repeat && this.state === 'rambo' && this.rambo && window.RamboMode) {
          window.RamboMode.setWeapon(this);
        }
        if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') && !e.repeat && this.state === 'rambo' && this.rambo && window.RamboMode) {
          window.RamboMode.triggerDash(this);
        }
        if (this.state === 'rambo' && this.rambo && window.RamboMode && !e.repeat && /^Digit[1-5]$/.test(e.code)) {
          const idx = Number(e.code.slice(5)) - 1;
          const w = window.RamboMode.WEAPONS[idx];
          if (w && window.RamboMode.weaponUnlocked(this, w.id)) window.RamboMode.setWeapon(this, w.id);
        }
        if (e.code === 'KeyR' && !e.repeat && (this.state === 'ready' || this.state === 'aiming' || this.state === 'sliding' || this.state === 'failed')) {
          this.loadLevel(this.level.levelNum);
          this.startPlay();
        }
      });
      window.addEventListener('keyup', (e) => this.keys.delete(e.code));
      window.addEventListener('blur', () => this.keys.clear());
      document.addEventListener('visibilitychange', () => { if (document.hidden) this.keys.clear(); });

      // Buttons must not keep focus, otherwise Space re-activates them
      document.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('button');
        if (b) b.blur();
      });

      // WebGL context loss (mobile): stop drawing; on restore reload (progress is already saved)
      this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.contextLost = true; });
      this.canvas.addEventListener('webglcontextrestored', () => { this._persist(); location.reload(); });
    }

    _shake(el) {
      el.classList.add('shake');
      setTimeout(() => el.classList.remove('shake'), 380);
    }

    _renderSkinsDrawer() {
      this.ui.skinsBank.textContent = this.save.bank;
      this.ui.skinsGrid.innerHTML = '';
      const rgb = (arr) => `rgb(${Math.round(arr[0]*255)}, ${Math.round(arr[1]*255)}, ${Math.round(arr[2]*255)})`;
      SAW_SKINS.forEach((skin) => {
        const owned = this.save.unlocked.includes(skin.id);
        const active = this.save.skin === skin.id;
        const req = skin.req;
        const have = req ? (this.save.stats[req.stat] || 0) : 0;
        const reqMet = (!req || have >= req.n) && (skin.src || 'shop') === 'shop';
        const card = document.createElement('button');
        card.className = 'skin-card' + (active ? ' active' : '') + (!owned && !reqMet ? ' locked' : '');
        card.dataset.rarity = skin.rarity || 'common';
        const pct = req ? Math.min(100, Math.round((have / req.n) * 100)) : 100;
        const status = active ? 'EQUIPPED'
          : owned ? 'SELECT'
          : skin.src === 'crate' ? '📦 FROM CRATES'
          : skin.src === 'streak' ? '🔥 7-DAY STREAK'
          : !reqMet ? `🔒 ${req.text}`
          : `🪵 ${skin.cost}`;
        const progressHtml = (!owned && !reqMet && req && (skin.src || 'shop') === 'shop')
          ? `<div class="skin-prog"><i style="width:${pct}%"></i></div><div class="skin-prog-txt">${Math.min(have, req.n)}/${req.n}</div>`
          : '';
        const artHtml = window.buildSawSVG
          ? window.buildSawSVG(skin, 'saw-svg')
          : `<div class="skin-swatch" style="--shell:${rgb(skin.body)};--trim:${rgb(skin.trim)};--handle:${rgb(skin.handle)};--blade:${rgb(skin.blade)};--cap:${rgb(skin.accent)}"><span class="sw-handle"></span><span class="sw-body"></span><span class="sw-bar"></span><span class="sw-eye"></span><span class="sw-cap"></span></div>`;
        card.innerHTML = `
          <div class="skin-art-wrap">${artHtml}</div>
          <div class="skin-name">${skin.name}</div>
          <div class="skin-status">${status}</div>
          ${progressHtml}
        `;
        card.addEventListener('click', () => {
          sound.unlock();
          if (owned) {
            this.save.skin = skin.id;
            sound.playClick();
            this._persist();
            this._renderSkinsDrawer();
          } else if (reqMet && this.save.bank >= skin.cost) {
            this.save.bank -= skin.cost;
            this.save.unlocked.push(skin.id);
            this.save.skin = skin.id;
            sound.playFinishCross();
            this._persist();
            this._updateHUD();
            this._renderSkinsDrawer();
          } else {
            sound.playFail();
            this._shake(card);
          }
        });
        this.ui.skinsGrid.appendChild(card);
      });
      if (window.Meta) window.Meta.renderTrails(this, this.ui.skinsGrid);
    }

    _renderUpgrades() {
      if (this.ui.upgradesBank) this.ui.upgradesBank.textContent = this.save.bank;
      const list = this.ui.upgradesList;
      list.innerHTML = '';
      UPGRADES.forEach((u) => {
        const lvl = this.upg(u.id);
        const maxed = lvl >= u.costs.length;
        const cost = maxed ? 0 : u.costs[lvl];
        const row = document.createElement('div');
        row.className = 'upg-row';
        const pips = u.costs.map((_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('');
        row.innerHTML = `
          <div class="upg-icon">${u.icon || '⚡'}</div>
          <div class="upg-info">
            <div class="upg-name">${u.name} <span class="upg-lvl">LV ${lvl}/${u.costs.length}</span></div>
            <div class="upg-desc">${u.desc}</div>
            <div class="upg-pips">${pips}</div>
          </div>
        `;
        const btn = document.createElement('button');
        const can = !maxed && this.save.bank >= cost;
        btn.className = 'upg-buy' + (maxed ? ' max' : can ? '' : ' cant');
        btn.textContent = maxed ? 'MAX' : `🪵 ${cost}`;
        btn.addEventListener('click', () => {
          sound.unlock();
          if (maxed) return;
          if (this.save.bank >= cost) {
            this.save.bank -= cost;
            this.save.upgrades[u.id] = lvl + 1;
            sound.playFinishCross();
            this._persist();
            this._updateHUD();
            this._renderUpgrades();
          } else {
            sound.playFail();
            this._shake(row);
          }
        });
        row.appendChild(btn);
        list.appendChild(row);
      });
    }

    loadLevel(num) {
      this.level = generateLevel(num);
      this._replay = !!(this.save.levelStars && this.save.levelStars[num]);   // already-cleared levels pay less (anti-farm)
      this.levelLogsTotal = this.level.logs.filter((l) => !l.iron && !l.barrel).length;
      this.score = 0;
      this.leapCombo = 0;
      this.logsCut = 0;
      this.runMaxChain = 0;
      this.boost = 0;
      this.cutZoom = 0;
      this.streaks = [];
      this._updateWarp(0);
      this.fuel = this.maxFuel();
      this.chain = 2 * this.upg('chain');          // "Combo Start" upgrade
      this.chainTimer = this.chain ? this.chainWindow() : 0;
      this.punch.x = this.punch.y = this.punch.z = this.punch.fov = 0;
      this.hitstop = 0;
      this.shakeMag = 0;
      this.acc = 0;
      this.slowMo = 1.0;
      this.aim.fromSlide = false;
      clearTimeout(this._comboTimer);
      clearTimeout(this._failTimer);
      clearTimeout(this._aftershockTimer);
      this._failTimer = null;
      this._aftershockTimer = null;
      this.debris = [];
      this.particles = [];
      this.rings = [];
      this.slashes = [];
      this.bursts = [];
      this.impactFlash = 0;
      this.camRoll = 0;
      this.camRollKick = 0;
      this.fury = 0;
      this.furyTimer = 0;
      this.bufferedAim = null;
      this.bonusState = null;
      this.popupLayer.innerHTML = '';

      const b = this.level.biome;
      Object.assign(this.engine.env, {
        skyTop: b.skyTop,
        skyMid: b.skyMid,
        skyHorizon: b.skyHorizon,
        sunColor: b.sunColor,
        sunPos: b.sunPos,
        lightDir: b.lightDir,
        lightColor: b.lightColor,
        skyColor: b.skyColor,
        groundColor: b.groundColor,
        fogColor: b.fogColor,
        fogStart: b.fogStart,
        fogEnd: b.fogEnd,
      });

      this.roadTex = {
        meadow: this.tex.roadMeadow,
        summer: this.tex.roadMeadow,
        autumn: this.tex.roadAutumn,
        snow: this.tex.roadSnow,
        night: this.tex.roadSnow,
        sunset: this.tex.roadSunset,
      }[this.level.biomeKey] || this.tex.roadSunset;
      this.terrainTex = (this.tex.terrain && this.tex.terrain[this.level.biomeKey]) || this.tex.terrain.sunset;
      this.gemsGot = 0;
      this.bladeTrail = [];

      this.saw.x = 0;
      this.saw.y = 0.72;
      this.saw.z = -1.5;
      this.saw.vx = 0;
      this.saw.vy = 0;
      this.saw.vz = 0;
      this.saw.angVelX = 0;
      this.saw.bouncesLeft = 0;
      this.saw.flightT = 0;
      this.saw.flightDur = 1;
      this.saw.rx = -Math.PI / 2;
      this.saw.ry = Math.PI - 0.58;
      this.saw.rz = 0;
      this.saw.launchRx = -Math.PI / 2;
      this.saw.launchRy = Math.PI - 0.58;
      this.saw.landYaw = Math.PI - 0.58;
      this.saw.targetFlipRx = -Math.PI / 2 - Math.PI * 2;
      this.saw.flipCount = 1;
      this.saw.flipWhooshIdx = 0;
      this.saw.jumpStyle = 'front';
      this.saw.jumpCutType = 'clean';
      this.saw.rollTurns = 0;
      this.saw.yawTurns = 0;
      this.saw.landWobble = 0;
      this.saw.landWobbleVel = 0;
      this.gateFade = 1;
      this.standU = 1;
      this.sawHidden = false;
      this.saw.slideVx = 0;
      this.saw.slideVz = 0;
      this.saw.hopVy = 0;
      this.saw.slideTimer = 0;
      this.saw.sqX = 1; this.saw.sqY = 1; this.saw.sqZ = 1;
      this.saw.sqVx = 0; this.saw.sqVy = 0; this.saw.sqVz = 0;
      this.saw.leanBack = 0;
      this.saw.failedAngle = 0;

      this.aim.active = false;
      this.aim.dx = 0;
      this.aim.range = 13.5;
      this.aim.targetX = 0;
      this.aim.targetZ = this.saw.z - this.aim.range;

      this.cam.x = 0;
      this.cam.y = 5.8;
      this.cam.z = 8.4;
      this.cam.tx = 0;
      this.cam.ty = 1.8;
      this.cam.tz = -20;
      this.cam.fov = 52;

      this.ui.failModal.classList.add('hidden');
      this.ui.winModal.classList.add('hidden');
      this.ui.multiplierHud.classList.add('hidden');
      this.ui.comboBanner.classList.add('hidden');
      this._buildPips();
      this._clearAimMarks();
      this._setReadout();
      this._updateHUD();
    }

    startPlay() {
      this.state = 'ready';
      sound.startMusic();
      this.paused = false;
      this.inputLockUntil = performance.now() + 300; // swallow key-repeat / double taps after a restart
      this.ui.titleScreen.classList.add('hidden');
      this.ui.mapScreen.classList.add('hidden');
      this.ui.skinsModal.classList.add('hidden');
      this.ui.upgradesModal.classList.add('hidden');
      this.ui.failModal.classList.add('hidden');
      this.ui.winModal.classList.add('hidden');
      this.ui.hud.classList.remove('hidden');
      this.ui.hint.classList.remove('hidden');
      this.ui.menuBtn.classList.remove('hidden');
      sound.setEngineIntensity(0.28);
      this._updateAimTarget();
      if (window.Meta) window.Meta.applyBooster(this);
      if (window.Tutorial) window.Tutorial.begin();
    }

    _unlockRambo() {
      if (this.save.ramboUnlocked) return;
      this.save.ramboUnlocked = true;
      this._persist();
      sound.playVictory();
      this._spawnConfetti(0, 3.2, -3.5, 90);
      this.shakeMag = Math.max(this.shakeMag, 0.45);
      this._updateHUD();
      if (this.state === 'title') {
        const el = document.createElement('div');
        el.className = 'combo-banner gold pop';
        el.style.zIndex = '45';
        el.textContent = '🔥 SECRET: RAMBO MODE! 🔥';
        this.popupLayer.appendChild(el);
        setTimeout(() => el.remove(), 1400);
      } else {
        this._showComboBanner('🔥 SECRET: RAMBO MODE! 🔥', true);
      }
    }

    _updateHUD() {
      const lvl = this.level ? this.level.levelNum : this.save.level;
      const biomeName = this.level ? this.level.biome.name : 'Golden Ridge';
      this.ui.scoreVal.textContent = this.score;
      this.ui.levelVal.textContent = lvl;
      this.ui.biomeTag.textContent = biomeName;
      this.ui.bankVal.textContent = this.save.bank;
      if (this.ui.titleBankVal) this.ui.titleBankVal.textContent = this.save.bank;
      if (this.ui.titleLevelVal) this.ui.titleLevelVal.textContent = lvl;
      if (this.ui.titleBiomeTag) this.ui.titleBiomeTag.textContent = this.level ? `${WORLD_INFO[this.level.biomeKey].icon} ${biomeName}` : biomeName;
      if (this.ui.titleRamboBtn) this.ui.titleRamboBtn.classList.remove('hidden');
      if (this.ui.lvlPrevBtn) this.ui.lvlPrevBtn.disabled = this.save.level <= 1;
      if (this.ui.lvlNextBtn) this.ui.lvlNextBtn.disabled = this.save.level >= this.save.maxLevel;
      const canUpg = this._hasAffordableUpgrade();
      if (this.ui.upgDot) this.ui.upgDot.classList.toggle('hidden', !canUpg);
      if (this.ui.titleUpgDot) this.ui.titleUpgDot.classList.toggle('hidden', !canUpg);
      this._updatePips();
    }

    // Tier t needs this fraction of the (cuttable) logs: 30% + 70% * (t-1)/maxTier
    _tierThreshold(t, maxTier) { return t <= 1 ? 0 : 0.3 + 0.7 * (t - 1) / maxTier; }

    _earnTier() {
      const maxTier = this.level.bonusLogs.length;
      if (this.logsCut === 0 || !this.levelLogsTotal) return 1;
      const ratio = this.logsCut / this.levelLogsTotal;
      return clamp(1 + Math.floor(clamp((ratio - 0.3) / 0.7, 0, 1) * maxTier), 1, maxTier);
    }

    _buildPips() {
      const el = this.ui.tierPips;
      el.innerHTML = '';
      this.pipEls = [];
      const maxTier = this.level.bonusLogs.length;
      for (let t = 1; t <= maxTier; t++) {
        const sp = document.createElement('span');
        sp.className = 'pip';
        sp.textContent = `${t}X`;
        el.appendChild(sp);
        this.pipEls.push(sp);
      }
    }

    _updatePips() {
      if (!this.level || !this.pipEls) return;
      const maxTier = this.level.bonusLogs.length;
      const tier = this._earnTier();
      this.pipEls.forEach((sp, i) => {
        sp.classList.toggle('lit', i + 1 <= tier);
        sp.classList.toggle('next', i + 1 === tier + 1);
      });
      if (tier >= maxTier) {
        this.ui.tierNeed.textContent = this.logsCut >= this.levelLogsTotal ? 'PERFECT RUN!' : `${maxTier}X bonus locked in!`;
      } else {
        const need = Math.ceil(this._tierThreshold(tier + 1, maxTier) * this.levelLogsTotal - 1e-9) - this.logsCut;
        this.ui.tierNeed.textContent = `${Math.max(1, need)} more log${need === 1 ? '' : 's'} for ${tier + 1}X`;
      }
    }

    // Per-render-frame HUD bits (progress, fuel, chain)
    _refreshDynamicHUD() {
      if (!this.level) return;
      const ui = this.ui;
      const pct = clamp((-this.saw.z - 1.5) / (-this.level.finishZ - 1.5), 0, 1);
      ui.progressFill.style.width = `${Math.round(pct * 100)}%`;
      const f = clamp(this.fuel / this.maxFuel(), 0, 1);
      ui.fuelFill.style.width = `${(f * 100).toFixed(1)}%`;
      ui.fuelVal.textContent = Math.ceil(this.fuel);
      ui.fuelWrap.classList.toggle('low', f < 0.25 && this.state !== 'title');
      const playing = this.state === 'ready' || this.state === 'aiming' || this.state === 'flying' || this.state === 'sliding';
      if (playing && this.chain >= 2) {
        ui.chainHud.classList.remove('hidden');
        ui.chainVal.textContent = this.chain;
        const m = this._chainMult();
        ui.chainMult.textContent = m > 1 ? `x${m}` : '';
        const inMotion = this.state === 'flying' || this.state === 'sliding';
        const frac = inMotion ? clamp(this.chainTimer / this.chainWindow(), 0, 1) : 1;
        ui.chainFill.style.width = `${(frac * 100).toFixed(0)}%`;
        ui.chainHud.classList.toggle('urgent', inMotion && this.chainTimer < 0.95 && this.furyTimer <= 0);
      } else {
        ui.chainHud.classList.add('hidden');
        ui.chainHud.classList.remove('urgent');
      }
      if (ui.furyWrap && ui.furyFill) {
        const furyActive = this.furyTimer > 0;
        const furyPct = furyActive ? clamp(this.furyTimer / 4.5, 0, 1) : clamp((this.fury || 0) / 100, 0, 1);
        ui.furyFill.style.width = `${(furyPct * 100).toFixed(1)}%`;
        ui.furyWrap.classList.toggle('active', furyActive);
      }

      // The aim tag floats at the landing ring; the leap's fuel cost previews as a ghost on the bar
      if (this.state === 'aiming' && this.aim.ball) {
        const sp = this.engine.projectToScreen(this.aim.targetX, 0.4, this.aim.targetZ);
        if (sp) { ui.aimReadout.style.left = `${sp.x}px`; ui.aimReadout.style.top = `${sp.y}px`; }
        const cf = clamp((this.aim.cost || 0) / this.maxFuel(), 0, 1);
        ui.fuelCost.style.display = 'block';
        ui.fuelCost.style.left = `${Math.max(0, f - cf) * 100}%`;
        ui.fuelCost.style.width = `${Math.min(f, cf) * 100}%`;
      } else {
        ui.fuelCost.style.display = 'none';
      }
    }

    _setReadout(text, tone) {
      const el = this.ui.aimReadout;
      if (this.state !== 'aiming' || !text) {
        el.classList.add('hidden');
        this._readoutKey = '';
        return;
      }
      const key = `${tone}|${text}`;
      if (key !== this._readoutKey) {
        this._readoutKey = key;
        el.textContent = text;
        el.className = `aim-tag ${tone}`;
      }
    }

    _bumpScoreBadge() {
      const el = this.ui.scoreBadge;
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
    }

    _showComboBanner(text, gold = false) {
      const el = this.ui.comboBanner;
      el.textContent = text;
      el.classList.toggle('gold', gold);
      el.classList.remove('hidden', 'pop');
      void el.offsetWidth;
      el.classList.add('pop');
      clearTimeout(this._comboTimer);
      this._comboTimer = setTimeout(() => el.classList.add('hidden'), 1100);
    }

    _spawnPopup(x, y, z, text, cls = '') {
      const sp = this.engine.projectToScreen(x, y, z);
      if (!sp) return;
      const el = document.createElement('div');
      el.className = `float-popup ${cls}`;
      el.textContent = text;
      el.style.left = `${sp.x}px`;
      el.style.top = `${sp.y}px`;
      this.popupLayer.appendChild(el);
      setTimeout(() => el.remove(), 950);
    }

    // Exact Newtonian projectile velocity solver matching the preview arc 1:1!
    _solveBallistics(startX, startY, startZ, targetX, targetZ) {
      const G = this.GRAV;
      const dist = Math.hypot(targetX - startX, targetZ - startZ);
      // Buoyant, heroic elastic arc vaulted high into open sky so jumps feel huge and juicy!
      const apexY = clamp(2.85 + dist * 0.115, 3.05, 4.75);
      const vyUp = Math.sqrt(Math.max(0.5, 2 * G * Math.max(0.5, apexY - startY)));
      const tUp = vyUp / G;
      const tDown = Math.sqrt(Math.max(0.1, 2 * Math.max(0.5, apexY - this.saw.groundY) / G));
      const totalT = tUp + tDown;
      return {
        vx: (targetX - startX) / totalT,
        vy: vyUp,
        vz: (targetZ - startZ) / totalT,
        totalT,
        apexY,
      };
    }

    _triggerDiveSlam() {
      this.saw.slamming = true;
      this.saw.vx *= 0.25;
      this.saw.vz *= 0.25;
      this.saw.vy = -26;
      this.saw.angVelX = -16;
      this.punch.fov += 3.5;
      this.shakeMag = Math.max(this.shakeMag, 0.22);
      sound.playLaunch(0.95);
      this._spawnBladeSparks(this.saw.x, this.saw.y, this.saw.z, 14);
      this._spawnPopup(this.saw.x, this.saw.y + 1.1, this.saw.z, 'SLAM!', 'gold');
    }

    _updateAimTarget() {
      const maxX = 3.85;
      let tx = clamp(this.saw.x + this.aim.dx, -maxX, maxX);
      const tz = Math.max(this.level.finishZ - 2.0, this.saw.z - this.aim.range);

      // Soft aim-assist magnetism toward nearby high-value clusters / barrels / gems
      let bestSnap = null, bestD = 0.68;
      for (const l of this.level.logs) {
        if (l.sliced || l.iron || l.z > this.saw.z - 2 || l.z < tz - 1.5) continue;
        const d = Math.abs(l.x - tx);
        if (d < bestD && (l.barrel || l.golden || l.maxHp >= 2)) {
          bestD = d; bestSnap = l.x;
        }
      }
      if (bestSnap !== null) {
        tx = lerp(tx, clamp(bestSnap, -maxX, maxX), 0.45);
        if (!this.aim.snapBeep) {
          this.aim.snapBeep = true;
          if (this.state === 'aiming' && sound.playClick) sound.playClick();
        }
      } else {
        this.aim.snapBeep = false;
      }

      this.aim.targetX = tx;
      this.aim.targetZ = tz;

      const ball = this._solveBallistics(this.saw.x, this.saw.y, this.saw.z, tx, tz);
      this.aim.ball = ball;

      // Predict shot damage from Blade Power upgrade + Power Slash + Fever + Fury!
      const isPower = !!this.aim.power;
      const isPerfect = isPower && this.aim.charge <= 0.80;
      const isFury = this.furyTimer > 0;
      const feverDmg = this.chain >= 6 ? 1 : 0;
      const predDmg = this.powerDmg() + (isPower ? 1 : 0) + (isPerfect ? 1 : 0) + feverDmg + (isFury ? 2 : 0);

      const logs = this.level.logs;
      const tmp = this._tmpPos;
      const tmpN = {};
      const targets = new Set();
      const barrelTimes = new Map();
      let hitIron = false, hitStump = false, willCrackOnly = false;
      for (const l of logs) { l.highlight = 0; l.warn = 0; }
      const steps = 44;
      for (let i = 1; i <= steps; i++) {
        const t = (i / steps) * ball.totalT;
        const px = this.saw.x + ball.vx * t;
        const pz = this.saw.z + ball.vz * t;
        const py = this.saw.y + ball.vy * t - 0.5 * this.GRAV * t * t;
        for (const log of logs) {
          if (log.sliced || log.clanged) continue;
          this._logPos(log, this.time + t, tmp);
          if (!this._hits(tmp, px, py, pz, false)) continue;
          if (log.iron) { log.warn = 1; hitIron = true; }
          else {
            log.highlight = 1;
            targets.add(log);
            if ((log.hp || 1) > predDmg) willCrackOnly = true;
            if (log.barrel && !barrelTimes.has(log)) barrelTimes.set(log, { t, x: tmp.x, y: tmp.y, z: tmp.z });
          }
        }
        for (const st of this.level.stumps) {
          const d = Math.hypot(px - st.x, pz - st.z);
          if (d < st.radius * 0.90 && py < st.height + 0.45) hitStump = true;
        }
      }
      for (const [, bp] of barrelTimes) {
        for (const o of logs) {
          if (o.sliced || o.iron || o.barrel || targets.has(o)) continue;
          this._logPos(o, this.time + bp.t, tmpN);
          if (Math.hypot(tmpN.x - bp.x, tmpN.z - bp.z) < 3.8 && Math.abs(tmpN.y - bp.y) < 1.9) { o.highlight = 1; targets.add(o); }
        }
      }
      const fall = this._gapAt(tx, tz);
      this.aim.danger = hitStump || hitIron || fall;
      this.aim.count = targets.size;

      const n = targets.size;
      this.aim.tone = this.aim.danger ? 'red' : n === 0 ? 'red' : (isFury || isPerfect) ? 'gold' : isPower ? 'gold' : willCrackOnly ? 'cyan' : n >= 3 ? 'gold' : 'green';
      this.aim.cost = this.leapCost(this.aim.range);
      const label = this.aim.danger ? 'DANGER' : n === 0 ? 'MISS' : isFury ? `FURY ×${n}` : isPerfect ? `PERF ×${n}` : isPower ? `PWR ×${n}` : willCrackOnly ? `CHIP ×${n}` : `×${n}`;
      this._setReadout(label, this.aim.tone);
      if (this.state === 'aiming') {
        const frac = clamp((this.aim.range - 6.5) / (this.maxRange() - 6.5), 0, 1);
        sound.setEngineIntensity(0.32 + Math.max(frac, this.aim.charge || 0) * 0.78);
      }
    }

    launchSaw() {
      if (window.Tutorial && window.Tutorial.blocksLaunch()) { this.aim.active = false; if (this.state === 'aiming') this.state = 'ready'; this._clearAimMarks(); this._setReadout(); return; }
      this._updateAimTarget();
      const b = this.aim.ball;
      const cost = this.leapCost(this.aim.range);
      this.fuel = Math.max(0, this.fuel - cost);
      this.saw.vx = b.vx;
      this.saw.vy = b.vy;
      this.saw.vz = b.vz;
      this.saw.slideVx = 0;
      this.saw.slideVz = 0;
      this.saw.hopVy = 0;
      this.saw.flightT = 0;
      this.saw.flightDur = Math.max(0.32, b.totalT);
      this.saw.launchFromStand = true;
      this.saw.launchRx = this.saw.rx;
      this.saw.launchRy = this.saw.ry;
      // Show a crisp 3/4 side silhouette of the spinning blade during the flip and land standing upright on the tip!
      this.saw.landYaw = Math.PI - 0.58 + clamp(Math.atan2(-b.vx, -b.vz) * 0.25, -0.35, 0.35);
      // Dynamic per-jump roll + cut variety: every jump gets ONE signature roll & cut style locked across the whole jump!
      this._jumpCount = (this._jumpCount || 0) + 1;
      const aimSide = Math.abs(this.aim.dx);
      const cutCycle = [
        { style: 'front',     cut: 'clean',    label: 'CLEAN SLASH' },
        { style: 'backflip',  cut: 'vertical', label: 'CLEAVE DROP!' },
        { style: 'corkscrew', cut: 'cross',    label: 'X-CUT ROLL!' },
        { style: 'double',    cut: 'crit',     label: 'CRIT FLIP!' },
        { style: 'helix',     cut: 'tornado',  label: 'TORNADO SHRED!' },
      ];
      let picked = cutCycle[(this._jumpCount - 1) % cutCycle.length];
      if (this.furyTimer > 0) {
        picked = cutCycle[4]; // helix / tornado
      } else if (this.aim.power) {
        picked = this._jumpCount % 2 === 0 ? cutCycle[4] : aimSide >= 1.2 ? cutCycle[2] : cutCycle[3];
      } else if (aimSide >= 1.35) {
        picked = cutCycle[2]; // corkscrew / cross
      }
      // Guarantee consecutive jumps never repeat the exact same cut style when cycling normally
      if (this.furyTimer <= 0 && picked.cut === this._lastJumpCut && !this.aim.power) {
        picked = cutCycle[(cutCycle.indexOf(picked) + 1) % cutCycle.length];
      }
      const jumpStyle = picked.style;
      const jumpCutType = picked.cut;
      this._lastJumpCut = jumpCutType;
      let flipTurns = jumpStyle === 'double' ? 2 : 1;
      let rollTurns = jumpStyle === 'corkscrew' ? (this.aim.dx >= 0 ? -1 : 1) : 0;
      let yawTurns = jumpStyle === 'helix' ? (this.aim.dx >= 0 ? -1 : 1) : 0;
      let flipDir = jumpStyle === 'backflip' ? 1 : -1;
      const doubleFlip = flipTurns >= 2 || jumpStyle === 'helix';
      this.saw.jumpStyle = jumpStyle;
      this.saw.jumpCutType = jumpCutType;
      this.saw.flipCount = flipTurns;
      this.saw.rollTurns = rollTurns;
      this.saw.yawTurns = yawTurns;
      this.saw.flipWhooshIdx = 0;
      this.saw.targetFlipRx = -Math.PI / 2 + flipDir * Math.PI * 2 * flipTurns;
      this.saw.landWobble = 0;
      this.saw.landWobbleVel = 0;
      this.saw.angVelX = 0;
      this.saw.bouncesLeft = 0;
      this.saw.slamming = false;
      this.saw.powerSlash = !!this.aim.power;
      this.saw.perfectSlash = !!this.aim.power && this.aim.charge <= 0.80;
      this.slowMo = 1.0;
      this.leapCombo = 0;
      for (const st of this.level.stumps) { st.minD = 99; st.passed = false; }
      this.chainTimer = Math.max(this.chainTimer, this.chainWindow());
      this.state = 'flying';
      this.aim.active = false;
      this.aim.fromSlide = false;
      this.aim.charge = 0;
      this.aim.power = false;
      this.bufferedAim = null;
      this.ui.hint.classList.add('hidden');
      this._clearAimMarks();
      this._setReadout();
      this._impulseSquash(this.saw.powerSlash ? 0.58 : 0.65, this.saw.powerSlash ? 1.66 : 1.54, this.saw.powerSlash ? 0.66 : 0.72);
      sound.playLaunch(this.saw.powerSlash ? 1.0 : clamp(this.aim.range / 18, 0.25, 1), { doubleFlip, fury: this.furyTimer > 0 });
      sound.setEngineIntensity(this.saw.powerSlash || this.furyTimer > 0 ? 1.28 : 1.05);
      this._spawnDustBurst(this.saw.x, 0.16, this.saw.z, this.saw.powerSlash ? 16 : 9, this.saw.powerSlash ? [1.0, 0.86, 0.32] : [0.92, 0.82, 0.68]);
      if (this.saw.perfectSlash) {
        sound.playPerfectLaunch && sound.playPerfectLaunch();
        this._spawnBladeSparks(this.saw.x, this.saw.y + 0.3, this.saw.z, 24);
        this.rings.push({ x: this.saw.x, y: this.saw.y + 0.22, z: this.saw.z, size: 1.0, maxSize: 4.4, life: 0.32, maxLife: 0.32, golden: true });
        this.punch.fov += 4.2;
        this._showComboBanner(`PERFECT · ${picked.label}`, true);
      } else if (this.saw.powerSlash) {
        this._spawnBladeSparks(this.saw.x, this.saw.y + 0.3, this.saw.z, 18);
        this.punch.fov += 3.2;
        this._showComboBanner(`POWER · ${picked.label}`, true);
      } else if (jumpCutType !== 'clean') {
        this._showComboBanner(picked.label, jumpCutType === 'tornado' || jumpCutType === 'crit');
      }
      if (cost > 0) this._spawnPopup(this.saw.x, this.saw.y + 2.3, this.saw.z, `-${Math.round(cost)} FUEL`, 'fuel');
      else this._spawnPopup(this.saw.x, this.saw.y + 2.3, this.saw.z, 'FREE FURY!', 'gold');
    }

    _addFury(amount) {
      if (this.furyTimer > 0 || this.state === 'bonus' || this.state === 'complete' || this.state === 'failed') return;
      this.fury = Math.min(100, (this.fury || 0) + amount);
      if (this.fury >= 100) {
        this.fury = 0;
        this.furyTimer = 4.5;
        this.boost = Math.max(this.boost, 1.35);
        this.hitstop = Math.max(this.hitstop, 0.05);
        this.shakeMag = Math.max(this.shakeMag, 0.46);
        this.punch.fov += 5.5;
        this._triggerImpactFlash(0.68);
        this.rings.push({ x: this.saw.x, y: this.saw.y + 0.25, z: this.saw.z, size: 1.2, maxSize: 8.5, life: 0.45, maxLife: 0.45, golden: true });
        this._spawnBladeSparks(this.saw.x, this.saw.y + 0.35, this.saw.z, 34);
        sound.playFuryStart && sound.playFuryStart();
        this._showComboBanner('⚡ BLADE FURY! 2X', true);
      }
    }

    _spawnSlashArc(x, y, z, golden = false, big = false, cutType = 'clean') {
      if (!this.slashes) this.slashes = [];
      const isGold = golden || this.furyTimer > 0 || cutType === 'crit';
      const pushArc = (ang, sz, life = 0.22) => {
        this.slashes.push({ x, y, z, angle: ang, size: sz, life, maxLife: life, golden: isGold });
      };
      if (cutType === 'cross') {
        pushArc(0.76, big ? 4.6 : 4.0, 0.22);
        pushArc(-0.76, big ? 4.6 : 4.0, 0.22);
      } else if (cutType === 'tornado') {
        pushArc(-0.88, 4.2, 0.24);
        pushArc(0.0, 4.8, 0.24);
        pushArc(0.88, 4.2, 0.24);
      } else if (cutType === 'vertical') {
        pushArc(0.0, big ? 4.9 : 4.0, 0.22);
      } else if (cutType === 'crit') {
        pushArc((Math.random() > 0.5 ? 1 : -1) * 0.52, 5.2, 0.25);
        pushArc(0.0, 3.8, 0.20);
      } else {
        pushArc((Math.random() > 0.5 ? 1 : -1) * (0.38 + Math.random() * 0.42), big ? 4.4 : 3.5, 0.21);
      }
      if (!this.bursts) this.bursts = [];
      this.bursts.push({
        x, y, z: z + 0.34,
        rot: Math.random() * Math.PI,
        size: cutType === 'crit' || cutType === 'tornado' ? 2.9 : big ? 2.4 : 1.9,
        life: 0.11,
        maxLife: 0.11,
        golden: isGold,
      });
    }

    _triggerImpactFlash(strength = 0.35) {
      this.impactFlash = Math.max(this.impactFlash || 0, Math.min(0.82, strength));
    }

    _spawnSmoke(x, y, z, count = 8) {
      for (let i = 0; i < count; i++) {
        this.particles.push({
          kind: 'smoke',
          x: x + (Math.random() - 0.5) * 0.4, y, z: z + (Math.random() - 0.5) * 0.3,
          vx: (Math.random() - 0.5) * 1.0, vy: 0.8 + Math.random() * 1.2, vz: 0.4 + Math.random() * 0.8,
          size: 0.7 + Math.random() * 0.5,
          color: [1, 1, 1],
          life: 0.8 + Math.random() * 0.4, maxLife: 1.2,
          grav: -0.6,
        });
      }
    }

    _spawnDustBurst(x, y, z, count = 8, color = [0.90, 0.80, 0.64]) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 1.4 + Math.random() * 3.2;
        this.particles.push({
          kind: 'chip',
          x, y, z,
          vx: Math.cos(a) * spd,
          vy: 1.2 + Math.random() * 3.2,
          vz: Math.sin(a) * spd,
          rx: Math.random() * 6,
          ry: Math.random() * 6,
          vr: (Math.random() - 0.5) * 14,
          size: 0.10 + Math.random() * 0.13,
          color,
          life: 0.42 + Math.random() * 0.26,
          maxLife: 0.68,
          grav: 11,
        });
      }
    }

    _spawnWoodChips(x, y, z, isGolden = false, count = 18) {
      const palette = isGolden
        ? [[1.0, 0.86, 0.24], [1.0, 0.72, 0.14], [1.0, 0.96, 0.76]]
        : [[0.86, 0.62, 0.30], [0.64, 0.34, 0.14], [0.98, 0.84, 0.54]];
      for (let i = 0; i < count; i++) {
        const a = (Math.random() - 0.5) * Math.PI * 2;
        const spd = 2.4 + Math.random() * 6.0;
        const c = palette[i % palette.length];
        this.particles.push({
          kind: 'curl', // thin wood-shaving curls!
          x: x + (Math.random() - 0.5) * 0.45,
          y: y + Math.random() * 0.3,
          z: z + (Math.random() - 0.5) * 0.25,
          vx: Math.cos(a) * spd,
          vy: 2.8 + Math.random() * 5.2,
          vz: Math.sin(a) * spd * 0.7 + 1.8,   // biased toward the camera
          rx: Math.random() * 6,
          ry: Math.random() * 6,
          vr: (Math.random() - 0.5) * 20,
          size: 0.16 + Math.random() * 0.16,
          color: c,
          life: 0.75 + Math.random() * 0.45,
          maxLife: 1.2,
          grav: 13,
        });
      }
    }

    // Iconic right-edge golden spark spray just like the reference image!
    _spawnBladeSparks(x, y, z, count = 16) {
      for (let i = 0; i < count; i++) {
        const spread = (Math.random() - 0.3) * 1.1;
        const spd = 3.8 + Math.random() * 7.8;
        this.particles.push({
          kind: 'spark',
          x: x + 0.22 + Math.random() * 0.15,
          y: y + (Math.random() - 0.5) * 0.2,
          z: z + (Math.random() - 0.5) * 0.15,
          vx: Math.cos(spread) * spd,
          vy: 2.0 + Math.random() * 5.4,
          vz: Math.sin(spread) * spd * 0.6,
          size: 0.22 + Math.random() * 0.22,
          color: i % 2 === 0 ? [1.0, 0.94, 0.48] : [1.0, 0.60, 0.18],
          life: 0.26 + Math.random() * 0.24,
          maxLife: 0.50,
          grav: 11,
        });
      }
    }

    _spawnConfetti(x, y, z, count = 68) {
      const colors = [
        [1.0, 0.30, 0.38], [1.0, 0.84, 0.14], [0.22, 0.86, 0.48],
        [0.32, 0.74, 1.0], [0.88, 0.42, 1.0],
      ];
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 3.0 + Math.random() * 8.5;
        this.particles.push({
          kind: 'confetti',
          x: x + (Math.random() - 0.5) * 3,
          y: y + Math.random() * 2,
          z: z + (Math.random() - 0.5) * 2,
          vx: Math.cos(a) * spd,
          vy: 6.0 + Math.random() * 8.5,
          vz: Math.sin(a) * spd * 0.7,
          rx: Math.random() * 6,
          ry: Math.random() * 6,
          vr: (Math.random() - 0.5) * 14,
          size: 0.22 + Math.random() * 0.18,
          color: colors[i % colors.length],
          life: 2.2 + Math.random() * 1.4,
          maxLife: 3.6,
          grav: 7.5,
        });
      }
    }

    _explodeBarrel(log) {
      this.chain += 1;
      this.chainTimer = this.chainWindow();
      this.runMaxChain = Math.max(this.runMaxChain, this.chain);
      this.score += 2;
      this.fuel = Math.min(this.maxFuel(), this.fuel + 10);
      for (const o of this.level.logs) {
        if (o === log || o.sliced || o.iron || o.barrel) continue;
        if (Math.hypot(o.x - log.x, o.z - log.z) < 3.6 && Math.abs(o.y - log.y) < 1.8) this._sliceLog(o);
      }
      this.rings.push({ x: log.x, y: log.y, z: log.z, size: 1, maxSize: 7, life: 0.5, maxLife: 0.5, golden: true });
      this.rings.push({ x: log.x, y: log.y, z: log.z, size: 1, maxSize: 5, life: 0.35, maxLife: 0.35, golden: false });
      this._spawnWoodChips(log.x, log.y, log.z, true, 30);
      this._spawnBladeSparks(this.saw.x, log.y, log.z, 40);
      this.shakeMag = Math.max(this.shakeMag, 0.75);
      this.hitstop = 0.08;
      this.punch.fov += 4;
      this.punch.z += 0.4;
      sound.playExplosion();
      this._spawnPopup(log.x, log.y + 1.5, log.z, 'BOOM!', 'gold big');
      this._updateHUD();
    }

    _collectGem(gm, gy) {
      gm.collected = true;
      this.gemsGot = (this.gemsGot || 0) + 1;
      const bonus = 20 + Math.floor(this.level.levelNum * 2.5);
      this.save.bank += bonus;
      this.fuel = Math.min(this.maxFuel(), this.fuel + 10);
      this.score += 3;
      this.shakeMag = Math.max(this.shakeMag, 0.16);
      this.punch.fov += 1.4;
      sound.playBonusSlice(Math.min(5, this.gemsGot + 2));
      this._updateHUD();
      this._bumpScoreBadge();
      this.rings.push({ x: gm.x, y: gy, z: gm.z, size: 0.9, maxSize: 3.6, life: 0.34, maxLife: 0.34, golden: true });
      for (let i = 0; i < 18; i++) {
        const a = Math.random() * Math.PI * 2, spd = 2 + Math.random() * 5.5;
        this.particles.push({
          kind: 'spark', x: gm.x, y: gy, z: gm.z,
          vx: Math.cos(a) * spd, vy: 1.8 + Math.random() * 4.5, vz: Math.sin(a) * spd,
          size: 0.32 + Math.random() * 0.28, color: [0.35 + Math.random() * 0.4, 0.95, 1.0],
          life: 0.48 + Math.random() * 0.3, maxLife: 0.78, grav: 5,
        });
      }
      this._spawnPopup(gm.x, gy + 1.05, gm.z, `💎 +${bonus}`, 'gold');
    }

    _sliceLog(log, forceDmg = 0) {
      if (log.barrel) { log.sliced = true; this._explodeBarrel(log); return; }
      // Prevent double-hitting the exact same multi-HP log in the same swing frame
      if (!forceDmg && this.time - (log.lastHitAt || -10) < 0.14) return;
      log.lastHitAt = this.time;

      const baseDmg = this.powerDmg() + (this.chain >= 6 ? 1 : 0) + (this.furyTimer > 0 ? 2 : 0);
      const bonusDmg = (this.saw.slamming ? 3 : 0) + (this.saw.powerSlash ? 1 : 0) + (this.saw.perfectSlash ? 1 : 0);
      const dmg = forceDmg || (baseDmg + bonusDmg);
      log.hp = (log.hp !== undefined ? log.hp : 1) - dmg;

      // Non-lethal hit on multi-HP logs: crack, spark, count toward leapCombo so it NEVER triggers a whiff penalty!
      if (log.hp > 0) {
        log.dmgFlash = 1.0;
        log.shakeT = 1.0;
        this.leapCombo += 1;
        this.chain += 1;
        this.chainTimer = this.chainWindow();
        this.runMaxChain = Math.max(this.runMaxChain, this.chain);
        this.score += dmg;
        this.fuel = Math.min(this.maxFuel(), this.fuel + 6);
        this._addFury(8);
        this._spawnSlashArc(log.x, log.y + 0.15, log.z, false, false);
        this._updateHUD();
        this._bumpScoreBadge();
        this.hitstop = Math.max(this.hitstop, 0.036);
        this.cutZoom = Math.max(this.cutZoom || 0, 0.50);
        this.shakeMag = Math.max(this.shakeMag, 0.22);
        this.punch.fov += 1.4;
        this._spawnWoodChips(log.x, log.y + 0.15, log.z, log.golden, 14);
        this._spawnBladeSparks(this.saw.x, log.y + 0.2, log.z, 16);
        if (sound.playWoodCrack) sound.playWoodCrack(clamp(log.x / 4.2, -0.85, 0.85));
        else sound.playSlice(Math.min(6, this.chain), false);
        this._spawnPopup(log.x, log.y + 1.25, log.z, `CRACK! -${dmg}`, 'fuel');
        return;
      }

      log.sliced = true;
      this.leapCombo += 1;
      this.logsCut += 1;
      this.chain += 1;
      this.runMaxChain = Math.max(this.runMaxChain, this.chain);
      if (window.Meta) window.Meta.onChain(this);
      this.chainTimer = this.chainWindow();
      this.save.stats.maxChain = Math.max(this.save.stats.maxChain, this.chain);
      const mult = this._chainMult();
      const tierMul = log.tier === 'ironwood' ? 4 : log.tier === 'oak' ? 2 : 1;
      const base = (log.golden ? 3 : 1) * tierMul;
      const gain = base * mult;
      this.score += gain;
      this.fuel = Math.min(this.maxFuel(), this.fuel + (log.golden ? 22 : log.tier === 'ironwood' ? 22 : log.tier === 'oak' ? 16 : 12));
      // Every log hit during this jump uses the jump's locked cut style (switches on the NEXT jump!)
      const cutType = this.saw.jumpCutType || 'clean';

      this._addFury(log.golden || log.tier === 'ironwood' ? 24 : 14);
      this._spawnSlashArc(log.x, log.y + 0.18, log.z, log.golden, log.golden || tierMul > 1 || cutType !== 'clean', cutType);
      this._updateHUD();
      this._bumpScoreBadge();

      // Impact escalation: the longer the chain, the harder each cut hits!
      const c = Math.min(this.chain, 10);
      this._impulseSquash(1.22, 0.80, 1.22);
      this.hitstop = Math.min(0.075, (cutType === 'crit' || cutType === 'tornado' || log.golden || tierMul > 1 ? 0.064 : 0.048) + c * 0.002);
      this.cutZoom = Math.max(this.cutZoom || 0, log.golden || tierMul > 1 || cutType === 'crit' ? 1.0 : 0.78);
      this.shakeMag = Math.max(this.shakeMag, (cutType === 'crit' || log.golden || tierMul > 1 ? 0.40 : cutType === 'cross' || cutType === 'tornado' ? 0.32 : 0.24) + c * 0.018);
      this.punch.z -= 0.40 + c * 0.04;
      this.punch.x += clamp(log.x - this.saw.x, -1.5, 1.5) * 0.14;
      this.punch.y -= 0.12 + c * 0.010;
      this.punch.fov += 1.6 + c * 0.35;
      // Directional camera roll kick toward the sliced log side (Katana Zero / Hi-Fi Rush punch!)
      this.camRollKick = clamp((this.camRollKick || 0) + (log.x >= this.saw.x ? 1 : -1) * (log.golden || this.leapCombo >= 2 ? 0.046 : 0.026), -0.08, 0.08);
      if (log.golden || tierMul > 1 || this.leapCombo >= 2 || this.furyTimer > 0 || cutType === 'crit') {
        this._triggerImpactFlash(log.golden || this.furyTimer > 0 || cutType === 'crit' ? 0.44 : 0.26);
      } else {
        this._triggerImpactFlash(0.12);
      }
      // Symmetrical perpendicular sawdust cloud fan shooting left & right out of the cut seam!
      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          this.particles.push({
            kind: 'smoke',
            x: log.x + side * (0.28 + k * 0.16),
            y: log.y + 0.12 + (Math.random() - 0.5) * 0.22,
            z: log.z + 0.15,
            vx: side * (3.2 + Math.random() * 2.2),
            vy: 0.8 + Math.random() * 1.2,
            vz: -0.2 + Math.random() * 0.6,
            size: 0.34 + Math.random() * 0.24,
            color: log.golden ? [1.0, 0.92, 0.55] : [0.96, 0.84, 0.62],
            life: 0.32 + Math.random() * 0.16,
            maxLife: 0.48,
            grav: 1.5,
          });
        }
      }

      const halfLen = log.len * 0.49;
      const splitVxMul = cutType === 'vertical' ? 1.32 : cutType === 'tornado' ? 1.20 : 1.0;
      const splitVyMul = cutType === 'tornado' ? 1.32 : cutType === 'vertical' ? 0.78 : 1.0;
      const splitSpinMul = cutType === 'tornado' ? 1.95 : cutType === 'cross' ? 1.38 : 1.0;
      for (const side of [-1, 1]) {
        this.debris.push({
          x: log.x + side * (halfLen * 0.56),
          y: log.y + 0.06,
          z: log.z,
          vx: side * (2.1 + Math.random() * 1.2) * splitVxMul,
          vy: (2.6 + Math.random() * 1.2) * splitVyMul,
          vz: -0.6 + Math.random() * 0.9,
          rx: (Math.random() - 0.5) * 0.8,
          ry: 0,
          rz: Math.PI / 2,
          vrx: (Math.random() - 0.5) * 5 * splitSpinMul,
          vry: side * (2.8 + Math.random() * 2.0) * splitSpinMul,
          vrz: -side * (2.0 + Math.random() * 1.6) * splitSpinMul,
          len: halfLen,
          radius: log.radius,
          golden: log.golden,
          cutFlash: 1.0,
          life: 3.2,
        });
      }

      this.rings.push({
        x: log.x, y: log.y + 0.22, z: log.z,
        size: 0.9, maxSize: cutType === 'crit' || log.golden ? 4.6 : cutType === 'cross' || cutType === 'tornado' ? 3.8 : 3.0,
        life: 0.32, maxLife: 0.32, golden: log.golden || cutType === 'crit' || cutType === 'cross',
      });
      if (cutType === 'crit') {
        this.rings.push({ x: log.x, y: log.y + 0.24, z: log.z, size: 1.2, maxSize: 4.5, life: 0.28, maxLife: 0.28, golden: true });
      }
      this._spawnWoodChips(log.x, log.y + 0.2, log.z, log.golden, cutType === 'tornado' || log.golden ? 24 : 15);
      this._spawnBladeSparks(this.saw.x, log.y + 0.25, log.z, cutType === 'crit' || log.golden ? 26 : 16);
      sound.playSlice(this.chain, log.golden || cutType === 'crit', clamp(log.x / 4.2, -0.85, 0.85), cutType !== 'clean');

      const cutTag = cutType === 'tornado' ? ' SHRED!' : cutType === 'cross' ? ' X-CUT!' : cutType === 'vertical' ? ' CLEAVE!' : cutType === 'crit' ? ' CRIT!' : '';
      this._spawnPopup(
        log.x, log.y + 1.35, log.z,
        `+${gain}${mult > 1 ? ' x' + mult : ''}${cutTag}${log.golden ? ' ★' : ''}`,
        log.golden || cutType === 'crit' || cutType === 'tornado' ? 'gold' : ''
      );

      if (this.chain >= 12 && !this.save.ramboUnlocked) this._unlockRambo();
      if (this.leapCombo === 2) this._showComboBanner('DOUBLE CUT!');
      else if (this.leapCombo === 3) this._showComboBanner('TRIPLE CUT!', true);
      else if (this.leapCombo === 4) this._showComboBanner('QUAD SHRED!', true);
      else if (this.leapCombo >= 5) this._showComboBanner('ASMR FRENZY!', true);
      else if (this.chain % 10 === 0) this._showComboBanner(`CHAIN ${this.chain}!`, true);
    }

    _updateWarp(dt) {
      const k = clamp((this.boost - 0.18) / 0.65, 0, 1);                  // subtle speed vignette only on true boost
      if (this.warpEl) this.warpEl.style.opacity = (k * k * (3 - 2 * k) * 0.50).toFixed(3);
      if (this.boost > 0.65) {                                            // streaks confined to outer margins so center road stays razor clear
        const n = Math.ceil(dt * 42);
        for (let i = 0; i < n; i++) {
          const side = Math.random() < 0.5 ? -1 : 1;
          this.streaks.push({
            x: this.saw.x + side * (5.2 + Math.random() * 5.0),
            y: 0.4 + Math.random() * 4.4,
            z: this.saw.z - 8 - Math.random() * 34,
            len: 3.5 + Math.random() * 7.5,
            life: 0.30 + Math.random() * 0.18, maxLife: 0.48,
            tint: Math.random() < 0.5 ? [1, 1, 1] : [0.6, 0.95, 1],
          });
        }
      }
      for (let i = this.streaks.length - 1; i >= 0; i--) {
        const s = this.streaks[i];
        s.life -= dt;
        s.z += 62 * dt;
        if (s.life <= 0) this.streaks.splice(i, 1);
      }
    }

    _explodeSaw(x, y, z) {
      const P = this.particles, R = Math.random, skin = this.getActiveSkin();
      for (let i = 0; i < 52; i++) {                      // fireball
        const th = R() * Math.PI * 2, ph = R() * Math.PI - Math.PI / 2, spd = 2 + R() * 9;
        P.push({ kind: 'spark', x, y, z, vx: Math.cos(th) * Math.cos(ph) * spd, vy: Math.abs(Math.sin(ph)) * spd * 0.9 + 1.5, vz: Math.sin(th) * Math.cos(ph) * spd,
          size: 1.0 + R() * 1.1, color: [1, 0.45 + R() * 0.45, 0.08 + R() * 0.2], life: 0.45 + R() * 0.55, maxLife: 1.0, grav: 2 });
      }
      for (let i = 0; i < 8; i++) P.push({ kind: 'spark', x, y, z, vx: (R() - 0.5) * 2, vy: R() * 2, vz: (R() - 0.5) * 2, size: 1.7 + R() * 0.8, color: [1, 0.95, 0.7], life: 0.28, maxLife: 0.3, grav: 0 });
      for (let i = 0; i < 14; i++) P.push({ kind: 'smoke', x: x + (R() - 0.5), y: y + R() * 0.6, z: z + (R() - 0.5), vx: (R() - 0.5) * 4, vy: 1.4 + R() * 3, vz: (R() - 0.5) * 4,
        size: 0.7 + R() * 0.8, color: [0.5 + R() * 0.12, 0.42, 0.36], life: 1.2 + R() * 0.9, maxLife: 2.1, grav: -0.5 });
      const cols = [skin.body, skin.trim, skin.handle, skin.blade, skin.grip, skin.accent];
      for (let i = 0; i < 44; i++) {                      // saw shrapnel
        const th = R() * Math.PI * 2, spd = 3 + R() * 9;
        P.push({ kind: 'curl', x, y, z, vx: Math.cos(th) * spd, vy: 4 + R() * 10, vz: Math.sin(th) * spd, rx: R() * 6, ry: R() * 6, vr: (R() - 0.5) * 24,
          size: 0.34 + R() * 0.34, color: cols[i % cols.length], life: 1.5 + R() * 1.0, maxLife: 2.5, grav: 16 });
      }
      this._spawnWoodChips(x, y, z, false, 26);
      this.rings.push({ x, y, z, size: 1, maxSize: 10, life: 0.6, maxLife: 0.6, golden: true });
      this.rings.push({ x, y, z, size: 1, maxSize: 6.5, life: 0.4, maxLife: 0.4, golden: false });
      this.shakeMag = 1.3;
      this.hitstop = 0.11;
      if (this.popupLayer) {
        const f = document.createElement('div');
        f.className = 'blast-flash';
        this.popupLayer.appendChild(f);
        setTimeout(() => f.remove(), 700);
      }
      sound.playExplosion();
      clearTimeout(this._aftershockTimer);
      this._aftershockTimer = setTimeout(() => {                                  // aftershock
        if (this.state !== 'failed') return;
        this._spawnSmoke(x, y + 0.4, z, 10);
        for (let i = 0; i < 18; i++) { const th = R() * 6.28, sp = 2 + R() * 5; P.push({ kind: 'spark', x, y: y + 0.3, z, vx: Math.cos(th) * sp, vy: 2 + R() * 5, vz: Math.sin(th) * sp, size: 0.5 + R() * 0.4, color: [1, 0.6, 0.15], life: 0.4, maxLife: 0.5, grav: 6 }); }
        this.shakeMag = Math.max(this.shakeMag, 0.55);
      }, 260);
    }

    _triggerFail(stump, kind = 'stump') {
      this.state = 'failed';
      this.failKind = kind;
      this.aim.active = false;
      this._clearAimMarks();
      this._setReadout();
      this.chain = 0;
      this.chainTimer = 0;
      this.saw.slideVx = 0;
      this.saw.slideVz = 0;
      this.shakeMag = 0.68;
      this.hitstop = 0.08;
      if (kind !== 'stump') sound.playFail();
      sound.setEngineIntensity(0);
      sound.stopMusic();

      // consolation so a failed run never feels like zero (a fraction of a clear, so failing is never the better farm)
      const cons = Math.round(this.logsCut * 3 * (1 + 0.20 * this.upg('value')) * (this._replay ? 0.65 : 1));
      if (cons > 0) { this.save.bank += cons; this._updateHUD(); }
      const failMeta = window.Meta && window.Meta.onRunFail ? window.Meta.onRunFail(this, { logs: this.logsCut, gems: this.gemsGot || 0 }) : null;
      let title = 'LEVEL FAILED';
      let tip = 'Steer around the iron-banded stumps!';
      if (kind === 'stump' && stump) {
        this.saw.x = stump.x;
        this.saw.z = stump.z + stump.radius * 0.65;
        this.saw.y = stump.height * 0.9;
        this.saw.rx = -0.5;
        this.saw.failedAngle = -0.2;
        this.failT = 0;
        this.sawHidden = true;
        this._explodeSaw(this.saw.x, stump.height + 0.5, this.saw.z);
      } else if (kind === 'fall') {
        title = 'SPLASH!';
        tip = 'Stay on the planks — the landing ring turns red over water!';
        this.saw.vy = -1;
        this.saw.rx = -0.5;
        this._spawnDustBurst(this.saw.x, 0.1, this.saw.z, 22, [0.55, 0.78, 0.96]);
      } else {
        title = 'OUT OF FUEL';
        tip = 'Leaps burn fuel, cuts refill it. Avoid whiffs and iron beams!';
        this.saw.rx = -0.35;
        this.saw.failedAngle = -0.15;
        this.shakeMag = 0.2;
      }
      this._persist();

      clearTimeout(this._failTimer);
      this._failTimer = setTimeout(() => {
        if (this.state !== 'failed') return;
        this.ui.failTitle.textContent = title;
        let tipTxt = cons > 0 ? `${tip}  (+${cons} logs for the effort)` : tip;
        if (failMeta && failMeta.note) tipTxt += ` · ${failMeta.note}`;
        this.ui.failTip.textContent = tipTxt;
        this.ui.failLevel.textContent = this.level.levelNum;
        this.ui.failScore.textContent = this.score;
        this.ui.failModal.classList.remove('hidden');
        if (window.Meta && window.Meta.renderPostRunBar) window.Meta.renderPostRunBar(this.ui.failModal.querySelector('.modal-card'), failMeta);
      }, kind === 'stump' ? 2700 : 420);
    }

    _tierMult(tier) {
      const TIERS = [1.0, 1.0, 1.25, 1.55, 1.85];
      return TIERS[clamp(Math.round(tier || 1), 1, 4)];
    }

    _projectedEarn(tier) {
      const bs = this.bonusState;
      const lv = Math.max(1, (this.level && this.level.levelNum) || 1);
      const baseClear = 45 + Math.round(lv * 14);
      const rawLogs = Math.max(0, bs.bankedBefore + bs.fuelBonus);
      // Soft-cap extreme chain/ironwood spikes so payouts stay rewarding without breaking progression
      const scoreContrib = Math.round(Math.min(rawLogs, 280) + Math.max(0, rawLogs - 280) * 0.25);
      const tierMul = this._tierMult(tier);
      const bonusPct = (bs.perfect ? 0.30 : 0) + 0.15 * this.upg('value');
      let e = Math.round((baseClear + scoreContrib * tierMul) * (1 + bonusPct));
      if (this._replay) e = Math.round(e * 0.70);
      return Math.max(1, e);
    }

    _completeLevel() {
      const bs = this.bonusState;
      const maxTier = this.level.bonusLogs.length;
      this.state = 'complete';
      this.lastEarned = this._projectedEarn(this.lastMult);
      const prevBest = this.save.best;
      this.save.bank += this.lastEarned;
      this.save.best = Math.max(prevBest, this.lastEarned);
      if (this.lastMult >= maxTier) this.save.stats.topTier += 1;
      if (bs.perfect) this.save.stats.perfects += 1;
      if (bs.perfect && !this.save.ramboUnlocked) this._unlockRambo();
      this._persist();
      this._updateHUD();
      sound.playVictory();
      sound.setEngineIntensity(0);
      sound.stopMusic();

      // Stars reward skill: the bonus tier OR a long chain (a clean 2X run with a big chain still earns 3)
      const mid = Math.ceil(maxTier / 2), cb = this.runMaxChain;
      const stars = 1 + ((this.lastMult >= mid || cb >= 8) ? 1 : 0) + ((this.lastMult >= maxTier || (this.lastMult >= mid && cb >= 12)) ? 1 : 0);
      this.save.stats.stars += stars;
      this.save.stats.cleared += 1;
      const lv = this.level.levelNum;
      this.save.levelStars[lv] = Math.max(this.save.levelStars[lv] || 0, stars);
      this.save.maxLevel = Math.max(this.save.maxLevel || 1, lv + 1);
      const drop = window.Meta ? window.Meta.onLevelComplete(this, { level: lv, logs: this.logsCut, stars, chain: this.runMaxChain, perfect: bs.perfect, tier: this.lastMult, gems: this.gemsGot || 0 }) : null;
      if (drop && drop.streakBonus > 0) {
        this.lastEarned += drop.streakBonus;
        this.save.bank += drop.streakBonus;
        this.save.best = Math.max(this.save.best, this.lastEarned);
      }
      this._persist();
      this.ui.winLevel.textContent = this.level.levelNum;
      const logsTotal = bs.bankedBefore + bs.fuelBonus;
      this.ui.winLogs.textContent = 0;
      this.ui.winMult.textContent = '–';
      this.ui.winTotal.textContent = '+0';
      this.ui.winStars.innerHTML = [0, 1, 2].map(() => '<span class="star pending">★</span>').join('');
      const parts = [`Logs ${bs.bankedBefore}`, `Fuel +${bs.fuelBonus}`];
      const baseClear = 45 + Math.round(lv * 14);
      parts.push(`Clear +${baseClear}`);
      if (this.gemsGot > 0) parts.push(`💎 ${this.gemsGot}`);
      if (bs.perfect) parts.push('PERFECT +30%');
      if (this._replay) parts.push('Replay x0.70');
      if (this.upg('value')) parts.push(`Value +${15 * this.upg('value')}%`);
      if (drop && drop.streak > 1 && drop.streakBonus > 0) parts.push(`🔥 Streak x${drop.streak} (+${drop.streakBonus})`);
      if (drop && drop.crate) parts.push(`📦 ${drop.crate.toUpperCase()} CHEST!`);
      if (drop && drop.spinEarned) parts.push(`🎡 +1 FREE SPIN!`);
      if (window.RamboMode) { const nw = window.RamboMode.WEAPONS.find((w) => w.lvl === lv + 1); if (nw) parts.push(`🔓 Rambo weapon: ${nw.label}`); }
      this.ui.winExtra.textContent = parts.join(' · ');
      if (window.Meta && window.Meta.renderPostRunBar) window.Meta.renderPostRunBar(this.ui.winModal.querySelector('.modal-card'), drop);
      if (window.Tutorial) window.Tutorial.onWin();
      const isBest = this.lastEarned > prevBest;
      this.ui.winBest.textContent = '';
      this.ui.winBest.classList.remove('flash');
      const worldDone = lv % WORLD_SIZE === 0;
      const nextKey = biomeKeyForLevel(lv + 1);
      this.ui.worldBanner.classList.add('hidden');
      this.ui.nextBtn.querySelector('span:last-child').textContent = worldDone ? 'NEW WORLD ▶' : 'NEXT LEVEL';
      // Staged reveal: count logs → multiplier → stars pop one by one → total → best / world banners
      const stamp = ++this._winSeq;
      const alive = () => this._winSeq === stamp && this.state === 'complete';
      const countTo = (el, to, ms, fmt) => {
        const t0 = performance.now();
        const tick = (now) => {
          if (!alive()) return;
          const k = Math.min(1, (now - t0) / ms);
          el.textContent = fmt(Math.round(to * (1 - Math.pow(1 - k, 3))));
          if (k < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      };
      countTo(this.ui.winLogs, logsTotal, 650, (v) => v);
      setTimeout(() => { if (alive()) { this.ui.winMult.textContent = `${this._tierMult(this.lastMult)}×`; sound.playClick(); } }, 700);
      for (let i = 0; i < stars; i++) {
        setTimeout(() => {
          if (!alive()) return;
          const el = this.ui.winStars.children[i];
          el.classList.remove('pending'); el.classList.add('lit', 'pop');
          sound.playBonusSlice(i + 1);
          this._spawnConfetti((i - 1) * 1.2, 3.0, this.level.finishZ - 4, 26);
        }, 900 + i * 420);
      }
      const tEnd = 900 + stars * 420 + 150;
      setTimeout(() => {
        if (!alive()) return;
        countTo(this.ui.winTotal, this.lastEarned, 600, (v) => `+${v}`);
        this.ui.winBest.textContent = isBest ? '★ NEW BEST HAUL! ★' : `Best haul: ${this.save.best}`;
        if (isBest) { this.ui.winBest.classList.add('flash'); this._spawnConfetti(0, 3.4, this.level.finishZ - 4, 70); }
        if (worldDone) {
          this.ui.worldBanner.textContent = `🎉 WORLD ${lv / WORLD_SIZE} COMPLETE! ${WORLD_INFO[nextKey].icon} ${BIOMES[nextKey].name} unlocked`;
          this.ui.worldBanner.classList.remove('hidden');
          sound.playVictory();
          this._spawnConfetti(0, 4, this.level.finishZ - 4, 150);
        }
      }, tEnd);
      if (drop && drop.chest) setTimeout(() => { if (alive() && window.Meta) window.Meta.showChestPick(); }, tEnd + 1700);
      this.ui.multiplierHud.classList.add('hidden');
      const _wc = this.ui.winModal.querySelector('.modal-card');
      if (_wc) _wc.scrollTop = 0;
      this.ui.winModal.classList.remove('hidden');
    }

    _enterBonus() {
      this.state = 'bonus';
      this.ui.hint.classList.add('hidden');
      this.saw.x = 0;
      this.saw.z = this.level.finishZ - 2.4;
      this.saw.y = 0.72;
      this.saw.rx = 0;
      this.saw.slideVx = 0;
      this.saw.slideVz = 0;
      sound.playFinishCross();
      sound.setEngineIntensity(1.28);

      // Tier is driven by the share of LOGS cut (golden bonus points no longer inflate it)
      const earnTier = this._earnTier();
      this.chain = 0;
      this.chainTimer = 0;
      this._setReadout();

      this.bonusState = {
        timer: 0,
        nextSliceAt: 0.6,
        slicedCount: 0,
        targetTier: earnTier,
        done: false,
        finishAt: 0,
        bankedBefore: this.score,
        perfect: this.logsCut >= this.levelLogsTotal,
        fuelBonus: Math.floor(this.fuel / 10),
        fuelStart: this.fuel,
        frenzyT: 0,
        hits: 0,
      };
      this._updateHUD();
      this.ui.multiplierHud.classList.remove('hidden');
      this.ui.multiplierHud.textContent = '1X';
    }

    _applyLogMotion() {
      for (const l of this.level.logs) {
        if (l.sliced) continue;
        this._logPos(l, this.time, l);
        l.roll = l.zAmp ? (l.z - l.baseZ) / l.radius : 0;
      }
      for (const pad of this.level.pads) if (pad.cool > 0) pad.cool -= STEP;
    }

    _breakChain(announce) {
      if (announce && this.chain >= 3) this._spawnPopup(this.saw.x, this.saw.y + 2.2, this.saw.z, 'CHAIN LOST', 'warn');
      this.chain = 0;
      this.chainTimer = 0;
    }

    _clang(log) {
      log.clanged = true;
      this.fuel = Math.max(0, this.fuel - 25);
      this._breakChain(true);
      this.shakeMag = Math.max(this.shakeMag, 0.55);
      this.hitstop = 0.07;
      this.punch.z += 0.45;
      this.punch.fov += 2.5;
      this._impulseSquash(0.78, 1.25, 0.8);
      sound.playClang();
      this._spawnBladeSparks(this.saw.x, log.y, log.z, 30);
      this._spawnPopup(log.x, log.y + 1.2, log.z, 'CLANG! -25 ⛽', 'warn');
      if (this.state === 'flying') {
        this.saw.vz *= 0.45;
        this.saw.vx *= 0.5;
        this.saw.vy = Math.min(this.saw.vy, 0) - 3;
        this.saw.angVelX *= 0.5;
      } else {
        this.saw.slideVz *= 0.3;
        this.saw.slideVx *= 0.3;
      }
    }

    // Close call: skimming a stump without touching it pays back fuel.
    _stumpWatch() {
      const s = this.saw;
      for (const st of this.level.stumps) {
        if (st.passed) continue;
        if (s.y < st.height + 1.3) st.minD = Math.min(st.minD, Math.hypot(s.x - st.x, s.z - st.z));
        if (s.z < st.z - st.radius * 1.2) {
          st.passed = true;
          if (st.minD < st.radius * 1.65) {
            this.fuel = Math.min(this.maxFuel(), this.fuel + 10);
            this.score += 50;
            this._addFury(20);
            this.hitstop = Math.max(this.hitstop, 0.03);
            this.punch.fov += 2.0;
            this._updateHUD();
            this._bumpScoreBadge();
            sound.playCloseCall();
            this._spawnPopup(st.x, st.height + 1.6, st.z, 'CLOSE CALL! +50 ★', 'gold');
          }
        }
      }
    }

    _endLeap() {
      // Never let the standing chainsaw come to rest visibly clipped inside an uncut log!
      for (const log of this.level.logs) {
        if (log.sliced || log.iron) continue;
        if (this._hits(log, this.saw.x, this.saw.y, this.saw.z, true)) {
          this._sliceLog(log);
        }
      }
      this.state = 'ready';
      this.aim.dx = 0;
      this.aim.range = 13.5;
      // Soft early-stage whiff rule so players stay in exhilarating flow instead of getting tilted!
      if (this.leapCombo === 0 && this.furyTimer <= 0) {
        const earlyStage = this.level && this.level.levelNum <= 3;
        const whiffCost = earlyStage ? 0 : 5;
        if (whiffCost > 0) {
          this.fuel = Math.max(0, this.fuel - whiffCost);
          this._spawnSmoke(this.saw.x, this.saw.y + 0.9, this.saw.z + 0.3, 6);
          this._spawnPopup(this.saw.x, this.saw.y + 2.0, this.saw.z, `-${whiffCost}`, 'warn');
          sound.playSputter();
        }
        this._breakChain(!earlyStage);
      }
      if (this.fuel <= 0.01) {
        this._triggerFail(null, 'fuel');
        return;
      }
      // Seamless buffered drag-to-aim when player starts dragging near landing!
      if (this.bufferedAim) {
        const ba = this.bufferedAim;
        this.bufferedAim = null;
        const w = Math.max(320, this.canvas.clientWidth);
        const h = Math.max(320, this.canvas.clientHeight);
        this.aim.active = true;
        this.aim.fromSlide = false;
        this.aim.pointerId = ba.pointerId;
        this.aim.startPxX = ba.startX;
        this.aim.startPxY = ba.startY;
        this.aim.dx = clamp(((ba.x - ba.startX) / (w * 0.21)) * 4.0, -4.4, 4.4);
        this.aim.range = clamp(13.5 + ((ba.startY - ba.y) / (h * 0.30)) * 8.5, 6.5, this.maxRange());
        this.aim.charge = 0;
        this.aim.holdTime = 0;
        this.aim.power = false;
        this.aim.moved = true;
        this.aim.snapBeep = false;
        this.state = 'aiming';
        this.ui.hint.classList.add('hidden');
        this._impulseSquash(1.16, 0.82, 1.16);
        this._updateAimTarget();
        return;
      }
      sound.setEngineIntensity(0.28);
      this._updateAimTarget();
    }

    _update(dt) {
      if (window.Meta) window.Meta.trailTick(this, dt);
      // Upright blade-down hero stance EVERYWHERE in core gameplay; only tilts flat for the bonus multiplier tower!
      const standTarget = (this.state === 'bonus' || this.state === 'complete') ? 0 : 1;
      this.standU = lerp(this.standU, standTarget, 1 - Math.exp(-10 * dt));
      this.gateFade = lerp(this.gateFade, (this.state === 'bonus' || this.state === 'complete') ? 0 : 1, 1 - Math.exp(-6 * dt));

      // Damped Flippy-Knife momentum wobble right after stabbing back down onto the blade!
      this.saw.landWobbleVel = (this.saw.landWobbleVel || 0) + (-(this.saw.landWobble || 0) * 210 - (this.saw.landWobbleVel || 0) * 9.5) * dt;
      this.saw.landWobble = (this.saw.landWobble || 0) + this.saw.landWobbleVel * dt;

      // Rubbery underdamped harmonic squash & stretch spring with aim coil & mid-air velocity stretch!
      let tSqX = 1, tSqY = 1, tSqZ = 1;
      if (this.state === 'aiming') {
        const c = this.aim.charge || 0;
        tSqY = 0.74 - c * 0.14;
        tSqX = 1.18 + c * 0.12;
        tSqZ = 1.18 + c * 0.12;
      } else if (this.state === 'flying') {
        const velStretch = clamp(Math.abs(this.saw.vy) / 26, 0, 0.28);
        const apexPlump = Math.max(0, 1 - Math.abs(this.saw.vy) / 6.5) * 0.10;
        tSqY = 1 + velStretch - apexPlump * 0.6;
        tSqX = 1 - velStretch * 0.48 + apexPlump;
        tSqZ = 1 - velStretch * 0.35 + apexPlump;
      } else if (this.state === 'sliding') {
        const spdK = clamp(Math.hypot(this.saw.slideVx, this.saw.slideVz) / 14, 0, 1);
        tSqY = 0.88;
        tSqX = 1.08 + spdK * 0.08;
        tSqZ = 1.12 + spdK * 0.12;
      }
      const k = 240, dmp = 10.5;
      this.saw.sqVx += ((tSqX - this.saw.sqX) * k - this.saw.sqVx * dmp) * dt;
      this.saw.sqVy += ((tSqY - this.saw.sqY) * k - this.saw.sqVy * dmp) * dt;
      this.saw.sqVz += ((tSqZ - this.saw.sqZ) * k - this.saw.sqVz * dmp) * dt;
      this.saw.sqX += this.saw.sqVx * dt;
      this.saw.sqY += this.saw.sqVy * dt;
      this.saw.sqZ += this.saw.sqVz * dt;

      // Smooth shake decay
      if (this.shakeMag > 0.001) {
        this.shakeX = (Math.random() - 0.5) * 2 * this.shakeMag;
        this.shakeY = (Math.random() - 0.5) * 2 * this.shakeMag;
        this.shakeMag *= Math.pow(0.015, dt);
      } else {
        this.shakeX = 0; this.shakeY = 0; this.shakeMag = 0;
      }

      // Micro-freeze on impact (logs & saw freeze cleanly together)
      if (this.hitstop > 0) {
        this.hitstop -= dt;
        return;
      }

      this.time += dt;
      this._applyLogMotion();

      const pd = Math.exp(-9 * dt);
      this.punch.x *= pd; this.punch.y *= pd; this.punch.z *= pd; this.punch.fov *= pd;
      this.cutZoom = (this.cutZoom || 0) * Math.pow(0.025, dt);

      // Dedicated Rambo side quest & GOTY cutscene update
      if ((this.state === 'rambo' || this.state === 'rambo_cutscene') && this.rambo && window.RamboMode) {
        window.RamboMode.update(this, dt);
        this.saw.vibe = Math.sin(this.time * 56) * 0.015;
        for (let i = this.debris.length - 1; i >= 0; i--) {
          const d = this.debris[i];
          d.life -= dt;
          if (d.life <= 0) { this.debris.splice(i, 1); continue; }
          d.vy -= 17.5 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
          d.rx += d.vrx * dt; d.ry += d.vry * dt; d.rz += d.vrz * dt;
          if (d.y < d.radius) { d.y = d.radius; d.vy = Math.abs(d.vy) * 0.34; d.vx *= 0.72; d.vz *= 0.72; }
        }
        for (let i = this.particles.length - 1; i >= 0; i--) {
          const p = this.particles[i];
          p.life -= dt;
          if (p.life <= 0) { this.particles.splice(i, 1); continue; }
          p.vy -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          if (p.rx !== undefined) p.rx += p.vr * dt;
          if (p.ry !== undefined) p.ry += p.vr * 0.7 * dt;
          if (p.y < 0.08 && p.grav > 0) { p.y = 0.08; p.vy = Math.abs(p.vy) * 0.25; p.vx *= 0.65; p.vz *= 0.65; }
        }
        for (let i = this.rings.length - 1; i >= 0; i--) {
          const r = this.rings[i];
          r.life -= dt;
          if (r.life <= 0) { this.rings.splice(i, 1); continue; }
          const t = 1 - r.life / r.maxLife;
          r.size = lerp(0.8, r.maxSize, 1 - Math.pow(1 - t, 3));
        }
        return;
      }
      if (this.state === 'rambo_done') {
        for (let i = this.particles.length - 1; i >= 0; i--) {
          const p = this.particles[i];
          p.life -= dt;
          if (p.life <= 0) { this.particles.splice(i, 1); continue; }
          p.vy -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          if (p.rx !== undefined) p.rx += p.vr * dt;
          if (p.ry !== undefined) p.ry += p.vr * 0.7 * dt;
        }
        return;
      }

      const kk = dt * 60; // scale per-step spawn probabilities so FX density is framerate independent
      const chainSpeed = this.state === 'flying' ? 30 : this.state === 'sliding' ? 24 : this.state === 'bonus' ? 36 : this.state === 'failed' ? 0 : 14;
      this.saw.chainPhase += dt * chainSpeed;
      this.saw.vibe = (this.state === 'failed' || this.state === 'complete') ? 0 : Math.sin(this.time * 56) * 0.015;

      // Tick Blade Fury overdrive timer & crescent slash flashes
      if (this.furyTimer > 0) {
        this.furyTimer = Math.max(0, this.furyTimer - dt);
        this.boost = Math.max(this.boost, 0.38);
      }
      if (this.slashes) {
        for (let i = this.slashes.length - 1; i >= 0; i--) {
          this.slashes[i].life -= dt;
          if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
        }
      }

      // Chain decays only while the saw is in motion (thinking time is free, frozen during Fury!)
      if ((this.state === 'flying' || this.state === 'sliding') && this.chain > 0 && this.furyTimer <= 0) {
        this.chainTimer -= dt;
        if (this.chainTimer <= 0) this._breakChain(true);
      }

      // Drift sky clouds & ambient pollen motes
      for (const c of this.level.clouds) {
        c.x += c.speed * dt;
        if (c.x > 56) c.x = -56;
      }
      if (window.Decor) window.Decor.update(this, dt);
      for (const m of this.motes) {
        m.y += Math.sin(this.time * m.spd + m.phase) * 0.25 * dt;
        m.x += Math.cos(this.time * m.spd * 0.6 + m.phase) * 0.18 * dt;
        // Wrap pollen motes relative to the camera so long levels stay lush to the finish
        if (m.z > this.cam.z + 6) m.z -= 75;
        else if (m.z < this.cam.z - 69) m.z += 75;
      }

      // Keyboard held continuous aiming (single source of truth: no keydown nudges)
      if (this.state === 'ready' || this.state === 'aiming' || this.state === 'sliding') {
        let moved = false;
        if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) { this.aim.dx -= 7.5 * dt; moved = true; }
        if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) { this.aim.dx += 7.5 * dt; moved = true; }
        if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) { this.aim.range += 12 * dt; moved = true; }
        if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) { this.aim.range -= 12 * dt; moved = true; }
        if (moved) {
          this.aim.dx = clamp(this.aim.dx, -4.4, 4.4);
          this.aim.range = clamp(this.aim.range, 6.5, this.maxRange());
          if (this.state === 'sliding') { this.saw.slideVx = 0; this.saw.slideVz = 0; }
          this.state = 'aiming';
          this.ui.hint.classList.add('hidden');
          this._updateAimTarget();
        }
      }

      // Fast Power-Slash Rev charge (feels instantly responsive!)
      if (this.state === 'aiming' && this.aim.active) {
        this.aim.holdTime = (this.aim.holdTime || 0) + dt / Math.max(0.22, this.slowMo || 1);
        this.aim.charge = clamp(this.aim.holdTime / 0.24, 0, 1);
        sound.setEngineIntensity(0.45 + this.aim.charge * 0.78);
        const nowPower = this.aim.charge >= 0.45;
        if (nowPower && !this.aim.power) {
          this.aim.power = true;
          if (sound.playPowerReady) sound.playPowerReady();
          else sound.playBonusSlice && sound.playBonusSlice(2);
          this._spawnBladeSparks(this.saw.x, this.saw.y + 0.5, this.saw.z, 10);
        }
      }
      // Decay log damage flashes & shakes
      for (const l of this.level.logs) {
        if (l.dmgFlash > 0) l.dmgFlash = Math.max(0, l.dmgFlash - dt * 4.5);
        if (l.shakeT > 0) l.shakeT = Math.max(0, l.shakeT - dt * 4.0);
      }

      // Coiled-spring lean-back while aiming!
      const targetLean = this.state === 'aiming' ? 0.22 + (this.aim.charge || 0) * 0.18 : this.state === 'sliding' ? 0.16 : 0;
      this.saw.leanBack = lerp(this.saw.leanBack, targetLean, clamp(dt * 12, 0, 1));

      // EXACT constant-acceleration projectile integration (matches the aim preview 1:1,
      // independent of frame rate thanks to the fixed timestep).
      if (this.state === 'flying') {
        const G = this.GRAV;
        this.saw.x += this.saw.vx * dt;
        this.saw.y += this.saw.vy * dt - 0.5 * G * dt * dt;
        this.saw.z += this.saw.vz * dt;
        this.saw.vy -= G * dt;
        if (Math.abs(this.saw.x) > 3.92) {
          this.saw.x = Math.sign(this.saw.x) * 3.92;
          this.saw.vx = -this.saw.vx * 0.35;
        }
        // Crisp overhead 360° / 720° blade flip so the saw spins dramatically and lands right back on its blade tip!
        this.saw.flightT += dt;
        const fp = clamp(this.saw.flightT / this.saw.flightDur, 0, 1);
        const yawT = clamp(fp / 0.35, 0, 1);
        const easeYaw = yawT * yawT * (3 - 2 * yawT);
        let dYaw = this.saw.landYaw - this.saw.launchRy;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        const arcShow = Math.sin(fp * Math.PI);
        const swingDir = this.saw.vx >= 0 ? -1 : 1;
        // Dynamic Flippy-Knife curve: snappy launch whip, readable apex hang-time, crisp blade-first stick!
        const cubicFlip = fp < 0.5 ? 4 * fp * fp * fp : 1 - Math.pow(-2 * fp + 2, 3) / 2;
        const easeFlip = lerp(fp, cubicFlip, 0.58);
        this.saw.ry = this.saw.launchRy + dYaw * easeYaw + arcShow * 0.28 * swingDir + (this.saw.yawTurns || 0) * Math.PI * 2 * easeFlip;
        this.saw.rz = clamp(-this.saw.vx * 0.035, -0.26, 0.26) * arcShow + (this.saw.rollTurns || 0) * Math.PI * 2 * easeFlip;
        this.saw.rx = lerp(this.saw.launchRx, this.saw.targetFlipRx, easeFlip);
        // Doppler mid-air flip whoosh every time the blade whips past inverted 180° arc!
        const turned = Math.abs(this.saw.rx - this.saw.launchRx);
        const halfTurns = Math.floor((turned + 0.25) / Math.PI);
        if (halfTurns > (this.saw.flipWhooshIdx || 0) && halfTurns < (this.saw.flipCount || 1) * 2) {
          this.saw.flipWhooshIdx = halfTurns;
          if (sound.playFlipWhoosh) sound.playFlipWhoosh((this.saw.flipCount || 1) >= 2 || this.saw.jumpStyle === 'helix' ? 1.28 : 0.96, halfTurns);
        }
        // Subtle apex rev swell for continuous alive airborne feel
        const apexRev = Math.sin(fp * Math.PI) * 0.22;
        sound.setEngineIntensity((this.saw.powerSlash || this.furyTimer > 0 ? 1.18 : 0.95) + apexRev);

        if (Math.random() < 0.72 * kk) {
          this.particles.push({
            kind: 'spark',
            x: this.saw.x + (Math.random() - 0.5) * 0.2,
            y: this.saw.y + 0.1,
            z: this.saw.z + 0.2,
            vx: (Math.random() - 0.5) * 1.2,
            vy: Math.random() * 0.9,
            vz: 1.8,
            size: 0.21,
            color: this.getActiveSkin().glow,
            life: 0.24,
            maxLife: 0.24,
            grav: 0,
          });
        }

        for (const log of this.level.logs) {
          if (log.sliced) continue;
          if (!this._hits(log, this.saw.x, this.saw.y, this.saw.z, false)) continue;
          if (log.iron) { if (!log.clanged) this._clang(log); continue; }
          this._sliceLog(log);
        }
        // Collectible floating crystal gems in flight
        if (this.level.gems) {
          for (const gm of this.level.gems) {
            if (gm.collected) continue;
            const gy = gm.y + Math.sin(this.time * 3.4 + gm.ph) * 0.16;
            if (Math.hypot(this.saw.x - gm.x, this.saw.z - gm.z) < 1.65 && Math.abs(this.saw.y - gy) < 1.85) {
              this._collectGem(gm, gy);
            }
          }
        }
        // Record huge sweeping 3D energy ribbon right off the EXACT outer razor tooth tip (3.05 * 0.78)!
        if (!this.bladeTrail) this.bladeTrail = [];
        const tipL = 3.05 * 0.78;
        const pivotY = (this.saw.y - this.saw.groundY) + 0.04 + tipL;
        const crx = Math.cos(this.saw.rx), srx = Math.sin(this.saw.rx);
        const cry = Math.cos(this.saw.ry), sry = Math.sin(this.saw.ry);
        const tipX = this.saw.x - tipL * crx * sry;
        const tipY = Math.max(0.08, pivotY + tipL * srx);
        const tipZ = this.saw.z - tipL * crx * cry;
        this.bladeTrail.push({ x: tipX, y: tipY, z: tipZ, life: 0.34, maxLife: 0.34 });
        if (this.bladeTrail.length > 36) this.bladeTrail.shift();
        for (const st of this.level.stumps) {
          if (Math.hypot(this.saw.x - st.x, this.saw.z - st.z) < st.radius * 0.88 && this.saw.y < st.height + 0.42) {
            this._triggerFail(st, 'stump');
            return;
          }
        }
        this._stumpWatch();

        // GROUND IMPACT -> water fail, micro-bounce OR buttery kinetic slide!
        if (this.saw.y <= this.saw.groundY && this.saw.vy < 0) {
          this.saw.y = this.saw.groundY;
          if (this._gapAt(this.saw.x, this.saw.z)) {
            this._triggerFail(null, 'fall');
            return;
          }
          if (this.saw.slamming) {
            this.saw.slamming = false;
            this.saw.vy = 0;
            this.saw.slideVx = 0;
            this.saw.slideVz = 0;
            this.saw.rx = -Math.PI / 2;
            this.saw.landWobbleVel = -10.5;
            this._impulseSquash(1.42, 0.58, 1.38);
            this.shakeMag = Math.max(this.shakeMag, 0.58);
            this.hitstop = 0.055;
            this.punch.fov += 4.5;
            this._addFury(18);
            sound.playExplosion && sound.playExplosion();
            this._spawnDustBurst(this.saw.x, 0.14, this.saw.z, 22, [1.0, 0.84, 0.38]);
            this._spawnBladeSparks(this.saw.x, 0.25, this.saw.z, 24);
            this.rings.push({ x: this.saw.x, y: 0.28, z: this.saw.z, size: 1.0, maxSize: 7.2, life: 0.42, maxLife: 0.42, golden: true });
            // Radial Dive-Slam shockwave shreds logs within 3.6m!
            const slamDmg = this.powerDmg() + 2 + (this.furyTimer > 0 ? 2 : 0);
            for (const log of this.level.logs) {
              if (log.sliced || log.iron) continue;
              if (Math.hypot(log.x - this.saw.x, log.z - this.saw.z) < 3.6) this._sliceLog(log, slamDmg);
            }
            if (this.saw.z <= this.level.finishZ + 1.2) { this._enterBonus(); }
            else { this._endLeap(); }
          } else {
            // Short, snappy controlled micro-slide on landing (~0.2-0.3s momentum glide)
            const inVx = this.saw.vx;
            const inVz = this.saw.vz;
            const landSpd = Math.hypot(inVx, inVz);
            this.saw.vy = 0;
            this.saw.vx = 0;
            this.saw.vz = 0;
            this.saw.angVelX = 0;
            this.saw.rx = -Math.PI / 2;
            this.saw.rz = 0;
            this.saw.powerSlash = false;
            this.saw.perfectSlash = false;
            // Juicy Flippy-Knife landing wobble forward from momentum!
            this.saw.landWobbleVel = -clamp(landSpd * 0.48, 3.8, 9.5);
            this._impulseSquash(1.44, 0.56, 1.40);
            this.shakeMag = Math.max(this.shakeMag, 0.18);
            const style = this.saw.jumpStyle || 'front';
            const isFancy = style !== 'front';
            const isDouble = (this.saw.flipCount || 1) >= 2 || style === 'helix';
            this.saw.ry = Math.PI - 0.58;
            this.saw.jumpStyle = 'front';
            this.saw.jumpCutType = 'clean';
            this.saw.rollTurns = 0;
            this.saw.yawTurns = 0;
            if (!this.bursts) this.bursts = [];
            this.bursts.push({
              x: this.saw.x, y: 0.32, z: this.saw.z + 0.25,
              rot: Math.random() * Math.PI,
              size: isDouble ? 3.8 : isFancy ? 3.1 : 2.5,
              life: 0.16, maxLife: 0.16,
              golden: isFancy || this.furyTimer > 0,
            });
            if (this.saw.z > this.level.finishZ + 1.2) {
              const fm = this.furyTimer > 0 ? 2 : 1;
              if (style === 'helix') {
                this.score = (this.score || 0) + 40 * fm;
                this._addFury(14);
                this._spawnPopup(this.saw.x, 2.95, this.saw.z, 'HELIX SPIN! +40', 'gold');
              } else if (style === 'double') {
                this.score = (this.score || 0) + 35 * fm;
                this._addFury(10);
                this._spawnPopup(this.saw.x, 2.9, this.saw.z, '720° DOUBLE! +35', 'gold');
              } else if (style === 'corkscrew') {
                this.score = (this.score || 0) + 25 * fm;
                this._addFury(8);
                this._spawnPopup(this.saw.x, 2.85, this.saw.z, 'CORKSCREW! +25', 'gold');
              } else if (style === 'backflip') {
                this.score = (this.score || 0) + 20 * fm;
                this._addFury(6);
                this._spawnPopup(this.saw.x, 2.8, this.saw.z, 'BACKFLIP! +20', 'gold');
              } else if (this.leapCombo >= 1) {
                this.score = (this.score || 0) + 15 * fm;
                this._spawnPopup(this.saw.x, 2.75, this.saw.z, '360° STICK! +15', 'gold');
              }
            }
            this.rings.push({ x: this.saw.x, y: 0.18, z: this.saw.z, size: 0.85, maxSize: isDouble ? 4.2 : 3.1, life: 0.28, maxLife: 0.28, golden: isFancy });
            this._spawnDustBurst(this.saw.x, 0.14, this.saw.z, isDouble ? 20 : 16, isFancy ? [1.0, 0.88, 0.42] : [0.96, 0.84, 0.62]);
            this._spawnBladeSparks(this.saw.x, 0.20, this.saw.z, isDouble ? 24 : 16);
            sound.playLand(clamp(landSpd / 15, 0.5, 1.25), isDouble || style === 'corkscrew');

            // Check boost pads on landing: crisp forward Boost Hop instead of endless sliding!
            let boosted = false;
            for (const pad of this.level.pads) {
              if (pad.cool > 0) continue;
              if (Math.abs(this.saw.x - pad.x) < 1.35 && Math.abs(this.saw.z - pad.z) < 1.6) {
                pad.cool = 1.0;
                this.fuel = Math.min(this.maxFuel(), this.fuel + 18);
                this.saw.vx = 0;
                this.saw.vy = 11.8;
                this.saw.vz = -16.5;
                this.saw.slideVx = 0;
                this.saw.slideVz = 0;
                this.saw.flightT = 0;
                this.saw.flightDur = 0.62;
                this.saw.launchFromStand = true;
                this.saw.launchRx = -Math.PI / 2;
                this.saw.launchRy = this.saw.ry;
                this.saw.landYaw = Math.PI - 0.58;
                this.saw.flipCount = 1;
                this.saw.jumpStyle = 'front';
                this.saw.jumpCutType = 'cross';
                this.saw.rollTurns = 0;
                this.saw.yawTurns = 0;
                this.saw.flipWhooshIdx = 0;
                this.saw.targetFlipRx = -Math.PI / 2 - Math.PI * 2;
                this.punch.fov += 3.8;
                this.boost = 0.85;
                this.shakeMag = Math.max(this.shakeMag, 0.22);
                sound.playBoost();
                if (sound.playRevBlip) sound.playRevBlip(0.85);
                this._spawnBladeSparks(this.saw.x, 0.25, this.saw.z, 26);
                this._spawnPopup(this.saw.x, 1.6, this.saw.z, 'BOOST HOP! +18 ⛽', 'gold');
                boosted = true;
                break;
              }
            }
            if (!boosted) {
              if (this.saw.z <= this.level.finishZ + 1.2) {
                this.saw.slideVx = 0;
                this.saw.slideVz = 0;
                this.aim.active = false;
                this.aim.fromSlide = false;
                this.slowMo = 1.0;
                this._enterBonus();
              } else if (landSpd > 1.5) {
                this.state = 'sliding';
                this.saw.slideVx = clamp(inVx * 0.45, -4.2, 4.2);
                this.saw.slideVz = clamp(inVz * 0.72, -12.8, -5.8);
                // Snappy elastic micro-hop on touchdown so the landing bounces into a buttery slide!
                this.saw.hopVy = clamp(landSpd * 0.22, 2.8, 4.8);
                sound.playSlideScrape(clamp(landSpd / 14, 0.55, 1.3));
                if (sound.playRevBlip) sound.playRevBlip(clamp(landSpd / 18, 0.3, 0.78));
                sound.setEngineIntensity(0.76);
                if (this.bufferedAim) {
                  const ba = this.bufferedAim;
                  this.bufferedAim = null;
                  const w = Math.max(320, this.canvas.clientWidth);
                  const h = Math.max(320, this.canvas.clientHeight);
                  this.aim.active = true;
                  this.aim.fromSlide = true;
                  this.aim.pointerId = ba.pointerId;
                  this.aim.airPointerId = null;
                  this.aim.startPxX = ba.startX;
                  this.aim.startPxY = ba.startY;
                  this.aim.dx = clamp(((ba.x - ba.startX) / (w * 0.21)) * 4.0, -4.4, 4.4);
                  this.aim.range = clamp(13.5 + ((ba.startY - ba.y) / (h * 0.30)) * 8.5, 6.5, this.maxRange());
                  this.aim.charge = 0;
                  this.aim.holdTime = 0;
                  this.aim.power = false;
                  this.aim.moved = true;
                  this.aim.snapBeep = false;
                  this.state = 'aiming';
                  this.ui.hint.classList.add('hidden');
                  this._impulseSquash(1.16, 0.82, 1.16);
                  this._updateAimTarget();
                }
              } else {
                this.saw.slideVx = 0;
                this.saw.slideVz = 0;
                this._endLeap();
              }
            }
          }
        }
      }

      // BUTTERY KINETIC SPARK-SLIDE + ELASTIC TOUCHDOWN HOP (~0.65-0.9s thrilling glide!)
      if (this.state === 'sliding' || (this.state === 'aiming' && this.aim.fromSlide)) {
        const muG = 13.5;
        const spd = Math.hypot(this.saw.slideVx, this.saw.slideVz);
        if (this.state === 'sliding') {
          sound.setEngineIntensity(0.32 + clamp(spd / 14, 0, 0.56));
        }
        if (spd > 0.05) {
          const drop = Math.min(spd, muG * dt);
          const ratio = (spd - drop) / spd;
          this.saw.slideVx *= ratio;
          this.saw.slideVz *= ratio;
        }
        // Subtle elastic touchdown micro-hop that settles right onto the road
        if (this.saw.hopVy || this.saw.y > this.saw.groundY) {
          this.saw.y += (this.saw.hopVy || 0) * dt;
          this.saw.hopVy = (this.saw.hopVy || 0) - 26.0 * dt;
          if (this.saw.y <= this.saw.groundY) {
            this.saw.y = this.saw.groundY;
            this.saw.hopVy = 0;
            this._impulseSquash(1.18, 0.82, 1.18);
          }
        }
        this.saw.x = clamp(this.saw.x + this.saw.slideVx * dt, -3.85, 3.85);
        this.saw.z = Math.max(this.level.finishZ - 1.5, this.saw.z + this.saw.slideVz * dt);
        this.saw.leanBack = clamp(spd * 0.032, 0, 0.34);
        // Upright blade-planted forward momentum lean + damped wobble while carving sparks across the road!
        if (this.state === 'sliding') {
          this.saw.rx = -Math.PI / 2 - clamp(spd * 0.018, 0, 0.24) + (this.saw.landWobble || 0);
          this.saw.rz = clamp(-this.saw.slideVx * 0.045, -0.22, 0.22);
        }
        // Keep feeding the GPU blade ribbon right from the grounded spinning blade tip during fast slides!
        if (spd > 2.2) {
          if (!this.bladeTrail) this.bladeTrail = [];
          this.bladeTrail.push({ x: this.saw.x, y: 0.14, z: this.saw.z + 0.12, life: 0.26, maxLife: 0.26 });
          if (this.bladeTrail.length > 36) this.bladeTrail.shift();
        }

        if (Math.random() < 0.85 * kk) {
          this.particles.push({
            kind: 'chip',
            x: this.saw.x + (Math.random() - 0.5) * 0.25,
            y: 0.14,
            z: this.saw.z + 0.15,
            vx: (Math.random() - 0.5) * 2.2,
            vy: 1.4 + Math.random() * 2.0,
            vz: 2.2 + Math.random() * 1.5,
            rx: Math.random() * 6,
            ry: Math.random() * 6,
            vr: 10,
            size: 0.09 + Math.random() * 0.09,
            color: [0.90, 0.78, 0.58],
            life: 0.34,
            maxLife: 0.34,
            grav: 9,
          });
        }
        if (Math.random() < 0.45 * kk) this._spawnBladeSparks(this.saw.x, 0.22, this.saw.z, 2);

        // Boost strips
        for (const pad of this.level.pads) {
          if (pad.cool > 0) continue;
          if (Math.abs(this.saw.x - pad.x) < 1.15 && Math.abs(this.saw.z - pad.z) < 1.2) {
            pad.cool = 1.0;
            this.saw.slideVz = Math.min(this.saw.slideVz, -21);
            this.saw.slideVx *= 0.5;
            this.fuel = Math.min(this.maxFuel(), this.fuel + 18);
            this.punch.fov += 3.8;
            this.boost = 1.15;
            this.shakeMag = Math.max(this.shakeMag, 0.18);
            sound.playBoost();
            this._spawnBladeSparks(this.saw.x, 0.25, this.saw.z, 26);
            this._spawnPopup(this.saw.x, 1.6, this.saw.z, 'BOOST! +18 ⛽', 'gold');
          }
        }

        // Slide cuts logs within blade reach (same window as flight, shifted up from the ground)
        for (const log of this.level.logs) {
          if (log.sliced) continue;
          if (!this._hits(log, this.saw.x, this.saw.y, this.saw.z, true)) continue;
          if (log.iron) { if (!log.clanged) this._clang(log); continue; }
          this._sliceLog(log);
          this.saw.slideVz = Math.min(this.saw.slideVz, -5.2);
        }
        if (this.level.gems) {
          for (const gm of this.level.gems) {
            if (gm.collected) continue;
            const gy = gm.y + Math.sin(this.time * 3.4 + gm.ph) * 0.16;
            if (Math.hypot(this.saw.x - gm.x, this.saw.z - gm.z) < 1.65 && Math.abs(gy - this.saw.y) < 2.2) {
              this._collectGem(gm, gy);
            }
          }
        }
        for (const st of this.level.stumps) {
          if (Math.hypot(this.saw.x - st.x, this.saw.z - st.z) < st.radius * 0.84) {
            this._triggerFail(st, 'stump');
            return;
          }
        }
        this._stumpWatch();
        if (this._gapAt(this.saw.x, this.saw.z)) {
          this._triggerFail(null, 'fall');
          return;
        }

        this._updateHUD();
        if (this.saw.z <= this.level.finishZ + 1.2) {
          this.aim.active = false;
          this.aim.fromSlide = false;
          this.slowMo = 1.0;
          this._enterBonus();
        } else if (this.state === 'sliding' && Math.hypot(this.saw.slideVx, this.saw.slideVz) < 0.7) {
          this.saw.slideVx = 0;
          this.saw.slideVz = 0;
          this._endLeap();
        }
      }

      // Falling into the water
      if (this.state === 'failed' && this.failKind === 'fall' && this.saw.y > -4) {
        this.saw.vy -= 24 * dt;
        this.saw.y += this.saw.vy * dt;
        this.saw.rz += 2.4 * dt;
      }

      // Bonus multiplier tower finale
      if (this.state === 'bonus' && this.bonusState) {
        const bs = this.bonusState;
        bs.timer += dt;
        const targetLog = this.level.bonusLogs[bs.slicedCount];
        if (!bs.done && targetLog && bs.slicedCount < bs.targetTier) {
          this.saw.z = lerp(this.saw.z, targetLog.z + 2.0, clamp(dt * 5.2, 0, 1));
          this.saw.y = lerp(this.saw.y, targetLog.y + 0.35, clamp(dt * 5.2, 0, 1));
          this.saw.rx = 0.03 + Math.sin(this.time * 30) * 0.03;   // bar points straight down the tower

          // Rapid-fire frenzy: leftover fuel is burnt off while the saw tears through the tower
          bs.frenzyT -= dt;
          if (bs.frenzyT <= 0) {
            bs.frenzyT = 0.08;
            this.fuel = Math.max(0, this.fuel - bs.fuelStart * 0.08 / (bs.targetTier * 0.42 + 0.1));
            this._spawnWoodChips(0, targetLog.y, targetLog.z, true, 5);
            this._spawnBladeSparks(0, targetLog.y, targetLog.z, 7);
            this.shakeMag = Math.max(this.shakeMag, 0.16);
            sound.playSlice(1 + (bs.hits++ % 8), true);
          }

          if (bs.timer >= bs.nextSliceAt) {
            targetLog.sliced = true;
            bs.slicedCount += 1;
            bs.nextSliceAt = bs.timer + 0.42;
            this.lastMult = targetLog.tier;
            // The score badge now counts UP to the real payout instead of resetting to 0
            this.score = this._projectedEarn(targetLog.tier);
            this._updateHUD();
            this._bumpScoreBadge();
            this.ui.multiplierHud.textContent = `${targetLog.tier}X`;
            this.ui.multiplierHud.classList.remove('pulse');
            void this.ui.multiplierHud.offsetWidth;
            this.ui.multiplierHud.classList.add('pulse');

            this._impulseSquash(1.24, 0.78, 1.24);
            this.hitstop = 0.048;
            this.shakeMag = 0.42 + targetLog.tier * 0.07;
            this.punch.fov += 2 + targetLog.tier * 0.6;
            sound.playBonusSlice(targetLog.tier);
            this._spawnWoodChips(0, targetLog.y, targetLog.z, true, 24);
            this._spawnBladeSparks(0, targetLog.y, targetLog.z, 26);
            this.rings.push({
              x: 0, y: targetLog.y, z: targetLog.z + 0.4,
              size: 1.5, maxSize: 6.0, life: 0.4, maxLife: 0.4, golden: true,
            });
            this._spawnPopup(0, targetLog.y + 1.15, targetLog.z + 0.5, `${targetLog.tier}X!`, 'gold big');

            if (bs.slicedCount >= bs.targetTier) {
              bs.done = true;
              bs.finishAt = bs.timer + 0.9;
              this._spawnConfetti(0, targetLog.y + 2.0, targetLog.z, bs.perfect ? 130 : 72);
              this.fuel = 0;
            }
          }
        } else if (bs.done && bs.timer >= bs.finishAt) {
          this._completeLevel();
        }
      }

      // Debris (solid sliced log halves bouncing cleanly inside the rails!)
      for (let i = this.debris.length - 1; i >= 0; i--) {
        const d = this.debris[i];
        d.life -= dt;
        if (d.life <= 0) { this.debris.splice(i, 1); continue; }
        if (d.cutFlash > 0) d.cutFlash = Math.max(0, d.cutFlash - dt * 5.0);
        d.vy -= 17.5 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        d.rx += d.vrx * dt;
        d.ry += d.vry * dt;
        d.rz += d.vrz * dt;
        const railBound = 3.92 - d.len * 0.34;
        if (d.y < 1.25 && Math.abs(d.x) > railBound) {
          d.x = Math.sign(d.x) * railBound;
          d.vx = -d.vx * 0.46;
          d.vy += 1.4;
          d.vry *= -0.7;
        }
        if (d.y < d.radius) {
          d.y = d.radius;
          d.vy = Math.abs(d.vy) * 0.36;
          d.vx *= 0.72;
          d.vz *= 0.72;
          d.vrx *= 0.6;
          d.vry *= 0.6;
          d.vrz *= 0.6;
        }
      }

      // Particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) { this.particles.splice(i, 1); continue; }
        p.vy -= p.grav * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.rx !== undefined) p.rx += p.vr * dt;
        if (p.ry !== undefined) p.ry += p.vr * 0.7 * dt;
        if (p.y < 0.08 && p.grav > 0) {
          p.y = 0.08;
          p.vy = Math.abs(p.vy) * 0.25;
          p.vx *= 0.65;
          p.vz *= 0.65;
        }
      }

      // Slice rings
      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i];
        r.life -= dt;
        if (r.life <= 0) { this.rings.splice(i, 1); continue; }
        const t = 1 - r.life / r.maxLife;
        r.size = lerp(0.8, r.maxSize, 1 - Math.pow(1 - t, 3));
      }
      if (this.bladeTrail) {
        for (let i = this.bladeTrail.length - 1; i >= 0; i--) {
          this.bladeTrail[i].life -= dt;
          if (this.bladeTrail[i].life <= 0) this.bladeTrail.splice(i, 1);
        }
      }

      // Standing upright on the spinning blade tip! Coils back when aiming like a loaded diving board!
      if (this.state === 'ready' || this.state === 'aiming') {
        const uiDt = dt / Math.max(0.22, this.slowMo || 1);
        const poseK = 1 - Math.exp(-12 * uiDt);
        const aimAngle = Math.atan2(-this.aim.dx, -Math.max(4, this.aim.range)) * 0.35;
        const targetYaw = Math.PI - 0.58 + (this.state === 'aiming' ? aimAngle : 0);
        const idleBreath = this.state === 'ready' ? Math.sin(this.time * 4.2) * 0.025 : 0;
        const targetRx = -Math.PI / 2 + idleBreath + (this.state === 'aiming' ? (0.18 + (this.aim.charge || 0) * 0.26) : 0) + (this.saw.landWobble || 0);
        this.saw.rx = lerp(this.saw.rx, targetRx, poseK);
        let dYaw = targetYaw - this.saw.ry;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        this.saw.ry += dYaw * poseK;
        this.saw.rz = lerp(this.saw.rz || 0, this.state === 'aiming' ? clamp(-this.aim.dx * 0.03, -0.18, 0.18) : 0, poseK);
        // Active blade-tip spark grinding while coiled back on the road ready to launch!
        if (this.state === 'aiming' && Math.random() < (0.35 + (this.aim.charge || 0) * 0.55) * kk) {
          this._spawnBladeSparks(this.saw.x - 0.12, 0.08, this.saw.z + 0.06, 1 + (this.aim.power ? 2 : 0));
        }
      }

      // Always decay boost warp FX cleanly so it never freezes over finish/fail/menu screens
      if (this.state === 'bonus' || this.state === 'complete' || this.state === 'failed' || this.state === 'title' || this.state === 'customize') {
        this.boost = Math.max(0, this.boost - dt * 3.5);
      } else {
        this.boost = Math.max(0, this.boost - dt);
      }
      this._updateWarp(dt);

      // Gentle auto-turntable spin in Customize mode when not actively dragging
      if (this.state === 'customize' && !this.customDragging) {
        this.customYaw += dt * 0.36;
      }

      // Cozy hero chase camera
      if (this.state === 'customize') {
        const k = clamp(dt * 4.5, 0, 1);
        this.cam.x = lerp(this.cam.x, 0, k);
        this.cam.y = lerp(this.cam.y, 2.55, k);
        this.cam.z = lerp(this.cam.z, 2.15, k);
        this.cam.tx = lerp(this.cam.tx, 0, k);
        this.cam.ty = lerp(this.cam.ty, 1.15, k);
        this.cam.tz = lerp(this.cam.tz, -3.2, k);
        this.cam.fov = lerp(this.cam.fov, 48, k);
        this.saw.sqY = 1 + Math.sin(this.time * 16) * 0.01;
        this.saw.sqX = 1 - Math.sin(this.time * 16) * 0.008;
      } else if (this.state === 'title') {
        // Clean hero framing showing the full chainsaw + podium ring cleanly ABOVE the PLAY button!
        const pan = Math.sin(this.time * 0.42);
        this.cam.x = lerp(this.cam.x, pan * 0.65, dt * 3);
        this.cam.y = lerp(this.cam.y, 2.85, dt * 3);
        this.cam.z = lerp(this.cam.z, 7.2, dt * 3);
        this.cam.tx = lerp(this.cam.tx, pan * 0.10, dt * 3);
        this.cam.ty = lerp(this.cam.ty, -0.05, dt * 3);
        this.cam.tz = -10.5;
        this.cam.fov = lerp(this.cam.fov, 49, dt * 3);
        this.saw.sqY = 1 + Math.sin(this.time * 18) * 0.012;
        this.saw.sqX = 1 - Math.sin(this.time * 18) * 0.008;
      } else if (this.state === 'failed' && this.failKind === 'stump') {
        // victory-lap-in-reverse: orbit the blast site, rising as the smoke clears
        this.failT += dt;
        const t = this.failT;
        const ang = t * 0.62;
        const R = 10.5 + t * 0.9, cy = 3.6 + Math.min(t, 3) * 0.9;
        const k = 1 - Math.exp(-5 * dt);
        this.cam.x = lerp(this.cam.x, this.saw.x + Math.sin(ang) * R, k);
        this.cam.y = lerp(this.cam.y, cy, k);
        this.cam.z = lerp(this.cam.z, this.saw.z + Math.cos(ang) * R, k);
        this.cam.tx = lerp(this.cam.tx, this.saw.x, k);
        this.cam.ty = lerp(this.cam.ty, 1.6, k);
        this.cam.tz = lerp(this.cam.tz, this.saw.z - 0.5, k);
        this.cam.fov = lerp(this.cam.fov, 58, k);
      } else if (this.state === 'bonus' || this.state === 'complete') {
        const targetZ = this.level.finishZ + 2.8;
        const targetY = 4.5 + (this.bonusState ? this.bonusState.slicedCount * 0.55 : 0);
        this.cam.x = lerp(this.cam.x, Math.sin(this.time * 0.45) * 2.0, dt * 3);
        this.cam.y = lerp(this.cam.y, targetY, dt * 3.2);
        this.cam.z = lerp(this.cam.z, targetZ, dt * 3.2);
        this.cam.tx = 0;
        this.cam.ty = 2.4 + (this.bonusState ? this.bonusState.slicedCount * 0.42 : 0);
        this.cam.tz = this.level.finishZ - 7.2;
        this.cam.fov = lerp(this.cam.fov, 55, dt * 3);
      } else {
        const camDt = dt / Math.max(0.22, this.slowMo || 1);
        const pull = this.state === 'aiming' ? clamp((this.aim.range - 6.5) / (this.maxRange() - 6.5), 0, 1) : 0;
        const bo = Math.min(1, this.boost / 0.85);
        const cz = this.cutZoom || 0;
        const cw = Math.max(1, this.canvas.clientWidth || 1280);
        const ch = Math.max(1, this.canvas.clientHeight || 720);
        const portrait = ch > cw ? clamp((ch / cw) - 1.0, 0, 0.9) : 0;
        // Elevated ~32-36 deg runner/slicer chase angle: clear separation between logs, stumps, shadows & landing ring
        let desiredY = (this.state === 'flying' ? 7.4 : this.state === 'sliding' ? 7.8 : 8.6) + portrait * 1.5;
        let desiredFov = (this.state === 'flying' ? 49 : this.state === 'sliding' ? 49 : 48) + portrait * 4.5;
        let backZ = (this.state === 'flying' ? 9.8 : this.state === 'sliding' ? 10.2 : 10.6) + portrait * 2.6;
        if (this.state === 'aiming') { desiredY += 0.55 * pull; desiredFov -= 1.8 * pull; backZ -= 0.4 * pull; }
        desiredY -= 0.35 * cz; backZ -= 1.0 * cz; desiredFov -= 2.4 * cz;
        desiredFov += 5.5 * bo; backZ += 1.8 * bo; desiredY += 0.5 * bo;
        const tilt = this.state === 'aiming' ? this.aim.dx * 0.14 : 0;
        const sideOff = this.state === 'flying'
          ? clamp(this.saw.vx * 0.12, -0.6, 0.6)
          : this.state === 'sliding'
            ? clamp(this.saw.slideVx * 0.10, -0.5, 0.5)
            : 0;
        const targetY = (this.state === 'flying' ? 1.0 : this.state === 'sliding' ? 0.75 : 0.6) + portrait * 0.25;
        const lookZ = this.state === 'flying' ? -11.0 : this.state === 'sliding' ? -11.5 : -12.0;
        this.cam.x = lerp(this.cam.x, this.saw.x * 0.36 + tilt + sideOff, clamp(camDt * 5.2, 0, 1));
        this.cam.y = lerp(this.cam.y, desiredY, clamp(camDt * 5.2, 0, 1));
        this.cam.z = lerp(this.cam.z, this.saw.z + backZ, clamp(camDt * 6.8, 0, 1));
        this.cam.tx = lerp(this.cam.tx, this.saw.x * 0.42 + tilt * 1.2, clamp(camDt * 6.8, 0, 1));
        this.cam.ty = lerp(this.cam.ty, targetY, clamp(camDt * 6.0, 0, 1));
        this.cam.tz = lerp(this.cam.tz, this.saw.z + lookZ, clamp(camDt * 6.5, 0, 1));
        this.cam.fov = lerp(this.cam.fov, desiredFov, clamp(camDt * 5.2, 0, 1));
      }
    }

    _plaqueLocked(bl) {
      return !!this.bonusState && (this.state === 'bonus' || this.state === 'complete') && bl.tier > this.bonusState.targetTier;
    }

    _drawChainsaw(x, y, z, rx, ry, rz, scale = 1.0, skin) {
      // Pro-grade stylized hero chainsaw. Local frame: bar points -Z (forward), +Y up, faces on +/-X sides.
      const eng = this.engine;
      const g = eng.geo;
      const sg = this.sg;
      const root = this._mRoot;
      Mat4.identity(root);
      Mat4.translate(root, root, x, y, z);
      Mat4.rotateY(root, root, ry);
      Mat4.rotateX(root, root, rx + (this.state === 'sliding' ? this.saw.leanBack : 0));
      Mat4.rotateZ(root, root, rz);
      Mat4.scale(root, root, scale * this.saw.sqX, scale * this.saw.sqY, scale * this.saw.sqZ);

      const part = (geo, px, py, pz, sx, sy, sz, color, opts = {}, erx = 0, ery = 0, erz = 0) => {
        const m = this._mPart;
        Mat4.translate(m, root, px, py, pz);
        if (erx) Mat4.rotateX(m, m, erx);
        if (ery) Mat4.rotateY(m, m, ery);
        if (erz) Mat4.rotateZ(m, m, erz);
        Mat4.scale(m, m, sx, sy, sz);
        eng.draw(geo, Object.assign({ matrix: m, color }, opts));
      };

      const vib = this.saw.vibe;
      const shell = skin.body, trim = skin.trim, accentH = skin.handle, gripC = skin.grip, blade = skin.blade;
      const neon = skin.neon !== undefined ? skin.neon : 0.14;
      const glow = skin.glow;
      const em = (k) => [glow[0] * neon * k, glow[1] * neon * k, glow[2] * neon * k];
      const HP = Math.PI / 2;
      const white = [0.97, 0.98, 1.0];
      const dark = [0.09, 0.10, 0.15];
      const gunmetal = [0.22, 0.25, 0.32];
      const steel = [0.80, 0.85, 0.93];
      const brass = [0.94, 0.72, 0.22];
      const fever = (this.chain >= 6 && this.state !== 'title' && this.state !== 'failed') || !!this.saw.powerSlash;
      const revving = this.state === 'aiming' ? (this.aim.charge || 0) : 0;
      const toothGlow = fever ? [1.0, 0.92, 0.32] : revving > 0.55 ? [0.45, 0.98, 1.0] : steel;
      const gloss = fever
        ? { spec: 1.0, shininess: 88, rim: 1.0, rimColor: [1.0, 0.78, 0.18] }
        : { spec: 0.88, shininess: 72, rim: 0.58, rimColor: [0.95, 0.98, 1.0] };
      const chrome = { spec: 1.0, shininess: 98, rim: 0.55, rimColor: [1.0, 0.98, 0.92] };
      const metal = { spec: 0.86, shininess: 68, rim: 0.35, rimColor: [0.85, 0.92, 1.0] };
      const matte = { spec: 0.28, shininess: 18, rim: 0.25 };

      // ---- sculpted aerodynamic motor housing ----
      // Sleek compact crankcase belly pan
      part(sg.skirt, vib, 0, 0, 1, 1, 1, gunmetal, metal);
      // Sculpted main racing chassis shell
      part(sg.body, vib, 0, 0, 1, 1, 1, shell, gloss);
      // Sculpted hunched top air-intake cowl
      part(sg.cowl, vib, 0, 0.02, 1, 1, 1, shell, Object.assign({ emissive: em(0.32) }, gloss));
      // Subtle top cowl vent louvers
      for (const dx of [-0.14, 0, 0.14]) {
        part(sg.dash, vib + dx, 0.54, 0.02, 0.85, 0.9, 1.55, accentH, { spec: 0.78, emissive: em(0.8 + revving * 1.3) });
      }
      // Machined brass fuel cap + front oil cap
      part(sg.cap, vib + 0.18, 0.48, 0.36, 0.85, 1.0, 0.85, brass, chrome);
      part(g.cylFull, vib - 0.22, 0.16, -0.58, 0.13, 0.10, 0.13, brass, chrome, HP);
      // Armored clutch nose collar & low-profile chain-brake shield
      part(sg.conn, vib, -0.09, -0.62, 1, 1, 1, gunmetal, metal);
      part(sg.guard, vib, 0.40, -0.58, 1, 1, 1, dark, metal, -0.38);
      part(g.box, vib, 0.58, -0.64, 0.60, 0.05, 0.065, accentH, { spec: 0.65, emissive: em(1.0) }, -0.38);

      // Twin compact chrome exhaust tips tucked tightly at rear shoulders
      for (const sd of [-1, 1]) {
        part(g.cylFull, vib + sd * 0.28, 0.26, 0.54, 0.12, 0.36, 0.12, dark, metal, 0.68, sd * 0.18, 0);
        part(g.cylFull, vib + sd * 0.31, 0.36, 0.66, 0.135, 0.10, 0.135, steel, chrome, 0.68, sd * 0.18, 0);
        if (revving > 0.25 || fever) {
          part(g.sphere, vib + sd * 0.32, 0.39, 0.71, 0.09, 0.09, 0.09, fever ? [1.0, 0.72, 0.15] : [0.35, 0.92, 1.0], { unlit: true });
        }
      }

      // Twin razor-sharp steel bucking spikes (felling dogs!) flanking guide bar root
      for (const sd of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          part(g.wedge, vib + sd * 0.17, -0.02 - k * 0.20, -0.78, 0.048, 0.15, 0.26, steel, chrome, 0.3 + k * 0.1, 0, 0);
        }
      }

      // ---- sleek low-slung wrap handle & ergonomic rear pistol grip ----
      part(sg.arch, vib, 0, 0, 1, 1, 1, accentH, gloss);
      part(sg.grip1, vib, 0, 0, 1, 1, 1, accentH, gloss);
      part(sg.grip2, vib, 0, 0, 1, 1, 1, gripC, metal);

      // ---- flush side armor plates, recoil drum & sharp angled glowing visor slit ----
      const st = this.state;
      const failed = st === 'failed';
      const eyeGlow = failed ? [1.0, 0.22, 0.20] : fever ? [1.0, 0.86, 0.18] : skin.eye;
      const bt = this.time % 3.8;
      const blink = bt < 0.11 ? Math.sin((bt / 0.11) * Math.PI) : 0;
      const open = failed ? 0.30 : Math.max(1 - blink * 0.88, 0.18);
      const slitTilt = st === 'aiming' ? 0.26 : st === 'flying' ? 0.30 : 0.16;
      const flk = 0.315; // exact outer bevel flank of sculpted chassis

      for (const sd of [-1, 1]) {
        // Clean recessed circular starter drum + subtle machined vent louvers (no chunky square blocks!)
        part(g.cylFull, vib + sd * (flk + 0.008), -0.02, 0.22, 0.42, 0.036, 0.42, trim, gloss, 0, 0, HP);
        part(g.cylFull, vib + sd * (flk + 0.020), -0.02, 0.22, 0.24, 0.038, 0.24, gunmetal, chrome, 0, 0, HP);
        part(g.cylFull, vib + sd * (flk + 0.028), -0.02, 0.22, 0.11, 0.032, 0.11, dark, matte, 0, 0, HP);
        for (const vy of [0.07, 0.0, -0.07]) {
          part(sg.slot, vib + sd * (flk + 0.012), vy, 0.22, 0.42, 0.62, 0.48, dark, matte);
        }
        // Sleek tapered anodized racing stripe sweeping from nose to rear starter
        part(g.box, vib + sd * (flk + 0.008), 0.19, 0.02, 0.026, 0.044, 0.88, skin.accent, { spec: 0.82, emissive: em(0.55) });
        // Clean flush supercar-style angled glowing optic visor slit directly on sculpted front cheek
        part(g.box, vib + sd * (flk + 0.010), 0.05, -0.38, 0.028, 0.115, 0.34, dark, metal, sd * -slitTilt);
        part(g.box, vib + sd * (flk + 0.020), 0.05, -0.39, 0.024, 0.056 * open, 0.26, eyeGlow, { unlit: true }, sd * -slitTilt);
        if (open > 0.35) {
          part(g.box, vib + sd * (flk + 0.029), 0.055, -0.45, 0.014, 0.024 * open, 0.075, white, { unlit: true }, sd * -slitTilt);
        }
        // Subtle lower cheek intake accent
        part(g.box, vib + sd * (flk + 0.010), -0.13, -0.36, 0.024, 0.032, 0.26, accentH, { spec: 0.65, emissive: em(0.9) });
      }

      // ---- skin-specific premium 3D silhouette attachments (all flush-mounted to the chassis!) ----
      const gold = [1.0, 0.82, 0.18], bone = [0.96, 0.92, 0.82];
      const T = this.time;
      const pulse = 0.72 + Math.sin(T * 5.2) * 0.28;
      const sty = skin.style;
      switch (sty) {
        case 'viper': {
          const acid = [0.36, 1.0, 0.18], acidHi = [0.80, 1.0, 0.12], fangCol = [0.96, 0.98, 0.90];
          const flick = Math.sin(T * 7.5) > 0.55 ? 1 : 0.15;
          for (const sd of [-1, 1]) {
            part(g.wedge, vib + sd * 0.34, 0.28, -0.10, 0.22, 0.46, 0.66, shell, gloss, -0.12, sd * 0.30, sd * -0.42);
            part(g.box, vib + sd * 0.42, 0.24, -0.14, 0.05, 0.24, 0.40, acid, { unlit: true }, -0.12, sd * 0.30, sd * -0.42);
            part(g.box, vib + sd * 0.46, 0.35, -0.18, 0.035, 0.05, 0.44, acidHi, { unlit: true }, -0.12, sd * 0.30, sd * -0.42);
            part(g.wedge, vib + sd * 0.19, -0.10, -0.78, 0.08, 0.28, 0.26, fangCol, chrome, 0.32, sd * 0.08, sd * -0.10);
            part(g.sphere, vib + sd * 0.20, -0.24, -0.92, 0.075, 0.11 * (0.85 + 0.35 * pulse), 0.075, acid, { unlit: true });
            part(g.cylFull, vib + sd * 0.35, 0.26, 0.32, 0.17, 0.46, 0.17, dark, metal, 1.32, 0, 0);
            part(g.cylFull, vib + sd * 0.35, 0.26, 0.32, 0.12, 0.32, 0.12, acid, { unlit: true, emissive: [0.3, 1.0 * pulse, 0.1] }, 1.32, 0, 0);
            part(g.cylFull, vib + sd * 0.35, 0.20, 0.52, 0.19, 0.06, 0.19, steel, chrome, 1.32, 0, 0);
            part(g.cylFull, vib + sd * 0.35, 0.32, 0.12, 0.19, 0.06, 0.19, steel, chrome, 1.32, 0, 0);
            part(g.box, 0, -0.10 + sd * 0.24, -1.48, 0.14, 0.036, 1.62, acid, { unlit: true });
          }
          for (let i = 0; i < 6; i++) {
            const h = 0.24 - i * 0.022;
            part(g.wedge, vib, 0.48 + h * 0.32, -0.32 + i * 0.16, 0.085, h, 0.14, i % 2 === 0 ? acid : acidHi, { unlit: true }, 0.38);
          }
          part(g.box, vib, -0.26, -0.68 - flick * 0.24, 0.04, 0.022, 0.36 * flick + 0.09, [1.0, 0.10, 0.28], { unlit: true }, 0.12);
          part(g.box, vib - 0.04, -0.28, -0.82 - flick * 0.32, 0.026, 0.022, 0.13, [1.0, 0.10, 0.28], { unlit: true }, 0.12, 0.42);
          part(g.box, vib + 0.04, -0.28, -0.82 - flick * 0.32, 0.026, 0.022, 0.13, [1.0, 0.10, 0.28], { unlit: true }, 0.12, -0.42);
          break;
        }
        case 'cat':
          for (const sd of [-1, 1]) {
            part(g.wedge, vib + sd * 0.21, 0.48, 0.04, 0.17, 0.32, 0.24, shell, gloss, 0, sd * 0.16, sd * -0.14);
            part(g.wedge, vib + sd * 0.21, 0.47, -0.01, 0.095, 0.20, 0.14, [1.0, 0.66, 0.80], matte, 0, sd * 0.16, sd * -0.14);
            for (const wy of [0.02, -0.07]) {
              part(g.box, vib + sd * 0.43, wy, -0.40, 0.16, 0.022, 0.022, white, { unlit: true }, 0, sd * 0.18, sd * (wy > 0 ? -0.12 : 0.12));
            }
          }
          part(g.sphere, vib, -0.20, -0.64, 0.14, 0.14, 0.12, gold, chrome);
          for (let i = 0; i < 6; i++) {
            const tx = Math.sin(T * 4.5 + i * 0.65) * 0.055 * i;
            part(g.sphere, vib + tx, -0.20 + i * 0.045, 0.56 + i * 0.12, 0.13 - i * 0.011, 0.13 - i * 0.011, 0.13 - i * 0.011, i > 3 ? white : shell, gloss);
          }
          break;
        case 'bear':
          for (const sd of [-1, 1]) {
            part(g.sphere, vib + sd * 0.24, 0.50, 0.04, 0.24, 0.24, 0.14, shell, gloss);
            part(g.sphere, vib + sd * 0.24, 0.50, -0.02, 0.13, 0.13, 0.08, [0.46, 0.26, 0.14], matte);
            part(g.box, vib + sd * 0.34, 0.02, 0.02, 0.04, 0.60, 0.12, brass, chrome);
            part(g.sphere, vib + sd * 0.375, 0.22, 0.02, 0.045, 0.045, 0.045, steel, chrome);
            part(g.sphere, vib + sd * 0.375, -0.18, 0.02, 0.045, 0.045, 0.045, steel, chrome);
          }
          part(g.box, vib, 0.18, -0.58, 0.72, 0.12, 0.14, [0.88, 0.14, 0.14], matte);
          part(g.wedge, vib + 0.28, -0.02, -0.58, 0.14, 0.32, 0.09, [0.88, 0.14, 0.14], matte, -0.15, 0, -0.25);
          part(g.sphere, vib, -0.18, 0.60, 0.18, 0.18, 0.16, trim, matte);
          break;
        case 'shark':
        case 'goldshark': {
          const isGold = sty === 'goldshark';
          const finMat = isGold ? chrome : gloss;
          const finTrim = isGold ? [1.0, 0.22, 0.14] : trim;
          part(g.wedge, vib, 0.58, 0.06, 0.095, 0.58, 0.58, shell, finMat, 0.24);
          if (isGold) part(g.wedge, vib, 0.58, 0.18, 0.05, 0.44, 0.16, [1.0, 0.92, 0.35], { unlit: true }, 0.28);
          for (const sd of [-1, 1]) {
            part(g.wedge, vib + sd * 0.42, -0.12, 0.08, 0.38, 0.08, 0.42, finTrim, finMat, 0, sd * -0.36, sd * -0.22);
            for (let k = 0; k < 3; k++) {
              part(g.box, vib + sd * 0.34, 0.03, -0.10 + k * 0.11, 0.04, 0.24, 0.04, isGold ? [0.42, 0.06, 0.04] : dark, matte, 0.16);
            }
            for (let k = 0; k < 3; k++) {
              part(g.wedge, vib + sd * 0.20, -0.16, -0.66 - k * 0.11, 0.06, 0.14, 0.08, white, chrome, -0.2);
            }
          }
          part(g.wedge, vib, 0.10, 0.68, 0.08, 0.42, 0.32, shell, finMat, -0.28);
          part(g.wedge, vib, -0.16, 0.66, 0.07, 0.26, 0.24, finTrim, finMat, 0.36);
          break;
        }
        case 'dragon':
        case 'demon': {
          const molten = [1.0, 0.46, 0.06];
          for (const sd of [-1, 1]) {
            part(g.wedge, vib + sd * 0.22, 0.48, -0.02, 0.12, 0.34, 0.20, dark, gloss, -0.45, sd * 0.24, sd * -0.28);
            part(g.wedge, vib + sd * 0.32, 0.64, 0.14, 0.085, 0.24, 0.14, molten, { unlit: true }, -0.68, sd * 0.34, sd * -0.42);
            part(g.box, vib + sd * 0.345, 0.03, 0.10, 0.04, 0.28, 0.08, molten, { unlit: true }, 0.45);
            part(g.box, vib + sd * 0.345, -0.07, 0.26, 0.04, 0.22, 0.07, [1.0, 0.82, 0.18], { unlit: true }, -0.52);
            part(g.sphere, vib + sd * 0.32, 0.40, 0.72, 0.11 * (0.9 + 0.25 * pulse), 0.11 * (0.9 + 0.25 * pulse), 0.17, molten, { unlit: true });
          }
          for (let i = 0; i < 6; i++) {
            part(g.wedge, vib, 0.50, -0.30 + i * 0.16, 0.10, 0.22 + (i % 2) * 0.07, 0.14, i % 2 === 0 ? molten : [1.0, 0.85, 0.18], { unlit: true }, 0.35);
          }
          break;
        }
        case 'robot':
          part(g.cylFull, vib, 0.50, 0.22, 0.36, 0.09, 0.36, steel, chrome, 0, T * 3.0, 0);
          part(g.cylFull, vib, 0.55, 0.22, 0.15, 0.07, 0.15, [1.0, 0.42, 0.08], { unlit: true });
          part(g.box, vib, 0.38, -0.44, 0.50, 0.10, 0.10, dark, metal);
          part(g.box, vib, 0.38, -0.48, 0.42, 0.05, 0.04, [1.0, 0.45, 0.10], { unlit: true });
          for (const sd of [-1, 1]) {
            part(g.box, vib + sd * 0.36, 0.26, 0.08, 0.18, 0.18, 0.44, gunmetal, metal);
            part(g.cylFull, vib + sd * 0.36, 0.26, -0.15, 0.10, 0.12, 0.10, [1.0, 0.22, 0.12], { unlit: true }, HP);
            part(g.cylFull, vib + sd * 0.20, 0.58, 0.38, 0.035, 0.34, 0.035, steel, chrome, -0.35, 0, sd * -0.18);
            part(g.sphere, vib + sd * 0.24, 0.72, 0.44, 0.055, 0.055, 0.055, [0.24, 0.96, 1.0], { unlit: true });
          }
          break;
        case 'crown': {
          part(g.cylFull, vib, 0.50, 0.04, 0.44, 0.14, 0.44, [0.42, 0.10, 0.68], matte);
          part(g.cylFull, vib, 0.55, 0.04, 0.50, 0.12, 0.50, gold, chrome);
          const jewels = [[1.0, 0.16, 0.32], [0.18, 0.68, 1.0], [0.20, 0.96, 0.42]];
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            const cx = Math.cos(a) * 0.20, cz = Math.sin(a) * 0.20;
            part(g.wedge, vib + cx, 0.70, 0.04 + cz, 0.095, 0.19, 0.095, gold, chrome);
            part(g.sphere, vib + cx, 0.80, 0.04 + cz, 0.05, 0.05, 0.05, gold, chrome);
            part(g.sphere, vib + Math.cos(a) * 0.25, 0.55, 0.04 + Math.sin(a) * 0.25, 0.06, 0.06, 0.06, jewels[i % 3], { unlit: true });
          }
          for (const sd of [-1, 1]) {
            part(g.box, vib + sd * 0.345, -0.02, -0.02, 0.035, 0.085, 0.60, gold, chrome);
            part(g.wedge, vib + sd * 0.35, 0.05, 0.32, 0.04, 0.18, 0.22, gold, chrome, -0.35);
          }
          break;
        }
        case 'punk':
          for (let i = 0; i < 7; i++) {
            const h = 0.40 - Math.abs(i - 3) * 0.04;
            const col = [[1.0, 0.12, 0.58], [0.2, 1.0, 0.5], [0.25, 0.9, 1.0]][i % 3];
            part(g.wedge, vib, 0.50 + h * 0.30, -0.34 + i * 0.16, 0.095, h, 0.14, col, { unlit: true });
          }
          for (const sd of [-1, 1]) {
            for (let k = 0; k < 4; k++) {
              part(g.wedge, vib + sd * 0.37, -0.20, -0.20 + k * 0.20, 0.085, 0.085, 0.085, steel, chrome, 0, 0, sd * -HP);
            }
          }
          break;
        case 'ufo': {
          const cyan = [0.28, 0.96, 1.0], mag = [1.0, 0.24, 0.80];
          part(g.sphere, vib, 0.46, 0.04, 0.42, 0.28, 0.50, cyan, { spec: 1.0, shininess: 96, emissive: [0.12, 0.46, 0.62] });
          part(g.cylFull, vib, 0.14, 0.06, 1.48, 0.04, 1.48, cyan, { unlit: true }, 0.14, T * 1.4, 0.18);
          part(g.cylFull, vib, 0.14, 0.06, 1.72, 0.028, 1.72, mag, { unlit: true }, 0.14, -T * 1.1, 0.18);
          for (let m = 0; m < 2; m++) {
            const ang = T * 2.4 + m * Math.PI;
            part(g.sphere, vib + Math.cos(ang) * 0.82, 0.14 + Math.sin(ang) * 0.14, 0.06 + Math.sin(ang) * 0.82, 0.095, 0.095, 0.095, m === 0 ? white : mag, { unlit: true });
          }
          break;
        }
        case 'halo': {
          const flapH = Math.sin(T * 5.2) * 0.12;
          part(g.cylFull, vib, 0.92, 0.04, 0.72, 0.05, 0.72, gold, { unlit: true }, 0.12, 0, 0);
          part(g.cylFull, vib, 1.00, 0.04, 0.50, 0.032, 0.50, white, { unlit: true }, -0.10, 0, 0);
          for (const sd of [-1, 1]) {
            for (let f = 0; f < 4; f++) {
              const span = 0.46 - f * 0.06;
              part(g.wedge, vib + sd * (0.36 + f * 0.10), 0.28 - f * 0.07, 0.20 + f * 0.09, span, 0.085, 0.22, f % 2 === 0 ? white : [1.0, 0.94, 0.72], { emissive: em(0.9), spec: 0.7 }, 0.15, sd * (0.28 + f * 0.08), sd * (-0.18 + flapH));
            }
          }
          part(g.gem, vib, 0.06, -0.62, 0.15, 0.15, 0.12, [0.24, 0.86, 1.0], { unlit: true });
          break;
        }
        case 'rocket':
          for (const sd of [-1, 1]) {
            part(g.wedge, vib + sd * 0.36, 0.20, 0.20, 0.30, 0.085, 0.52, accentH, gloss, 0.08, 0, sd * -0.24);
            part(g.cylFull, vib + sd * 0.36, -0.04, 0.30, 0.24, 0.60, 0.24, steel, chrome, HP);
            part(g.cylFull, vib + sd * 0.36, -0.04, 0.60, 0.28, 0.09, 0.28, dark, metal, HP);
            const fl = 0.40 + 0.18 * pulse + (revving * 0.24);
            part(g.wedge, vib + sd * 0.36, -0.04, 0.64 + fl * 0.48, 0.18, 0.18, fl, [0.24, 0.94, 1.0], { unlit: true }, 0, Math.PI, 0);
            part(g.wedge, vib + sd * 0.36, -0.04, 0.62 + fl * 0.28, 0.11, 0.11, fl * 0.62, white, { unlit: true }, 0, Math.PI, 0);
          }
          break;
        default: break;
      }

      // ---- razor-sharp tapered steel guide bar + spinning nose sprocket wheel ----
      const by = -0.10, nz = -2.52;
      // Tapered brushed-steel guide bar (exact local coords -0.58 to -2.52)
      part(sg.bar, 0, by, 0, 1, 1, 1, steel, chrome);
      // Recessed anodized tapered racing channel
      part(sg.inset, 0, by, 0, 1, 1, 1, fever ? [1.0, 0.82, 0.18] : blade, {
        spec: 0.88, shininess: 72, rim: 0.58,
        emissive: fever ? [0.75, 0.45, 0.04] : em(1.6 + revving * 1.4),
      });
      // Center hairline fuller groove detail
      part(g.box, 0, by, -1.52, 0.145, 0.036, 1.42, dark, metal);
      // Guide bar hex bolts
      for (const bz2 of [-0.90, -1.26, -2.00]) {
        part(g.cylFull, 0, by, bz2, 0.09, 0.148, 0.09, dark, chrome, 0, 0, HP);
      }
      // Rounded nose sprocket cap + spinning bearing hub!
      part(g.cylFull, 0, by, nz, 0.48, 0.132, 0.48, steel, chrome, 0, 0, HP);
      part(g.cylFull, 0, by, nz, 0.25, 0.148, 0.25, fever ? [1.0, 0.82, 0.18] : blade, { emissive: em(1.5), spec: 0.85 }, this.saw.chainPhase * 0.4, 0, HP);
      for (const sd of [-1, 1]) {
        part(g.cylFull, sd * 0.08, by, nz, 0.095, 0.044, 0.095, brass, chrome, 0, 0, HP);
      }

      // ---- 26 aggressive forward-raking shark-fin razor teeth! ----
      const R = 0.295, zRear = -0.60, topLen = zRear - nz;
      const arcLen = Math.PI * R, hidden = 0.58;
      const total = topLen * 2 + arcLen + hidden;
      const N = 26;
      const ph = this.saw.chainPhase * 0.055;
      const toothOpts = fever
        ? { spec: 1.0, shininess: 96, rim: 0.9, rimColor: [1, 0.95, 0.5], emissive: [0.85, 0.52, 0.05] }
        : { spec: 1.0, shininess: 90, rim: 0.55, rimColor: [0.92, 0.98, 1], emissive: revving > 0.55 ? [0.22, 0.65, 0.85] : em(0.45) };
      for (let i = 0; i < N; i++) {
        let d = (((i / N) + ph) % 1) * total;
        let ty, tz, th;
        if (d < topLen) { ty = by + R; tz = zRear - d; th = 0; }
        else if (d < topLen + arcLen) {
          const a = Math.PI / 2 - ((d - topLen) / arcLen) * Math.PI;
          ty = by + R * Math.sin(a); tz = nz - R * Math.cos(a); th = a - HP;
        } else if (d < topLen * 2 + arcLen) { ty = by - R; tz = nz + (d - topLen - arcLen); th = -Math.PI; }
        else continue;
        part(sg.tooth, 0, ty, tz, 1.05, 1.25, 1.15, toothGlow, toothOpts, th);
      }
    }

    _drawLog(x, y, z, len, radius, golden = false, highlight = 0, rx = 0, ry = 0, rz = Math.PI / 2, iron = false, warn = 0, barrel = false, meta = null, cutFlash = 0) {
      const eng = this.engine;
      const g = eng.geo;
      const m = this._mA;
      const hp = meta && meta.hp !== undefined ? meta.hp : 1;
      const maxHp = meta && meta.maxHp !== undefined ? meta.maxHp : 1;
      const tier = meta && meta.tier ? meta.tier : (golden ? 'gold' : 'pine');
      const flash = meta && meta.dmgFlash > 0 ? meta.dmgFlash : 0;
      const shake = meta && meta.shakeT > 0 ? Math.sin(this.time * 75) * meta.shakeT * 0.14 : 0;
      const cracked = maxHp > 1 && hp < maxHp;
      const lx = x + shake;

      // Ground drop-shadow directly beneath airborne course logs so 3D depth reads instantly!
      if (meta && y > 0.7 && !barrel) {
        eng.setBlend('alpha');
        const sf = clamp(1.0 - (y - 0.7) * 0.14, 0.42, 0.85);
        eng.draw(g.plane, { pos: [lx, 0.032, z], scale: [len * 0.92 * sf, 1, radius * 2.4 * sf], tex: this.tex.shadow, unlit: true, alpha: 0.48 * sf });
        eng.setBlend('opaque');
      }

      if (barrel) {
        const pu = 0.14 + 0.10 * Math.sin(this.time * 7) + (highlight > 0.5 ? 0.30 : 0);
        Mat4.identity(m);
        Mat4.translate(m, m, lx, y, z);
        Mat4.scale(m, m, radius * 2.06, 1.32, radius * 2.06);
        eng.draw(g.cylSide, { matrix: m, color: [0.90, 0.16, 0.14], emissive: [pu, 0.02, 0], spec: 0.65, shininess: 46, rim: 0.55, rimColor: [1.0, 0.62, 0.35] });
        eng.draw(g.cylCaps, { matrix: m, color: [0.52, 0.10, 0.10], emissive: [pu, 0, 0], spec: 0.4 });
        const mb = this._mB;
        for (const off of [-0.30, 0.30]) {
          Mat4.translate(mb, m, 0, off, 0);
          Mat4.scale(mb, mb, 1.07, 0.14, 1.07);
          eng.draw(g.cylSide, { matrix: mb, color: [1.0, 0.82, 0.14], spec: 0.55 });
        }
        // Top glowing fuse spark
        eng.setBlend('add');
        eng.drawBillboard(lx, y + 0.88, z, 0.72 + Math.sin(this.time * 22) * 0.16, 0.72 + Math.sin(this.time * 22) * 0.16, { tex: this.tex.fireGlow, alpha: 0.9 });
        eng.setBlend('opaque');
        return;
      }

      Mat4.identity(m);
      Mat4.translate(m, m, lx, y, z);
      if (ry) Mat4.rotateY(m, m, ry);
      if (rx) Mat4.rotateX(m, m, rx);
      if (rz) Mat4.rotateZ(m, m, rz);
      Mat4.scale(m, m, radius * 2, len, radius * 2);

      if (iron) {
        const pu = warn ? 0.38 + 0.25 * Math.sin(this.time * 14) : 0;
        const em = [pu, pu * 0.12, 0];
        eng.draw(g.cylSide, { matrix: m, color: [0.46, 0.51, 0.60], emissive: em, spec: 0.92, shininess: 74, rim: 0.55, rimColor: [0.85, 0.94, 1.0] });
        eng.draw(g.cylCaps, { matrix: m, color: [0.28, 0.31, 0.38], emissive: em, spec: 0.8, shininess: 56 });
        const mb = this._mB;
        for (const off of [-0.30, 0.30]) {
          Mat4.translate(mb, m, 0, off, 0);
          Mat4.scale(mb, mb, 1.13, 0.15, 1.13);
          eng.draw(g.cylSide, { matrix: mb, color: [1.0, 0.78, 0.10], emissive: [pu * 0.5, pu * 0.2, 0], spec: 0.4 });
        }
        return;
      }

      const isOak = tier === 'oak';
      const isIronwood = tier === 'ironwood';
      const barkTex = golden ? this.tex.barkGold : isIronwood ? this.tex.barkDark : this.tex.bark;
      const capTex = golden ? this.tex.ringGold : isIronwood ? this.tex.ringStump : this.tex.ring;
      const baseCol = golden
        ? [1.0, 0.90, 0.48]
        : isIronwood
          ? [0.64, 0.54, 0.52]
          : isOak
            ? [0.80, 0.62, 0.50]
            : [1.0, 0.94, 0.88];
      const em = flash > 0.05
        ? [1.15 * flash, 1.05 * flash, 0.88 * flash]
        : cutFlash > 0.03
          ? [0.32 * cutFlash, 0.25 * cutFlash, 0.12 * cutFlash]
          : golden
            ? [0.28 + Math.sin(this.time * 6) * 0.08, 0.18, 0.02]
            : highlight > 0.5
              ? [0.28, 0.20, 0.04]
              : cracked
                ? [0.16, 0.06, 0.02]
                : [0, 0, 0];
      const capEm = cutFlash > 0.03
        ? [1.35 * cutFlash, 1.18 * cutFlash, 0.72 * cutFlash]
        : em;

      eng.draw(g.cylSide, {
        matrix: m,
        tex: barkTex,
        color: baseCol,
        emissive: em,
        spec: golden ? 0.55 : isIronwood ? 0.34 : 0.14,
        shininess: golden ? 42 : 22,
        rim: golden ? 0.52 : isIronwood ? 0.42 : 0.26,
        rimColor: golden ? [1.0, 0.88, 0.32] : isIronwood ? [0.75, 0.88, 1.0] : [1.0, 0.86, 0.68],
      });
      // Slightly proud end-grain wood-ring caps for rich tactile thickness (+ white-gold split flash!)
      const mc = this._mB;
      Mat4.scale(mc, m, 0.94, 1.015, 0.94);
      eng.draw(g.cylCaps, { matrix: mc, tex: capTex, color: [1, 1, 1], emissive: capEm, spec: 0.18 });

      // Armor bands for Multi-HP Oak (bronze) & Ironwood (bolted steel) logs!
      if (isOak || isIronwood || golden) {
        const bandCol = golden ? [1.0, 0.85, 0.22] : isIronwood ? [0.58, 0.66, 0.78] : [0.78, 0.46, 0.22];
        const offsets = isIronwood ? [-0.36, 0, 0.36] : [-0.33, 0.33];
        for (const off of offsets) {
          if (golden && off === 0) continue;
          Mat4.translate(mc, m, 0, off, 0);
          Mat4.scale(mc, mc, 1.09, isIronwood ? 0.095 : 0.08, 1.09);
          eng.draw(g.cylSide, { matrix: mc, color: bandCol, emissive: em, spec: 0.9, shininess: 68 });
        }
      }

      // Visible dark jagged kerf crack seam when a multi-HP log has been chipped!
      if (cracked) {
        Mat4.translate(mc, m, 0, 0, 0);
        Mat4.scale(mc, mc, 1.06, 0.065, 1.06);
        eng.draw(g.cylSide, { matrix: mc, color: [0.08, 0.04, 0.02], emissive: [0.9, 0.38, 0.06], unlit: true });
      }

      // Sleek floating micro-HP pips bar directly above multi-HP logs (hidden on title/customize for clean visuals!)
      if (meta && maxHp > 1 && !meta.sliced && this.state !== 'title' && this.state !== 'customize') {
        const barY = y + radius + 0.44;
        const gap = 0.34;
        const startX = lx - ((maxHp - 1) * gap) * 0.5;
        eng.draw(g.box, { pos: [lx, barY, z + 0.1], scale: [maxHp * gap + 0.16, 0.16, 0.06], color: [0.05, 0.08, 0.16], unlit: true });
        for (let i = 0; i < maxHp; i++) {
          const alive = i < hp;
          const col = alive
            ? (golden ? [1.0, 0.84, 0.18] : isIronwood ? [0.22, 0.90, 1.0] : [1.0, 0.52, 0.14])
            : [0.22, 0.25, 0.34];
          eng.draw(g.box, { pos: [startX + i * gap, barY, z + 0.135], scale: [0.26, 0.09, 0.04], color: col, unlit: true });
        }
      }
    }

    _drawStump(st) {
      const eng = this.engine;
      const g = eng.geo;
      const s = st.scale;

      eng.setBlend('alpha');
      const pulse = 1 + Math.sin(this.time * 5 + st.pulse) * 0.08;
      eng.draw(g.plane, {
        pos: [st.x, 0.03, st.z],
        scale: [2.5 * s * pulse, 1, 2.5 * s * pulse],
        tex: this.tex.hazardRing,
        unlit: true,
        alpha: 0.82,
      });
      eng.setBlend('opaque');

      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI * 0.5 + 0.5;
        eng.draw(g.sphere, {
          pos: [st.x + Math.cos(a) * 0.62 * s, 0.20 * s, st.z + Math.sin(a) * 0.62 * s],
          scale: [0.85 * s, 0.52 * s, 0.85 * s],
          tex: this.tex.barkDark,
          color: [0.92, 0.84, 0.80],
          spec: 0.08,
        });
      }
      eng.draw(g.stumpSide, {
        pos: [st.x, st.height * 0.5, st.z],
        scale: [st.radius * 2.0, st.height, st.radius * 2.0],
        tex: this.tex.barkDark,
        color: [0.98, 0.90, 0.86],
        spec: 0.12,
        rim: 0.25,
        rimColor: [1.0, 0.44, 0.30],
      });
      eng.draw(g.stumpCaps, {
        pos: [st.x, st.height * 0.5, st.z],
        scale: [st.radius * 2.0, st.height, st.radius * 2.0],
        tex: this.tex.ringStump,
        spec: 0.14,
      });
      eng.draw(g.cylSide, {
        pos: [st.x, st.height * 0.66, st.z],
        scale: [st.radius * 1.72, 0.24 * s, st.radius * 1.72],
        color: [0.24, 0.26, 0.32],
        spec: 0.8,
        shininess: 54,
        rim: 0.38,
        rimColor: [1.0, 0.38, 0.24],
      });
      eng.draw(g.box, {
        pos: [st.x - 0.18 * s, st.height + 0.36 * s, st.z + 0.04 * s],
        scale: [0.36 * s, 0.46 * s, 0.10 * s],
        rz: 0.46, ry: st.axeAngle,
        color: [0.80, 0.84, 0.90],
        spec: 0.8, shininess: 58,
      });
      eng.draw(g.box, {
        pos: [st.x - 0.40 * s, st.height + 0.72 * s, st.z + 0.04 * s],
        scale: [0.12 * s, 0.96 * s, 0.12 * s],
        rz: 0.46, ry: st.axeAngle,
        color: [0.68, 0.38, 0.18],
        spec: 0.2,
      });
    }

    _drawWorld() {
      const eng = this.engine;
      const g = eng.geo;
      const b = this.level.biome;

      // Rolling painted sunlit hills (textured per biome!)
      const hillPosZ = this.level.finishZ * 0.45 + 55;
      eng.draw(g.hillR, { pos: [0, 0, hillPosZ], tex: this.terrainTex, uvScale: [3.2, 5.2], color: [1.0, 0.98, 0.96], spec: 0.05, rim: 0.24, rimColor: b.skyHorizon });
      eng.draw(g.hillL, { pos: [0, 0, hillPosZ], tex: this.terrainTex, uvScale: [3.2, 5.2], color: [1.0, 0.98, 0.96], spec: 0.05, rim: 0.24, rimColor: b.skyHorizon });

      // Two-layer parallax misty mountain ridges framing the glowing sun!
      eng.draw(g.mountainsFar, {
        pos: [0, 2, this.level.finishZ - 92],
        color: b.skyMid,
        spec: 0,
        rim: 0.14,
        rimColor: b.sunColor,
      });
      eng.draw(g.mountains, {
        pos: [0, 0, this.level.finishZ - 58],
        color: b.hillColorFar,
        spec: 0,
        rim: 0.18,
        rimColor: b.skyHorizon,
      });

      // Warm compacted dirt roadway with lane markings & timber rails
      const roadLen = Math.abs(this.level.finishZ) + 64;
      const roadCenterZ = (20 + (this.level.finishZ - 44)) * 0.5;
      eng.draw(g.plane, {
        pos: [0, 0, roadCenterZ],
        scale: [8.4, 1, roadLen],
        tex: this.roadTex,
        uvScale: [1, roadLen / 9.2],
        color: b.roadTint,
        spec: 0.08,
        shininess: 14,
      });
      for (const side of [-1, 1]) {
        eng.draw(g.box, {
          pos: [side * 4.3, 0.14, roadCenterZ],
          scale: [0.36, 0.32, roadLen],
          color: b.fenceColor,
          spec: 0.12,
        });
        // Sleek horizontal wooden top rail connecting fence posts!
        eng.draw(g.box, {
          pos: [side * 4.4, 0.86, roadCenterZ],
          scale: [0.14, 0.12, roadLen],
          color: b.fenceColor,
          spec: 0.1,
        });
      }

      // Narrow bridges: shimmering animated caustic water on both sides + planked timber deck!
      for (const br of this.level.bridges) {
        const len = br.z0 - br.z1;
        const cz = (br.z0 + br.z1) * 0.5;
        const w = 4.15 - br.half;
        eng.draw(g.plane, {
          pos: [0, 0.03, cz],
          scale: [br.half * 2, 1, len],
          tex: this.tex.bridgePlank,
          uvScale: [1, Math.max(1, len / 3.4)],
          spec: 0.14,
        });
        for (const side of [-1, 1]) {
          eng.draw(g.plane, {
            pos: [side * (br.half + w * 0.5), 0.045, cz],
            scale: [w, 1, len],
            tex: this.tex.water,
            uvScale: [1.2, Math.max(1, len / 5)],
            uvOffset: [side * this.time * 0.05, (this.time * 0.14) % 1],
            color: [0.85, 0.96, 1.0], emissive: [0.04, 0.12, 0.20], spec: 0.92, shininess: 46, rim: 0.35,
          });
          eng.draw(g.box, { pos: [side * br.half, 0.17, cz], scale: [0.26, 0.26, len], color: b.fenceColor, spec: 0.12 });
          for (let zz = br.z0 - 1; zz > br.z1; zz -= 3.2) {
            eng.draw(g.box, { pos: [side * br.half, 0.55, zz], scale: [0.2, 0.9, 0.2], color: b.fenceColor, spec: 0.08 });
          }
        }
      }

      // Boost strips (chevrons scroll forward + warm additive glow pool)
      eng.setBlend('alpha');
      for (const pad of this.level.pads) {
        const glow = pad.cool > 0 ? 0.45 : 1;
        eng.draw(g.plane, {
          pos: [pad.x, 0.04, pad.z],
          scale: [2.2, 1, 2.4],
          tex: this.tex.boostPad,
          uvOffset: [0, (this.time * 0.9) % 1],
          unlit: true,
          alpha: 0.95 * glow,
        });
      }
      eng.setBlend('add');
      for (const pad of this.level.pads) {
        if (pad.cool > 0) continue;
        const p = 1 + Math.sin(this.time * 6 + pad.z) * 0.09;
        eng.draw(g.plane, {
          pos: [pad.x, 0.05, pad.z],
          scale: [3.2 * p, 1, 3.2 * p],
          tex: this.tex.fireGlow,
          color: [1.0, 0.85, 0.3],
          unlit: true,
          alpha: 0.32,
        });
      }
      eng.setBlend('opaque');

      // Checkered finish pad + candy-striped gate (fades out for the multiplier finale)
      const fz = this.level.finishZ;
      eng.draw(g.plane, { pos: [0, 0.025, fz], scale: [8.2, 1, 4.2], tex: this.tex.checkered, spec: 0.2 });
      const gf = this.gateFade;
      if (gf > 0.02) {
        const fading = gf < 0.995;
        if (fading) eng.setBlend('alpha');
        const gz = fz - 1.9;
        const al = { alpha: gf };
        for (const side of [-1, 1]) {
          const px = side * 4.55;
          eng.draw(g.box, Object.assign({ pos: [px, 0.3, gz], scale: [1.0, 0.6, 1.0], color: [0.66, 0.64, 0.62], spec: 0.1 }, al));
          for (let k = 0; k < 7; k++) {
            eng.draw(g.cylFull, Object.assign({ pos: [px, 0.6 + 0.45 + k * 0.9, gz], scale: [0.56, 0.9, 0.56], color: k % 2 ? [0.98, 0.98, 1.0] : [0.93, 0.20, 0.24], spec: 0.5, shininess: 40, rim: 0.3 }, al));
          }
          eng.draw(g.cylFull, Object.assign({ pos: [px, 6.95, gz], scale: [0.82, 0.22, 0.82], color: [1.0, 0.80, 0.22], spec: 0.9, shininess: 60 }, al));
          eng.draw(g.sphere, Object.assign({ pos: [px, 7.3, gz], scale: [0.62, 0.62, 0.62], color: [1.0, 0.86, 0.36], emissive: [0.9, 0.65, 0.2], spec: 0.9 }, al));
        }
        eng.draw(g.box, Object.assign({ pos: [0, 6.95, gz], scale: [9.6, 0.3, 0.46], color: [1.0, 0.80, 0.22], spec: 0.9, shininess: 60, rim: 0.3 }, al));
        eng.draw(g.quad, Object.assign({ pos: [0, 5.95, gz + 0.02], scale: [8.6, 1.9, 1], tex: this.tex.banner, doubleSided: true, spec: 0.18 }, al));
        const flagColors = [[0.96, 0.30, 0.26], [1.0, 0.78, 0.18], [0.24, 0.78, 0.36], [0.28, 0.66, 0.96]];
        for (let i = 0; i < 9; i++) {
          const fx = -3.4 + i * 0.85;
          const droop = Math.sin((i / 8) * Math.PI) * 0.30;
          eng.draw(g.flag, Object.assign({
            pos: [fx, 4.78 - droop, gz + 0.05],
            scale: [0.58, 0.68, 1],
            rz: Math.sin(this.time * 2.5 + i) * 0.06,
            color: flagColors[i % flagColors.length],
            doubleSided: true,
          }, al));
        }
        if (fading) eng.setBlend('opaque');
      }

      // Soft layered clouds
      for (const c of this.level.clouds) {
        eng.draw(g.sphere, { pos: [c.x, c.y, c.z], scale: [c.scale * 2.2, c.scale * 0.72, c.scale * 1.1], color: b.cloudColor, unlit: true });
        eng.draw(g.sphere, { pos: [c.x - c.scale * 0.8, c.y - c.scale * 0.14, c.z + 0.1], scale: [c.scale * 1.45, c.scale * 0.6, c.scale], color: b.cloudColor, unlit: true });
        eng.draw(g.sphere, { pos: [c.x + c.scale * 0.8, c.y - c.scale * 0.14, c.z - 0.1], scale: [c.scale * 1.4, c.scale * 0.56, c.scale], color: b.cloudColor, unlit: true });
      }

      // Grounded hillside forest: scalloped fluted pines, autumn broadleafs, rocks, tufted bushes & soft shadows!
      const camZ = this.cam.z + 10;
      const farZ = this.cam.z - (b.fogEnd + 12); // fully fogged beyond this: skip the draw calls
      const getHillY = (wx, wz) => window.sampleHillHeight(wx, wz - hillPosZ, wx >= 0 ? 1 : -1, 66);

      if (window.Decor) window.Decor.drawProps(this, eng, g, getHillY);

      // Draw grounded prop shadows first
      eng.setBlend('alpha');
      for (const p of this.level.props) {
        if (p.z > camZ || p.z < farZ || p.type === 'post') continue;
        const gy = getHillY(p.x, p.z);
        const rad = p.type === 'pine' ? 2.6 * p.scale : p.type === 'tree' ? 2.8 * p.scale : p.type === 'rock' ? 2.2 * p.scale : 1.7 * p.scale;
        eng.draw(g.plane, {
          pos: [p.x, gy + 0.08, p.z],
          scale: [rad, 1, rad],
          tex: this.tex.shadow,
          unlit: true,
          alpha: 0.55,
        });
      }
      eng.setBlend('opaque');

      for (const p of this.level.props) {
        if (p.z > camZ || p.z < farZ) continue;
        if (p.type === 'post') {
          eng.draw(g.box, { pos: [p.x, p.h * 0.5, p.z], scale: [0.24, p.h, 0.24], color: b.fenceColor, spec: 0.08 });
        } else if (p.type === 'rock') {
          const s = p.scale;
          const gy = getHillY(p.x, p.z) - 0.12;
          const geo = g.rocks ? g.rocks[p.variant || 0] : g.rock;
          eng.draw(geo, {
            pos: [p.x, gy + 0.36 * s * (p.sy || 1), p.z],
            scale: [2.0 * s * (p.sx || 1), 1.7 * s * (p.sy || 1), 1.8 * s * (p.sz || 1)],
            ry: p.ry, rx: p.tilt || 0, rz: p.tilt2 || 0,
            color: p.tint || [0.64, 0.62, 0.66],
            spec: 0.16,
            shininess: 18,
            rim: 0.22,
            rimColor: b.skyHorizon,
          });
          if (p.tuft) {                                                       // grass tuft hugging the rock's base
            eng.draw(g.bushTuft, { pos: [p.x + 0.9 * s, gy + 0.18 * s, p.z + 0.5 * s], scale: [0.9 * s, 0.6 * s, 0.9 * s], ry: p.ry * 2, color: b.bushPalette[(p.variant || 0) % b.bushPalette.length], spec: 0.05, rim: 0.2 });
          }
        } else if (p.type === 'bush') {
          const s = p.scale;
          const gy = getHillY(p.x, p.z) - 0.08;
          eng.draw(g.bushTuft, {
            pos: [p.x, gy + 0.32 * s, p.z],
            scale: [1.45 * s, 1.05 * s, 1.45 * s],
            ry: p.ry,
            color: p.color,
            spec: 0.06,
            rim: 0.22,
          });
        } else if (p.type === 'pine') {
          const s = p.scale;
          const gy = getHillY(p.x, p.z) - 0.2;
          const sway = Math.sin(this.time * 1.2 + p.swayOffset) * 0.045;
          eng.draw(g.cylFull, { pos: [p.x, gy + 0.9 * s, p.z], scale: [0.44 * s, 2.2 * s, 0.44 * s], color: b.trunkColor, spec: 0.05 });
          // 4 lush scalloped fluted pine tiers!
          eng.draw(g.pineTier, { pos: [p.x + sway * 0.25, gy + 2.0 * s, p.z], scale: [2.8 * s, 2.05 * s, 2.8 * s], ry: p.swayOffset, rz: sway * 0.15, color: p.color, spec: 0.08, rim: 0.24 });
          eng.draw(g.pineTier, { pos: [p.x + sway * 0.55, gy + 3.05 * s, p.z], scale: [2.25 * s, 1.9 * s, 2.25 * s], ry: p.swayOffset + 0.45, rz: sway * 0.22, color: p.color, spec: 0.09, rim: 0.26 });
          eng.draw(g.pineTier, { pos: [p.x + sway * 0.85, gy + 4.05 * s, p.z], scale: [1.72 * s, 1.72 * s, 1.72 * s], ry: p.swayOffset + 0.9, rz: sway * 0.28, color: p.color, spec: 0.10, rim: 0.28 });
          eng.draw(g.pineTier, { pos: [p.x + sway * 1.15, gy + 4.92 * s, p.z], scale: [1.15 * s, 1.45 * s, 1.15 * s], ry: p.swayOffset + 1.35, rz: sway * 0.34, color: this.level.biomeKey === 'snow' ? [0.92, 0.97, 1.0] : p.color, spec: 0.12, rim: 0.30 });
        }
      }

      // Soft contact shadows under elevated logs (shrink softly with altitude!), stumps & chainsaw!
      eng.setBlend('alpha');
      for (const l of this.level.logs) {
        if (l.sliced) continue;
        const altScale = clamp(1.18 - (l.y - 0.38) * 0.16, 0.62, 1.2);
        eng.draw(g.plane, {
          pos: [l.x + 0.12, 0.02, l.z + 0.14],
          scale: [l.len * 1.28 * altScale, 1, l.radius * 4.2 * altScale],
          tex: this.tex.shadow,
          unlit: true,
          alpha: 0.72 * altScale,
        });
      }
      for (const st of this.level.stumps) {
        eng.draw(g.plane, { pos: [st.x + 0.14, 0.018, st.z + 0.16], scale: [2.9 * st.scale, 1, 2.9 * st.scale], tex: this.tex.shadow, unlit: true, alpha: 0.86 });
      }
      if (!this.sawHidden) {
        const sScale = clamp(1.32 - (this.saw.y - 0.72) * 0.14, 0.62, 1.38);
        const su = this.standU;
        eng.draw(g.plane, { pos: [this.saw.x, 0.022, this.saw.z - 0.5 * (1 - su)], scale: [lerp(2.0, 1.5, su) * sScale, 1, lerp(3.6, 1.5, su) * sScale], tex: this.tex.shadow, unlit: true, alpha: 0.9 * clamp(sScale, 0.35, 1) });
      }
      eng.setBlend('opaque');

      // Subtle floating golden rail lines under moving logs (side-to-side and rolling)
      for (const l of this.level.logs) {
        if (l.sliced) continue;
        if (l.moveAmp) {
          eng.draw(g.box, {
            pos: [l.baseX, l.baseY, l.z],
            scale: [l.moveAmp * 2 + l.len * 0.55, 0.06, 0.08],
            color: [1.0, 0.82, 0.42], emissive: [0.35, 0.22, 0.06], unlit: true,
          });
        }
        if (l.zAmp) {
          eng.draw(g.box, {
            pos: [l.x, l.baseY - 0.2, l.baseZ],
            scale: [0.08, 0.06, l.zAmp * 2 + l.radius * 3],
            color: [1.0, 0.82, 0.42], emissive: [0.35, 0.22, 0.06], unlit: true,
          });
        }
      }

      // Draw logs
      for (const l of this.level.logs) {
        if (l.sliced) continue;
        const bob = l.golden ? Math.sin(this.time * 4 + l.z) * 0.04 : 0;
        this._drawLog(l.x, l.y + bob, l.z, l.len, l.radius, l.golden, l.highlight, l.roll || 0, 0, Math.PI / 2, l.iron, l.warn, l.barrel, l);
      }

      // Floating collectible crystal gems along elevated arcs!
      if (this.level.gems) {
        for (const gm of this.level.gems) {
          if (gm.collected) continue;
          const gy = gm.y + Math.sin(this.time * 3.4 + gm.ph) * 0.16;
          eng.draw(g.gem, {
            pos: [gm.x, gy, gm.z],
            scale: [0.95, 0.95, 0.95],
            ry: this.time * 2.4 + gm.ph,
            rz: Math.sin(this.time * 2.0 + gm.ph) * 0.12,
            color: [0.35, 0.95, 1.0],
            emissive: [0.18, 0.55, 0.72],
            spec: 1.0,
            shininess: 90,
            rim: 0.75,
            rimColor: [1, 1, 1],
          });
        }
      }

      // Draw stump hazards
      for (const st of this.level.stumps) this._drawStump(st);

      // Sliced flying log halves (with fresh white-gold wood-ring split flash!)
      for (const d of this.debris) {
        this._drawLog(d.x, d.y, d.z, d.len, d.radius, d.golden, 0, d.rx, d.ry, d.rz, false, 0, false, null, d.cutFlash || 0);
      }

      // Glowing directional chevron arc preview + Power-Slash charging reticle (subtle live preview in 'ready' too!)
      if ((this.state === 'aiming' || this.state === 'ready') && this.aim.ball) {
        const isAiming = this.state === 'aiming';
        const dotCount = isAiming ? 15 : 10;
        const b = this.aim.ball;
        const danger = this.aim.danger;
        const ch = isAiming ? (this.aim.charge || 0) : 0;
        const TONES = {
          red:   [[1.0, 0.24, 0.22], [0.75, 0.06, 0.06]],
          cyan:  [[0.18, 0.90, 1.0], [0.06, 0.45, 0.65]],
          green: [[0.22, 1.0, 0.56], [0.06, 0.50, 0.24]],
          gold:  [[1.0, 0.84, 0.18], [0.78, 0.48, 0.04]],
        };
        const [arcColor, emColor] = TONES[this.aim.tone || 'green'];
        const yawDir = Math.atan2(-b.vx, -b.vz);
        // Exact vertical offset between physics saw.y and drawn standing/flying chainsaw pivot (1:1 alignment!)
        const SAW_STAND_S = 0.78, SAW_BLADE_TIP_L = 3.05;
        const SAW_STAND_PIVOT_Y = 0.04 + SAW_BLADE_TIP_L * SAW_STAND_S;
        const SAW_Y_OFFSET = SAW_STAND_PIVOT_Y - this.saw.groundY;
        const startY = this.saw.y + SAW_Y_OFFSET;
        for (let i = 1; i <= dotCount; i++) {
          const frac = ((i / (dotCount + 0.5)) + (this.time * (isAiming ? 0.45 : 0.28)) % (1 / dotCount));
          const t = clamp(frac, 0.02, 0.99) * b.totalT;
          const px = this.saw.x + b.vx * t;
          const pz = this.saw.z + b.vz * t;
          const py = Math.max(0.28, startY + b.vy * t - 0.5 * this.GRAV * t * t);
          const vy = b.vy - this.GRAV * t;
          const pitch = Math.atan2(vy, Math.hypot(b.vx, b.vz)) * 0.72;
          const sz = (0.34 + Math.sin(clamp(frac, 0, 1) * Math.PI) * 0.18) * (isAiming ? (this.aim.power ? 1.24 : 1.0) : 0.68);
          eng.draw(g.chevron, {
            pos: [px, py, pz],
            rx: pitch, ry: yawDir,
            scale: [sz, sz, sz],
            color: arcColor, emissive: emColor, unlit: true,
          });
        }
        eng.setBlend('alpha');
        // Crisp vertical light-drop guide dots from landing pivot straight down to ground target reticle
        const dropCount = isAiming ? 4 : 3;
        for (let d = 1; d <= dropCount; d++) {
          const dy = lerp(SAW_STAND_PIVOT_Y, 0.22, d / (dropCount + 0.4));
          eng.draw(g.sphere, {
            pos: [this.aim.targetX, dy, this.aim.targetZ],
            scale: [0.075, 0.075, 0.075],
            color: arcColor, unlit: true, alpha: isAiming ? 0.62 : 0.34,
          });
        }
        eng.draw(g.plane, { pos: [this.aim.targetX, 0.047, this.aim.targetZ], scale: [3.6, 1, 3.6], tex: this.tex.shadow, unlit: true, alpha: isAiming ? 0.88 : 0.52 });
        const rp = 1 + Math.sin(this.time * (this.aim.power ? 14 : 9)) * 0.09;
        if (isAiming) {
          // Outer Power Slash charge ring shrinks sharply onto reticle as charge fills!
          const chScale = lerp(3.4, 1.85, ch);
          eng.draw(g.plane, {
            pos: [this.aim.targetX, 0.052, this.aim.targetZ],
            scale: [chScale, 1, chScale],
            tex: this.tex.ringWhite,
            color: this.aim.power ? [1.0, 0.84, 0.18] : [0.22, 0.90, 1.0],
            unlit: true, alpha: 0.35 + ch * 0.55,
          });
        }
        eng.draw(g.plane, {
          pos: [this.aim.targetX, 0.058, this.aim.targetZ],
          scale: [(isAiming ? 1.9 : 1.55) * rp, 1, (isAiming ? 1.9 : 1.55) * rp],
          tex: danger ? this.tex.hazardRing : this.tex.ringWhite,
          color: danger ? [1, 1, 1] : arcColor,
          unlit: true, alpha: isAiming ? 0.98 : 0.58,
        });
        eng.setBlend('opaque');
      } else if (this.state === 'flying') {
        // Live ground drop-shadow beacon beneath saw + predicted landing ring for dead-accurate Dive Slam & air-drift!
        const G = this.GRAV;
        const hAbove = Math.max(0, this.saw.y - this.saw.groundY);
        const disc = this.saw.vy * this.saw.vy + 2 * G * hAbove;
        const tLand = Math.max(0, (this.saw.vy + Math.sqrt(disc)) / G);
        const landX = clamp(this.saw.x + this.saw.vx * tLand, -3.92, 3.92);
        const landZ = this.saw.z + this.saw.vz * tLand;
        const beaconSc = clamp(1.35 + hAbove * 0.18, 1.35, 2.5);
        eng.setBlend('alpha');
        eng.draw(g.plane, {
          pos: [this.saw.x, 0.055, this.saw.z],
          scale: [beaconSc, 1, beaconSc],
          tex: this.tex.ringWhite,
          color: this.saw.slamming ? [1.0, 0.84, 0.18] : [0.22, 0.92, 1.0],
          unlit: true, alpha: this.saw.slamming ? 0.95 : 0.72,
        });
        if (!this.saw.slamming && tLand > 0.06) {
          eng.draw(g.plane, {
            pos: [landX, 0.050, landZ],
            scale: [1.55, 1, 1.55],
            tex: this.tex.ringWhite,
            color: [1.0, 0.92, 0.45],
            unlit: true, alpha: 0.42,
          });
        }
        eng.setBlend('opaque');
      }

      // Hero chainsaw — planted straight blade-down matching reference photo (rear handle UP, wrap handle facing camera)
      if (this.rambo && window.RamboMode) {
        window.RamboMode.drawHero(this);
        window.RamboMode.drawEntities(this);
        window.RamboMode.drawDrones(this);
      } else {
        const skin = this.getActiveSkin();
        const STAND_S = 0.78;
        // Exact outermost razor tooth reach from pivot along -Z (nz=-2.52, R=0.295, tooth tip=0.237)
        const BLADE_TIP_L = 3.05;
        if (this.state === 'title' || this.state === 'customize') {
          const isCust = this.state === 'customize';
          const ts = isCust ? 0.68 : 0.74;
          const bob = Math.sin(this.time * 2.2) * 0.03;
          // Front-lit heroic 3/4 side showcase revealing sculpted cowl, circular starter, optic slit & tapered steel bar!
          const yaw = isCust ? this.customYaw : (-1.16 + Math.sin(this.time * 0.65) * 0.14);
          const pitch = -Math.PI / 2;
          const roll = 0;
          const lift = isCust ? 0.08 : -0.02;
          const sawY = 0.04 + BLADE_TIP_L * ts * this.saw.sqZ + bob + lift;
          const sawZ = isCust ? -5.5 : -5.1;
          // Hero spinning golden showcase podium ring + upward glow!
          eng.setBlend('add');
          eng.draw(g.plane, {
            pos: [0, 0.04, sawZ],
            scale: [isCust ? 4.6 : 4.1, 1, isCust ? 4.6 : 4.1],
            ry: this.time * (isCust ? 0.75 : 0.45),
            tex: this.tex.podiumRing,
            color: isCust ? skin.glow : [1.0, 0.9, 0.5],
            unlit: true,
            alpha: (isCust ? 0.96 : 0.78) + Math.sin(this.time * 2.4) * 0.12,
          });
          eng.drawBillboard(0, sawY, sawZ - 0.2, 4.6, 4.6, { tex: this.tex.fireGlow, color: skin.glow, alpha: isCust ? 0.34 : 0.26 });
          eng.setBlend('opaque');
          this._drawChainsaw(isCust ? 0 : 0.08, sawY, sawZ, pitch, yaw, roll, ts, skin);
        } else if (!this.sawHidden) {
          const stt = this.state;
          const u = this.standU;
          const flatS = (stt === 'bonus' || stt === 'complete') ? 0.92 : 0.86;
          const sc = lerp(flatS, STAND_S, u);
          let hx = this.saw.x;
          let heroYaw = this.saw.ry;
          if (stt === 'bonus' || stt === 'complete') {
            heroYaw = -0.22;
            hx += 2.1 * Math.sin(heroYaw);
          }
          // Exact tilt-aware blade-tip height so teeth kiss the road surface (y=0.04) and NEVER sink!
          const effRx = this.saw.rx + (stt === 'sliding' ? this.saw.leanBack : 0);
          const tiltSin = Math.abs(Math.sin(effRx));
          const tiltCos = Math.abs(Math.cos(effRx));
          const tipDrop = (stt === 'flying')
            ? BLADE_TIP_L * STAND_S
            : BLADE_TIP_L * sc * this.saw.sqZ * Math.max(0.32, tiltSin) + 0.16 * sc * tiltCos;
          const standY = Math.max(0, this.saw.y - this.saw.groundY) + 0.04 + tipDrop;
          const hy = lerp(this.saw.y - 0.2, standY, u);
          this._drawChainsaw(hx, hy, this.saw.z, this.saw.rx, heroYaw, this.saw.rz + this.saw.failedAngle, sc, skin);
        }
      }

      // Glowing golden glass bonus multiplier plaques behind the finish arch!
      eng.setBlend('add');
      for (const bl of this.level.bonusLogs) {
        if (bl.sliced || this._plaqueLocked(bl)) continue;
        const pulse = 1 + Math.sin(this.time * 5 + bl.tier) * 0.09;
        eng.drawBillboard(bl.x, bl.y, bl.z + 0.15, bl.len * 1.38 * pulse, 1.8 * pulse, { tex: this.tex.fireGlow, alpha: 0.52 });
      }
      // Glowing halos under floating crystal gems + golden logs
      if (this.level.gems) {
        for (const gm of this.level.gems) {
          if (gm.collected) continue;
          const gy = gm.y + Math.sin(this.time * 3.4 + gm.ph) * 0.16;
          const gp = 1 + Math.sin(this.time * 6 + gm.ph) * 0.14;
          eng.drawBillboard(gm.x, gy, gm.z, 2.0 * gp, 2.0 * gp, { tex: this.tex.glow, color: [0.32, 0.92, 1.0], alpha: 0.65 });
        }
      }
      // Continuous GPU tapered 3D blade slash ribbon (razor-sharp white core + glowing plasma edge!)
      if (this.bladeTrail && this.bladeTrail.length > 1) {
        const fury = this.furyTimer > 0;
        const fever = this.chain >= 8;
        const col = fury ? [0.22, 0.96, 1.0] : fever ? [1.0, 0.78, 0.16] : this.getActiveSkin().glow;
        const coreCol = fury ? [1.0, 0.98, 0.72] : [1.0, 1.0, 1.0];
        eng.drawRibbon(this.bladeTrail, col, this.tex.ribbon, fury ? 0.96 : fever ? 0.88 : 0.78, fury ? 1.85 : fever ? 1.45 : 1.18);
        eng.drawRibbon(this.bladeTrail, coreCol, this.tex.ribbon, fury ? 0.90 : 0.72, fury ? 0.62 : 0.42);
      }
      // Crisp anime/arcade curved crescent SLASH flash across every sliced log!
      if (this.slashes) {
        for (const sl of this.slashes) {
          const k = clamp(sl.life / sl.maxLife, 0, 1);
          const easeOut = 1 - Math.pow(1 - k, 3);
          const stretch = 1 + (1 - k) * 0.82;
          eng.drawBillboard(
            sl.x, sl.y, sl.z + 0.30,
            sl.size * stretch, sl.size * 0.28 * (0.45 + 0.55 * easeOut),
            {
              tex: this.tex.slashArc,
              color: sl.golden ? [1.0, 0.92, 0.34] : [0.78, 0.98, 1.0],
              rot: sl.angle,
              alpha: k * 0.98,
            }
          );
        }
      }
      // White-hot 8-point comic impact starburst right at the contact seam!
      if (this.bursts) {
        for (const bs of this.bursts) {
          const k = clamp(bs.life / bs.maxLife, 0, 1);
          const grow = lerp(0.55, 1.38, 1 - k);
          eng.drawBillboard(
            bs.x, bs.y, bs.z,
            bs.size * grow, bs.size * grow,
            {
              tex: this.tex.starburst,
              color: bs.golden ? [1.0, 0.90, 0.38] : [1.0, 0.98, 0.90],
              rot: bs.rot,
              alpha: k,
            }
          );
        }
      }
      for (const r of this.rings) {
        eng.drawBillboard(r.x, r.y, r.z, r.size, r.size, { tex: r.golden ? this.tex.ringFxGold : this.tex.ringFx, alpha: clamp(r.life / r.maxLife, 0, 1) });
      }
      // Glowing cut-seam anticipation band + lock reticle on logs the current aim will shred!
      if (this.state === 'aiming') {
        const lp = 1 + Math.sin(this.time * 12) * 0.09;
        for (const l of this.level.logs) {
          if (l.sliced) continue;
          if (l.highlight > 0) {
            eng.drawBillboard(l.x, l.y, l.z + 0.1, 2.35 * lp, 2.35 * lp, { tex: this.tex.ringFxGold, alpha: 0.92 });
            eng.drawBillboard(l.x, l.y, l.z + 0.25, 0.22, l.radius * 3.4 * lp, { tex: this.tex.sparkStreak, color: [1.0, 0.96, 0.58], rot: Math.PI * 0.5, alpha: 0.96 });
          } else if (l.warn > 0) {
            eng.drawBillboard(l.x, l.y, l.z, 2.7 * lp, 2.7 * lp, { tex: this.tex.ringFx, color: [1.0, 0.25, 0.2], alpha: 0.95 });
          }
        }
      }
      // Velocity-stretched diamond ember streaks instead of blurry round dots!
      for (const p of this.particles) {
        if (p.kind !== 'spark') continue;
        const k = clamp(p.life / p.maxLife, 0, 1);
        const spd = Math.hypot(p.vx, p.vy);
        const ang = Math.atan2(p.vy, p.vx);
        const len = p.size * (2.6 + Math.min(4.2, spd * 0.48)) * (0.45 + 0.55 * k);
        const wid = p.size * 0.95 * (0.4 + 0.6 * k);
        eng.drawBillboard(p.x, p.y, p.z, len, wid, { tex: this.tex.sparkStreak, color: p.color, rot: ang, alpha: k });
      }
      for (const st of this.streaks) {
        const a = clamp(st.life / st.maxLife, 0, 1) * 0.42;
        eng.draw(g.box, { pos: [st.x, st.y, st.z], scale: [0.036, 0.036, st.len], color: st.tint, unlit: true, alpha: a });
      }
      // Diagonal volumetric golden godray shafts sweeping across the sunlit valley!
      if (this.level && this.level.biomeKey !== 'night') {
        const sunC = this.level.biome.sunColor || [1.0, 0.94, 0.68];
        const baseZ = Math.floor(this.saw.z / 20) * 20;
        for (let k = 0; k < 4; k++) {
          const rz = baseZ - 14 - k * 20;
          const sway = Math.sin(this.time * 0.45 + k * 1.7) * 0.8;
          const pulse = 0.12 + 0.04 * Math.sin(this.time * 1.1 + k * 2.1);
          eng.draw(g.plane, {
            pos: [-1.5 + k * 1.1 + sway, 9.5, rz],
            scale: [5.6, 1, 24.0],
            rx: Math.PI / 2,
            rz: -0.38,
            tex: this.tex.fireGlow,
            color: sunC,
            unlit: true,
            doubleSided: true,
            alpha: pulse,
          });
        }
      }
      // Ambient drifting sunlit pollen motes
      for (const m of this.motes) {
        eng.drawBillboard(m.x, m.y, m.z, m.size * 2.8, m.size * 2.8, { tex: this.tex.glow, color: [1.0, 0.95, 0.74], alpha: 0.62 });
      }
      if (window.Decor && this.state !== 'rambo') window.Decor.drawParticles(this, eng, g);
      eng.setBlend('opaque');

      eng.setBlend('alpha');
      for (const p of this.particles) {
        if (p.kind !== 'smoke') continue;
        const k = clamp(p.life / p.maxLife, 0, 1);
        eng.drawBillboard(p.x, p.y, p.z, p.size * (2.2 - k), p.size * (2.2 - k), { tex: this.tex.shadow, color: p.color, alpha: 0.85 * k });
      }
      for (const bl of this.level.bonusLogs) {
        if (bl.sliced) continue;
        const locked = this._plaqueLocked(bl);   // tiers above what you earned are greyed out
        eng.drawBillboard(bl.x, bl.y, bl.z + 0.3, bl.len * 0.88, 1.08, {
          tex: this.tex.bonusPads[bl.tier],
          color: locked ? [0.42, 0.42, 0.48] : [1, 1, 1],
          alpha: locked ? 0.6 : 0.98,
        });
      }
      eng.setBlend('opaque');

      // Wood shaving curls & confetti
      for (const p of this.particles) {
        if (p.kind === 'spark' || p.kind === 'smoke') continue;
        const s = p.size * clamp(p.life / p.maxLife + 0.35, 0.35, 1);
        eng.draw(g.box, {
          pos: [p.x, p.y, p.z],
          scale: p.kind === 'confetti' ? [s * 1.4, s * 0.25, s * 0.9] : [s * 1.65, s * 0.28, s * 0.78],
          rx: p.rx, ry: p.ry,
          color: p.color,
          unlit: p.kind === 'confetti',
          spec: 0.12,
        });
      }
    }

    // ---- adaptive graphics: 0 = high, 1 = medium, 2 = battery saver
    applyQuality() {
      const q = this.save.quality || 'auto';
      const mobile = /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 900);
      this.qTier = q === 'high' ? 0 : q === 'low' ? 2 : (this.save.autoTier !== undefined ? this.save.autoTier : (mobile ? 1 : 0));
      this.engine.maxDpr = [2, 1.5, 1][this.qTier];
      this.engine.resize();
      this._perf = { t: 0, n: 0, calm: 0 };
    }

    _perfWatch(frame) {
      if (this.save.quality && this.save.quality !== 'auto') return;
      if (document.hidden || this.paused || frame > 0.25) return;       // ignore tab switches & stalls
      const p = this._perf || (this._perf = { t: 0, n: 0, calm: 0 });
      p.t += frame; p.n++;
      if (p.t < 2.5) return;
      const avg = (p.t / p.n) * 1000; p.t = 0; p.n = 0;
      this.fpsAvg = 1000 / avg;
      if (avg > 26 && this.qTier < 2) {                 // under ~38 fps: step down and remember it
        this.qTier++; this.save.autoTier = this.qTier;
        this.engine.maxDpr = [2, 1.5, 1][this.qTier]; this.engine.resize(); this._persist();
      }
    }

    loop(ts) {
      const frame = Math.min(0.1, Math.max(0, (ts - this.lastTs) / 1000));
      this._perfWatch(frame);
      this.lastTs = ts;
      document.body.classList.toggle('in-title', this.state === 'title');
      document.body.classList.toggle('in-rambo', this.state === 'rambo' || this.state === 'rambo_cutscene');
      document.body.classList.toggle('in-fever', this.chain >= 8 && (this.state === 'flying' || this.state === 'sliding' || this.state === 'ready' || this.state === 'aiming'));
      document.body.classList.toggle('in-fury', this.furyTimer > 0 && (this.state === 'flying' || this.state === 'sliding' || this.state === 'ready' || this.state === 'aiming'));
      if (!this.paused && !this.contextLost) {
        // Bullet-time slow-mo when chaining an aim during an active slide!
        const targetSlow = (this.state === 'aiming' && this.aim.fromSlide) ? 0.24 : 1.0;
        this.slowMo = lerp(this.slowMo || 1.0, targetSlow, 1 - Math.exp(-14 * frame));
        // Fixed-timestep physics: same trajectory on 30/60/144 Hz screens
        this.acc += frame * this.slowMo;
        let n = 0;
        if (this.tutFreeze === 'hard') this.acc = 0;
        while (this.acc >= STEP && n < 14) {
          if (this.tutFreeze === 'soft') { const t0 = this.time, c0 = this.chainTimer; this._update(STEP); this.time = t0; this.chainTimer = c0; } else this._update(STEP);
          this.acc -= STEP; n++;
        }
        { const cap = [420, 260, 140][this.qTier || 0]; if (this.particles.length > cap) this.particles.splice(0, this.particles.length - cap); }
        if (n >= 14) this.acc = 0;
        if (this.state === 'aiming' || this.state === 'ready') this._updateAimTarget();  // logs move: keep the preview/lock rings live
        this._refreshDynamicHUD();
        if (window.Tutorial) window.Tutorial.update(this);
      }
      if (!this.contextLost) {
        // Decay screen-space impact flash & tick starbursts smoothly even during hitstop frames!
        if (this.impactFlash > 0.004) {
          this.impactFlash = Math.max(0, this.impactFlash - frame * 4.8);
          if (this.impactFlashEl) this.impactFlashEl.style.opacity = this.impactFlash.toFixed(3);
        } else if (this.impactFlashEl) {
          this.impactFlashEl.style.opacity = '0';
        }
        if (this.aimVignetteEl) {
          const vig = this.state === 'aiming' ? clamp(0.28 + (this.aim.charge || 0) * 0.62, 0, 0.92) : 0;
          this.aimVignetteEl.style.opacity = vig.toFixed(3);
        }
        if (this.bursts) {
          for (let i = this.bursts.length - 1; i >= 0; i--) {
            this.bursts[i].life -= frame;
            if (this.bursts[i].life <= 0) this.bursts.splice(i, 1);
          }
        }
        // Dynamic banking camera roll: leans subtly into lateral aims, mid-air drift, and violent cut kicks!
        const targetBank = this.state === 'flying'
          ? clamp(-this.saw.vx * 0.009, -0.06, 0.06)
          : this.state === 'aiming'
            ? clamp(-this.aim.dx * 0.009, -0.045, 0.045)
            : 0;
        this.camRollKick = (this.camRollKick || 0) * Math.exp(-12 * frame);
        this.camRoll = lerp(this.camRoll || 0, targetBank, 1 - Math.exp(-8 * frame)) + this.camRollKick;

        const pn = this.punch;
        this.engine.setCamera(
          this.cam.x + this.shakeX + pn.x,
          this.cam.y + this.shakeY + pn.y,
          this.cam.z + pn.z,
          this.cam.tx,
          this.cam.ty,
          this.cam.tz,
          this.cam.fov + pn.fov,
          this.camRoll
        );
        this.engine.beginFrame(this.time);
        this._drawWorld();
      }
      requestAnimationFrame((nts) => this.loop(nts));
    }
  }

  // Canvas textures bake web-font text (FINISH banner, 1X..5X plaques): wait for the fonts first.
  window.addEventListener('DOMContentLoaded', async () => {
    try {
      await Promise.race([
        Promise.all([
          document.fonts.load('700 72px "Fredoka"'),
          document.fonts.load('400 84px "Titan One"'),
        ]),
        new Promise((r) => setTimeout(r, 2500)),
      ]);
    } catch (e) { /* offline: fall back to system fonts */ }
    window.game = new ChainsawGame();
  });
})();
