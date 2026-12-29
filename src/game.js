// Elastic, ASMR-focused Chainsaw Cut game engine
// Features: coiled-spring elastic aiming, squash & stretch, smooth post-landing slide,
// oscillating moving log stacks, golden-hour scalloped pines, rocks, bunting flags, and rich FX!

(function () {
  const { Engine3D, Mat4 } = window;
  const { BIOMES, SAW_SKINS, TRAILS, UPGRADES, generateLevel, BIOME_ORDER, WORLD_SIZE, WORLD_INFO, biomeKeyForLevel } = window.GameData;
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

      // Player chainsaw state with REAL Newtonian projectile velocity, angular spin & elastic spring squash/stretch!
      const GRAV = 28.0;
      this.GRAV = GRAV;
      this.saw = {
        x: 0, y: 0.72, z: -1.5,
        vx: 0, vy: 0, vz: 0,
        rx: -Math.PI / 2, ry: Math.PI - 0.26, rz: 0,
        angVelX: 0,
        flightT: 0,
        flightDur: 1,
        launchRx: -Math.PI / 2,
        launchRy: Math.PI - 0.26,
        landYaw: 0,
        targetFlipRx: -Math.PI * 2,
        groundY: 0.72,
        // Post-landing kinetic slide!
        slideVx: 0,
        slideVz: 0,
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
      this.failKind = 'stump';
      this.punch = { x: 0, y: 0, z: 0, fov: 0 };
      this.paused = false;
      this.contextLost = false;
      this.acc = 0;
      this.inputLockUntil = 0;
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
      this.sg = {
        body:  e.makeRoundBox(1.02, 0.98, 1.16, 0.26),
        panel: e.makeRoundBox(0.14, 0.80, 0.66, 0.06),
        plate: e.makeRoundBox(0.10, 0.80, 0.52, 0.05),
        slot:  e.makeRoundBox(0.12, 0.07, 0.38, 0.03),
        cover: e.makeRoundBox(0.62, 0.14, 0.52, 0.06),
        cap:   e.makeRoundBox(0.20, 0.12, 0.20, 0.05),
        dash:  e.makeRoundBox(0.08, 0.05, 0.20, 0.02),
        conn:  e.makeRoundBox(0.30, 0.72, 0.30, 0.08),
        bar:   e.makeRoundBox(0.20, 0.62, 1.56, 0.09),
        inset: e.makeRoundBox(0.215, 0.34, 1.26, 0.07),
        tooth: e.makeRoundBox(0.26, 0.14, 0.16, 0.045),
        arch:  e.makeTube([[0,.40,-.50],[0,.78,-.52],[0,1.10,-.28],[0,1.14,.08],[0,.98,.38],[0,.50,.46]], 0.10),
        grip1: e.makeTube([[0,.42,.52],[0,.70,.72],[0,.76,1.02],[0,.60,1.26],[0,.36,1.38]], 0.085),
        grip2: e.makeTube([[0,.36,1.38],[0,.04,1.46],[0,-.26,1.32],[0,-.36,1.02],[0,-.34,.66]], 0.10),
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
        bonusPads: {},
        ringWhite: eng.createTexture(T.createRingTexture('#ffffff'), false),
        boostPad: eng.createTexture(T.createBoostPadTexture(), true),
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
      if (!Array.isArray(this.save.unlocked)) this.save.unlocked = ['classic'];
    }

    _persist() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.save)); } catch {}
    }

    getActiveSkin() {
      return SAW_SKINS.find((s) => s.id === this.save.skin) || SAW_SKINS[0];
    }

    _impulseSquash(x, y, z) {
      this.saw.sqX = x;
      this.saw.sqY = y;
      this.saw.sqZ = z;
    }

    // ---------- Upgrade-derived stats ----------
    upg(id) { return (this.save.upgrades && this.save.upgrades[id]) || 0; }
    maxFuel() { return FUEL_BASE + 15 * this.upg('tank'); }
    maxRange() { return 19.5 + 1.2 * this.upg('leap'); }
    chainWindow() { return 2.6 + 0.3 * this.upg('chain'); }
    leapCost(range) { return (10 + range * 0.5) * (this.level && this.level.levelNum === 1 ? 0.6 : 1); }
    _chainMult() { return Math.min(4, 1 + Math.floor(this.chain / 6)); }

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
      const pad = 0.12 * this.upg('magnet');
      if (Math.abs(sz - l.z) >= 1.22 + pad) return false;
      if (Math.abs(sx - l.x) >= l.len * (0.60 + 0.08 * this.upg('blade'))) return false;
      const dy = l.y - sy;
      return sliding ? (dy > -(1.32 + pad) && dy < 1.5 + pad) : Math.abs(dy) < 1.32 + pad;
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
        upgradesBtn: document.getElementById('upgrades-btn'),
        titleShopBtn: document.getElementById('title-shop-btn'),
        titleUpgradesBtn: document.getElementById('title-upgrades-btn'),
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
      this.paused = false;
      this.lastTs = performance.now();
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
        this.openMap();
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

      // Allow aiming right away from 'ready' OR interrupting a 'sliding' glide for silky chaining!
      this.canvas.addEventListener('pointerdown', (e) => {
        if (this.paused) return;
        if (this.state === 'rambo' && window.RamboMode) { window.RamboMode.pointerDown(this, e); return; }
        if (this.state !== 'ready' && this.state !== 'sliding') return;
        if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
        sound.unlock();
        this.canvas.setPointerCapture(e.pointerId);
        this.aim.active = true;
        this.aim.pointerId = e.pointerId;
        this.aim.startPxX = e.clientX;
        this.aim.startPxY = e.clientY;
        this.aim.dx = 0;
        this.aim.range = 13.5;
        this.saw.slideVx = 0;
        this.saw.slideVz = 0;
        this.state = 'aiming';
        this.ui.hint.classList.add('hidden');
        this._impulseSquash(1.16, 0.82, 1.16);
        this._updateAimTarget();
      });

      this.canvas.addEventListener('pointermove', (e) => {
        if (this.state === 'rambo' && window.RamboMode) { window.RamboMode.pointerMove(this, e); return; }
        if (this.state !== 'aiming' || !this.aim.active || e.pointerId !== this.aim.pointerId) return;
        const w = Math.max(320, this.canvas.clientWidth);
        const h = Math.max(320, this.canvas.clientHeight);
        const deltaX = (e.clientX - this.aim.startPxX) / (w * 0.22);
        const deltaY = (this.aim.startPxY - e.clientY) / (h * 0.34);
        this.aim.dx = clamp(deltaX * 3.8, -4.4, 4.4);
        this.aim.range = clamp(13.5 + deltaY * 7.5, 6.5, this.maxRange());
        this._updateAimTarget();
      });

      const releaseAim = (e) => {
        if (this.state === 'rambo' && window.RamboMode) { window.RamboMode.pointerUp(this, e); return; }
        if (this.state !== 'aiming' || !this.aim.active) return;
        if (e && e.pointerId !== undefined && e.pointerId !== this.aim.pointerId) return;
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
          if (this.state === 'title') { if (!this.ui.mapScreen.classList.contains('hidden')) this.ui.mapPlayBtn.click(); else this.openMap(); }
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
          if (!this.ui.skinsModal.classList.contains('hidden') || !this.ui.upgradesModal.classList.contains('hidden')) {
            this._closeOverlays();
          }
        }
        if (e.code === 'KeyQ' && !e.repeat && this.state === 'rambo' && this.rambo && window.RamboMode) {
          window.RamboMode.setWeapon(this);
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
        card.innerHTML = `
          <div class="skin-swatch" style="--shell:${rgb(skin.body)};--trim:${rgb(skin.trim)};--handle:${rgb(skin.handle)};--blade:${rgb(skin.blade)};--cap:${rgb(skin.accent)}">
            <span class="sw-handle"></span><span class="sw-body"></span><span class="sw-bar"></span><span class="sw-eye"></span><span class="sw-cap"></span>
          </div>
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
      this.streaks = [];
      this._updateWarp(0);
      this.fuel = this.maxFuel();
      this.chain = 2 * this.upg('chain');          // "Combo Start" upgrade
      this.chainTimer = this.chain ? this.chainWindow() : 0;
      this.punch.x = this.punch.y = this.punch.z = this.punch.fov = 0;
      this.hitstop = 0;
      this.shakeMag = 0;
      this.acc = 0;
      clearTimeout(this._comboTimer);
      clearTimeout(this._failTimer);
      clearTimeout(this._aftershockTimer);
      this._failTimer = null;
      this._aftershockTimer = null;
      this.debris = [];
      this.particles = [];
      this.rings = [];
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
        autumn: this.tex.roadAutumn,
        snow: this.tex.roadSnow,
        sunset: this.tex.roadSunset,
      }[this.level.biomeKey];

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
      this.saw.ry = Math.PI - 0.26;
      this.saw.rz = 0;
      this.saw.launchRx = -Math.PI / 2;
      this.saw.launchRy = Math.PI - 0.26;
      this.saw.landYaw = 0;
      this.saw.targetFlipRx = -Math.PI * 2;
      this.gateFade = 1;
      this.standU = 1;
      this.sawHidden = false;
      this.saw.slideVx = 0;
      this.saw.slideVz = 0;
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
      if (this.ui.titleRamboBtn) this.ui.titleRamboBtn.classList.toggle('hidden', !this.save.ramboUnlocked);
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
        const frac = (this.state === 'flying' || this.state === 'sliding') ? clamp(this.chainTimer / this.chainWindow(), 0, 1) : 1;
        ui.chainFill.style.width = `${(frac * 100).toFixed(0)}%`;
      } else {
        ui.chainHud.classList.add('hidden');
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
      // Graceful snappy arc height tuned to sweep right through elevated mid-air logs!
      const apexY = clamp(2.65 + dist * 0.14, 2.8, 5.2);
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

    _updateAimTarget() {
      const maxX = 3.85;
      const tx = clamp(this.saw.x + this.aim.dx, -maxX, maxX);
      const tz = Math.max(this.level.finishZ - 2.0, this.saw.z - this.aim.range);
      this.aim.targetX = tx;
      this.aim.targetZ = tz;

      const ball = this._solveBallistics(this.saw.x, this.saw.y, this.saw.z, tx, tz);
      this.aim.ball = ball;

      // Walk the exact flight path, predicting where moving logs will be at each instant.
      const logs = this.level.logs;
      const tmp = this._tmpPos;
      const tmpN = {};
      const targets = new Set();
      const barrelTimes = new Map();
      let hitIron = false, hitStump = false;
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
            if (log.barrel && !barrelTimes.has(log)) barrelTimes.set(log, { t, x: tmp.x, y: tmp.y, z: tmp.z });
          }
        }
        for (const st of this.level.stumps) {
          const d = Math.hypot(px - st.x, pz - st.z);
          if (d < st.radius * 0.90 && py < st.height + 0.45) hitStump = true;
        }
      }
      // A barrel in the path also takes its neighbours with it (evaluated at predicted impact time)
      for (const [, bp] of barrelTimes) {
        for (const o of logs) {
          if (o.sliced || o.iron || o.barrel || targets.has(o)) continue;
          this._logPos(o, this.time + bp.t, tmpN);
          if (Math.hypot(tmpN.x - bp.x, tmpN.z - bp.z) < 3.6 && Math.abs(tmpN.y - bp.y) < 1.8) { o.highlight = 1; targets.add(o); }
        }
      }
      const fall = this._gapAt(tx, tz);
      this.aim.danger = hitStump || hitIron || fall;
      this.aim.count = targets.size;

      const n = targets.size;
      this.aim.tone = (this.aim.danger || n === 0) ? 'red' : n >= 3 ? 'gold' : 'green';
      this.aim.cost = this.leapCost(this.aim.range);
      this._setReadout(this.aim.danger ? '⚠' : n === 0 ? '✕' : `×${n}`, this.aim.tone);
      // Chainsaw revs as you pull back
      if (this.state === 'aiming') {
        const frac = clamp((this.aim.range - 6.5) / (this.maxRange() - 6.5), 0, 1);
        sound.setEngineIntensity(0.32 + frac * 0.75);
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
      this.saw.flightT = 0;
      this.saw.flightDur = Math.max(0.32, b.totalT);
      this.saw.launchFromStand = this.standU > 0.35;
      this.saw.launchRx = lerp(-0.04, -Math.PI / 2, this.standU);
      this.saw.launchRy = this.saw.ry;
      this.saw.landYaw = Math.atan2(-b.vx, -b.vz) * 0.26;
      // Single clean forward flip ending exactly level at -2*PI (no corkscrew, no landing snap!)
      this.saw.targetFlipRx = -Math.PI * 2;
      this.saw.angVelX = 0;
      this.saw.bouncesLeft = 1;
      this.leapCombo = 0;
      for (const st of this.level.stumps) { st.minD = 99; st.passed = false; }
      this.chainTimer = Math.max(this.chainTimer, this.chainWindow());
      this.state = 'flying';
      this.aim.active = false;
      this.ui.hint.classList.add('hidden');
      this._clearAimMarks();
      this._setReadout();
      this._impulseSquash(0.80, 1.30, 0.84);
      sound.playLaunch(clamp(this.aim.range / 18, 0.25, 1));
      sound.setEngineIntensity(1.05);
      this._spawnDustBurst(this.saw.x, 0.16, this.saw.z, 9, [0.92, 0.82, 0.68]);
      this._spawnPopup(this.saw.x, this.saw.y + 2.3, this.saw.z, `-${Math.round(cost)} ⛽`, 'fuel');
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

    _sliceLog(log) {
      if (log.barrel) { log.sliced = true; this._explodeBarrel(log); return; }
      log.sliced = true;
      this.leapCombo += 1;
      this.logsCut += 1;
      this.chain += 1;
      this.runMaxChain = Math.max(this.runMaxChain, this.chain);
      if (window.Meta) window.Meta.onChain(this);
      this.chainTimer = this.chainWindow();
      this.save.stats.maxChain = Math.max(this.save.stats.maxChain, this.chain);
      const mult = this._chainMult();
      const base = log.golden ? 3 : 1;
      const gain = base * mult;
      this.score += gain;
      this.fuel = Math.min(this.maxFuel(), this.fuel + (log.golden ? 12 : 5));
      this._updateHUD();
      this._bumpScoreBadge();

      // Impact escalation: the longer the chain, the harder each cut hits.
      const c = Math.min(this.chain, 10);
      this._impulseSquash(1.16, 0.86, 1.16);
      this.hitstop = Math.min(0.048, (log.golden ? 0.026 : 0.015) + c * 0.003);
      this.shakeMag = Math.max(this.shakeMag, (log.golden ? 0.30 : 0.19) + c * 0.02);
      this.punch.z -= 0.30 + c * 0.04;                       // shove forward, into the cut
      this.punch.x += clamp(log.x - this.saw.x, -1.5, 1.5) * 0.10; // lean toward the log
      this.punch.y -= 0.10 + c * 0.01;
      this.punch.fov += 1.2 + c * 0.35;

      const halfLen = log.len * 0.49;
      for (const side of [-1, 1]) {
        this.debris.push({
          x: log.x + side * (halfLen * 0.52),
          y: log.y + 0.06,
          z: log.z,
          vx: side * (3.0 + Math.random() * 2.0),
          vy: 3.6 + Math.random() * 1.8,
          vz: 1.5 + Math.random() * 1.8,
          rx: (Math.random() - 0.5) * 1.0,
          ry: 0,
          rz: Math.PI / 2,
          vrx: (Math.random() - 0.5) * 6,
          vry: side * (3.6 + Math.random() * 2.8),
          vrz: -side * (2.4 + Math.random() * 2.2),
          len: halfLen,
          radius: log.radius,
          golden: log.golden,
          life: 3.4,
        });
      }

      this.rings.push({
        x: log.x, y: log.y + 0.22, z: log.z,
        size: 0.9, maxSize: log.golden ? 4.2 : 3.0,
        life: 0.32, maxLife: 0.32, golden: log.golden,
      });
      this._spawnWoodChips(log.x, log.y + 0.2, log.z, log.golden, log.golden ? 22 : 15);
      this._spawnBladeSparks(this.saw.x, log.y + 0.25, log.z, log.golden ? 24 : 15);
      sound.playSlice(this.chain, log.golden);   // pitch climbs with the whole chain

      this._spawnPopup(
        log.x, log.y + 1.35, log.z,
        `+${gain}${mult > 1 ? ' x' + mult : ''}${log.golden ? ' ★' : ''}`,
        log.golden ? 'gold' : ''
      );

      if (this.chain >= 12 && !this.save.ramboUnlocked) this._unlockRambo();
      if (this.leapCombo === 2) this._showComboBanner('DOUBLE CUT!');
      else if (this.leapCombo === 3) this._showComboBanner('TRIPLE CUT!', true);
      else if (this.leapCombo === 4) this._showComboBanner('QUAD SHRED!', true);
      else if (this.leapCombo >= 5) this._showComboBanner('ASMR FRENZY!', true);
      else if (this.chain % 10 === 0) this._showComboBanner(`CHAIN ${this.chain}!`, true);
    }

    _updateWarp(dt) {
      const k = clamp(this.boost / 0.55, 0, 1);                           // full strength, then fades over the last half second
      if (this.warpEl) this.warpEl.style.opacity = (k * k * (3 - 2 * k)).toFixed(3);
      if (this.boost > 0.05) {                                            // streaks of light rushing past on both sides
        const n = Math.ceil(dt * 150);
        for (let i = 0; i < n; i++) {
          const side = Math.random() < 0.5 ? -1 : 1;
          this.streaks.push({
            x: this.saw.x + side * (2.2 + Math.random() * 7.5),
            y: 0.2 + Math.random() * 4.6,
            z: this.saw.z - 8 - Math.random() * 34,
            len: 4 + Math.random() * 10,
            life: 0.38 + Math.random() * 0.25, maxLife: 0.6,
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
      const cons = Math.round(this.logsCut * 2 * (1 + 0.15 * this.upg('value')) * (this._replay ? 0.6 : 1));
      if (cons > 0) { this.save.bank += cons; this._updateHUD(); }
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
        this.ui.failTip.textContent = cons > 0 ? `${tip}  (+${cons} logs for the effort)` : tip;
        this.ui.failLevel.textContent = this.level.levelNum;
        this.ui.failScore.textContent = this.score;
        this.ui.failModal.classList.remove('hidden');
      }, kind === 'stump' ? 2700 : 420);
    }

    _projectedEarn(tier) {
      const bs = this.bonusState;
      let e = Math.max(1, bs.bankedBefore + bs.fuelBonus) * tier;
      if (bs.perfect) e = Math.round(e * 1.5);
      e = Math.round(e * (1 + 0.15 * this.upg('value')));
      if (this._replay) e = Math.round(e * 0.6);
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
      const drop = window.Meta ? window.Meta.onLevelComplete(this, { level: lv, logs: this.logsCut, stars, chain: this.runMaxChain, perfect: bs.perfect, tier: this.lastMult }) : null;
      this._persist();
      this.ui.winLevel.textContent = this.level.levelNum;
      const logsTotal = bs.bankedBefore + bs.fuelBonus;
      this.ui.winLogs.textContent = 0;
      this.ui.winMult.textContent = '–';
      this.ui.winTotal.textContent = '+0';
      this.ui.winStars.innerHTML = [0, 1, 2].map(() => '<span class="star pending">★</span>').join('');
      const parts = [`Logs ${bs.bankedBefore}`, `Fuel bonus +${bs.fuelBonus}`];
      if (bs.perfect) parts.push('PERFECT x1.5');
      if (this._replay) parts.push('Replay x0.6');
      if (this.upg('value')) parts.push(`Log Value +${15 * this.upg('value')}%`);
      if (drop && drop.crate) parts.push(`📦 ${drop.crate.toUpperCase()} CRATE dropped!`);
      if (window.RamboMode) { const nw = window.RamboMode.WEAPONS.find((w) => w.lvl === lv + 1); if (nw) parts.push(`🔓 Rambo weapon: ${nw.label}`); }
      this.ui.winExtra.textContent = parts.join(' · ');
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
      setTimeout(() => { if (alive()) { this.ui.winMult.textContent = `${this.lastMult}X`; sound.playClick(); } }, 700);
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
            this.fuel = Math.min(this.maxFuel(), this.fuel + 6);
            this.hitstop = Math.max(this.hitstop, 0.03);
            this.punch.fov += 1.5;
            sound.playCloseCall();
            this._spawnPopup(st.x, st.height + 1.6, st.z, 'CLOSE CALL! +6 ⛽', 'gold');
          }
        }
      }
    }

    _endLeap() {
      this.state = 'ready';
      this.aim.dx = 0;
      this.aim.range = 13.5;
      // A leap that cut nothing is a whiff: burns extra fuel and breaks the chain.
      if (this.leapCombo === 0) {
        this.fuel = Math.max(0, this.fuel - 10);
        this._breakChain(true);
        this._spawnSmoke(this.saw.x, this.saw.y + 0.9, this.saw.z + 0.3, 9);
        this._spawnPopup(this.saw.x, this.saw.y + 2.0, this.saw.z, '-10', 'warn');
        sound.playSputter();
      }
      if (this.fuel <= 0.01) {
        this._triggerFail(null, 'fuel');
        return;
      }
      sound.setEngineIntensity(0.28);
      this._updateAimTarget();
    }

    _update(dt) {
      if (window.Meta) window.Meta.trailTick(this, dt);
      // finish gate fades out for the multiplier finale so it never blocks the camera
      const standTarget = (this.state === 'flying' || this.state === 'sliding' || this.state === 'bonus' || this.state === 'complete' || this.state === 'failed') ? 0 : 1;
      this.standU = lerp(this.standU, standTarget, 1 - Math.exp(-(standTarget ? 9 : 14) * dt));
      this.gateFade = lerp(this.gateFade, (this.state === 'bonus' || this.state === 'complete') ? 0 : 1, 1 - Math.exp(-6 * dt));

      // Elastic damped harmonic squash & stretch spring!
      const k = 190, dmp = 14;
      this.saw.sqVx += ((1 - this.saw.sqX) * k - this.saw.sqVx * dmp) * dt;
      this.saw.sqVy += ((1 - this.saw.sqY) * k - this.saw.sqVy * dmp) * dt;
      this.saw.sqVz += ((1 - this.saw.sqZ) * k - this.saw.sqVz * dmp) * dt;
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

      // Chain decays only while the saw is in motion (thinking time is free)
      if ((this.state === 'flying' || this.state === 'sliding') && this.chain > 0) {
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

      // Coiled-spring lean-back while aiming!
      const targetLean = this.state === 'aiming' ? 0.22 : this.state === 'sliding' ? 0.16 : 0;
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
        // Smooth eased single-plane forward flip synced to normalized flight progress.
        // When launching from the blade-down pose, spin on the vertical blade axis first so the bar never swings sideways!
        this.saw.flightT += dt;
        const fp = clamp(this.saw.flightT / this.saw.flightDur, 0, 1);
        const yawDur = this.saw.launchFromStand ? 0.22 : 0.35;
        const flipDelay = this.saw.launchFromStand ? 0.08 : 0.0;
        const yawT = clamp(fp / yawDur, 0, 1);
        const easeYaw = yawT * yawT * (3 - 2 * yawT);
        let dYaw = this.saw.landYaw - this.saw.launchRy;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        this.saw.ry = this.saw.launchRy + dYaw * easeYaw;
        const ft = clamp((fp - flipDelay) / (1 - flipDelay), 0, 1);
        const easeFlip = ft < 0.5 ? 2 * ft * ft : 1 - Math.pow(-2 * ft + 2, 2) / 2;
        this.saw.rx = lerp(this.saw.launchRx, this.saw.targetFlipRx, easeFlip);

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
          if (this.saw.bouncesLeft > 0 && Math.abs(this.saw.vy) > 9.0) {
            this.saw.bouncesLeft -= 1;
            this.saw.vy = Math.abs(this.saw.vy) * 0.26;
            this.saw.vx *= 0.86;
            this.saw.vz *= 0.86;
            this._impulseSquash(1.28, 0.72, 1.26);
            sound.playLand();
            this._spawnDustBurst(this.saw.x, 0.14, this.saw.z, 9, [0.88, 0.76, 0.58]);
            this._spawnBladeSparks(this.saw.x, 0.18, this.saw.z, 8);
          } else {
            this.saw.vy = 0;
            this.saw.slideVx = this.saw.vx * 0.55;
            this.saw.slideVz = clamp(this.saw.vz * 0.78, -11.5, -5.2);
            this.saw.angVelX = 0;
            this.saw.rx = -0.04;
            this.saw.ry = Math.atan2(-this.saw.slideVx, -this.saw.slideVz) * 0.22;
            this.state = 'sliding';
            this._impulseSquash(1.20, 0.80, 1.18);
            sound.playSlideScrape();
            sound.setEngineIntensity(0.76);
            this._spawnDustBurst(this.saw.x, 0.14, this.saw.z, 8, [0.88, 0.76, 0.58]);
          }
        }
      }

      // REAL KINETIC-FRICTION POST-LANDING SLIDE!
      if (this.state === 'sliding') {
        const muG = 11.2;
        const spd = Math.hypot(this.saw.slideVx, this.saw.slideVz);
        if (spd > 0.05) {
          const drop = Math.min(spd, muG * dt);
          const ratio = (spd - drop) / spd;
          this.saw.slideVx *= ratio;
          this.saw.slideVz *= ratio;
        }
        this.saw.x = clamp(this.saw.x + this.saw.slideVx * dt, -3.85, 3.85);
        this.saw.z = Math.max(this.level.finishZ - 1.5, this.saw.z + this.saw.slideVz * dt);
        this.saw.leanBack = clamp(spd * 0.025, 0, 0.22);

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
            this.saw.slideVz = Math.min(this.saw.slideVz, -17);
            this.saw.slideVx *= 0.5;
            this.punch.fov += 3;
            this.boost = 1.5;
            this.shakeMag = Math.max(this.shakeMag, 0.14);
            sound.playBoost();
            this._spawnBladeSparks(this.saw.x, 0.25, this.saw.z, 22);
            this._spawnPopup(this.saw.x, 1.6, this.saw.z, 'BOOST!', 'gold');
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
          this._enterBonus();
        } else if (Math.hypot(this.saw.slideVx, this.saw.slideVz) < 0.55) {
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

      // Smoothly plant the saw upright (matching the photo pose) when idle/aiming
      if (this.state === 'ready' || this.state === 'aiming') {
        const poseK = 1 - Math.exp(-9 * dt);
        const targetStandYaw = Math.PI - 0.26 + (this.state === 'aiming' ? clamp(this.aim.dx * 0.06, -0.25, 0.25) : 0);
        this.saw.rx = lerp(this.saw.rx, -Math.PI / 2, poseK);
        let dYaw = targetStandYaw - this.saw.ry;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        this.saw.ry += dYaw * poseK;
      }

      // Always decay boost warp FX cleanly so it never freezes over finish/fail/menu screens
      if (this.state === 'bonus' || this.state === 'complete' || this.state === 'failed' || this.state === 'title') {
        this.boost = Math.max(0, this.boost - dt * 3.5);
      } else {
        this.boost = Math.max(0, this.boost - dt);
      }
      this._updateWarp(dt);

      // Cozy hero chase camera
      if (this.state === 'title') {
        // Gentle sway centered on the heroic blade-down chainsaw framing the sunlit corridor
        const pan = Math.sin(this.time * 0.32);
        this.cam.x = lerp(this.cam.x, pan * 1.65, dt * 2.5);
        this.cam.y = lerp(this.cam.y, 3.05, dt * 2.5);
        this.cam.z = lerp(this.cam.z, 4.4, dt * 2.5);
        this.cam.tx = lerp(this.cam.tx, pan * 0.25, dt * 2.5);
        this.cam.ty = 1.95;
        this.cam.tz = -18;
        this.cam.fov = lerp(this.cam.fov, 54, dt * 2.5);
        this.saw.sqY = 1 + Math.sin(this.time * 19) * 0.014;   // idle revving shudder
        this.saw.sqX = 1 - Math.sin(this.time * 19) * 0.01;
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
        const pull = this.state === 'aiming' ? clamp((this.aim.range - 6.5) / (this.maxRange() - 6.5), 0, 1) : 0;
        const bo = Math.min(1, this.boost / 0.6);
        let desiredY = this.state === 'flying' ? 8.0 : this.state === 'sliding' ? 6.8 : 7.1;
        let desiredFov = this.state === 'flying' ? 60 : this.state === 'sliding' ? 58 : 57;
        let backZ = 11.6;
        if (this.state === 'aiming') { desiredY -= 0.9 * pull; desiredFov -= 5 * pull; backZ -= 1.2 * pull; } // lean in as you pull back
        desiredFov += 9 * bo; backZ += 3.2 * bo; desiredY += 0.7 * bo;                                          // boost: widen + trail
        const tilt = this.state === 'aiming' ? this.aim.dx * 0.18 : 0;
        this.cam.x = lerp(this.cam.x, this.saw.x * 0.32 + tilt, dt * 5.0);
        this.cam.y = lerp(this.cam.y, desiredY, dt * 5.0);
        this.cam.z = lerp(this.cam.z, this.saw.z + backZ, dt * 6.5);
        this.cam.tx = lerp(this.cam.tx, this.saw.x * 0.4 + tilt * 1.6, dt * 6.5);
        this.cam.ty = 1.3;
        this.cam.tz = lerp(this.cam.tz, this.saw.z - 19, dt * 6.5);
        this.cam.fov = lerp(this.cam.fov, desiredFov, dt * 4.5);
      }
    }

    _plaqueLocked(bl) {
      return !!this.bonusState && (this.state === 'bonus' || this.state === 'complete') && bl.tier > this.bonusState.targetTier;
    }

    _drawChainsaw(x, y, z, rx, ry, rz, scale = 1.0, skin) {
      // Cartoon character saw. Local frame: bar points -Z (forward), +Y up, faces on the +/-X sides.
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
      const shell = skin.body, trim = skin.trim, pink = skin.handle, gripC = skin.grip, blade = skin.blade;
      const neon = skin.neon !== undefined ? skin.neon : 0.08;
      const glow = skin.glow;
      const em = (k) => [glow[0] * neon * k, glow[1] * neon * k, glow[2] * neon * k];
      const HP = Math.PI / 2;
      const white = [0.97, 0.98, 1.0];
      const dark = [0.07, 0.07, 0.12];
      const steel = [0.82, 0.86, 0.92];
      const toothC = [blade[0] * 0.45 + 0.55, blade[1] * 0.45 + 0.55, blade[2] * 0.45 + 0.55];
      const gloss = { spec: 0.85, shininess: 60, rim: 0.5, rimColor: [1.0, 0.96, 0.88] };
      const chrome = { spec: 1.0, shininess: 90, rim: 0.45, rimColor: [1.0, 0.96, 0.9] };
      const matte = { spec: 0.35, shininess: 20, rim: 0.3 };

      // ---- expression
      const st = this.state;
      const failed = st === 'failed';
      const bt = this.time % 3.4;
      const blink = bt < 0.13 ? Math.sin((bt / 0.13) * Math.PI) : 0;
      const eyeSize = failed ? 0.62 : st === 'aiming' ? 1.14 : (st === 'flying' || st === 'bonus') ? 1.06 : 1.0;
      const open = failed ? 0.1 : Math.max(1 - blink * 0.94, 0.06);
      const mouthOpen = failed ? 0.55 : (st === 'flying' || st === 'bonus') ? 1.0 : st === 'aiming' ? 0.45 : (st === 'sliding' ? 0.7 : 0);

      // ---- body, clutch cover, top details
      part(sg.body, vib, 0, 0, 1, 1, 1, shell, gloss);
      part(sg.conn, vib, -0.14, -0.64, 1, 1, 1, trim, gloss);
      part(sg.cover, vib, 0.50, 0.12, 1, 1, 1, trim, Object.assign({ emissive: em(0.5) }, gloss));
      part(sg.cap, vib, 0.62, 0.20, 1, 1, 1, skin.accent, { spec: 0.9, shininess: 70, rim: 0.5, emissive: em(0.4) });
      for (const dx of [-0.22, 0.22]) part(sg.dash, vib + dx, 0.50, -0.38, 1, 1, 1, pink, { spec: 0.6, emissive: em(0.8) });
      part(sg.dash, vib, 0.56, -0.20, 1, 1, 1, pink, { spec: 0.6, emissive: em(0.8) });

      // ---- skin-specific silhouette parts (ears, fins, horns, crown...)
      const gold = [1.0, 0.82, 0.18], bone = [0.96, 0.92, 0.8];
      // NOTE: standing on its blade, local +z is UP and +y faces the camera; in flight +y is up and +z is the rear.
      // Parts therefore grow along +z / +y / +-x so they read in both poses.
      const T = this.time, flap = Math.sin(T * 6) * 0.22;
      const mat = (c, k = 0.5) => ({ spec: k, shininess: 40, rim: 0.3 });
      const sty = skin.style;
      // face overlays on both sides (brows, shades, pupils, visor)
      for (const sd of [-1, 1]) {
        const fx = vib + sd * 0.66, ey = 0.15, ez = -0.27;
        if (sty === 'dragon' || sty === 'shark' || sty === 'demon' || sty === 'punk')
          part(g.box, fx, ey + 0.30 * eyeSize, ez, 0.05, 0.08, 0.56, trim, matte, 0, 0, 0, ), part(g.box, fx + sd * 0.005, ey + 0.34 * eyeSize, ez - sd * 0 + 0.0, 0.045, 0.07, 0.5, dark, matte, -0.38 * sd, 0, 0);
        if (sty === 'cat' && open > 0.3) part(g.box, fx + sd * 0.03, ey, ez - 0.03, 0.03, 0.34 * eyeSize * open, 0.07, dark, { spec: 0.1 });
        if (sty === 'cat') for (let k = -1; k <= 1; k++) part(g.box, vib + sd * 0.80, -0.30 + k * 0.07, ez - 0.30, 0.55, 0.012, 0.012, dark, { spec: 0 }, 0, 0, sd * k * 0.12), part(g.sphere, vib + sd * 0.62, 0.02, ez - 0.30, 0.05, 0.18, 0.22, [1.0, 0.55, 0.65], { spec: 0.1 });
        if (sty === 'punk' || sty === 'bot_shades') { part(g.box, fx + sd * 0.02, ey, ez, 0.06, 0.42, 0.66, [0.02, 0.02, 0.05], { spec: 1.0, shininess: 100 }); part(g.box, fx + sd * 0.06, ey + 0.1, ez - 0.14, 0.02, 0.07, 0.24, white, { unlit: true }, 0, 0, 0.5); }
        if (sty === 'robot') { part(g.box, fx + sd * 0.03, ey, ez, 0.05, 0.14, 0.70, [1.0, 0.15, 0.1], { unlit: true }); part(g.box, fx, ey, ez, 0.07, 0.30, 0.78, dark, { spec: 0.9 }); part(g.box, fx + sd * 0.04, ey, ez, 0.05, 0.12, 0.68, [1.0, 0.25 + 0.2 * Math.sin(T * 5), 0.1], { unlit: true }); }
        if (sty === 'halo' || sty === 'bear') part(g.sphere, vib + sd * 0.62, 0.02, ez - 0.30, 0.05, 0.18, 0.22, [1.0, 0.6, 0.65], { spec: 0.1 });
      }
      switch (sty) {
        case 'cat':
          for (const sd of [-1, 1]) {
            part(g.box, vib + sd * 0.36, 0.14, 0.86, 0.38, 0.16, 0.36, shell, gloss, 0, sd * 0.12, 0);
            part(g.box, vib + sd * 0.40, 0.14, 1.14, 0.26, 0.15, 0.30, shell, gloss, 0, sd * 0.28, 0);
            part(g.box, vib + sd * 0.45, 0.14, 1.36, 0.13, 0.13, 0.20, shell, gloss, 0, sd * 0.4, 0);
            part(g.box, vib + sd * 0.38, 0.24, 0.98, 0.20, 0.06, 0.52, [1.0, 0.78, 0.86], { spec: 0.2 }, 0, sd * 0.2, 0);
          }
          // swishing tail off the back
          for (let i = 0; i < 7; i++) part(g.sphere, vib + Math.sin(T * 4 + i * 0.7) * 0.10 * i * 0.35 + 0.0, -0.55 - i * 0.02, 0.35 + i * 0.16, 0.20 - i * 0.012, 0.20 - i * 0.012, 0.20 - i * 0.012, i > 4 ? white : shell, gloss);
          part(g.sphere, vib, 0.20, -0.58, 0.14, 0.12, 0.10, [1.0, 0.55, 0.65], { spec: 0.4 });  // nose
          break;
        case 'bear':
          for (const sd of [-1, 1]) {
            part(g.sphere, vib + sd * 0.44, 0.06, 0.88, 0.48, 0.34, 0.48, shell, gloss);
            part(g.sphere, vib + sd * 0.44, 0.22, 0.88, 0.28, 0.10, 0.28, trim, matte);
          }
          part(g.sphere, vib, 0.30, -0.60, 0.40, 0.26, 0.28, [1.0, 0.86, 0.62], gloss);          // snout
          part(g.sphere, vib, 0.40, -0.52, 0.14, 0.10, 0.10, dark, { spec: 0.8 });
          part(g.box, vib, 0.62, 0.40, 0.8, 0.08, 0.22, [0.85, 0.15, 0.2], gloss);               // scarf
          break;
        case 'shark':
          part(g.box, vib, 0.90, 0.22, 0.10, 0.95, 0.80, shell, gloss, 0.55);                    // big dorsal fin
          part(g.box, vib, 1.28, 0.58, 0.08, 0.40, 0.40, trim, gloss, 0.55);
          for (const sd of [-1, 1]) {
            part(g.box, vib + sd * 0.92, 0.0, 0.0, 0.80, 0.08, 0.50, trim, gloss, 0, 0, sd * -0.3);   // pectoral fins
            part(g.box, vib + sd * 0.40, 0.0, 1.05, 0.55, 0.08, 0.42, trim, gloss, 0, sd * 0.7, 0);   // tail flukes
          }
          for (let i = 0; i < 7; i++) for (const sd of [-1, 1]) part(g.box, vib + sd * 0.19, -0.14, -0.80 - i * 0.2, 0.08, 0.08, 0.14, white, { spec: 0.6 });
          break;
        case 'dragon': case 'demon': {
          const wc = sty === 'demon' ? [0.22, 0.04, 0.04] : pink;
          for (const sd of [-1, 1]) {
            // horns: 3 curving segments
            part(g.box, vib + sd * 0.32, 0.15, 0.95, 0.15, 0.15, 0.55, bone, { spec: 0.5, shininess: 40, rim: 0.3 }, 0, sd * 0.25, 0);
            part(g.box, vib + sd * 0.52, 0.15, 1.30, 0.12, 0.12, 0.50, bone, { spec: 0.5 }, 0, sd * 0.6, 0);
            part(g.box, vib + sd * 0.80, 0.15, 1.58, 0.09, 0.09, 0.38, bone, { spec: 0.5 }, 0, sd * 1.0, 0);
            // wings (flapping)
            part(g.box, vib + sd * 1.05, 0.30, 0.30, 1.1, 0.04, 0.95, wc, { spec: 0.3, emissive: em(0.8) }, 0, 0, sd * (-0.25 + flap));
            part(g.box, vib + sd * 0.78, 0.32, 0.30, 0.70, 0.07, 0.09, bone, { spec: 0.4 }, 0, 0, sd * (-0.25 + flap));
            part(g.box, vib + sd * 1.28, 0.32, 0.65, 0.12, 0.07, 0.42, bone, { spec: 0.4 }, 0, 0, sd * (-0.25 + flap));
          }
          for (let i = 0; i < 6; i++) part(g.box, vib, 0.66, -0.55 + i * 0.26, 0.15, 0.20, 0.26 - i * 0.02, sty === 'demon' ? [1.0, 0.55, 0.1] : pink, { spec: 0.5, emissive: em(1.4) }, 0.75);
          if (sty === 'demon') for (let i = 0; i < 4; i++) part(g.sphere, vib + Math.sin(T * 5 + i * 2) * 0.12, 0.2 + Math.cos(T * 4 + i) * 0.08, 1.1 + i * 0.2 + Math.abs(Math.sin(T * 7 + i)) * 0.12, 0.28 - i * 0.04, 0.28 - i * 0.04, 0.36 - i * 0.04, i < 2 ? [1.0, 0.55, 0.05] : [1.0, 0.85, 0.2], { unlit: true });
          break;
        }
        case 'robot': {
          part(g.cylFull, vib + 0.36, 0.14, 1.05, 0.06, 0.70, 0.06, steel, chrome, HP);
          part(g.sphere, vib + 0.36, 0.14, 1.46, 0.20, 0.20, 0.20, [1.0, 0.2, 0.15], { spec: 0.9, emissive: [0.6 + 0.4 * Math.sin(T * 6), 0.1, 0.04] });
          // spinning gear on the cover
          part(g.cylFull, vib, 0.72, 0.55, 0.62, 0.10, 0.62, steel, chrome, 0, T * 1.4, 0);
          for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + T * 1.4; part(g.box, vib + Math.cos(a) * 0.36, 0.72, 0.55 + Math.sin(a) * 0.36, 0.14, 0.11, 0.14, steel, chrome, 0, -a, 0); }
          part(g.cylFull, vib, 0.80, 0.55, 0.22, 0.12, 0.22, [1.0, 0.5, 0.1], { spec: 0.8, emissive: em(1.0) });
          for (const sd of [-1, 1]) {
            part(g.cylFull, vib + sd * 0.66, 0.05, 0.40, 0.34, 0.24, 0.34, steel, chrome, 0, 0, HP);
            part(g.cylFull, vib + sd * 0.80, 0.05, 0.40, 0.18, 0.12, 0.18, [1.0, 0.5, 0.1], { spec: 0.8, emissive: em(1.0) }, 0, 0, HP);
            part(g.box, vib + sd * 0.60, -0.28, 0.85, 0.12, 0.12, 0.42, steel, chrome);          // shoulder pistons
          }
          break;
        }
        case 'crown':
          part(g.cylFull, vib, 0.10, 0.80, 0.82, 0.20, 0.82, gold, { spec: 1.0, shininess: 90, rim: 0.5, emissive: [0.35, 0.25, 0.02] }, HP);
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * Math.PI * 2, cx = Math.cos(a) * 0.34, cy = Math.sin(a) * 0.34;
            part(g.box, vib + cx, 0.10 + cy, 1.08, 0.13, 0.13, 0.42, gold, { spec: 1.0, shininess: 90, emissive: [0.35, 0.25, 0.02] });
            part(g.sphere, vib + cx, 0.10 + cy, 1.34, 0.16, 0.16, 0.16, i % 2 ? [1.0, 0.3, 0.5] : [0.3, 0.8, 1.0], { spec: 1.0, emissive: [0.5, 0.3, 0.4] });
          }
          for (const sd of [-1, 1]) {   // royal cape flaps with ermine trim
            part(g.box, vib + sd * 0.86, 0.05, 0.25, 0.06, 0.70, 0.85, [0.78, 0.08, 0.16], { spec: 0.2 }, 0, 0, sd * (0.15 + flap * 0.3));
            part(g.box, vib + sd * 0.88, 0.05, -0.12, 0.08, 0.74, 0.14, white, { spec: 0.1 }, 0, 0, sd * (0.15 + flap * 0.3));
          }
          break;
        case 'punk':
          for (let i = 0; i < 9; i++) {
            const h = 0.55 - Math.abs(i - 4) * 0.055;
            part(g.box, vib, 0.64 + h * 0.4, -0.55 + i * 0.26, 0.16, h, 0.20, [[1.0, 0.1, 0.6], [0.2, 1.0, 0.5], [0.3, 0.9, 1.0]][i % 3], { spec: 0.6, emissive: em(2.0) }, 0, 0, 0);
          }
          for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) part(g.box, vib + sd * 0.6, 0.45, -0.1 + i * 0.3, 0.12, 0.12, 0.12, steel, chrome, 0.7, 0.7, 0);
          break;
        case 'ufo':
          part(g.cylFull, vib, 0.0, 0.15, 2.2, 0.07, 2.2, [0.55, 0.9, 1.0], { spec: 0.9, shininess: 80, emissive: em(2.5) }, HP);
          part(g.cylFull, vib, 0.0, 0.15, 1.7, 0.12, 1.7, trim, gloss, HP);
          for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + T * 1.5; part(g.sphere, vib + Math.cos(a) * 0.98, Math.sin(a) * 0.98, 0.15, 0.13, 0.13, 0.13, i % 2 ? [0.4, 1.0, 1.0] : [1.0, 0.3, 0.8], { unlit: true }); }
          for (const sd of [-1, 1]) {
            part(g.cylFull, vib + sd * 0.32, 0.1, 1.02, 0.05, 0.60, 0.05, steel, chrome, HP);
            part(g.sphere, vib + sd * 0.32, 0.1, 1.38, 0.22, 0.22, 0.22, [0.4, 1.0, 0.6], { unlit: true });
          }
          part(g.sphere, vib, 0.30, 0.55, 0.85, 0.40, 0.60, [0.5, 0.9, 1.0], { spec: 1.0, shininess: 100, alpha: 0.5 });
          break;
        case 'halo':
          part(g.cylFull, vib, 0.15, 1.85, 1.10, 0.07, 1.10, gold, { unlit: true }, HP);
          part(g.cylFull, vib, 0.15, 1.85, 0.86, 0.09, 0.86, [1.0, 0.98, 0.7], { unlit: true }, HP);
          for (const sd of [-1, 1]) for (let k = 0; k < 4; k++)
            part(g.box, vib + sd * (0.75 + k * 0.28), 0.25, 0.55 - k * 0.14 + flap * 0.1 * k, 0.55, 0.05, 0.62 - k * 0.1, white, { spec: 0.4, emissive: em(1.5) }, 0, 0, sd * (-0.28 + flap * 0.5));
          break;
        case 'rocket':
          for (const sd of [-1, 1]) {
            part(g.cylFull, vib + sd * 0.28, 0.1, 0.80, 0.32, 0.38, 0.32, dark, chrome, HP);
            const fl = 0.7 + 0.3 * Math.sin(T * 30 + sd);
            part(g.sphere, vib + sd * 0.28, 0.1, 1.00 + fl * 0.1, 0.24, 0.24, 0.30 * fl + 0.1, [1.0, 0.65, 0.1], { unlit: true });
            part(g.sphere, vib + sd * 0.28, 0.1, 1.08 + fl * 0.14, 0.14, 0.14, 0.40 * fl + 0.1, [1.0, 0.95, 0.5], { unlit: true });
            part(g.box, vib + sd * 0.72, -0.14, -0.95, 0.70, 0.07, 0.75, pink, { spec: 0.6, emissive: em(0.8) }, 0, 0, sd * -0.15);
            part(g.box, vib + sd * 0.70, 0.05, 0.55, 0.60, 0.07, 0.70, pink, { spec: 0.6, emissive: em(0.8) }, 0, 0, sd * -0.1);
          }
          part(g.box, vib, 0.68, 0.30, 0.08, 0.60, 0.90, pink, { spec: 0.6, emissive: em(0.8) }, 0.3);
          part(g.sphere, vib + 0.0, 0.64, -0.10, 0.38, 0.26, 0.38, [0.7, 0.95, 1.0], { spec: 1.0, shininess: 100 });    // porthole
          break;
        default: break;
      }

      // ---- handles
      part(sg.arch, vib, 0, 0, 1, 1, 1, pink, { spec: 0.7, shininess: 45, rim: 0.45, emissive: em(0.5) });
      part(sg.grip1, vib, 0, 0, 1, 1, 1, gripC, { spec: 0.6, shininess: 40, rim: 0.4 });
      part(sg.grip2, vib, 0, 0, 1, 1, 1, trim, { spec: 0.5, shininess: 30, rim: 0.35 });
      part(g.sphere, vib, 0.36, 1.38, 0.21, 0.21, 0.21, gripC, { spec: 0.6, shininess: 40 });

      // ---- faces + side panels (both sides)
      for (const sd of [-1, 1]) {
        const fz = -0.27;
        part(sg.plate, vib + sd * 0.52, 0.0, fz, 1, 1, 1, trim, gloss);
        part(sg.panel, vib + sd * 0.52, 0.0, 0.27, 1, 1, 1, shell, Object.assign({}, gloss));
        for (const vy of [0.20, 0.03, -0.14]) part(sg.slot, vib + sd * 0.57, vy, 0.27, 1, 1, 1, trim, { spec: 0.3 });
        for (const rz2 of [0.04, 0.50]) for (const ry2 of [0.31, -0.31]) {
          part(g.sphere, vib + sd * 0.595, ry2, rz2, 0.07, 0.07, 0.07, steel, chrome);
        }
        // eye
        const ey = 0.15, ez = fz;
        const ew = 0.46 * eyeSize;
        part(g.sphere, vib + sd * 0.575, ey, ez, 0.10, ew * open, ew, white, { spec: 0.9, shininess: 80, rim: 0.2 });
        if (open > 0.3) {
          const iw = 0.31 * eyeSize;
          part(g.sphere, vib + sd * 0.618, ey - 0.005, ez - 0.03, 0.06, iw * open, iw, skin.eye, { spec: 0.7, shininess: 60, emissive: em(0.8) });
          part(g.sphere, vib + sd * 0.645, ey - 0.005, ez - 0.035, 0.04, iw * 0.55 * open, iw * 0.55, dark, { spec: 0.5 });
          part(g.sphere, vib + sd * 0.668, ey + 0.055 * eyeSize, ez - 0.075, 0.035, 0.065 * open, 0.065, white, { unlit: true });
        } else {
          part(g.sphere, vib + sd * 0.628, ey, ez, 0.05, 0.035, ew * 0.95, dark, { spec: 0.2 });
        }
        // mouth
        const my = -0.255;
        if (mouthOpen < 0.25) {
          part(g.sphere, vib + sd * 0.585, my, ez, 0.07, 0.17, 0.40, pink, { spec: 0.6, shininess: 40, emissive: em(0.6) });
          part(g.sphere, vib + sd * 0.595, my + 0.082, ez, 0.075, 0.17, 0.42, trim, { spec: 0.4 });
        } else {
          const mh = 0.10 + 0.15 * mouthOpen;
          part(g.sphere, vib + sd * 0.590, my - 0.01, ez, 0.07, mh, 0.30, [0.16, 0.02, 0.10], { spec: 0.3 });
          part(g.sphere, vib + sd * 0.605, my - 0.02 - mh * 0.22, ez, 0.06, mh * 0.5, 0.17, pink, { spec: 0.5, emissive: em(0.6) });
        }
      }

      // ---- guide bar (big chunky, rounded nose) with inset outline + rivet
      const by = -0.14, nz = -2.14;
      part(sg.bar, 0, by, -1.36, 1, 1, 1, shell, gloss);
      part(g.cylFull, 0, by, nz, 0.62, 0.20, 0.62, shell, gloss, 0, 0, HP);
      part(sg.inset, 0, by, -1.30, 1, 1, 1, blade, { spec: 0.7, shininess: 50, rim: 0.4, emissive: em(1.6) });
      part(g.cylFull, 0, by, nz, 0.34, 0.215, 0.34, blade, { spec: 0.7, shininess: 50, emissive: em(1.6) }, 0, 0, HP);
      for (const sd of [-1, 1]) {
        part(g.sphere, sd * 0.105, by, nz + 0.02, 0.10, 0.10, 0.10, steel, chrome);
        part(g.sphere, sd * 0.105, by, -0.86, 0.09, 0.09, 0.09, steel, chrome);
      }

      // ---- chain: chunky teeth that circle the whole bar
      const R = 0.36, zRear = -0.60, topLen = zRear - nz;      // top/bottom straight run
      const arcLen = Math.PI * R, hidden = 0.62;
      const total = topLen * 2 + arcLen + hidden;
      const N = 24;
      const ph = this.saw.chainPhase * 0.05;
      for (let i = 0; i < N; i++) {
        let d = (((i / N) + ph) % 1) * total;
        let ty, tz, th;
        if (d < topLen) { ty = by + R; tz = zRear - d; th = 0; }
        else if (d < topLen + arcLen) {
          const a = Math.PI / 2 - ((d - topLen) / arcLen) * Math.PI;
          ty = by + R * Math.sin(a); tz = nz - R * Math.cos(a); th = a - HP;
        } else if (d < topLen * 2 + arcLen) { ty = by - R; tz = nz + (d - topLen - arcLen); th = -Math.PI; }
        else continue;                                          // tucked inside the body
        part(sg.tooth, 0, ty, tz, 1, 1, 1, toothC, { spec: 0.9, shininess: 70, rim: 0.4, emissive: em(0.8) }, th);
      }
    }

    _drawLog(x, y, z, len, radius, golden = false, highlight = 0, rx = 0, ry = 0, rz = Math.PI / 2, iron = false, warn = 0, barrel = false) {
      const eng = this.engine;
      const g = eng.geo;
      const m = this._mA;

      if (barrel) {
        // Explosive barrel: upright red drum with hazard bands, throbs when you are locked on
        const pu = 0.12 + 0.1 * Math.sin(this.time * 6) + (highlight > 0.5 ? 0.25 : 0);
        Mat4.identity(m);
        Mat4.translate(m, m, x, y, z);
        Mat4.scale(m, m, radius * 2, 1.25, radius * 2);
        eng.draw(g.cylSide, { matrix: m, color: [0.86, 0.18, 0.14], emissive: [pu, 0.02, 0], spec: 0.5, shininess: 30, rim: 0.4, rimColor: [1.0, 0.6, 0.4] });
        eng.draw(g.cylCaps, { matrix: m, color: [0.6, 0.12, 0.1], emissive: [pu, 0, 0], spec: 0.3 });
        const mb = this._mB;
        for (const off of [-0.28, 0.28]) {
          Mat4.translate(mb, m, 0, off, 0);
          Mat4.scale(mb, mb, 1.06, 0.12, 1.06);
          eng.draw(g.cylSide, { matrix: mb, color: [0.98, 0.8, 0.15], spec: 0.3 });
        }
        return;
      }
      Mat4.identity(m);
      Mat4.translate(m, m, x, y, z);
      if (ry) Mat4.rotateY(m, m, ry);
      if (rx) Mat4.rotateX(m, m, rx);   // rolls the log about its own axis
      if (rz) Mat4.rotateZ(m, m, rz);
      Mat4.scale(m, m, radius * 2, len, radius * 2);

      if (iron) {
        // Unsliceable iron beam: grey steel, hazard bands, pulses red when in your flight path
        const pu = warn ? 0.35 + 0.22 * Math.sin(this.time * 14) : 0;
        const em = [pu, pu * 0.12, 0];
        eng.draw(g.cylSide, { matrix: m, color: [0.52, 0.56, 0.64], emissive: em, spec: 0.9, shininess: 64, rim: 0.5, rimColor: [0.8, 0.9, 1.0] });
        eng.draw(g.cylCaps, { matrix: m, color: [0.34, 0.36, 0.42], emissive: em, spec: 0.8, shininess: 50 });
        const mb = this._mB;
        for (const off of [-0.3, 0.3]) {
          Mat4.translate(mb, m, 0, off, 0);
          Mat4.scale(mb, mb, 1.12, 0.14, 1.12);
          eng.draw(g.cylSide, { matrix: mb, color: [0.98, 0.76, 0.12], emissive: [pu * 0.5, pu * 0.2, 0], spec: 0.3 });
        }
        return;
      }

      const barkTex = golden ? this.tex.barkGold : this.tex.bark;
      const capTex = golden ? this.tex.ringGold : this.tex.ring;
      const em = golden
        ? [0.26 + Math.sin(this.time * 6) * 0.08, 0.18, 0.02]
        : highlight > 0.5 ? [0.34, 0.22, 0.04] : [0, 0, 0];

      eng.draw(g.cylSide, {
        matrix: m,
        tex: barkTex,
        color: golden ? [1.0, 0.90, 0.52] : [1.0, 0.93, 0.86],
        emissive: em,
        spec: golden ? 0.48 : 0.10,
        shininess: golden ? 38 : 16,
        rim: golden ? 0.45 : 0.22,
        rimColor: golden ? [1.0, 0.88, 0.35] : [1.0, 0.86, 0.68],
      });
      eng.draw(g.cylCaps, { matrix: m, tex: capTex, color: [1, 1, 1], emissive: em, spec: 0.14 });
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

      // Rolling sunlit hills
      const hillPosZ = this.level.finishZ * 0.45 + 55;
      eng.draw(g.hillR, { pos: [0, 0, hillPosZ], color: b.hillColor, spec: 0.04, rim: 0.22, rimColor: b.skyHorizon });
      eng.draw(g.hillL, { pos: [0, 0, hillPosZ], color: b.hillColor, spec: 0.04, rim: 0.22, rimColor: b.skyHorizon });

      // Distant misty layered mountain ridge silhouettes framing the glowing sun!
      eng.draw(g.mountains, {
        pos: [0, 0, this.level.finishZ - 58],
        color: b.hillColorFar,
        spec: 0,
        rim: 0.1,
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

      // Narrow bridges: dark water on both sides, timber edge beams + posts
      for (const br of this.level.bridges) {
        const len = br.z0 - br.z1;
        const cz = (br.z0 + br.z1) * 0.5;
        const w = 4.15 - br.half;
        for (const side of [-1, 1]) {
          eng.draw(g.plane, {
            pos: [side * (br.half + w * 0.5), 0.045, cz],
            scale: [w, 1, len],
            color: [0.10, 0.24, 0.38], emissive: [0.02, 0.06, 0.11], spec: 0.8, shininess: 30, rim: 0.25,
          });
          eng.draw(g.box, { pos: [side * br.half, 0.17, cz], scale: [0.26, 0.26, len], color: b.fenceColor, spec: 0.12 });
          for (let zz = br.z0 - 1; zz > br.z1; zz -= 3.2) {
            eng.draw(g.box, { pos: [side * br.half, 0.55, zz], scale: [0.2, 0.9, 0.2], color: b.fenceColor, spec: 0.08 });
          }
        }
      }

      // Boost strips (chevrons scroll forward)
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
        this._drawLog(l.x, l.y + bob, l.z, l.len, l.radius, l.golden, l.highlight, l.roll || 0, 0, Math.PI / 2, l.iron, l.warn, l.barrel);
      }

      // Draw stump hazards
      for (const st of this.level.stumps) this._drawStump(st);

      // Sliced flying log halves
      for (const d of this.debris) {
        this._drawLog(d.x, d.y, d.z, d.len, d.radius, d.golden, 0, d.rx, d.ry, d.rz);
      }

      // EXACT physics-integrated trajectory aiming arc preview + ground trace + landing zone
      if (this.state === 'aiming' && this.aim.ball) {
        const dotCount = 18;
        const b = this.aim.ball;
        const danger = this.aim.danger;
        const TONES = { red: [[1.0, 0.22, 0.2], [0.7, 0.06, 0.06]], green: [[0.3, 1.0, 0.5], [0.08, 0.5, 0.2]], gold: [[1.0, 0.84, 0.2], [0.7, 0.5, 0.05]] };
        const [arcColor, emColor] = TONES[this.aim.tone || 'green'];
        for (let i = 1; i <= dotCount; i++) {
          const t = (i / (dotCount + 0.5)) * b.totalT;
          const px = this.saw.x + b.vx * t;
          const pz = this.saw.z + b.vz * t;
          const py = Math.max(0.25, this.saw.y + b.vy * t - 0.5 * this.GRAV * t * t);
          const sz = (0.18 + Math.sin((i / dotCount) * Math.PI) * 0.09) * (1 + Math.sin(this.time * 12 - i * 0.5) * 0.12);
          eng.draw(g.sphere, { pos: [px, py, pz], scale: [sz, sz, sz], color: arcColor, emissive: emColor, unlit: true });
        }
        eng.setBlend('alpha');
        // Ground shadow of the arc: shows exactly where on the road you are travelling
        for (let i = 1; i <= dotCount; i++) {
          const t = (i / (dotCount + 0.5)) * b.totalT;
          eng.draw(g.plane, {
            pos: [this.saw.x + b.vx * t, 0.05, this.saw.z + b.vz * t],
            scale: [0.8, 1, 0.8], tex: this.tex.shadow, unlit: true, alpha: 0.5,
          });
        }
        // Landing zone: big soft shadow + pulsing ring (red over water / hazards)
        eng.draw(g.plane, { pos: [this.aim.targetX, 0.047, this.aim.targetZ], scale: [3.3, 1, 3.3], tex: this.tex.shadow, unlit: true, alpha: 0.9 });
        const rp = 1 + Math.sin(this.time * 9) * 0.1;
        eng.draw(g.plane, {
          pos: [this.aim.targetX, 0.055, this.aim.targetZ],
          scale: [1.85 * rp, 1, 1.85 * rp],
          tex: danger ? this.tex.hazardRing : this.tex.ringWhite,
          color: danger ? [1, 1, 1] : arcColor,
          unlit: true, alpha: 0.96,
        });
        eng.setBlend('opaque');
      }

      // Hero chainsaw — planted straight blade-down matching reference photo (rear handle UP, wrap handle facing camera)
      if (this.rambo && window.RamboMode) {
        window.RamboMode.drawHero(this);
        window.RamboMode.drawEntities(this);
        window.RamboMode.drawDrones(this);
      } else {
        const skin = this.getActiveSkin();
        const STAND_S = 0.74;
        if (this.state === 'title') {
          const ts = 0.76;
          const bob = Math.sin(this.time * 2.1) * 0.025;
          this._drawChainsaw(0, 0.04 + 2.45 * ts + bob, -3.2, -Math.PI / 2, Math.PI - 0.26, 0, ts, skin);
        } else if (!this.sawHidden) {
          const stt = this.state;
          const u = this.standU;
          const flatS = (stt === 'bonus' || stt === 'complete') ? 0.92 : 0.82;
          const sc = lerp(flatS, STAND_S, u);
          let hx = this.saw.x;
          let heroYaw = this.saw.ry;
          if (stt === 'bonus' || stt === 'complete') {
            heroYaw = -0.22;
            hx += 2.1 * Math.sin(heroYaw);
          }
          const standY = this.saw.y - this.saw.groundY + 0.04 + 2.45 * STAND_S;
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
      for (const r of this.rings) {
        eng.drawBillboard(r.x, r.y, r.z, r.size, r.size, { tex: r.golden ? this.tex.ringFxGold : this.tex.ringFx, alpha: clamp(r.life / r.maxLife, 0, 1) });
      }
      // Target-lock rings on logs the current aim will cut (gold) and iron beams in the way (red)
      if (this.state === 'aiming') {
        const lp = 1 + Math.sin(this.time * 10) * 0.08;
        for (const l of this.level.logs) {
          if (l.sliced) continue;
          if (l.highlight > 0) eng.drawBillboard(l.x, l.y, l.z, 2.5 * lp, 2.5 * lp, { tex: this.tex.ringFxGold, alpha: 0.95 });
          else if (l.warn > 0) eng.drawBillboard(l.x, l.y, l.z, 2.7 * lp, 2.7 * lp, { tex: this.tex.ringFx, color: [1.0, 0.25, 0.2], alpha: 0.95 });
        }
      }
      for (const p of this.particles) {
        if (p.kind !== 'spark') continue;
        eng.drawBillboard(p.x, p.y, p.z, p.size * 2.1, p.size * 2.1, { tex: this.tex.glow, color: p.color, alpha: clamp(p.life / p.maxLife, 0, 1) });
      }      for (const st of this.streaks) {
        const a = clamp(st.life / st.maxLife, 0, 1) * 0.7;
        eng.draw(g.box, { pos: [st.x, st.y, st.z], scale: [0.045, 0.045, st.len], color: st.tint, unlit: true, alpha: a });
      }
      // Ambient drifting sunlit pollen motes
      for (const m of this.motes) {
        eng.drawBillboard(m.x, m.y, m.z, m.size * 2.2, m.size * 2.2, { tex: this.tex.glow, color: [1.0, 0.94, 0.72], alpha: 0.42 });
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
      document.body.classList.toggle('in-rambo', this.state === 'rambo' || this.state === 'rambo_cutscene');
      if (!this.paused && !this.contextLost) {
        // Fixed-timestep physics: same trajectory on 30/60/144 Hz screens
        this.acc += frame;
        let n = 0;
        if (this.tutFreeze === 'hard') this.acc = 0;
        while (this.acc >= STEP && n < 14) {
          if (this.tutFreeze === 'soft') { const t0 = this.time, c0 = this.chainTimer; this._update(STEP); this.time = t0; this.chainTimer = c0; } else this._update(STEP);
          this.acc -= STEP; n++;
        }
        { const cap = [420, 260, 140][this.qTier || 0]; if (this.particles.length > cap) this.particles.splice(0, this.particles.length - cap); }
        if (n >= 14) this.acc = 0;
        if (this.state === 'aiming') this._updateAimTarget();  // logs move: keep the preview/lock rings live
        this._refreshDynamicHUD();
        if (window.Tutorial) window.Tutorial.update(this);
      }
      if (!this.contextLost) {
        const pn = this.punch;
        this.engine.setCamera(
          this.cam.x + this.shakeX + pn.x,
          this.cam.y + this.shakeY + pn.y,
          this.cam.z + pn.z,
          this.cam.tx,
          this.cam.ty,
          this.cam.tz,
          this.cam.fov + pn.fov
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
