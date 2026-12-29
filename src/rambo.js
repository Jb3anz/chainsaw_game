// RAMBO MODE — Secret unlockable side quest!
// Your sentient chainsaw sprouts buff arms, legs, a red headband, an ammo belt,
// and a rotary minigun blasting spinning mini-chainsaws (or rapid bullets!) at
// panicked, crying sentient logs — culminating in a 4-act GOTY cartoon rip cutscene.

(function () {
  const { Mat4 } = window;
  const sound = window.soundEngine;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInOut = (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

  const DURATION = 32.0;
  const CUTSCENE_DUR = 5.4;
  const PANIC_WORDS = ['TIMBER!', 'OH NO!', 'SHRED!', 'RUN!', 'BONK!', 'CHOP!'];
  const PLEA_LINES = ['WAIT!', 'MY BARK!', 'MOMMY!', 'NOOO!', 'SPLINTERS!', 'MERCY!'];

  // Rambo arsenal: new weapons unlock as you progress through the worlds
  const WEAPONS = [
    { id: 'saws',    label: '🪚 SAW LAUNCHER',    lvl: 1 },
    { id: 'bullets', label: '🔫 MINIGUN',         lvl: 10 },
    { id: 'dual',    label: '💥 DUAL MINIGUNS',   lvl: 22 },
    { id: 'flame',   label: '🔥 FLAMETHROWER',    lvl: 35 },
    { id: 'drone',   label: '🛸 BUZZSAW DRONES',  lvl: 50 },
  ];
  const ZOMBIE_LINES = ['GRRR!', 'BRAAINS...', 'WOOOD!', 'RAAWR!', 'SPLINTERRR', 'CHEW!'];
  function weaponUnlocked(game, id) {
    const w = WEAPONS.find((x) => x.id === id);
    return !!w && (game.save.maxLevel || 1) >= w.lvl;
  }
  function nextUnlock(game) {
    return WEAPONS.find((w) => (game.save.maxLevel || 1) < w.lvl) || null;
  }

  function makeState() {
    return {
      timeLeft: DURATION,
      weapon: 'saws',
      hp: 5, maxHp: 5, hurtT: 0, invuln: 0, slashCd: 0, slashT: 0, defeated: false, droneA: 0, flameN: 0,
      firing: false,
      pointerId: null,
      targetX: 0,
      gunAngle: 0,
      gunRecoil: 0,
      muzzleT: 0,
      fireCd: 0,
      spawnCd: 0.4,
      waveCount: 0,
      bossSpawned: false,
      bossDefeated: false,
      kills: 0,
      escaped: 0,
      score: 0,
      combo: 0,
      comboT: 0,
      fury: 0,          // 0..100 Overdrive charge
      overdriveT: 0,    // seconds remaining of Triple-Spread Golden Saws
      runPhase: 0,
      projectiles: [],
      enemies: [],
      tears: [],
      cutscene: null,
      earned: 0,
      prevBest: 0,
      bubbleCd: 1.6,
    };
  }

  function start(game) {
    game.rambo = makeState();
    if (window.Meta) window.Meta.event(game, 'rambo', 1);
    { const pw = game.save.ramboWeapon; game.rambo.weapon = (pw && weaponUnlocked(game, pw)) ? pw : 'saws'; }
    game.state = 'rambo';
    game.paused = false;
    game.saw.x = 0;
    game.saw.y = 0.72;
    game.saw.z = -1.5;
    game.saw.rx = 0;
    game.saw.ry = 0;
    game.saw.rz = 0;
    game.saw.vx = 0;
    game.saw.vy = 0;
    game.saw.vz = 0;
    game.sawHidden = true;
    game.debris = [];
    game.particles = [];
    game.rings = [];
    game.streaks = [];
    game.boost = 0;
    game._updateWarp(0);
    game.popupLayer.innerHTML = '';

    // Save & clear normal course hazards so the road becomes a pure shooting gallery
    game._ramboSavedLogs = game.level.logs;
    game._ramboSavedStumps = game.level.stumps;
    game._ramboSavedBridges = game.level.bridges;
    game._ramboSavedPads = game.level.pads;
    game.level.logs = [];
    game.level.stumps = [];
    game.level.bridges = [];
    game.level.pads = [];

    game.ui.titleScreen.classList.add('hidden');
    game.ui.hud.classList.add('hidden');
    game.ui.failModal.classList.add('hidden');
    game.ui.winModal.classList.add('hidden');
    game.ui.skinsModal.classList.add('hidden');
    game.ui.upgradesModal.classList.add('hidden');
    game.ui.menuBtn.classList.remove('hidden');
    if (game.ui.ramboModal) game.ui.ramboModal.classList.add('hidden');
    if (game.ui.ramboHud) game.ui.ramboHud.classList.remove('hidden');
    _hideCutsceneUI(game);
    _syncWeaponUI(game);
    _updateHUD(game);

    sound.startMusic();
    sound.setEngineIntensity(0.88);
    game._showComboBanner('RAMBO TIME!', true);
    _spawnWave(game);
  }

  function stop(game) {
    if (game._ramboSavedLogs) {
      game.level.logs = game._ramboSavedLogs;
      game.level.stumps = game._ramboSavedStumps;
      game.level.bridges = game._ramboSavedBridges;
      game.level.pads = game._ramboSavedPads;
      game._ramboSavedLogs = null;
    }
    game.sawHidden = false;
    game.rambo = null;
    game.boost = 0;
    game._updateWarp(0);
    if (game.ui.ramboHud) game.ui.ramboHud.classList.add('hidden');
    if (game.ui.ramboModal) game.ui.ramboModal.classList.add('hidden');
    _hideCutsceneUI(game);
  }

  function _hideCutsceneUI(game) {
    if (game.ui.cineBars) game.ui.cineBars.classList.add('hidden');
    if (game.ui.cineCaption) {
      game.ui.cineCaption.classList.add('hidden');
      game.ui.cineCaption.textContent = '';
    }
    if (game.ui.cineSkipBtn) game.ui.cineSkipBtn.classList.add('hidden');
    if (game.ui.cineFlash) game.ui.cineFlash.classList.remove('go');
  }

  function setWeapon(game, w) {
    if (!game.rambo) return;
    const avail = WEAPONS.filter((x) => weaponUnlocked(game, x.id));
    let pick = w && avail.find((x) => x.id === w);
    if (!pick) {
      const i = avail.findIndex((x) => x.id === game.rambo.weapon);
      pick = avail[(i + 1) % avail.length];
    }
    game.rambo.weapon = pick.id;
    game.save.ramboWeapon = pick.id;
    game._persist();
    sound.playClick();
    _syncWeaponUI(game);
  }

  function _syncWeaponUI(game) {
    if (!game.rambo) return;
    const w = WEAPONS.find((x) => x.id === game.rambo.weapon) || WEAPONS[0];
    if (game.ui.ramboWeaponBtn) {
      game.ui.ramboWeaponBtn.textContent = w.label;
      game.ui.ramboWeaponBtn.classList.toggle('is-bullets', w.id !== 'saws');
    }
  }

  function _updateHUD(game) {
    const r = game.rambo;
    if (!r) return;
    if (game.ui.ramboTimer) game.ui.ramboTimer.textContent = r.timeLeft.toFixed(1) + 's';
    if (game.ui.ramboKills) game.ui.ramboKills.textContent = r.kills;
    if (game.ui.ramboScore) game.ui.ramboScore.textContent = r.score;
    const hearts = document.getElementById('rambo-hearts');
    if (hearts) hearts.textContent = '❤️'.repeat(Math.max(0, r.hp)) + '🖤'.repeat(Math.max(0, r.maxHp - r.hp));
    if (game.ui.ramboCombo) {
      const mult = Math.min(4, 1 + Math.floor(r.combo / 5));
      game.ui.ramboCombo.textContent = r.combo >= 3 ? `x${mult}` : '';
    }
    if (game.ui.ramboFuryFill) {
      const pct = r.overdriveT > 0 ? (r.overdriveT / 5.0) * 100 : r.fury;
      game.ui.ramboFuryFill.style.width = `${clamp(pct, 0, 100).toFixed(1)}%`;
    }
    if (game.ui.ramboFuryWrap) {
      game.ui.ramboFuryWrap.classList.toggle('active', r.overdriveT > 0);
    }
    // Boss HP bar
    const boss = r.enemies.find((e) => e.boss && !e.dead);
    if (game.ui.ramboBossWrap) {
      game.ui.ramboBossWrap.classList.toggle('hidden', !boss);
      if (boss && game.ui.ramboBossFill) {
        game.ui.ramboBossFill.style.width = `${clamp((boss.hp / boss.maxHp) * 100, 0, 100).toFixed(1)}%`;
      }
    }
  }

  function _spawnEnemy(game, x, z, kind = 'log') {
    const r = game.rambo;
    const golden = kind === 'gold';
    const barrel = kind === 'barrel';
    const boss = kind === 'boss';
    r.enemies.push({
      x,
      z,
      y: boss ? 1.55 : barrel ? 1.05 : 1.0,
      kind,
      golden,
      barrel,
      boss,
      hp: boss ? 20 : golden ? 3 : 1,
      maxHp: boss ? 20 : golden ? 3 : 1,
      speed: boss ? 2.7 : barrel ? 3.4 : golden ? 4.6 : (3.5 + Math.random() * 1.7),
      burn: 0, droneCd: 0,
      weaveAmp: boss ? 1.2 : barrel ? 0.25 : 0.35 + Math.random() * 0.6,
      weaveSpd: boss ? 1.2 : 2.1 + Math.random() * 1.9,
      phase: Math.random() * Math.PI * 2,
      baseX: x,
      flash: 0,
      dead: false,
      radius: boss ? 1.55 : golden ? 1.02 : 0.80,
      cryTimer: Math.random() * 0.3,
    });
  }

  function _spawnWave(game) {
    const r = game.rambo;
    r.waveCount += 1;
    const z0 = -33 - Math.random() * 4.0;
    const mode = r.waveCount % 4;
    if (mode === 1) {
      for (let i = -2; i <= 2; i++) {
        _spawnEnemy(game, clamp(i * 1.45, -3.2, 3.2), z0 - Math.abs(i) * 1.5, i === 0 && r.waveCount > 1 ? 'gold' : 'log');
      }
    } else if (mode === 2) {
      _spawnEnemy(game, 0, z0 - 2.2, 'barrel');
      _spawnEnemy(game, -1.7, z0 - 1.2, 'log');
      _spawnEnemy(game, 1.7, z0 - 1.2, 'log');
      _spawnEnemy(game, -2.5, z0 - 3.6, 'log');
      _spawnEnemy(game, 2.5, z0 - 3.6, 'log');
    } else if (mode === 3) {
      for (let i = 0; i < 5; i++) {
        _spawnEnemy(game, (i % 2 === 0 ? -1 : 1) * (1.1 + Math.random() * 1.5), z0 - i * 2.1, i === 4 ? 'gold' : 'log');
      }
    } else {
      for (let i = 0; i < 6; i++) {
        const rx = -3.0 + (i / 5) * 6.0;
        _spawnEnemy(game, rx, z0 - (i % 2) * 1.8, i === 2 ? 'barrel' : i === 4 ? 'gold' : 'log');
      }
    }
  }

  function _spawnTear(game, x, y, z, side = 1, big = false) {
    const r = game.rambo;
    if (!r || r.tears.length > 90) return;
    r.tears.push({
      x: x + side * (big ? 0.42 : 0.20),
      y: y + (big ? 0.34 : 0.22),
      z: z + (big ? 0.72 : 0.44),
      vx: side * (big ? 2.8 + Math.random() * 2.6 : 1.5 + Math.random() * 1.6),
      vy: big ? 2.8 + Math.random() * 2.6 : 1.4 + Math.random() * 1.5,
      vz: 0.8 + Math.random() * 1.4,
      size: big ? 0.18 + Math.random() * 0.10 : 0.11 + Math.random() * 0.05,
      life: big ? 0.85 : 0.55,
      maxLife: big ? 0.85 : 0.55,
    });
  }

  function _fire(game) {
    const r = game.rambo;
    const muzzleX = game.saw.x + 0.86;
    const muzzleY = 1.44;
    const muzzleZ = game.saw.z - 1.55;
    const od = r.overdriveT > 0;
    r.muzzleT = 0.09;
    r.gunRecoil = 0.26;

    // Slight aim lead based on hero strafe
    const baseVx = (r.targetX - game.saw.x) * 3.0;

    if (od) {
      // OVERDRIVE: Triple-spread GOLDEN piercing chainsaws!
      r.fireCd = 0.14;
      for (const spread of [-5.5, 0, 5.5]) {
        r.projectiles.push({
          kind: 'saw',
          gold: true,
          x: muzzleX,
          y: muzzleY,
          z: muzzleZ,
          vx: baseVx + spread,
          vz: -42,
          spin: 0,
          pierce: 4,
          bounces: 1,
          hitIds: new Set(),
          life: 2.3,
        });
      }
      sound.playSawShot();
      game._spawnBladeSparks(muzzleX, muzzleY, muzzleZ, 7);
      game.shakeMag = Math.max(game.shakeMag, 0.12);
    } else if (r.weapon === 'saws') {
      r.fireCd = 0.19;
      r.projectiles.push({
        kind: 'saw',
        gold: false,
        x: muzzleX,
        y: muzzleY,
        z: muzzleZ,
        vx: baseVx + (Math.random() - 0.5) * 1.4,
        vz: -36,
        spin: 0,
        pierce: 3,
        bounces: 1, // bounces off wooden fence rails!
        hitIds: new Set(),
        life: 2.2,
      });
      sound.playSawShot();
      game._spawnBladeSparks(muzzleX, muzzleY, muzzleZ, 4);
      game.shakeMag = Math.max(game.shakeMag, 0.08);
    } else if (r.weapon === 'dual') {
      r.fireCd = 0.07;
      for (const sd of [-1, 1]) {
        r.projectiles.push({ kind: 'bullet', gold: false, x: game.saw.x + sd * 0.86, y: muzzleY, z: muzzleZ, vx: baseVx + (Math.random() - 0.5) * 3.4 - sd * 0.8, vz: -56, spin: 0, pierce: 1, bounces: 0, hitIds: new Set(), life: 1.5, dmg: 1 });
      }
      sound.playMinigunShot();
      game._spawnBladeSparks(muzzleX, muzzleY, muzzleZ, 3);
      game.shakeMag = Math.max(game.shakeMag, 0.06);
    } else if (r.weapon === 'flame') {
      r.fireCd = [0.032, 0.045, 0.06][game.qTier || 0]; const fdm = r.fireCd / 0.032;
      r.projectiles.push({ kind: 'flame', gold: false, x: muzzleX, y: 1.1 + Math.random() * 0.4, z: muzzleZ, vx: baseVx + (Math.random() - 0.5) * 3.6, vz: -(19 + Math.random() * 6), spin: 0, pierce: 99, bounces: 0, hitIds: new Set(), life: 0.46, maxLife: 0.46, dmg: 0.34 * (r.fireCd / 0.032), size: 0.7 });
      if ((r.flameN = (r.flameN || 0) + 1) % 5 === 0) sound.playMinigunShot();
      game.shakeMag = Math.max(game.shakeMag, 0.03);
    } else if (r.weapon === 'drone') {
      r.fireCd = 0.34;
      r.projectiles.push({ kind: 'saw', gold: false, home: true, x: muzzleX, y: muzzleY, z: muzzleZ, vx: baseVx, vz: -30, spin: 0, pierce: 2, bounces: 1, hitIds: new Set(), life: 2.2, dmg: 1 });
      sound.playSawShot();
      game._spawnBladeSparks(muzzleX, muzzleY, muzzleZ, 3);
    } else {
      r.fireCd = 0.062;
      r.projectiles.push({
        kind: 'bullet',
        gold: false,
        x: muzzleX + (Math.random() - 0.5) * 0.18,
        y: muzzleY + (Math.random() - 0.5) * 0.12,
        z: muzzleZ,
        vx: baseVx + (Math.random() - 0.5) * 2.8,
        vz: -56,
        spin: 0,
        pierce: 1,
        bounces: 0,
        hitIds: new Set(),
        life: 1.5,
      });
      sound.playMinigunShot();
      game._spawnBladeSparks(muzzleX, muzzleY, muzzleZ, 3);
      game.shakeMag = Math.max(game.shakeMag, 0.045);
    }

    // Muzzle smoke puff
    if (Math.random() < 0.45) game._spawnSmoke(muzzleX, muzzleY + 0.1, muzzleZ + 0.2, 1);
  }

  function _killEnemy(game, e, fromBlast = false) {
    const r = game.rambo;
    if (e.dead) return;
    e.dead = true;
    r.kills += 1;
    r.combo += 1;
    r.comboT = 2.8;
    const mult = Math.min(4, 1 + Math.floor(r.combo / 5));
    const gain = (e.boss ? 30 : e.golden ? 6 : e.barrel ? 3 : 1) * mult;
    r.score += gain;

    // Charge Overdrive Fury meter!
    if (r.overdriveT <= 0) {
      r.fury = Math.min(100, r.fury + (e.boss ? 100 : e.golden ? 18 : 9));
      if (r.fury >= 100) {
        r.fury = 0;
        r.overdriveT = 5.0;
        game._showComboBanner('⚡ OVERDRIVE! ⚡', true);
        game.punch.fov += 4;
        sound.playBoost();
      }
    }

    if (e.boss) {
      r.bossDefeated = true;
      game.shakeMag = Math.max(game.shakeMag, 0.9);
      game.punch.fov += 5;
      game._spawnWoodChips(e.x, e.y, e.z, true, 42);
      game._spawnBladeSparks(e.x, e.y, e.z, 40);
      game.rings.push({ x: e.x, y: e.y, z: e.z, size: 1, maxSize: 9, life: 0.55, maxLife: 0.55, golden: true });
      for (let i = 0; i < 16; i++) _spawnTear(game, e.x, e.y, e.z, i % 2 ? 1 : -1, true);
      sound.playExplosion();
      game._showComboBanner('KING LOG SHREDDED!', true);
      game._spawnPopup(e.x, e.y + 2.2, e.z, `BOSS +${gain}!`, 'gold big');
    } else if (!e.barrel) {
      for (const side of [-1, 1]) {
        game.debris.push({
          x: e.x + side * 0.35,
          y: e.y + 0.1,
          z: e.z,
          vx: side * (3.2 + Math.random() * 2.6),
          vy: 4.0 + Math.random() * 2.4,
          vz: -1.5 + Math.random() * 2.2,
          rx: Math.random() * 2,
          ry: 0,
          rz: Math.PI / 2,
          vrx: (Math.random() - 0.5) * 8,
          vry: side * 5,
          vrz: -side * 3.5,
          len: 0.95,
          radius: e.golden ? 0.44 : 0.36,
          golden: e.golden,
          life: 2.2,
        });
      }
      for (let i = 0; i < 4; i++) _spawnTear(game, e.x, e.y, e.z, i % 2 ? 1 : -1, false);
      game._spawnWoodChips(e.x, e.y, e.z, e.golden, e.golden ? 20 : 12);
      game.rings.push({ x: e.x, y: e.y, z: e.z, size: 0.7, maxSize: e.golden ? 4.2 : 2.8, life: 0.28, maxLife: 0.28, golden: e.golden });
      if (!fromBlast) sound.playSlice(Math.min(10, r.combo), e.golden);
      const word = e.golden ? `GOLD +${gain}!` : `${PANIC_WORDS[r.kills % PANIC_WORDS.length]} +${gain}`;
      game._spawnPopup(e.x, e.y + 1.3, e.z, word, e.golden ? 'gold' : '');
    } else {
      sound.playExplosion();
      game.shakeMag = Math.max(game.shakeMag, 0.75);
      game.punch.fov += 3.5;
      game.rings.push({ x: e.x, y: e.y, z: e.z, size: 1, maxSize: 7.5, life: 0.48, maxLife: 0.48, golden: true });
      game._spawnWoodChips(e.x, e.y, e.z, true, 26);
      game._spawnBladeSparks(e.x, e.y, e.z, 30);
      game._spawnPopup(e.x, e.y + 1.6, e.z, 'KABOOM!', 'gold big');
      for (const o of r.enemies) {
        if (!o.dead && o !== e && Math.hypot(o.x - e.x, o.z - e.z) < 5.2) {
          _killEnemy(game, o, true);
        }
      }
    }
    _updateHUD(game);
  }

  // ---------- GOTY 4-ACT CARTOON CUTSCENE ----------
  function startCutscene(game, replay = false) {
    const r = game.rambo;
    if (!r) return;
    if (!replay) {
      const U = (window.Meta && Meta.unit) ? Meta.unit() : 150;
      // Paid like ~1 level of income (never more than ~1.4x), so Rambo can't out-earn the main game
      r.earned = Math.max(8, Math.round(Math.min(1.1 * U, r.score * 0.75 * 0.25 + 0.25 * U) + (r.bossDefeated ? 0.3 * U : 0)));
      r.prevBest = game.save.ramboBest || 0;
      game.save.bank += r.earned;
      game.save.ramboBest = Math.max(r.prevBest, r.kills);
      game._persist();
      game._updateHUD();
    }
    game.state = 'rambo_cutscene';
    r.firing = false;
    r.enemies = [];
    r.projectiles = [];
    r.tears = [];
    r.overdriveT = 0;
    game.boost = 0;
    game._updateWarp(0);
    game.debris = [];
    game.popupLayer.innerHTML = '';

    r.cutscene = {
      t: 0,
      stage: 0,
      ripped: false,
      splitSep: 0,
      splitAngle: 0,
      splitY: 1.55,
      sawZ: -3.2,
      sawY: 1.5,
      sawRx: 0,
      sawRy: 0,
      logCryT: 0,
      confettied: false,
    };

    if (game.ui.ramboHud) game.ui.ramboHud.classList.add('hidden');
    if (game.ui.ramboModal) game.ui.ramboModal.classList.add('hidden');
    if (game.ui.cineBars) game.ui.cineBars.classList.remove('hidden');
    if (game.ui.cineSkipBtn) game.ui.cineSkipBtn.classList.remove('hidden');
    _setCaption(game, '"NOOO! I HAVE SPLINTERS!"', 'cry');
    sound.setEngineIntensity(0.45);
  }

  function skipCutscene(game) {
    if (game.state === 'rambo_cutscene') _showResults(game);
  }

  function _setCaption(game, text, cls = '') {
    const el = game.ui.cineCaption;
    if (!el) return;
    if (!text) {
      el.classList.add('hidden');
      return;
    }
    el.textContent = text;
    el.className = `cine-caption ${cls}`;
    void el.offsetWidth;
    el.classList.add('pop');
  }

  function _showResults(game) {
    const r = game.rambo;
    if (!r) return;
    game.state = 'rambo_done';
    r.cutscene = null;
    _hideCutsceneUI(game);
    sound.setEngineIntensity(0);
    sound.stopMusic();
    if (game.ui.ramboModal) {
      const rib = game.ui.ramboModal.querySelector('.rambo-ribbon');
      if (rib) rib.textContent = r.defeated ? '💀 OVERRUN!' : '🔥 RAMBO CLEAR!';
      const nu = nextUnlock(game);
      game.ui.ramboResBest.dataset.hint = nu ? `Next weapon: ${nu.label} at LVL ${nu.lvl}` : 'All weapons unlocked!';
      game.ui.ramboResKills.textContent = r.kills;
      game.ui.ramboResEscaped.textContent = r.escaped;
      game.ui.ramboResEarned.textContent = `+${r.earned}`;
      game.ui.ramboResBest.textContent = r.kills > r.prevBest
        ? '★ NEW RAMBO RECORD! ★'
        : `Best: ${game.save.ramboBest} shredded`;
      game.ui.ramboResBest.textContent += ' · ' + game.ui.ramboResBest.dataset.hint;
      game.ui.ramboModal.classList.remove('hidden');
    }
  }

  function _updateCutscene(game, dt) {
    const r = game.rambo;
    const cs = r.cutscene;
    cs.t += dt;
    const t = cs.t;

    // Update flying teardrops
    for (let i = r.tears.length - 1; i >= 0; i--) {
      const tr = r.tears[i];
      tr.life -= dt;
      if (tr.life <= 0) { r.tears.splice(i, 1); continue; }
      tr.vy -= 11 * dt;
      tr.x += tr.vx * dt;
      tr.y += tr.vy * dt;
      tr.z += tr.vz * dt;
    }

    // Update particles / rings / clouds
    for (const c of game.level.clouds) { c.x += c.speed * dt; if (c.x > 56) c.x = -56; }
    game.saw.chainPhase += dt * (t > 1.5 && t < 4.1 ? 58 : 22);

    // Stage transitions & comic captions
    if (t >= 1.55 && cs.stage === 0) {
      cs.stage = 1;
      _setCaption(game, '"SAY HELLO TO MY LITTLE BLADE."', 'hero');
      sound.setEngineIntensity(1.25);
      sound.playLaunch(0.95);
    }
    if (t >= 2.85 && cs.stage === 1) {
      cs.stage = 2;
      cs.ripped = true;
      _setCaption(game, 'BRRRRRT-SHREEEED!!', 'boom');
      if (game.ui.cineFlash) {
        game.ui.cineFlash.classList.remove('go');
        void game.ui.cineFlash.offsetWidth;
        game.ui.cineFlash.classList.add('go');
      }
      game.shakeMag = 1.0;
      game.hitstop = 0.085;
      sound.playExplosion();
      sound.playBonusSlice(4);
      game._spawnWoodChips(0, 1.8, -8.5, true, 48);
      game._spawnBladeSparks(0, 1.8, -8.5, 44);
      game.rings.push({ x: 0, y: 1.8, z: -8.3, size: 1.2, maxSize: 10, life: 0.65, maxLife: 0.65, golden: true });
      game.rings.push({ x: 0, y: 1.8, z: -8.3, size: 0.8, maxSize: 6.5, life: 0.42, maxLife: 0.42, golden: false });
      for (let i = 0; i < 24; i++) _spawnTear(game, 0, 1.8, -8.5, i % 2 ? 1 : -1, true);
    }
    if (t >= 4.2 && cs.stage === 2) {
      cs.stage = 3;
      _setCaption(game, 'FIN.', 'fin');
      sound.playVictory();
      sound.setEngineIntensity(0.2);
      if (!cs.confettied) {
        cs.confettied = true;
        game._spawnConfetti(0, 3.6, -7.2, 130);
      }
    }

    // Stream crying cartoon teardrops off the giant log before & during the rip
    if (t < 3.6) {
      cs.logCryT -= dt;
      if (cs.logCryT <= 0) {
        cs.logCryT = t < 1.55 ? 0.075 : 0.11;
        _spawnTear(game, 0, 1.7, -8.5, -1, true);
        _spawnTear(game, 0, 1.7, -8.5, 1, true);
      }
    }

    // Animate camera + Hero + Split Crying Log
    const k = 1 - Math.exp(-8 * dt);
    if (t < 1.55) {
      // ACT 1: Dramatic close-up of the sobbing, trembling giant log begging for mercy!
      game.cam.x = lerp(game.cam.x, Math.sin(t * 2.2) * 0.45, k);
      game.cam.y = lerp(game.cam.y, 2.05, k);
      game.cam.z = lerp(game.cam.z, -4.1, k);
      game.cam.tx = 0;
      game.cam.ty = 1.65;
      game.cam.tz = -8.5;
      game.cam.fov = lerp(game.cam.fov, 44, k);
      cs.sawZ = -2.2;
      cs.sawY = 1.5;
      cs.sawRx = -0.15;
      cs.sawRy = 0;
    } else if (t < 2.85) {
      // ACT 2: Heroic low-angle wind-up — Rambo raises the spinning blade high overhead!
      const p = easeInOut((t - 1.55) / 1.3);
      game.cam.x = lerp(game.cam.x, -3.4, k);
      game.cam.y = lerp(game.cam.y, 1.9, k);
      game.cam.z = lerp(game.cam.z, -0.6, k);
      game.cam.tx = 0;
      game.cam.ty = 2.05;
      game.cam.tz = -4.5;
      game.cam.fov = lerp(game.cam.fov, 48, k);
      cs.sawZ = lerp(-2.2, -3.8, p);
      cs.sawY = lerp(1.5, 2.9, p);
      cs.sawRx = lerp(-0.15, 1.15, p); // blade raised skyward!
      cs.sawRy = -0.18;
      if (Math.random() < 0.5) game._spawnBladeSparks(0, cs.sawY + 1.0, cs.sawZ - 0.6, 2);
    } else if (t < 4.2) {
      // ACT 3: Lunge straight down & RIP the crying log clean in half!
      const p = easeOut((t - 2.85) / 0.55);
      cs.sawZ = lerp(-3.8, -8.1, p);
      cs.sawY = lerp(2.9, 1.35, p);
      cs.sawRx = lerp(1.15, -0.65, p); // ripping downward through the wood!
      cs.sawRy = 0;
      cs.splitSep = lerp(cs.splitSep, 2.35, 1 - Math.exp(-5.5 * dt));
      cs.splitAngle = lerp(cs.splitAngle, 1.18, 1 - Math.exp(-4.5 * dt));
      cs.splitY = lerp(cs.splitY, 0.72, 1 - Math.exp(-5 * dt));
      game.cam.x = lerp(game.cam.x, Math.sin((t - 2.85) * 1.4) * 3.6, k);
      game.cam.y = lerp(game.cam.y, 2.9, k);
      game.cam.z = lerp(game.cam.z, -1.8, k);
      game.cam.tx = 0;
      game.cam.ty = 1.5;
      game.cam.tz = -8.5;
      game.cam.fov = lerp(game.cam.fov, 54, k);
    } else {
      // ACT 4: Signature blade-down hero victory pose as confetti rains down!
      const p = easeOut((t - 4.2) / 0.6);
      cs.sawZ = lerp(cs.sawZ, -5.2, k);
      cs.sawY = lerp(cs.sawY, 1.9, k);
      cs.sawRx = lerp(cs.sawRx, -Math.PI / 2, 1 - Math.exp(-7 * dt));
      cs.sawRy = lerp(cs.sawRy, Math.PI - 0.25, 1 - Math.exp(-7 * dt));
      cs.splitSep = lerp(cs.splitSep, 2.65, 1 - Math.exp(-3 * dt));
      game.cam.x = lerp(game.cam.x, 1.8 * p, k);
      game.cam.y = lerp(game.cam.y, 2.7, k);
      game.cam.z = lerp(game.cam.z, 0.5, k);
      game.cam.tx = 0;
      game.cam.ty = 1.75;
      game.cam.tz = -6.8;
      game.cam.fov = lerp(game.cam.fov, 52, k);
    }

    if (t >= CUTSCENE_DUR) _showResults(game);
  }

  function pointerDown(game, e) {
    if (game.state !== 'rambo' || !game.rambo) return;
    sound.unlock();
    game.canvas.setPointerCapture(e.pointerId);
    game.rambo.pointerId = e.pointerId;
    game.rambo.firing = true;
    _aimFromPx(game, e.clientX);
  }

  function pointerMove(game, e) {
    if (game.state !== 'rambo' || !game.rambo) return;
    if (game.rambo.pointerId !== null && e.pointerId !== game.rambo.pointerId) return;
    _aimFromPx(game, e.clientX);
  }

  function pointerUp(game, e) {
    if (game.state !== 'rambo' || !game.rambo) return;
    if (e && e.pointerId !== undefined && e.pointerId !== game.rambo.pointerId) return;
    game.rambo.pointerId = null;
    game.rambo.firing = false;
  }

  function _aimFromPx(game, clientX) {
    const w = Math.max(320, game.canvas.clientWidth);
    const norm = clamp((clientX / w) * 2 - 1, -1, 1);
    game.rambo.targetX = norm * 3.55;
  }

  function update(game, dt) {
    const r = game.rambo;
    if (!r) return;
    if (game.state === 'rambo_cutscene' && r.cutscene) {
      _updateCutscene(game, dt);
      return;
    }

    for (const c of game.level.clouds) { c.x += c.speed * dt; if (c.x > 56) c.x = -56; }
    for (const m of game.motes) {
      m.y += Math.sin(game.time * m.spd + m.phase) * 0.25 * dt;
      m.x += Math.cos(game.time * m.spd * 0.6 + m.phase) * 0.18 * dt;
    }

    // Overdrive speed lines!
    if (r.overdriveT > 0) {
      r.overdriveT = Math.max(0, r.overdriveT - dt);
      game.boost = Math.max(game.boost, 0.85);
    } else {
      game.boost = Math.max(0, game.boost - dt * 2.5);
    }
    game._updateWarp(dt);

    // Hero strafing
    if (game.keys.has('ArrowLeft') || game.keys.has('KeyA')) r.targetX -= 10.5 * dt;
    if (game.keys.has('ArrowRight') || game.keys.has('KeyD')) r.targetX += 10.5 * dt;
    r.targetX = clamp(r.targetX, -3.55, 3.55);
    const prevX = game.saw.x;
    game.saw.x = lerp(game.saw.x, r.targetX, 1 - Math.exp(-15 * dt));
    const vx = (game.saw.x - prevX) / Math.max(0.001, dt);
    game.saw.rz = lerp(game.saw.rz, clamp(-vx * 0.032, -0.22, 0.22), 1 - Math.exp(-12 * dt));
    game.saw.ry = lerp(game.saw.ry, clamp(-vx * 0.022, -0.20, 0.20), 1 - Math.exp(-12 * dt));
    game.saw.chainPhase += dt * (r.overdriveT > 0 ? 52 : 34);
    r.runPhase += dt * (11.5 + Math.abs(vx) * 1.5);

    // Firing
    const wantFire = r.firing || game.keys.has('Space');
    r.fireCd = Math.max(0, r.fireCd - dt);
    r.muzzleT = Math.max(0, r.muzzleT - dt);
    r.gunRecoil = lerp(r.gunRecoil, 0, 1 - Math.exp(-18 * dt));
    if (wantFire) {
      r.gunAngle += dt * (r.overdriveT > 0 ? 48 : 34);
      if (r.fireCd <= 0) _fire(game);
    } else {
      r.gunAngle += dt * 3;
    }

    if (r.combo > 0) {
      r.comboT -= dt;
      if (r.comboT <= 0) r.combo = 0;
    }

    // Timer, Boss Wave & Regular Waves
    r.timeLeft = Math.max(0, r.timeLeft - dt);
    r.spawnCd -= dt;
    const progress = 1 - r.timeLeft / DURATION;
    if (!r.bossSpawned && r.timeLeft <= 15.0) {
      r.bossSpawned = true;
      _spawnEnemy(game, 0, -36, 'boss');
      game._showComboBanner('👑 KING ZOMBIE LOG!', true);
      sound.playFail();
    }
    if (r.spawnCd <= 0 && r.timeLeft > 2.0) {
      _spawnWave(game);
      r.spawnCd = lerp(2.2, 1.35, progress) * (1 - Math.min(0.15, (game.save.maxLevel || 1) / 400));
    }

    // Comic plea bubbles
    r.bubbleCd -= dt;
    if (r.bubbleCd <= 0 && r.enemies.length > 0) {
      r.bubbleCd = 1.65;
      const pick = r.enemies[Math.floor(Math.random() * r.enemies.length)];
      if (pick && !pick.dead && pick.z > -28) {
        game._spawnPopup(pick.x, pick.y + (pick.boss ? 2.6 : 1.7), pick.z, ZOMBIE_LINES[Math.floor(Math.random() * ZOMBIE_LINES.length)], pick.boss ? 'gold' : 'fuel');
      }
    }

    // Zombie logs charge the chainsaw!  Close range = auto chainsaw sweep; leakers bite.
    r.hurtT = Math.max(0, r.hurtT - dt);
    r.invuln = Math.max(0, r.invuln - dt);
    r.slashCd = Math.max(0, r.slashCd - dt);
    r.slashT = Math.max(0, r.slashT - dt);
    r.droneA += dt * 4.6;
    const sx = game.saw.x, sz = game.saw.z;
    const speedUp = (1 + progress * 0.3) * (1 + Math.min(0.22, (game.save.maxLevel || 1) / 270));
    let slashed = false;
    for (let i = r.enemies.length - 1; i >= 0; i--) {
      const e = r.enemies[i];
      if (e.dead) { r.enemies.splice(i, 1); continue; }
      e.z += e.speed * speedUp * dt;
      e.baseX += (sx - e.baseX) * Math.min(1, dt * 0.9);
      e.x = clamp(e.baseX + Math.sin(game.time * e.weaveSpd + e.phase) * e.weaveAmp * Math.min(1, Math.max(0, (sz - e.z) / 14)), -3.45, 3.45);
      e.flash = Math.max(0, e.flash - dt * 5);
      e.burn = Math.max(0, e.burn - dt);
      e.droneCd = Math.max(0, e.droneCd - dt);
      e.cryTimer -= dt;
      if (e.cryTimer <= 0) {
        e.cryTimer = e.boss ? 0.14 : 0.5;
        _spawnTear(game, e.x, e.y, e.z, Math.random() < 0.5 ? -1 : 1, e.boss);
      }
      if (Math.random() < dt * 6) game._spawnDustBurst(e.x, 0.12, e.z - 0.3, 1, [0.62, 0.72, 0.45]);

      // Chainsaw sweep: the hero defends himself against anything that gets close
      const dz = sz - e.z, dx = Math.abs(e.x - sx);
      if (r.slashCd <= 0 && !slashed && dz > -0.6 && dz < 2.9 && dx < 1.7 + e.radius * 0.5) {
        slashed = true;
        e.hp -= e.boss ? 1 : 2;
        e.flash = 1;
        game._spawnBladeSparks(e.x, 1.1, e.z + 0.5, 10);
        if (e.hp <= 0.001) _killEnemy(game, e, false);
        else e.z -= 1.8;
        continue;
      }
      // Orbiting buzzsaw drones
      if (r.weapon === 'drone' && e.droneCd <= 0) {
        for (let k = 0; k < 2; k++) {
          const a = r.droneA + k * Math.PI;
          const px = sx + Math.cos(a) * 2.4, pz = sz - 2.6 + Math.sin(a) * 1.8;
          if (Math.hypot(px - e.x, pz - e.z) < 1.05 + e.radius * 0.5) {
            e.droneCd = 0.3; e.hp -= 1; e.flash = 1;
            game._spawnBladeSparks(e.x, 1.2, e.z, 8);
            if (e.hp <= 0.001) _killEnemy(game, e, false); else sound.playClang();
            break;
          }
        }
        if (e.dead) continue;
      }
      // A zombie reaches the hero
      if (e.z > sz - 0.7) {
        if (r.invuln <= 0) {
          r.hp -= e.boss ? 2 : 1;
          r.escaped += 1;
          r.hurtT = 0.55; r.invuln = 0.9;
          game.shakeMag = Math.max(game.shakeMag, 0.6);
          game.punch.fov += 3;
          sound.playClang();
          game._spawnWoodChips(sx, 1.2, sz, false, 10);
          game._spawnPopup(sx, 2.4, sz, 'OUCH!', 'fuel');
          const hurt = document.getElementById('rambo-hurt');
          if (hurt) { hurt.classList.remove('go'); void hurt.offsetWidth; hurt.classList.add('go'); }
          if (r.hp <= 0) { r.hp = 0; _updateHUD(game); _defeat(game); return; }
        }
        if (e.boss) e.z -= 7; else { e.dead = true; game._spawnWoodChips(e.x, e.y, e.z, false, 8); }
        _updateHUD(game);
      }
      if (e.z > sz + 5) r.enemies.splice(i, 1);
    }
    if (slashed) {
      r.slashCd = 0.42; r.slashT = 0.2;
      sound.playSlice(Math.min(10, r.combo + 2), false);
      game.shakeMag = Math.max(game.shakeMag, 0.14);
    }

    // Flying teardrops physics
    for (let i = r.tears.length - 1; i >= 0; i--) {
      const tr = r.tears[i];
      tr.life -= dt;
      if (tr.life <= 0) { r.tears.splice(i, 1); continue; }
      tr.vy -= 11 * dt;
      tr.x += tr.vx * dt;
      tr.y += tr.vy * dt;
      tr.z += tr.vz * dt;
    }

    // Projectiles (fence-bouncing mini-chainsaws & bullets)
    for (let i = r.projectiles.length - 1; i >= 0; i--) {
      const p = r.projectiles[i];
      p.life -= dt;
      if (p.home) {
        let best = null;
        for (const e of r.enemies) if (!e.dead && e.z < p.z && (!best || e.z > best.z)) best = e;
        if (best) p.vx = lerp(p.vx, (best.x - p.x) * 7, 1 - Math.exp(-8 * dt));
      }
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.spin += dt * 32;
      if (p.bounces > 0 && Math.abs(p.x) > 3.75) {
        p.x = Math.sign(p.x) * 3.75;
        p.vx = -p.vx * 0.9;
        p.bounces -= 1;
        game._spawnBladeSparks(p.x, p.y, p.z, 5);
      }
      if (p.life <= 0 || p.z < -68) {
        r.projectiles.splice(i, 1);
        continue;
      }
      for (const e of r.enemies) {
        if (e.dead || p.hitIds.has(e)) continue;
        const hitR = p.kind === 'saw' ? e.radius + 0.68 : p.kind === 'flame' ? e.radius + 0.55 : e.radius + 0.28;
        if (Math.abs(p.x - e.x) < hitR && Math.abs(p.z - e.z) < (e.boss ? 1.8 : 1.25)) {
          p.hitIds.add(e);
          e.hp -= (p.dmg || 1);
          e.flash = p.kind === 'flame' ? 0.3 : 1;
          if (p.kind === 'flame') e.burn = 0.35;
          p.pierce -= 1;
          if (e.hp <= 0.001) _killEnemy(game, e, false);
          else if (p.kind === 'flame') { /* sustained burn: no per-tick clang */ }
          else {
            _spawnTear(game, e.x, e.y, e.z, -1, e.boss);
            _spawnTear(game, e.x, e.y, e.z, 1, e.boss);
            game._spawnBladeSparks(e.x, e.y, e.z, 8);
            sound.playClang();
          }
          if (p.pierce <= 0) {
            r.projectiles.splice(i, 1);
            break;
          }
        }
      }
    }

    // Hero chase camera
    const k = 1 - Math.exp(-6 * dt);
    game.cam.x = lerp(game.cam.x, game.saw.x * 0.45, k);
    game.cam.y = lerp(game.cam.y, 4.9, k);
    game.cam.z = lerp(game.cam.z, game.saw.z + 9.4, k);
    game.cam.tx = lerp(game.cam.tx, game.saw.x * 0.5, k);
    game.cam.ty = 1.65;
    game.cam.tz = -30;
    game.cam.fov = lerp(game.cam.fov, r.overdriveT > 0 ? 64 : wantFire ? 61 : 57, k);

    _updateHUD(game);
    if (r.timeLeft <= 0) startCutscene(game, false);
  }

  function _defeat(game) {
    const r = game.rambo;
    r.defeated = true;
    r.earned = Math.max(4, Math.round(Math.min(0.4 * ((window.Meta && Meta.unit) ? Meta.unit() : 150), r.score * 0.1)));
    r.prevBest = game.save.ramboBest || 0;
    game.save.bank += r.earned;
    game.save.ramboBest = Math.max(r.prevBest, r.kills);
    game._persist();
    game._updateHUD();
    r.enemies = []; r.projectiles = []; r.tears = [];
    game.boost = 0; game._updateWarp(0);
    game.popupLayer.innerHTML = '';
    if (game.ui.ramboHud) game.ui.ramboHud.classList.add('hidden');
    sound.playFail();
    _showResults(game);
  }

  function _drawZombieFace(eng, g, x, y, z, scale = 1.0, phase = 0) {
    const dark = [0.06, 0.05, 0.08];
    const chomp = Math.abs(Math.sin(phase * 0.5)) * 0.1 * scale;
    for (const sd of [-1, 1]) {
      const ex = x + sd * 0.21 * scale, ey = y + 0.22 * scale;
      eng.draw(g.sphere, { pos: [ex, ey, z], scale: [0.25 * scale, 0.27 * scale, 0.14 * scale], color: [0.96, 0.96, 0.7], unlit: true });
      eng.draw(g.sphere, { pos: [ex, ey - 0.01 * scale, z + 0.05 * scale], scale: [0.12 * scale, 0.12 * scale, 0.1 * scale], color: [1.0, 0.12, 0.1], unlit: true });
      eng.draw(g.box, { pos: [ex, ey + 0.17 * scale, z + 0.05 * scale], rz: sd * 0.5, scale: [0.30 * scale, 0.07 * scale, 0.08 * scale], color: dark, unlit: true });
    }
    // jagged chomping mouth
    eng.draw(g.box, { pos: [x, y - 0.12 * scale - chomp * 0.5, z + 0.02 * scale], scale: [0.46 * scale, (0.16 * scale) + chomp, 0.1 * scale], color: dark, unlit: true });
    for (let i = -2; i <= 2; i++) {
      eng.draw(g.box, { pos: [x + i * 0.085 * scale, y - 0.05 * scale, z + 0.08 * scale], scale: [0.05 * scale, 0.07 * scale, 0.04 * scale], color: [0.95, 0.93, 0.8], unlit: true });
    }
  }

  function _drawCryingFace(eng, g, x, y, z, scale = 1.0, phase = 0, singleEyeSide = 0) {
    const white = [1, 1, 1];
    const dark = [0.08, 0.08, 0.14];
    const cyanTear = [0.22, 0.80, 1.0];
    const tremble = Math.sin(phase) * 0.03 * scale;
    const sides = singleEyeSide ? [singleEyeSide] : [-1, 1];
    for (const sd of sides) {
      const ex = x + sd * 0.22 * scale + tremble;
      const ey = y + 0.24 * scale;
      // Wide googly white eye
      eng.draw(g.sphere, { pos: [ex, ey, z], scale: [0.27 * scale, 0.30 * scale, 0.16 * scale], color: white, unlit: true });
      // Tiny terrified pupil
      eng.draw(g.sphere, { pos: [ex + tremble * 0.5, ey - 0.02 * scale, z + 0.06 * scale], scale: [0.11 * scale, 0.11 * scale, 0.11 * scale], color: dark, unlit: true });
      // Angled worried/crying eyebrow
      eng.draw(g.box, { pos: [ex, ey + 0.19 * scale, z + 0.04 * scale], rz: sd * -0.45, scale: [0.26 * scale, 0.06 * scale, 0.08 * scale], color: dark, unlit: true });
      // Waterfall tear ribbon streaming down cheeks!
      eng.draw(g.box, { pos: [ex, ey - 0.20 * scale, z + 0.05 * scale], scale: [0.09 * scale, 0.28 * scale, 0.07 * scale], color: cyanTear, emissive: [0.12, 0.45, 0.7], unlit: true });
    }
    if (!singleEyeSide) {
      // Open sobbing "O" mouth with wobbly tongue
      eng.draw(g.sphere, { pos: [x + tremble, y - 0.08 * scale, z + 0.02 * scale], scale: [0.25 * scale, 0.30 * scale, 0.12 * scale], color: dark, unlit: true });
      eng.draw(g.sphere, { pos: [x + tremble, y - 0.14 * scale, z + 0.05 * scale], scale: [0.14 * scale, 0.11 * scale, 0.08 * scale], color: [1, 0.36, 0.52], unlit: true });
    }
  }

  function _drawCutsceneEntities(game) {
    const r = game.rambo;
    const cs = r.cutscene;
    const eng = game.engine;
    const g = eng.geo;
    const skin = game.getActiveSkin();
    const stick = [0.34, 0.18, 0.09];
    const t = cs.t;
    const tremble = t < 2.85 ? Math.sin(t * 58) * 0.09 : 0;

    // Ground shadows
    eng.setBlend('alpha');
    eng.draw(g.plane, { pos: [0, 0.025, cs.sawZ], scale: [2.8, 1, 2.4], tex: game.tex.shadow, unlit: true, alpha: 0.85 });
    eng.draw(g.plane, { pos: [-cs.splitSep, 0.025, -8.5], scale: [2.4, 1, 2.4], tex: game.tex.shadow, unlit: true, alpha: 0.8 });
    eng.draw(g.plane, { pos: [cs.splitSep, 0.025, -8.5], scale: [2.4, 1, 2.4], tex: game.tex.shadow, unlit: true, alpha: 0.8 });
    eng.setBlend('opaque');

    // Hero Rambo Chainsaw (in Act 4 drops into clean blade-down pose!)
    const red = [0.95, 0.16, 0.22];
    game._drawChainsaw(0, cs.sawY, cs.sawZ, cs.sawRx, cs.sawRy, 0, 0.92, skin);
    if (t < 4.2) {
      eng.draw(g.box, { pos: [0, cs.sawY + 0.42, cs.sawZ + 0.05], scale: [1.04, 0.18, 1.15], color: red, spec: 0.3 });
      for (const sd of [-1, 1]) {
        const fl = Math.sin(t * 24 + sd) * 0.24;
        eng.draw(g.box, { pos: [sd * 0.2, cs.sawY + 0.36 + fl * 0.15, cs.sawZ + 0.78], rx: 0.3 + fl, ry: sd * 0.3, scale: [0.15, 0.12, 0.75], color: red });
      }
    }

    // Giant Crying Boss Log — whole before rip, SPLIT INTO TWO BLINKING CRYING HALVES after!
    const lz = -8.5;
    if (!cs.ripped) {
      const ly = 1.65 + Math.abs(Math.sin(t * 14)) * 0.14;
      // Legs & waving begging arms
      for (const sd of [-1, 1]) {
        eng.draw(g.cylFull, { pos: [tremble + sd * 0.46, 0.56, lz], rx: Math.sin(t * 20 + sd) * 0.35, scale: [0.22, 0.95, 0.22], color: stick });
        eng.draw(g.cylFull, { pos: [tremble + sd * 1.12, ly + 0.65, lz], rz: sd * (-0.5 + Math.sin(t * 26 + sd) * 0.45), scale: [0.20, 1.05, 0.20], color: stick });
      }
      eng.draw(g.cylSide, { pos: [tremble, ly, lz], scale: [1.82, 2.25, 1.82], tex: game.tex.barkGold, color: [1, 0.9, 0.55], emissive: [0.2, 0.12, 0.02], spec: 0.35 });
      eng.draw(g.cylCaps, { pos: [tremble, ly, lz], scale: [1.82, 2.25, 1.82], tex: game.tex.ringGold });
      // Tiny golden crown
      eng.draw(g.cylFull, { pos: [tremble, ly + 1.28, lz], scale: [0.85, 0.35, 0.85], color: [1, 0.82, 0.16], spec: 0.9 });
      _drawCryingFace(eng, g, tremble, ly + 0.28, lz + 0.90, 1.65, t * 28, 0);
    } else {
      for (const sd of [-1, 1]) {
        const hx = sd * cs.splitSep;
        const rz = sd * -cs.splitAngle;
        eng.draw(g.cylSide, { pos: [hx, cs.splitY, lz], rz, scale: [1.05, 2.15, 1.72], tex: game.tex.barkGold, color: [1, 0.9, 0.55], spec: 0.35 });
        eng.draw(g.cylCaps, { pos: [hx, cs.splitY, lz], rz, scale: [1.05, 2.15, 1.72], tex: game.tex.ringGold });
        _drawCryingFace(eng, g, hx + sd * 0.12, cs.splitY + 0.32, lz + 0.82, 1.25, t * 20, sd);
      }
    }

    // Streaming cartoon teardrops
    for (const tr of r.tears) {
      const a = clamp(tr.life / tr.maxLife, 0, 1);
      eng.draw(g.sphere, { pos: [tr.x, tr.y, tr.z], scale: [tr.size * 1.4, tr.size * 1.8, tr.size * 1.2], color: [0.22, 0.82, 1.0], emissive: [0.15, 0.55, 0.9], unlit: true, alpha: a });
    }
  }

  function drawHero(game) {
    const r = game.rambo;
    if (!r) return;
    if (game.state === 'rambo_cutscene' && r.cutscene) {
      _drawCutsceneEntities(game);
      return;
    }
    const eng = game.engine;
    const g = eng.geo;
    const skin = game.getActiveSkin();
    const x = game.saw.x;
    const z = game.saw.z;
    const hop = Math.abs(Math.sin(r.runPhase)) * 0.14;
    const bodyY = 1.54 + hop;
    const legSwing = Math.sin(r.runPhase) * 0.58;
    const armCol = skin.body;
    const bootCol = [0.16, 0.16, 0.22];
    const red = [0.95, 0.16, 0.22];
    const steel = [0.68, 0.72, 0.80];
    const dark = [0.14, 0.16, 0.24];
    const gold = [1.0, 0.82, 0.18];

    // Ground shadow
    eng.setBlend('alpha');
    eng.draw(g.plane, { pos: [x, 0.025, z], scale: [2.7, 1, 2.3], tex: game.tex.shadow, unlit: true, alpha: 0.82 });
    eng.setBlend('opaque');

    // Buff knee-jointed cartoon legs + chunky combat boots
    for (const side of [-1, 1]) {
      const sw = side * legSwing;
      const lx = x + side * 0.34;
      eng.draw(g.cylFull, { pos: [lx, 0.76 + hop * 0.5, z + sw * 0.22], rx: sw, scale: [0.25, 0.76, 0.25], color: armCol, spec: 0.45 });
      eng.draw(g.sphere, { pos: [lx, 0.54 + hop * 0.4, z + sw * 0.32], scale: [0.24, 0.24, 0.24], color: bootCol, spec: 0.4 });
      eng.draw(g.box, { pos: [lx, 0.26 + Math.max(0, side * Math.sin(r.runPhase)) * 0.22, z + sw * 0.48 - 0.12], rx: sw * 0.4, scale: [0.34, 0.28, 0.54], color: bootCol, spec: 0.55 });
    }

    // Main chainsaw body
    const sw = r.slashT > 0 ? Math.sin((1 - r.slashT / 0.2) * Math.PI * 2) : 0;
    game._drawChainsaw(x, bodyY, z, 0.08, game.saw.ry + sw * 0.7, game.saw.rz + sw * 0.25, 0.84, skin);

    // Red Rambo headband + fluttering tails + brass ammo belt!
    eng.draw(g.box, { pos: [x, bodyY + 0.39, z + 0.02], scale: [0.98, 0.17, 1.08], color: red, spec: 0.3, rim: 0.35, rimColor: [1, 0.6, 0.6] });
    for (const side of [-1, 1]) {
      const flutter = Math.sin(game.time * 18 + side) * 0.24;
      eng.draw(g.box, { pos: [x + side * 0.19, bodyY + 0.35 + flutter * 0.18, z + 0.72], rx: 0.32 + flutter, ry: side * 0.28, scale: [0.14, 0.11, 0.66], color: red, spec: 0.25 });
    }
    // Draped golden ammo belt across body
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      eng.draw(g.cylFull, {
        pos: [x - 0.35 + t * 0.92, bodyY + 0.28 - t * 0.46, z - 0.56],
        rz: 0.45,
        scale: [0.09, 0.22, 0.09],
        color: gold,
        spec: 0.9,
      });
    }

    // Buff bicep + forearm dual-gripping the minigun
    const gx = x + 0.86;
    const gy = bodyY - 0.10;
    const gz = z - 0.44 + r.gunRecoil;
    eng.draw(g.cylFull, { pos: [x + 0.60, bodyY + 0.06, z - 0.10], rz: 1.08, rx: 0.40, scale: [0.24, 0.72, 0.24], color: armCol, spec: 0.5 });
    eng.draw(g.sphere, { pos: [x + 0.82, gy + 0.10, gz + 0.18], scale: [0.29, 0.29, 0.29], color: bootCol, spec: 0.5 });
    eng.draw(g.cylFull, { pos: [x - 0.58, bodyY - 0.04, z - 0.10], rz: -1.12, rx: 0.36, scale: [0.24, 0.78, 0.24], color: armCol, spec: 0.5 });
    eng.draw(g.sphere, { pos: [x - 0.16, gy - 0.12, gz - 0.08], scale: [0.27, 0.27, 0.27], color: bootCol, spec: 0.5 });

    const od = r.overdriveT > 0;
    const drawGun = (gxx, gyy, gzz, flip) => {
      eng.draw(g.cylFull, { pos: [gxx, gyy, gzz + 0.32], rx: Math.PI / 2, scale: [0.56, 0.74, 0.56], color: dark, spec: 0.85, shininess: 60 });
      eng.draw(g.box, { pos: [gxx + 0.30 * flip, gyy - 0.08, gzz + 0.36], scale: [0.28, 0.38, 0.44], color: gold, spec: 0.65 });
      for (let i = 0; i < 6; i++) {
        const a = r.gunAngle * flip + (i / 6) * Math.PI * 2;
        eng.draw(g.cylFull, { pos: [gxx + Math.cos(a) * 0.17, gyy + Math.sin(a) * 0.17, gzz - 0.56], rx: Math.PI / 2, scale: [0.09, 1.42, 0.09], color: od ? gold : (i % 2 === 0 ? steel : dark), emissive: od ? [0.4, 0.25, 0] : [0, 0, 0], spec: 0.95, shininess: 80 });
      }
      eng.draw(g.cylFull, { pos: [gxx, gyy, gzz - 0.96], rx: Math.PI / 2, scale: [0.48, 0.12, 0.48], color: od ? gold : steel, spec: 0.9 });
    };
    let muzzles = [[gx, gy, gz - 1.52]];
    if (r.weapon === 'flame') {
      // fuel tank backpack + long nozzle
      eng.draw(g.cylFull, { pos: [x + 0.55, bodyY + 0.2, z + 0.55], scale: [0.38, 0.9, 0.38], color: [0.9, 0.2, 0.15], spec: 0.8 });
      eng.draw(g.cylFull, { pos: [x + 0.15, bodyY + 0.2, z + 0.6], scale: [0.38, 0.9, 0.38], color: [0.95, 0.35, 0.15], spec: 0.8 });
      eng.draw(g.cylFull, { pos: [gx, gy, gz - 0.35], rx: Math.PI / 2, scale: [0.30, 1.5, 0.30], color: dark, spec: 0.8 });
      eng.draw(g.cylFull, { pos: [gx, gy, gz - 1.12], rx: Math.PI / 2, scale: [0.44, 0.28, 0.44], color: [1.0, 0.45, 0.1], emissive: [0.7, 0.25, 0.02], spec: 0.8 });
      eng.setBlend('add');
      const pf = 0.45 + Math.sin(game.time * 30) * 0.08;
      eng.drawBillboard(gx, gy, gz - 1.3, pf, pf, { tex: game.tex.fireGlow, alpha: 0.9 });
      eng.setBlend('opaque');
      muzzles = [[gx, gy, gz - 1.9]];
    } else if (r.weapon === 'dual') {
      drawGun(gx, gy, gz, 1);
      drawGun(x - 0.86, gy, gz, -1);
      muzzles = [[gx, gy, gz - 1.52], [x - 0.86, gy, gz - 1.52]];
    } else {
      drawGun(gx, gy, gz, 1);
    }

    if (r.muzzleT > 0 && r.weapon !== 'flame') {
      eng.setBlend('add');
      for (const m of muzzles) eng.drawBillboard(m[0], m[1], m[2], (od ? 2.4 : 1.75) + Math.random() * 0.6, (od ? 2.4 : 1.75) + Math.random() * 0.6, { tex: game.tex.fireGlow, alpha: 0.95 });
      eng.setBlend('opaque');
    }
    // chainsaw sweep flash
    if (r.slashT > 0) {
      const k = r.slashT / 0.2;
      eng.setBlend('add');
      eng.drawBillboard(x, 1.3, z - 1.5, 3.8 * (1.3 - k * 0.3), 2.6, { tex: game.tex.fireGlow, color: [0.6, 1.0, 1.0], alpha: 0.85 * k });
      eng.setBlend('opaque');
    }
    // invulnerable blink
    if (r.hurtT > 0) {
      eng.setBlend('add');
      eng.drawBillboard(x, bodyY, z, 3.4, 3.4, { tex: game.tex.glow, color: [1.0, 0.2, 0.2], alpha: 0.5 * (r.hurtT / 0.55) });
      eng.setBlend('opaque');
    }
  }

  function drawEntities(game) {
    const r = game.rambo;
    if (!r || game.state === 'rambo_cutscene') return;
    const eng = game.engine;
    const g = eng.geo;

    // Shadows under fleeing logs
    eng.setBlend('alpha');
    for (const e of r.enemies) {
      const ss = e.boss ? 3.2 : 1.9;
      eng.draw(g.plane, { pos: [e.x, 0.02, e.z], scale: [ss, 1, ss], tex: game.tex.shadow, unlit: true, alpha: 0.72 });
    }
    eng.setBlend('opaque');

    // Shambling zombie logs, arms outstretched toward the chainsaw
    const stick = [0.30, 0.38, 0.16];
    for (const e of r.enemies) {
      const sprint = Math.sin(game.time * (e.boss ? 7 : 11) + e.phase);
      const bob = Math.abs(sprint) * (e.boss ? 0.16 : 0.12);
      const ey = e.y + bob;
      const tilt = Math.cos(game.time * 9 + e.phase) * 0.10;
      const sc = e.boss ? 1.55 : e.golden ? 1.12 : 1.0;

      for (const sd of [-1, 1]) {
        eng.draw(g.cylFull, {
          pos: [e.x + sd * 0.28 * sc, 0.38 * sc + bob * 0.4, e.z + sd * sprint * 0.2 * sc],
          rx: sd * sprint * 0.7,
          scale: [0.13 * sc, 0.66 * sc, 0.13 * sc],
          color: stick,
        });
        const reach = Math.sin(game.time * 8 + e.phase + sd) * 0.12;
        eng.draw(g.cylFull, {
          pos: [e.x + sd * 0.55 * sc, ey + 0.34 * sc, e.z + 0.62 * sc],
          rx: Math.PI / 2 + reach, rz: sd * 0.12,
          scale: [0.12 * sc, 0.80 * sc, 0.12 * sc],
          color: stick,
        });
      }

      if (e.barrel) {
        game._drawLog(e.x, ey, e.z, 1.5, 0.48, false, e.flash, 0, 0, Math.PI / 2, false, e.flash, true);
      } else {
        const len = e.boss ? 2.15 : e.golden ? 1.5 : 1.25;
        const rad = e.boss ? 0.86 : e.golden ? 0.48 : 0.40;
        const em = e.burn > 0 ? [0.85, 0.30, 0.05] : e.flash > 0.1 ? [0.95, 0.45, 0.25] : ((e.golden || e.boss) ? [0.22, 0.14, 0.02] : [0, 0, 0]);
        eng.draw(g.cylSide, {
          pos: [e.x, ey, e.z], rz: tilt, scale: [rad * 2, len, rad * 2],
          tex: (e.golden || e.boss) ? game.tex.barkGold : game.tex.bark,
          color: (e.golden || e.boss) ? [1, 0.9, 0.52] : [0.72, 0.95, 0.62],
          emissive: em, spec: (e.golden || e.boss) ? 0.45 : 0.12,
        });
        eng.draw(g.cylCaps, {
          pos: [e.x, ey, e.z], rz: tilt, scale: [rad * 2, len, rad * 2],
          tex: (e.golden || e.boss) ? game.tex.ringGold : game.tex.ring,
        });
        if (e.boss) {
          eng.draw(g.cylFull, { pos: [e.x, ey + 1.25, e.z], scale: [0.85, 0.34, 0.85], color: [1, 0.82, 0.16], spec: 0.9 });
        }
      }

      _drawZombieFace(eng, g, e.x, ey, e.z + (e.boss ? 0.86 : e.barrel ? 0.50 : 0.41), e.boss ? 1.45 : 0.92, game.time * 14 + e.phase);
    }

    // Streaming cartoon teardrops
    for (const tr of r.tears) {
      eng.draw(g.sphere, {
        pos: [tr.x, tr.y, tr.z],
        scale: [tr.size * 1.3, tr.size * 1.6, tr.size * 1.1],
        color: [0.55, 0.92, 0.20],
        emissive: [0.20, 0.45, 0.05],
        unlit: true,
      });
    }

    // Projectiles: spinning mini-chainsaws (normal or golden overdrive) & bullets
    for (const p of r.projectiles) {
      if (p.kind === 'saw') {
        const bodyCol = p.gold ? [1.0, 0.82, 0.18] : [0.12, 0.86, 1.0];
        const bladeEm = p.gold ? [0.65, 0.42, 0.05] : [0.15, 0.55, 0.65];
        eng.draw(g.box, { pos: [p.x, p.y, p.z], ry: p.spin, scale: [0.24, 0.18, 1.42], color: [0.90, 0.94, 1.0], spec: 0.95, shininess: 80, emissive: bladeEm });
        eng.draw(g.box, { pos: [p.x, p.y, p.z], ry: p.spin + Math.PI / 2, scale: [0.20, 0.15, 1.0], color: bodyCol, spec: 0.7 });
      } else if (p.kind === 'flame') {
        const k = 1 - p.life / p.maxLife, sz = (0.9 + k * 2.6);
        eng.setBlend('add');
        eng.drawBillboard(p.x, p.y, p.z, sz, sz, { tex: game.tex.fireGlow, color: k < 0.4 ? [1.0, 0.85, 0.35] : [1.0, 0.38, 0.08], alpha: 0.75 * (1 - k * 0.6) });
        eng.setBlend('opaque');
      } else {
        eng.draw(g.box, { pos: [p.x, p.y, p.z], scale: [0.14, 0.14, 1.2], color: [1.0, 0.92, 0.35], emissive: [1.0, 0.55, 0.12], unlit: true });
      }
    }
  }

  function drawDrones(game) {
    const r = game.rambo;
    if (!r || r.weapon !== 'drone' || game.state !== 'rambo') return;
    const eng = game.engine, g = eng.geo;
    for (let k = 0; k < 2; k++) {
      const a = r.droneA + k * Math.PI;
      const x = game.saw.x + Math.cos(a) * 2.4, z = game.saw.z - 2.6 + Math.sin(a) * 1.8;
      eng.draw(g.cylFull, { pos: [x, 1.15, z], scale: [1.25, 0.10, 1.25], ry: a * 6, color: [0.85, 0.9, 1.0], spec: 0.95, shininess: 90, emissive: [0.1, 0.3, 0.4] });
      eng.draw(g.cylFull, { pos: [x, 1.15, z], scale: [0.45, 0.22, 0.45], color: [1.0, 0.25, 0.5], spec: 0.8 });
      for (let t = 0; t < 8; t++) {
        const ta = a * 6 + t * Math.PI / 4;
        eng.draw(g.box, { pos: [x + Math.cos(ta) * 0.64, 1.15, z + Math.sin(ta) * 0.64], ry: -ta, scale: [0.16, 0.14, 0.12], color: [1, 1, 1], spec: 0.9 });
      }
      eng.setBlend('add');
      eng.drawBillboard(x, 1.15, z, 2.2, 2.2, { tex: game.tex.glow, color: [0.3, 0.9, 1.0], alpha: 0.35 });
      eng.setBlend('opaque');
    }
  }

  window.RamboMode = { WEAPONS, weaponUnlocked, nextUnlock, start, stop, startCutscene, skipCutscene, setWeapon, drawDrones, pointerDown, pointerMove, pointerUp, update, drawHero, drawEntities };
})();
