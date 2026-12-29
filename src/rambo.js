// RAMBO HORDE ARENA — High-energy 3D arena shooter side mode!
// Wield an unlocked arsenal of saws, rotary miniguns, twin cannons, flamethrower,
// and orbiting buzzsaw drones. Dash-slam through armored brutes, detonate powder kegs,
// grab glowing powerups, dodge King Timber's telegraphed charges, and rip the boss in half!

(function () {
  const sound = window.soundEngine;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInOut = (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

  const DURATION = 40.0;
  const CUTSCENE_DUR = 5.4;
  const PANIC_WORDS = ['SHRED!', 'CRUSH!', 'TIMBER!', 'SLICE!', 'BOOM!', 'REKT!'];
  const ZOMBIE_LINES = ['GRRR!', 'TIMBER!', 'BRAAINS!', 'RAAWR!', 'CHARGE!'];
  const DASH_CD = 2.6;

  // Immediate weapon freedom — core arsenal open right away, Drones unlock at 5 in-run kills or Lvl 2
  const WEAPONS = [
    { id: 'saws',    label: 'SAWS',     short: 'SAWS',  key: '1', lvl: 1, col: '#00e5ff' },
    { id: 'bullets', label: 'MINIGUN',  short: 'GUN',   key: '2', lvl: 1, col: '#ffb800' },
    { id: 'dual',    label: 'TWIN',     short: 'TWIN',  key: '3', lvl: 1, col: '#ff2e7e' },
    { id: 'flame',   label: 'FLAME',    short: 'FLAME', key: '4', lvl: 1, col: '#ff6d00' },
    { id: 'drone',   label: 'DRONES',   short: 'DRONE', key: '5', lvl: 2, inRunKills: 5, col: '#a855f7' },
  ];

  function weaponUnlocked(game, id) {
    const w = WEAPONS.find((x) => x.id === id);
    if (!w) return false;
    if ((game.save.maxLevel || 1) >= w.lvl) return true;
    if (w.inRunKills && game.rambo && game.rambo.kills >= w.inRunKills) return true;
    return false;
  }

  function nextUnlock(game) {
    return WEAPONS.find((w) => (game.save.maxLevel || 1) < w.lvl) || null;
  }

  function makeState() {
    return {
      timeLeft: DURATION,
      weapon: 'saws',
      hp: 5, maxHp: 5, hurtT: 0, invuln: 0,
      slashCd: 0, slashT: 0,
      dashCd: 0, dashT: 0, dashDir: 1,
      defeated: false,
      droneA: 0,
      droneUnlockedShown: false,
      flameN: 0,
      firing: false,
      pointerId: null,
      lastTapAt: 0,
      targetX: 0,
      targetZ: -1.5,
      autoAimX: null,
      gunAngle: 0,
      gunRecoil: 0,
      muzzleT: 0,
      fireCd: 0,
      spawnCd: 0.35,
      waveCount: 0,
      bossSpawned: false,
      bossDefeated: false,
      kills: 0,
      escaped: 0,
      score: 0,
      combo: 0,
      comboT: 0,
      fury: 0,
      overdriveT: 0,
      rapidT: 0,
      runPhase: 0,
      projectiles: [],
      enemies: [],
      pickups: [],
      tears: [],
      cutscene: null,
      earned: 0,
      prevBest: 0,
      bubbleCd: 2.2,
      eid: 1,
    };
  }

  function start(game) {
    game.rambo = makeState();
    if (window.Meta) window.Meta.event(game, 'rambo', 1);
    const pw = game.save.ramboWeapon;
    game.rambo.weapon = (pw && weaponUnlocked(game, pw)) ? pw : 'saws';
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

    // Save & clear normal course hazards so the road becomes a clean arena lane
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
    _wireExtraUI(game);
    _syncWeaponUI(game);
    _updateHUD(game);

    sound.startMusic();
    sound.setEngineIntensity(0.88);
    game._showComboBanner('HORDE ARENA!', true);
    _spawnWave(game);
  }

  function _wireExtraUI(game) {
    const dashBtn = document.getElementById('rambo-dash-btn');
    if (dashBtn && !dashBtn.dataset.wired) {
      dashBtn.dataset.wired = '1';
      dashBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        sound.unlock();
        triggerDash(game);
      });
    }
    const strip = document.getElementById('rambo-weapon-strip');
    if (strip && !strip.dataset.wired) {
      strip.dataset.wired = '1';
      strip.innerHTML = WEAPONS.map((w) => (
        `<button type="button" class="rw-pill" data-wid="${w.id}" style="--wc:${w.col}">` +
          `<span class="rw-key">${w.key}</span><span class="rw-name">${w.short}</span>` +
        `</button>`
      )).join('');
      strip.querySelectorAll('.rw-pill').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          sound.unlock();
          const wid = btn.dataset.wid;
          if (!weaponUnlocked(game, wid)) {
            sound.playClang();
            game._spawnPopup(game.saw.x, 2.2, game.saw.z, '5 KILLS OR LVL 2', 'gold');
            return;
          }
          setWeapon(game, wid);
        });
      });
    }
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

  function triggerDash(game) {
    const r = game.rambo;
    if (!r || game.state !== 'rambo' || r.dashCd > 0) return;
    let dir = 0;
    if (game.keys.has('ArrowLeft') || game.keys.has('KeyA')) dir -= 1;
    if (game.keys.has('ArrowRight') || game.keys.has('KeyD')) dir += 1;
    if (dir === 0) dir = r.targetX >= game.saw.x ? (Math.abs(r.targetX - game.saw.x) > 0.15 ? 1 : (game.saw.x > 0 ? -1 : 1)) : -1;

    r.dashDir = dir;
    r.dashT = 0.22;
    r.dashCd = DASH_CD;
    r.invuln = Math.max(r.invuln, 0.45);
    r.targetX = clamp(game.saw.x + dir * 2.55, -3.5, 3.5);
    game.shakeMag = Math.max(game.shakeMag, 0.36);
    game.punch.fov += 4;
    sound.playLaunch(0.95);
    game.rings.push({ x: game.saw.x, y: 0.75, z: game.saw.z - 0.8, size: 0.8, maxSize: 6.2, life: 0.36, maxLife: 0.36, golden: false });
    game._spawnBladeSparks(game.saw.x, 1.0, game.saw.z - 0.8, 20);
    game._spawnPopup(game.saw.x, 2.3, game.saw.z, 'SHOCKWAVE!', 'gold');

    // Radial shockwave shreds & knocks back nearby horde
    for (const e of r.enemies) {
      if (e.dead) continue;
      const dist = Math.hypot(e.x - game.saw.x, e.z - (game.saw.z - 0.8));
      if (dist < 4.2) {
        e.hp -= e.boss ? 2.5 : 3;
        e.flash = 1;
        e.z -= e.boss ? 1.8 : 4.2;
        game._spawnBladeSparks(e.x, e.y, e.z, 10);
        if (e.hp <= 0.001) _killEnemy(game, e, false);
      }
    }
    _updateHUD(game);
  }

  function _syncWeaponUI(game) {
    if (!game.rambo) return;
    const w = WEAPONS.find((x) => x.id === game.rambo.weapon) || WEAPONS[0];
    if (game.ui.ramboWeaponBtn) {
      game.ui.ramboWeaponBtn.textContent = w.label;
      game.ui.ramboWeaponBtn.classList.toggle('is-bullets', w.id !== 'saws');
    }
    const strip = document.getElementById('rambo-weapon-strip');
    if (strip) {
      strip.querySelectorAll('.rw-pill').forEach((btn) => {
        const wid = btn.dataset.wid;
        const unlocked = weaponUnlocked(game, wid);
        btn.classList.toggle('active', wid === game.rambo.weapon);
        btn.classList.toggle('locked', !unlocked);
      });
    }
  }

  const HEART_SVG_FULL = '<svg viewBox="0 0 24 24" class="rh-svg full"><path d="M12 21s-7-4.5-9.2-9C1.1 8.5 3.1 4.5 7 4.5c2.2 0 3.9 1.2 5 2.9 1.1-1.7 2.8-2.9 5-2.9 3.9 0 5.9 4 4.2 7.5C19 16.5 12 21 12 21z"/></svg>';
  const HEART_SVG_EMPTY = '<svg viewBox="0 0 24 24" class="rh-svg empty"><path d="M12 21s-7-4.5-9.2-9C1.1 8.5 3.1 4.5 7 4.5c2.2 0 3.9 1.2 5 2.9 1.1-1.7 2.8-2.9 5-2.9 3.9 0 5.9 4 4.2 7.5C19 16.5 12 21 12 21z"/></svg>';

  function _updateHUD(game) {
    const r = game.rambo;
    if (!r) return;
    if (game.ui.ramboTimer) game.ui.ramboTimer.textContent = r.timeLeft.toFixed(1) + 's';
    if (game.ui.ramboKills) game.ui.ramboKills.textContent = r.kills;
    if (game.ui.ramboScore) game.ui.ramboScore.textContent = r.score;
    const hearts = document.getElementById('rambo-hearts');
    if (hearts) {
      hearts.innerHTML = HEART_SVG_FULL.repeat(Math.max(0, r.hp)) + HEART_SVG_EMPTY.repeat(Math.max(0, r.maxHp - r.hp));
    }
    if (game.ui.ramboCombo) {
      const mult = Math.min(4, 1 + Math.floor(r.combo / 5));
      game.ui.ramboCombo.textContent = r.combo >= 3 ? `x${mult}` : '';
      game.ui.ramboCombo.classList.toggle('show', r.combo >= 3);
    }
    if (game.ui.ramboFuryFill) {
      const pct = r.overdriveT > 0 ? (r.overdriveT / 5.0) * 100 : r.fury;
      game.ui.ramboFuryFill.style.width = `${clamp(pct, 0, 100).toFixed(1)}%`;
    }
    if (game.ui.ramboFuryWrap) {
      game.ui.ramboFuryWrap.classList.toggle('active', r.overdriveT > 0);
    }
    const dashBtn = document.getElementById('rambo-dash-btn');
    if (dashBtn) {
      const ready = r.dashCd <= 0;
      dashBtn.classList.toggle('ready', ready);
      const fill = dashBtn.querySelector('.rd-fill');
      if (fill) fill.style.width = `${clamp((1 - r.dashCd / DASH_CD) * 100, 0, 100).toFixed(0)}%`;
      const lbl = dashBtn.querySelector('.rd-lbl');
      if (lbl) lbl.textContent = ready ? 'SLAM' : `${r.dashCd.toFixed(1)}s`;
    }
    const rapidTag = document.getElementById('rambo-rapid-tag');
    if (rapidTag) rapidTag.classList.toggle('hidden', r.rapidT <= 0);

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
    const brute = kind === 'brute';
    const charger = kind === 'charger';
    const boss = kind === 'boss';
    const hp = boss ? 32 : brute ? 4 : charger ? 2 : golden ? 2 : 1;
    r.enemies.push({
      id: r.eid++,
      x,
      z,
      y: boss ? 1.55 : brute ? 1.18 : charger ? 1.08 : barrel ? 1.05 : 1.0,
      kind,
      golden,
      barrel,
      brute,
      charger,
      boss,
      hp,
      maxHp: hp,
      speed: boss ? 2.8 : brute ? 3.2 : charger ? 3.0 : barrel ? 3.5 : golden ? 4.8 : (3.9 + Math.random() * 1.9),
      burn: 0,
      droneCd: 0,
      weaveAmp: boss ? 0.6 : brute ? 0.28 : charger ? 0.12 : barrel ? 0.2 : 0.4 + Math.random() * 0.65,
      weaveSpd: boss ? 1.1 : brute ? 1.5 : 2.2 + Math.random() * 1.8,
      phase: Math.random() * Math.PI * 2,
      baseX: x,
      flash: 0,
      dead: false,
      radius: boss ? 1.58 : brute ? 1.08 : charger ? 0.88 : golden ? 1.02 : 0.80,
      cryTimer: Math.random() * 0.4,
      enraged: false,
      summonDone: false,
      // Telegraphed charge state (used by Boss AND Charger rushers!)
      chargeState: charger ? 'stalk' : 'stalk',
      chargeTimer: charger ? 1.15 + Math.random() * 0.7 : 3.0,
      chargeX: x,
    });
  }

  function _spawnPickup(game, x, z, forcedKind = null) {
    const r = game.rambo;
    if (!r) return;
    let kind = forcedKind;
    if (!kind) {
      const roll = Math.random();
      if (r.hp < r.maxHp && roll < 0.28) kind = 'heal';
      else if (roll < 0.56) kind = 'rapid';
      else if (roll < 0.80) kind = 'overdrive';
      else kind = 'nuke';
    }
    r.pickups.push({
      x: clamp(x, -3.1, 3.1),
      z,
      y: 0.95,
      kind,
      phase: Math.random() * Math.PI * 2,
      life: 12,
    });
  }

  function _spawnWave(game) {
    const r = game.rambo;
    r.waveCount += 1;
    const z0 = -34 - Math.random() * 4.0;
    const mode = r.waveCount % 5;
    if (mode === 1) {
      for (let i = -2; i <= 2; i++) {
        _spawnEnemy(game, clamp(i * 1.55, -3.5, 3.5), z0 - Math.abs(i) * 1.4, (i === 0 && r.waveCount > 1) ? 'charger' : 'log');
      }
    } else if (mode === 2) {
      _spawnEnemy(game, 0, z0 - 1.8, 'barrel');
      _spawnEnemy(game, -2.0, z0 - 1.2, 'brute');
      _spawnEnemy(game, 2.0, z0 - 1.2, 'charger');
      _spawnEnemy(game, -2.8, z0 - 3.6, 'log');
      _spawnEnemy(game, 2.8, z0 - 3.6, 'log');
    } else if (mode === 3) {
      for (let i = 0; i < 6; i++) {
        const k = i === 5 ? 'gold' : i === 2 ? 'brute' : (i === 1 || i === 4) ? 'charger' : 'log';
        _spawnEnemy(game, (i % 2 === 0 ? -1 : 1) * (1.0 + Math.random() * 1.9), z0 - i * 1.8, k);
      }
    } else if (mode === 4) {
      _spawnEnemy(game, -1.8, z0 - 0.8, 'brute');
      _spawnEnemy(game, 1.8, z0 - 0.8, 'brute');
      _spawnEnemy(game, 0, z0 - 2.6, 'barrel');
      _spawnEnemy(game, -2.8, z0 - 2.9, 'charger');
      _spawnEnemy(game, 2.8, z0 - 2.9, 'charger');
    } else {
      for (let i = 0; i < 7; i++) {
        const rx = -3.3 + (i / 6) * 6.6;
        _spawnEnemy(game, rx, z0 - (i % 2) * 1.7, i === 3 ? 'barrel' : (i === 1 || i === 5) ? 'gold' : (i === 0 || i === 6) ? 'charger' : 'log');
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
    const muzzleX = game.saw.x + 0.84;
    const muzzleY = 1.44;
    const muzzleZ = game.saw.z - 1.55;
    const od = r.overdriveT > 0;
    const rf = r.rapidT > 0 ? 0.58 : 1.0;
    r.muzzleT = 0.085;
    r.gunRecoil = 0.24;

    // Smart auto-lock aim toward nearest threat ahead so dodging + shooting feels electric!
    let aimTargetX = r.targetX;
    let bestThreat = null, bestScore = Infinity;
    for (const e of r.enemies) {
      if (e.dead || e.z > game.saw.z - 0.5) continue;
      const dist = (game.saw.z - e.z) + Math.abs(e.x - game.saw.x) * 1.35;
      if (dist < bestScore && Math.abs(e.x - game.saw.x) < 4.8) {
        bestScore = dist;
        bestThreat = e;
      }
    }
    if (bestThreat) aimTargetX = lerp(r.targetX, bestThreat.x, 0.72);
    r.autoAimX = aimTargetX;
    const baseVx = clamp((aimTargetX - game.saw.x) * 3.8, -15, 15);

    if (od) {
      r.fireCd = 0.13 * rf;
      for (const spread of [-5.8, 0, 5.8]) {
        r.projectiles.push({
          kind: 'saw', gold: true,
          x: muzzleX, y: muzzleY, z: muzzleZ,
          vx: baseVx + spread, vz: -44,
          spin: 0, pierce: 4, bounces: 1, dmg: 1.5,
          hitIds: new Set(), life: 2.3,
        });
      }
      sound.playSawShot();
      game._spawnBladeSparks(muzzleX, muzzleY, muzzleZ, 6);
      game.shakeMag = Math.max(game.shakeMag, 0.10);
    } else if (r.weapon === 'saws') {
      r.fireCd = 0.175 * rf;
      r.projectiles.push({
        kind: 'saw', gold: false,
        x: muzzleX, y: muzzleY, z: muzzleZ,
        vx: baseVx + (Math.random() - 0.5) * 1.2, vz: -38,
        spin: 0, pierce: 3, bounces: 1, dmg: 1,
        hitIds: new Set(), life: 2.2,
      });
      sound.playSawShot();
      game._spawnBladeSparks(muzzleX, muzzleY, muzzleZ, 4);
      game.shakeMag = Math.max(game.shakeMag, 0.075);
    } else if (r.weapon === 'dual') {
      r.fireCd = 0.068 * rf;
      for (const sd of [-1, 1]) {
        r.projectiles.push({
          kind: 'bullet', gold: false,
          x: game.saw.x + sd * 0.86, y: muzzleY, z: muzzleZ,
          vx: baseVx + (Math.random() - 0.5) * 3.0 - sd * 0.6, vz: -58,
          spin: 0, pierce: 1, bounces: 0, dmg: 0.9,
          hitIds: new Set(), life: 1.4,
        });
      }
      sound.playMinigunShot();
      game._spawnBladeSparks(muzzleX, muzzleY, muzzleZ, 2);
      game.shakeMag = Math.max(game.shakeMag, 0.05);
    } else if (r.weapon === 'flame') {
      r.fireCd = [0.032, 0.044, 0.058][game.qTier || 0] * rf;
      r.projectiles.push({
        kind: 'flame', gold: false,
        x: muzzleX, y: 1.12 + Math.random() * 0.35, z: muzzleZ,
        vx: baseVx + (Math.random() - 0.5) * 3.8, vz: -(20 + Math.random() * 6),
        spin: 0, pierce: 99, bounces: 0, dmg: 0.38 * (r.fireCd / 0.032),
        hitIds: new Set(), life: 0.48, maxLife: 0.48, size: 0.72,
      });
      if ((r.flameN = (r.flameN || 0) + 1) % 5 === 0) sound.playMinigunShot();
      game.shakeMag = Math.max(game.shakeMag, 0.03);
    } else if (r.weapon === 'drone') {
      r.fireCd = 0.28 * rf;
      r.projectiles.push({
        kind: 'saw', gold: false, home: true,
        x: muzzleX, y: muzzleY, z: muzzleZ,
        vx: baseVx, vz: -33,
        spin: 0, pierce: 2, bounces: 1, dmg: 1.15,
        hitIds: new Set(), life: 2.2,
      });
      sound.playSawShot();
      game._spawnBladeSparks(muzzleX, muzzleY, muzzleZ, 3);
    } else {
      r.fireCd = 0.058 * rf;
      r.projectiles.push({
        kind: 'bullet', gold: false,
        x: muzzleX + (Math.random() - 0.5) * 0.16, y: muzzleY + (Math.random() - 0.5) * 0.10, z: muzzleZ,
        vx: baseVx + (Math.random() - 0.5) * 2.4, vz: -60,
        spin: 0, pierce: 1, bounces: 0, dmg: 1,
        hitIds: new Set(), life: 1.4,
      });
      sound.playMinigunShot();
      game._spawnBladeSparks(muzzleX, muzzleY, muzzleZ, 2);
      game.shakeMag = Math.max(game.shakeMag, 0.04);
    }

    if (Math.random() < 0.38) game._spawnSmoke(muzzleX, muzzleY + 0.1, muzzleZ + 0.2, 1);
  }

  function _killEnemy(game, e, fromBlast = false) {
    const r = game.rambo;
    if (e.dead) return;
    e.dead = true;
    r.kills += 1;
    r.combo += 1;
    r.comboT = 3.0;
    const mult = Math.min(4, 1 + Math.floor(r.combo / 5));
    const gain = (e.boss ? 60 : e.brute ? 6 : e.charger ? 4 : e.golden ? 8 : e.barrel ? 4 : 2) * mult;
    r.score += gain;

    // Live unlock for Buzzsaw Drones at 5 kills!
    if (r.kills >= 5 && !r.droneUnlockedShown && (game.save.maxLevel || 1) < 2) {
      r.droneUnlockedShown = true;
      game._showComboBanner('DRONES UNLOCKED! [5]', true);
      sound.playBoost();
      _syncWeaponUI(game);
    }

    // Charge Overdrive Fury meter!
    if (r.overdriveT <= 0) {
      r.fury = Math.min(100, r.fury + (e.boss ? 100 : e.brute ? 16 : e.golden ? 20 : 8));
      if (r.fury >= 100) {
        r.fury = 0;
        r.overdriveT = 5.0;
        game._showComboBanner('OVERDRIVE!', true);
        game.punch.fov += 4.5;
        sound.playBoost();
      }
    }

    // Powerup drops from Gold logs and occasionally Brutes
    if (e.golden) _spawnPickup(game, e.x, e.z);
    else if (e.brute && Math.random() < 0.36) _spawnPickup(game, e.x, e.z);

    if (e.boss) {
      r.bossDefeated = true;
      game.shakeMag = Math.max(game.shakeMag, 0.95);
      game.punch.fov += 5.5;
      game._spawnWoodChips(e.x, e.y, e.z, true, 46);
      game._spawnBladeSparks(e.x, e.y, e.z, 42);
      game.rings.push({ x: e.x, y: e.y, z: e.z, size: 1, maxSize: 10, life: 0.58, maxLife: 0.58, golden: true });
      for (let i = 0; i < 14; i++) _spawnTear(game, e.x, e.y, e.z, i % 2 ? 1 : -1, true);
      sound.playExplosion();
      game._showComboBanner('KING TIMBER DOWN!', true);
      game._spawnPopup(e.x, e.y + 2.2, e.z, `BOSS +${gain}`, 'gold big');
    } else if (!e.barrel) {
      for (const side of [-1, 1]) {
        game.debris.push({
          x: e.x + side * 0.35, y: e.y + 0.1, z: e.z,
          vx: side * (3.2 + Math.random() * 2.6), vy: 4.0 + Math.random() * 2.4, vz: -1.5 + Math.random() * 2.2,
          rx: Math.random() * 2, ry: 0, rz: Math.PI / 2,
          vrx: (Math.random() - 0.5) * 8, vry: side * 5, vrz: -side * 3.5,
          len: e.brute ? 1.15 : 0.95, radius: e.golden ? 0.44 : e.brute ? 0.45 : 0.36,
          golden: e.golden, life: 2.0,
        });
      }
      game._spawnWoodChips(e.x, e.y, e.z, e.golden, e.brute ? 18 : e.golden ? 20 : 12);
      if (e.brute) game._spawnBladeSparks(e.x, e.y, e.z, 12);
      game.rings.push({ x: e.x, y: e.y, z: e.z, size: 0.7, maxSize: e.golden ? 4.4 : e.brute ? 3.8 : 2.8, life: 0.28, maxLife: 0.28, golden: e.golden });
      if (!fromBlast) sound.playSlice(Math.min(10, r.combo), e.golden || e.brute);
      const word = e.golden ? `GOLD +${gain}` : e.brute ? `ARMOR SHRED +${gain}` : `${PANIC_WORDS[r.kills % PANIC_WORDS.length]} +${gain}`;
      game._spawnPopup(e.x, e.y + 1.35, e.z, word, (e.golden || e.brute) ? 'gold' : '');
    } else {
      sound.playExplosion();
      game.shakeMag = Math.max(game.shakeMag, 0.8);
      game.punch.fov += 4;
      game.rings.push({ x: e.x, y: e.y, z: e.z, size: 1, maxSize: 8.2, life: 0.48, maxLife: 0.48, golden: true });
      game._spawnWoodChips(e.x, e.y, e.z, true, 28);
      game._spawnBladeSparks(e.x, e.y, e.z, 32);
      game._spawnPopup(e.x, e.y + 1.7, e.z, 'KABOOM!', 'gold big');
      for (const o of r.enemies) {
        if (!o.dead && o !== e && Math.hypot(o.x - e.x, o.z - e.z) < 5.6) {
          o.hp -= 3;
          o.flash = 1;
          if (o.hp <= 0.001) _killEnemy(game, o, true);
        }
      }
    }
    _updateHUD(game);
  }

  function _collectPickup(game, p) {
    const r = game.rambo;
    sound.playBonusSlice(4);
    game._spawnBladeSparks(p.x, p.y, p.z, 18);
    game.rings.push({ x: p.x, y: p.y, z: p.z, size: 0.6, maxSize: 4.5, life: 0.35, maxLife: 0.35, golden: true });
    if (p.kind === 'heal') {
      r.hp = Math.min(r.maxHp, r.hp + 1);
      game._spawnPopup(p.x, p.y + 1.2, p.z, '+1 HP', 'fuel');
    } else if (p.kind === 'rapid') {
      r.rapidT = 6.0;
      game._spawnPopup(p.x, p.y + 1.2, p.z, 'RAPID FIRE!', 'gold big');
      game._showComboBanner('RAPID FIRE!', true);
    } else if (p.kind === 'overdrive') {
      r.overdriveT = Math.max(r.overdriveT, 5.0);
      r.fury = 0;
      game.punch.fov += 4;
      game._spawnPopup(p.x, p.y + 1.2, p.z, 'OVERDRIVE!', 'gold big');
      game._showComboBanner('OVERDRIVE!', true);
    } else if (p.kind === 'nuke') {
      sound.playExplosion();
      game.shakeMag = Math.max(game.shakeMag, 0.9);
      game.punch.fov += 6;
      game._showComboBanner('MEGA BLAST!', true);
      for (const e of r.enemies) {
        if (e.dead) continue;
        if (e.boss) { e.hp -= 5; e.flash = 1; if (e.hp <= 0.001) _killEnemy(game, e, true); }
        else _killEnemy(game, e, true);
      }
    }
    _updateHUD(game);
  }

  // ---------- 4-ACT CARTOON CUTSCENE ----------
  function startCutscene(game, replay = false) {
    const r = game.rambo;
    if (!r) return;
    if (!replay) {
      const U = (window.Meta && window.Meta.unit) ? window.Meta.unit() : 140;
      r.earned = Math.max(40, Math.round(Math.min(2.2 * U, r.score * 0.45 + 0.45 * U) + (r.bossDefeated ? 0.65 * U : 0)));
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
    r.pickups = [];
    r.tears = [];
    r.overdriveT = 0;
    r.rapidT = 0;
    game.boost = 0;
    game._updateWarp(0);
    game.debris = [];
    game.popupLayer.innerHTML = '';

    r.cutscene = {
      t: 0, stage: 0, ripped: false,
      splitSep: 0, splitAngle: 0, splitY: 1.55,
      sawZ: -3.2, sawY: 1.5, sawRx: 0, sawRy: 0,
      logCryT: 0, confettied: false,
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
    if (!text) { el.classList.add('hidden'); return; }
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
      if (rib) rib.textContent = r.defeated ? 'OVERRUN' : 'ARENA CLEAR';
      game.ui.ramboResKills.textContent = r.kills;
      game.ui.ramboResEscaped.textContent = r.escaped;
      game.ui.ramboResEarned.textContent = `+${r.earned}`;
      game.ui.ramboResBest.textContent = r.kills > r.prevBest
        ? `NEW ARENA RECORD · ${r.kills} SHREDDED`
        : `Best: ${game.save.ramboBest} shredded`;
      game.ui.ramboModal.classList.remove('hidden');
    }
  }

  function _updateCutscene(game, dt) {
    const r = game.rambo;
    const cs = r.cutscene;
    cs.t += dt;
    const t = cs.t;

    for (let i = r.tears.length - 1; i >= 0; i--) {
      const tr = r.tears[i];
      tr.life -= dt;
      if (tr.life <= 0) { r.tears.splice(i, 1); continue; }
      tr.vy -= 11 * dt;
      tr.x += tr.vx * dt;
      tr.y += tr.vy * dt;
      tr.z += tr.vz * dt;
    }

    for (const c of game.level.clouds) { c.x += c.speed * dt; if (c.x > 56) c.x = -56; }
    game.saw.chainPhase += dt * (t > 1.5 && t < 4.1 ? 58 : 22);

    if (t >= 1.55 && cs.stage === 0) {
      cs.stage = 1;
      _setCaption(game, '"SAY HELLO TO MY LITTLE BLADE."', 'hero');
      sound.setEngineIntensity(1.25);
      sound.playLaunch(0.95);
    }
    if (t >= 2.85 && cs.stage === 1) {
      cs.stage = 2;
      cs.ripped = true;
      _setCaption(game, 'SHREEEEEEED!!', 'boom');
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

    if (t < 3.6) {
      cs.logCryT -= dt;
      if (cs.logCryT <= 0) {
        cs.logCryT = t < 1.55 ? 0.075 : 0.11;
        _spawnTear(game, 0, 1.7, -8.5, -1, true);
        _spawnTear(game, 0, 1.7, -8.5, 1, true);
      }
    }

    const k = 1 - Math.exp(-8 * dt);
    if (t < 1.55) {
      game.cam.x = lerp(game.cam.x, Math.sin(t * 2.2) * 0.45, k);
      game.cam.y = lerp(game.cam.y, 2.05, k);
      game.cam.z = lerp(game.cam.z, -4.1, k);
      game.cam.tx = 0; game.cam.ty = 1.65; game.cam.tz = -8.5;
      game.cam.fov = lerp(game.cam.fov, 44, k);
      cs.sawZ = -2.2; cs.sawY = 1.5; cs.sawRx = -0.15; cs.sawRy = 0;
    } else if (t < 2.85) {
      const p = easeInOut((t - 1.55) / 1.3);
      game.cam.x = lerp(game.cam.x, -3.4, k);
      game.cam.y = lerp(game.cam.y, 1.9, k);
      game.cam.z = lerp(game.cam.z, -0.6, k);
      game.cam.tx = 0; game.cam.ty = 2.05; game.cam.tz = -4.5;
      game.cam.fov = lerp(game.cam.fov, 48, k);
      cs.sawZ = lerp(-2.2, -3.8, p);
      cs.sawY = lerp(1.5, 2.9, p);
      cs.sawRx = lerp(-0.15, 1.15, p);
      cs.sawRy = -0.18;
      if (Math.random() < 0.5) game._spawnBladeSparks(0, cs.sawY + 1.0, cs.sawZ - 0.6, 2);
    } else if (t < 4.2) {
      const p = easeOut((t - 2.85) / 0.55);
      cs.sawZ = lerp(-3.8, -8.1, p);
      cs.sawY = lerp(2.9, 1.35, p);
      cs.sawRx = lerp(1.15, -0.65, p);
      cs.sawRy = 0;
      cs.splitSep = lerp(cs.splitSep, 2.35, 1 - Math.exp(-5.5 * dt));
      cs.splitAngle = lerp(cs.splitAngle, 1.18, 1 - Math.exp(-4.5 * dt));
      cs.splitY = lerp(cs.splitY, 0.72, 1 - Math.exp(-5 * dt));
      game.cam.x = lerp(game.cam.x, Math.sin((t - 2.85) * 1.4) * 3.6, k);
      game.cam.y = lerp(game.cam.y, 2.9, k);
      game.cam.z = lerp(game.cam.z, -1.8, k);
      game.cam.tx = 0; game.cam.ty = 1.5; game.cam.tz = -8.5;
      game.cam.fov = lerp(game.cam.fov, 54, k);
    } else {
      const p = easeOut((t - 4.2) / 0.6);
      cs.sawZ = lerp(cs.sawZ, -5.2, k);
      cs.sawY = lerp(cs.sawY, 1.9, k);
      cs.sawRx = lerp(cs.sawRx, -Math.PI / 2, 1 - Math.exp(-7 * dt));
      cs.sawRy = lerp(cs.sawRy, Math.PI - 0.25, 1 - Math.exp(-7 * dt));
      cs.splitSep = lerp(cs.splitSep, 2.65, 1 - Math.exp(-3 * dt));
      game.cam.x = lerp(game.cam.x, 1.8 * p, k);
      game.cam.y = lerp(game.cam.y, 2.7, k);
      game.cam.z = lerp(game.cam.z, 0.5, k);
      game.cam.tx = 0; game.cam.ty = 1.75; game.cam.tz = -6.8;
      game.cam.fov = lerp(game.cam.fov, 52, k);
    }

    if (t >= CUTSCENE_DUR) _showResults(game);
  }

  function pointerDown(game, e) {
    if (game.state !== 'rambo' || !game.rambo) return;
    sound.unlock();
    const tNow = performance.now();
    if (tNow - game.rambo.lastTapAt < 250) {
      triggerDash(game);
    }
    game.rambo.lastTapAt = tNow;
    game.canvas.setPointerCapture(e.pointerId);
    game.rambo.pointerId = e.pointerId;
    game.rambo.firing = true;
    _aimFromPx(game, e.clientX, e.clientY);
  }

  function pointerMove(game, e) {
    if (game.state !== 'rambo' || !game.rambo) return;
    if (game.rambo.pointerId !== null && e.pointerId !== game.rambo.pointerId) return;
    _aimFromPx(game, e.clientX, e.clientY);
  }

  function pointerUp(game, e) {
    if (game.state !== 'rambo' || !game.rambo) return;
    if (e && e.pointerId !== undefined && e.pointerId !== game.rambo.pointerId) return;
    game.rambo.pointerId = null;
    game.rambo.firing = false;
  }

  function _aimFromPx(game, clientX, clientY) {
    const w = Math.max(320, game.canvas.clientWidth);
    const h = Math.max(320, game.canvas.clientHeight);
    const normX = clamp((clientX / w) * 2 - 1, -1, 1);
    game.rambo.targetX = normX * 4.0;
    if (clientY !== undefined) {
      const normY = clamp((clientY / h), 0.15, 0.92);
      // Map vertical screen position smoothly across forward/back arena depth
      game.rambo.targetZ = lerp(-12.5, 2.0, (normY - 0.15) / 0.77);
    }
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

    r.dashCd = Math.max(0, r.dashCd - dt);
    r.dashT = Math.max(0, r.dashT - dt);
    r.rapidT = Math.max(0, r.rapidT - dt);
    if (r.overdriveT > 0) {
      r.overdriveT = Math.max(0, r.overdriveT - dt);
      game.boost = Math.max(game.boost, 0.85);
    } else if (r.dashT > 0) {
      game.boost = Math.max(game.boost, 0.65);
    } else {
      game.boost = Math.max(0, game.boost - dt * 2.5);
    }
    game._updateWarp(dt);

    // Full 2D arena movement (X + Z)!
    if (game.keys.has('ArrowLeft') || game.keys.has('KeyA')) r.targetX -= 13.0 * dt;
    if (game.keys.has('ArrowRight') || game.keys.has('KeyD')) r.targetX += 13.0 * dt;
    if (game.keys.has('ArrowUp') || game.keys.has('KeyW')) r.targetZ -= 11.5 * dt;
    if (game.keys.has('ArrowDown') || game.keys.has('KeyS')) r.targetZ += 11.5 * dt;
    r.targetX = clamp(r.targetX, -4.0, 4.0);
    r.targetZ = clamp(r.targetZ, -14.5, 2.0);
    const prevX = game.saw.x;
    const prevZ = game.saw.z;
    const moveK = r.dashT > 0 ? 28 : 16;
    game.saw.x = lerp(game.saw.x, r.targetX, 1 - Math.exp(-moveK * dt));
    game.saw.z = lerp(game.saw.z, r.targetZ, 1 - Math.exp(-moveK * dt));
    const vx = (game.saw.x - prevX) / Math.max(0.001, dt);
    const vz = (game.saw.z - prevZ) / Math.max(0.001, dt);
    game.saw.rz = lerp(game.saw.rz, clamp(-vx * 0.032, -0.26, 0.26), 1 - Math.exp(-12 * dt));
    game.saw.ry = lerp(game.saw.ry, clamp(-vx * 0.022, -0.22, 0.22), 1 - Math.exp(-12 * dt));
    game.saw.chainPhase += dt * (r.overdriveT > 0 ? 54 : r.rapidT > 0 ? 46 : 34);
    r.runPhase += dt * (12 + Math.hypot(vx, vz) * 1.4);

    // Firing
    const wantFire = r.firing || game.keys.has('Space');
    r.fireCd = Math.max(0, r.fireCd - dt);
    r.muzzleT = Math.max(0, r.muzzleT - dt);
    r.gunRecoil = lerp(r.gunRecoil, 0, 1 - Math.exp(-18 * dt));
    if (wantFire) {
      r.gunAngle += dt * (r.overdriveT > 0 ? 50 : r.rapidT > 0 ? 46 : 36);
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
    if (!r.bossSpawned && r.timeLeft <= 22.0) {
      r.bossSpawned = true;
      _spawnEnemy(game, 0, -37, 'boss');
      game._showComboBanner('KING TIMBER!', true);
      sound.playFail();
    }
    if (r.spawnCd <= 0 && r.timeLeft > 2.2) {
      _spawnWave(game);
      r.spawnCd = lerp(1.95, 1.1, progress);
    }

    // Occasional tactical taunt bubble
    r.bubbleCd -= dt;
    if (r.bubbleCd <= 0 && r.enemies.length > 0) {
      r.bubbleCd = 2.6;
      const pick = r.enemies.find((e) => !e.dead && e.z > -24 && e.z < -6 && (e.boss || e.brute));
      if (pick) {
        game._spawnPopup(pick.x, pick.y + (pick.boss ? 2.6 : 1.8), pick.z, ZOMBIE_LINES[Math.floor(Math.random() * ZOMBIE_LINES.length)], pick.boss ? 'gold' : '');
      }
    }

    // Update road powerup pickups
    const sx = game.saw.x, sz = game.saw.z;
    for (let i = r.pickups.length - 1; i >= 0; i--) {
      const p = r.pickups[i];
      p.life -= dt;
      p.z += 5.2 * dt;
      p.phase += dt * 4.5;
      if (Math.hypot(p.x - sx, p.z - sz) < 1.55) {
        r.pickups.splice(i, 1);
        _collectPickup(game, p);
        continue;
      }
      if (p.life <= 0 || p.z > sz + 4) r.pickups.splice(i, 1);
    }

    // Update horde enemies
    r.hurtT = Math.max(0, r.hurtT - dt);
    r.invuln = Math.max(0, r.invuln - dt);
    r.slashCd = Math.max(0, r.slashCd - dt);
    r.slashT = Math.max(0, r.slashT - dt);
    r.droneA += dt * 4.8;
    const speedUp = 1 + progress * 0.32;
    let slashed = false;
    for (let i = r.enemies.length - 1; i >= 0; i--) {
      const e = r.enemies[i];
      if (e.dead) { r.enemies.splice(i, 1); continue; }

      if (e.boss) {
        // Multi-phase King Timber boss: enrages below 50% HP and summons Chargers!
        if (!e.enraged && e.hp <= e.maxHp * 0.5) {
          e.enraged = true;
          e.speed = 3.6;
          game._showComboBanner('KING TIMBER ENRAGED!', true);
          sound.playExplosion();
          game.rings.push({ x: e.x, y: e.y, z: e.z, size: 1, maxSize: 8.5, life: 0.45, maxLife: 0.45, golden: true });
          _spawnEnemy(game, clamp(e.x - 2.3, -3.5, 3.5), e.z - 1.5, 'charger');
          _spawnEnemy(game, clamp(e.x + 2.3, -3.5, 3.5), e.z - 1.5, 'charger');
        }
        e.chargeTimer -= dt;
        if (e.chargeState === 'stalk') {
          e.z = Math.min(-20, e.z + e.speed * 0.72 * dt);
          e.baseX = lerp(e.baseX, sx, dt * (e.enraged ? 1.8 : 1.15));
          e.x = clamp(e.baseX + Math.sin(game.time * 1.4) * 0.85, -3.1, 3.1);
          if (e.chargeTimer <= 0) {
            e.chargeState = 'windup';
            e.chargeTimer = e.enraged ? 0.72 : 1.0;
            e.chargeX = clamp(sx, -3.1, 3.1);
            sound.playClang();
          }
        } else if (e.chargeState === 'windup') {
          e.x = lerp(e.x, e.chargeX, dt * 6);
          if (e.chargeTimer <= 0) {
            e.chargeState = 'charge';
            e.chargeTimer = e.enraged ? 1.25 : 1.35;
            sound.playLaunch(0.9);
          }
        } else if (e.chargeState === 'charge') {
          e.z += (e.enraged ? 21.0 : 16.5) * dt;
          if (e.chargeTimer <= 0 || e.z > sz + 2.5) {
            e.chargeState = 'recover';
            e.chargeTimer = e.enraged ? 0.85 : 1.15;
            game.rings.push({ x: e.x, y: 0.4, z: e.z, size: 1, maxSize: 5.5, life: 0.35, maxLife: 0.35, golden: false });
          }
        } else {
          e.z = lerp(e.z, -24, dt * 2.5);
          if (e.chargeTimer <= 0) {
            e.chargeState = 'stalk';
            e.chargeTimer = e.enraged ? 2.1 : 3.0;
          }
        }
      } else if (e.charger) {
        // Crimson Charger rusher: stalks briefly, flashes a red lane, then lunges fast!
        e.chargeTimer -= dt;
        if (e.chargeState === 'stalk') {
          e.z += e.speed * speedUp * dt;
          e.baseX = lerp(e.baseX, sx, dt * 1.4);
          e.x = clamp(e.baseX, -3.6, 3.6);
          if (e.z > -28 && e.chargeTimer <= 0) {
            e.chargeState = 'windup';
            e.chargeTimer = 0.72;
            e.chargeX = clamp(sx, -3.6, 3.6);
            sound.playClang();
          }
        } else if (e.chargeState === 'windup') {
          e.x = lerp(e.x, e.chargeX, dt * 7);
          if (e.chargeTimer <= 0) {
            e.chargeState = 'charge';
            e.chargeTimer = 2.0;
            sound.playLaunch(0.65);
          }
        } else {
          e.z += 15.8 * speedUp * dt;
        }
      } else {
        e.z += e.speed * speedUp * dt;
        e.baseX += (sx - e.baseX) * Math.min(1, dt * (e.brute ? 0.55 : 0.85));
        e.x = clamp(e.baseX + Math.sin(game.time * e.weaveSpd + e.phase) * e.weaveAmp * Math.min(1, Math.max(0, (sz - e.z) / 14)), -3.65, 3.65);
      }

      e.flash = Math.max(0, e.flash - dt * 5);
      e.burn = Math.max(0, e.burn - dt);
      e.droneCd = Math.max(0, e.droneCd - dt);
      if (e.burn > 0 && Math.random() < dt * 10) {
        game._spawnBladeSparks(e.x, e.y + 0.3, e.z, 1);
      }
      if (e.boss && Math.random() < dt * 4) {
        game._spawnDustBurst(e.x, 0.14, e.z - 0.3, 1, [0.75, 0.65, 0.42]);
      }

      // Close-range auto chainsaw sweep
      const dz = sz - e.z, dx = Math.abs(e.x - sx);
      if (r.slashCd <= 0 && !slashed && dz > -0.6 && dz < 3.0 && dx < 1.8 + e.radius * 0.5) {
        slashed = true;
        e.hp -= e.boss ? 1.5 : 2;
        e.flash = 1;
        game._spawnBladeSparks(e.x, 1.1, e.z + 0.5, 10);
        if (e.hp <= 0.001) _killEnemy(game, e, false);
        else e.z -= e.boss ? 1.2 : 2.1;
        continue;
      }

      // Orbiting buzzsaw drones
      if (r.weapon === 'drone' && e.droneCd <= 0) {
        for (let k = 0; k < 2; k++) {
          const a = r.droneA + k * Math.PI;
          const px = sx + Math.cos(a) * 2.5, pz = sz - 2.6 + Math.sin(a) * 1.9;
          if (Math.hypot(px - e.x, pz - e.z) < 1.15 + e.radius * 0.5) {
            e.droneCd = 0.28; e.hp -= 1.2; e.flash = 1;
            game._spawnBladeSparks(e.x, 1.2, e.z, 8);
            if (e.hp <= 0.001) _killEnemy(game, e, false); else sound.playClang();
            break;
          }
        }
        if (e.dead) continue;
      }

      // Enemy reaches player
      if (e.z > sz - 0.65 && Math.abs(e.x - sx) < e.radius + 0.85) {
        if (r.invuln <= 0) {
          r.hp -= e.boss ? 2 : 1;
          r.escaped += 1;
          r.hurtT = 0.55; r.invuln = 0.9;
          game.shakeMag = Math.max(game.shakeMag, 0.62);
          game.punch.fov += 3.5;
          sound.playClang();
          game._spawnWoodChips(sx, 1.2, sz, false, 10);
          game._spawnPopup(sx, 2.4, sz, 'OUCH!', 'fuel');
          const hurt = document.getElementById('rambo-hurt');
          if (hurt) { hurt.classList.remove('go'); void hurt.offsetWidth; hurt.classList.add('go'); }
          if (r.hp <= 0) { r.hp = 0; _updateHUD(game); _defeat(game); return; }
        }
        if (e.boss) { e.z = -20; e.chargeState = 'recover'; e.chargeTimer = 1.0; }
        else { e.dead = true; game._spawnWoodChips(e.x, e.y, e.z, false, 8); }
        _updateHUD(game);
      }
      if (e.z > sz + 5 && !e.boss) r.enemies.splice(i, 1);
    }
    if (slashed) {
      r.slashCd = 0.4; r.slashT = 0.2;
      sound.playSlice(Math.min(10, r.combo + 2), false);
      game.shakeMag = Math.max(game.shakeMag, 0.14);
    }

    // Tears physics (used in cutscene & hits)
    for (let i = r.tears.length - 1; i >= 0; i--) {
      const tr = r.tears[i];
      tr.life -= dt;
      if (tr.life <= 0) { r.tears.splice(i, 1); continue; }
      tr.vy -= 11 * dt;
      tr.x += tr.vx * dt; tr.y += tr.vy * dt; tr.z += tr.vz * dt;
    }

    // Projectiles
    for (let i = r.projectiles.length - 1; i >= 0; i--) {
      const p = r.projectiles[i];
      p.life -= dt;
      if (p.home) {
        let best = null;
        for (const e of r.enemies) if (!e.dead && e.z < p.z && (!best || e.z > best.z)) best = e;
        if (best) p.vx = lerp(p.vx, (best.x - p.x) * 7.5, 1 - Math.exp(-8 * dt));
      }
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.spin += dt * 34;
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
        const hitR = p.kind === 'saw' ? e.radius + 0.72 : p.kind === 'flame' ? e.radius + 0.62 : e.radius + 0.34;
        if (Math.abs(p.x - e.x) < hitR && Math.abs(p.z - e.z) < (e.boss ? 1.9 : 1.32)) {
          p.hitIds.add(e);
          const dmgVal = p.dmg || 1;
          e.hp -= dmgVal;
          e.flash = p.kind === 'flame' ? 0.35 : 1;
          if (p.kind === 'flame') e.burn = 0.4;
          else if (!e.boss) e.z -= p.kind === 'saw' ? 1.15 : 0.45;
          p.pierce -= 1;
          if (e.hp <= 0.001) _killEnemy(game, e, false);
          else if (p.kind !== 'flame') {
            game._spawnBladeSparks(e.x, e.y, e.z, 7);
            game._spawnPopup(e.x + (Math.random() - 0.5) * 0.6, e.y + 1.1, e.z, `-${Math.round(dmgVal * 10) / 10}`, p.gold ? 'gold' : 'fuel');
            sound.playClang();
          }
          if (p.pierce <= 0) {
            r.projectiles.splice(i, 1);
            break;
          }
        }
      }
    }

    // Dynamic chase camera
    const k = 1 - Math.exp(-6.5 * dt);
    game.cam.x = lerp(game.cam.x, game.saw.x * 0.45, k);
    game.cam.y = lerp(game.cam.y, 4.95, k);
    game.cam.z = lerp(game.cam.z, game.saw.z + 9.2, k);
    game.cam.tx = lerp(game.cam.tx, game.saw.x * 0.5, k);
    game.cam.ty = 1.65;
    game.cam.tz = -30;
    game.cam.fov = lerp(game.cam.fov, r.overdriveT > 0 ? 64 : r.dashT > 0 ? 63 : wantFire ? 60 : 57, k);

    _updateHUD(game);
    if (r.timeLeft <= 0) startCutscene(game, false);
  }

  function _defeat(game) {
    const r = game.rambo;
    r.defeated = true;
    const U = (window.Meta && window.Meta.unit) ? window.Meta.unit() : 150;
    r.earned = Math.max(6, Math.round(Math.min(0.5 * U, r.score * 0.14)));
    r.prevBest = game.save.ramboBest || 0;
    game.save.bank += r.earned;
    game.save.ramboBest = Math.max(r.prevBest, r.kills);
    game._persist();
    game._updateHUD();
    r.enemies = []; r.projectiles = []; r.pickups = []; r.tears = [];
    game.boost = 0; game._updateWarp(0);
    game.popupLayer.innerHTML = '';
    if (game.ui.ramboHud) game.ui.ramboHud.classList.add('hidden');
    sound.playFail();
    _showResults(game);
  }

  // Sleek fierce glowing optics face (no ugly blocky teeth!)
  function _drawFierceFace(eng, g, x, y, z, scale = 1.0, kind = 'log', flash = 0) {
    const dark = [0.07, 0.08, 0.12];
    const glow = kind === 'boss' ? [1.0, 0.18, 0.14]
      : kind === 'brute' ? [1.0, 0.62, 0.08]
      : kind === 'gold' ? [0.12, 0.94, 1.0]
      : kind === 'barrel' ? [1.0, 0.35, 0.08]
      : [1.0, 0.24, 0.20];
    const eyeCol = flash > 0.25 ? [1, 1, 1] : glow;
    // Recessed visor slot
    eng.draw(g.box, { pos: [x, y + 0.18 * scale, z], scale: [0.64 * scale, 0.19 * scale, 0.08 * scale], color: dark, unlit: true });
    // Glowing fierce angled slit eyes
    for (const sd of [-1, 1]) {
      eng.draw(g.box, {
        pos: [x + sd * 0.18 * scale, y + 0.18 * scale, z + 0.045 * scale],
        rz: sd * -0.22,
        scale: [0.22 * scale, 0.075 * scale, 0.05 * scale],
        color: eyeCol,
        emissive: eyeCol,
        unlit: true,
      });
      // Aggressive brow ridge
      eng.draw(g.box, {
        pos: [x + sd * 0.18 * scale, y + 0.28 * scale, z + 0.06 * scale],
        rz: sd * -0.32,
        scale: [0.26 * scale, 0.055 * scale, 0.06 * scale],
        color: [0.18, 0.20, 0.26],
        spec: 0.6,
      });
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
      eng.draw(g.sphere, { pos: [ex, ey, z], scale: [0.27 * scale, 0.30 * scale, 0.16 * scale], color: white, unlit: true });
      eng.draw(g.sphere, { pos: [ex + tremble * 0.5, ey - 0.02 * scale, z + 0.06 * scale], scale: [0.11 * scale, 0.11 * scale, 0.11 * scale], color: dark, unlit: true });
      eng.draw(g.box, { pos: [ex, ey + 0.19 * scale, z + 0.04 * scale], rz: sd * -0.45, scale: [0.26 * scale, 0.06 * scale, 0.08 * scale], color: dark, unlit: true });
      eng.draw(g.box, { pos: [ex, ey - 0.20 * scale, z + 0.05 * scale], scale: [0.09 * scale, 0.28 * scale, 0.07 * scale], color: cyanTear, emissive: [0.12, 0.45, 0.7], unlit: true });
    }
    if (!singleEyeSide) {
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

    eng.setBlend('alpha');
    eng.draw(g.plane, { pos: [0, 0.025, cs.sawZ], scale: [2.8, 1, 2.4], tex: game.tex.shadow, unlit: true, alpha: 0.85 });
    eng.draw(g.plane, { pos: [-cs.splitSep, 0.025, -8.5], scale: [2.4, 1, 2.4], tex: game.tex.shadow, unlit: true, alpha: 0.8 });
    eng.draw(g.plane, { pos: [cs.splitSep, 0.025, -8.5], scale: [2.4, 1, 2.4], tex: game.tex.shadow, unlit: true, alpha: 0.8 });
    eng.setBlend('opaque');

    const red = [0.95, 0.16, 0.22];
    game._drawChainsaw(0, cs.sawY, cs.sawZ, cs.sawRx, cs.sawRy, 0, 0.92, skin);
    if (t < 4.2) {
      eng.draw(g.box, { pos: [0, cs.sawY + 0.42, cs.sawZ + 0.05], scale: [1.04, 0.18, 1.15], color: red, spec: 0.3 });
      for (const sd of [-1, 1]) {
        const fl = Math.sin(t * 24 + sd) * 0.24;
        eng.draw(g.box, { pos: [sd * 0.2, cs.sawY + 0.36 + fl * 0.15, cs.sawZ + 0.78], rx: 0.3 + fl, ry: sd * 0.3, scale: [0.15, 0.12, 0.75], color: red });
      }
    }

    const lz = -8.5;
    if (!cs.ripped) {
      const ly = 1.65 + Math.abs(Math.sin(t * 14)) * 0.14;
      for (const sd of [-1, 1]) {
        eng.draw(g.cylFull, { pos: [tremble + sd * 0.46, 0.56, lz], rx: Math.sin(t * 20 + sd) * 0.35, scale: [0.22, 0.95, 0.22], color: stick });
        eng.draw(g.cylFull, { pos: [tremble + sd * 1.12, ly + 0.65, lz], rz: sd * (-0.5 + Math.sin(t * 26 + sd) * 0.45), scale: [0.20, 1.05, 0.20], color: stick });
      }
      eng.draw(g.cylSide, { pos: [tremble, ly, lz], scale: [1.82, 2.25, 1.82], tex: game.tex.barkGold, color: [1, 0.9, 0.55], emissive: [0.2, 0.12, 0.02], spec: 0.35 });
      eng.draw(g.cylCaps, { pos: [tremble, ly, lz], scale: [1.82, 2.25, 1.82], tex: game.tex.ringGold });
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
    const hop = Math.abs(Math.sin(r.runPhase)) * 0.12;
    const bodyY = 1.54 + hop;
    const legSwing = Math.sin(r.runPhase) * 0.56;
    const dark = [0.12, 0.14, 0.20];
    const bootCol = [0.16, 0.17, 0.24];
    const red = [0.95, 0.14, 0.24];
    const steel = [0.74, 0.78, 0.86];
    const gold = [1.0, 0.78, 0.14];
    const cyan = [0.05, 0.90, 1.0];
    const od = r.overdriveT > 0;

    // Ground shadow + sleek tactical laser sight line
    eng.setBlend('alpha');
    eng.draw(g.plane, { pos: [x, 0.025, z], scale: [2.6, 1, 2.2], tex: game.tex.shadow, unlit: true, alpha: 0.82 });
    const laserCol = od ? gold : r.rapidT > 0 ? cyan : [1.0, 0.22, 0.34];
    eng.draw(g.box, { pos: [x + 0.84, 0.04, z - 16], scale: [od ? 0.14 : 0.07, 0.02, 30], color: laserCol, emissive: laserCol, unlit: true, alpha: 0.42 });
    eng.setBlend('opaque');

    // Armored mech-runner legs & boots
    for (const side of [-1, 1]) {
      const sw = side * legSwing;
      const lx = x + side * 0.34;
      eng.draw(g.cylFull, { pos: [lx, 0.76 + hop * 0.5, z + sw * 0.20], rx: sw, scale: [0.22, 0.74, 0.22], color: dark, spec: 0.65 });
      eng.draw(g.box, { pos: [lx, 0.26 + Math.max(0, side * Math.sin(r.runPhase)) * 0.20, z + sw * 0.46 - 0.10], rx: sw * 0.38, scale: [0.32, 0.24, 0.52], color: bootCol, spec: 0.7 });
      eng.draw(g.box, { pos: [lx, 0.58 + hop * 0.4, z + sw * 0.24 - 0.14], scale: [0.20, 0.10, 0.08], color: od ? gold : red, emissive: od ? gold : [0.4, 0.05, 0.08], unlit: true });
    }

    // Sculpted chainsaw hero body
    const sw = r.slashT > 0 ? Math.sin((1 - r.slashT / 0.2) * Math.PI * 2) : 0;
    game._drawChainsaw(x, bodyY, z, 0.08, game.saw.ry + sw * 0.7, game.saw.rz + sw * 0.25, 0.84, skin);

    // Sleek Rambo headband + twin tails
    eng.draw(g.box, { pos: [x, bodyY + 0.38, z + 0.04], scale: [0.96, 0.13, 1.06], color: red, spec: 0.35, rim: 0.35, rimColor: [1, 0.5, 0.5] });
    for (const side of [-1, 1]) {
      const flutter = Math.sin(game.time * 18 + side) * 0.24;
      eng.draw(g.box, { pos: [x + side * 0.18, bodyY + 0.35 + flutter * 0.15, z + 0.72], rx: 0.30 + flutter, ry: side * 0.28, scale: [0.12, 0.09, 0.68], color: red });
    }

    // Brass ammo bandolier
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      eng.draw(g.cylFull, {
        pos: [x - 0.32 + t * 0.88, bodyY + 0.26 - t * 0.42, z - 0.56],
        rz: 0.45, scale: [0.08, 0.20, 0.08], color: gold, spec: 0.9,
      });
    }

    // Weapon mounts
    const gx = x + 0.84, gy = bodyY - 0.10, gz = z - 0.44 + r.gunRecoil;
    const drawGun = (gxx, gyy, gzz, flip) => {
      eng.draw(g.cylFull, { pos: [gxx, gyy, gzz + 0.32], rx: Math.PI / 2, scale: [0.50, 0.72, 0.50], color: dark, spec: 0.85, shininess: 60 });
      eng.draw(g.box, { pos: [gxx + 0.28 * flip, gyy - 0.06, gzz + 0.34], scale: [0.24, 0.34, 0.42], color: od ? gold : red, spec: 0.65 });
      for (let i = 0; i < 6; i++) {
        const a = r.gunAngle * flip + (i / 6) * Math.PI * 2;
        eng.draw(g.cylFull, {
          pos: [gxx + Math.cos(a) * 0.16, gyy + Math.sin(a) * 0.16, gzz - 0.56],
          rx: Math.PI / 2, scale: [0.085, 1.44, 0.085],
          color: od ? gold : (i % 2 === 0 ? steel : dark),
          emissive: od ? [0.4, 0.25, 0] : [0, 0, 0],
          spec: 0.95, shininess: 85,
        });
      }
      eng.draw(g.cylFull, { pos: [gxx, gyy, gzz - 0.98], rx: Math.PI / 2, scale: [0.44, 0.12, 0.44], color: od ? gold : steel, spec: 0.9 });
    };

    let muzzles = [[gx, gy, gz - 1.52]];
    if (r.weapon === 'flame') {
      eng.draw(g.cylFull, { pos: [x + 0.52, bodyY + 0.18, z + 0.55], scale: [0.34, 0.85, 0.34], color: [0.95, 0.24, 0.10], spec: 0.8 });
      eng.draw(g.cylFull, { pos: [x + 0.14, bodyY + 0.18, z + 0.60], scale: [0.34, 0.85, 0.34], color: [0.98, 0.42, 0.10], spec: 0.8 });
      eng.draw(g.cylFull, { pos: [gx, gy, gz - 0.35], rx: Math.PI / 2, scale: [0.28, 1.5, 0.28], color: dark, spec: 0.8 });
      eng.draw(g.cylFull, { pos: [gx, gy, gz - 1.12], rx: Math.PI / 2, scale: [0.42, 0.28, 0.42], color: [1.0, 0.45, 0.1], emissive: [0.7, 0.25, 0.02], spec: 0.8 });
      eng.setBlend('add');
      const pf = 0.46 + Math.sin(game.time * 30) * 0.08;
      eng.drawBillboard(gx, gy, gz - 1.3, pf, pf, { tex: game.tex.fireGlow, alpha: 0.9 });
      eng.setBlend('opaque');
      muzzles = [[gx, gy, gz - 1.9]];
    } else if (r.weapon === 'dual') {
      drawGun(gx, gy, gz, 1);
      drawGun(x - 0.84, gy, gz, -1);
      muzzles = [[gx, gy, gz - 1.52], [x - 0.84, gy, gz - 1.52]];
    } else {
      drawGun(gx, gy, gz, 1);
    }

    if (r.muzzleT > 0 && r.weapon !== 'flame') {
      eng.setBlend('add');
      for (const m of muzzles) {
        const s = (od ? 2.5 : 1.75) + Math.random() * 0.55;
        eng.drawBillboard(m[0], m[1], m[2], s, s, { tex: game.tex.fireGlow, alpha: 0.95 });
      }
      eng.setBlend('opaque');
    }
    if (r.slashT > 0) {
      const k = r.slashT / 0.2;
      eng.setBlend('add');
      eng.drawBillboard(x, 1.3, z - 1.5, 4.0 * (1.3 - k * 0.3), 2.6, { tex: game.tex.fireGlow, color: [0.2, 0.95, 1.0], alpha: 0.88 * k });
      eng.setBlend('opaque');
    }
    if (r.dashT > 0) {
      eng.setBlend('add');
      eng.drawBillboard(x, bodyY, z + 0.3, 3.6, 2.8, { tex: game.tex.glow, color: [0.1, 0.9, 1.0], alpha: 0.65 });
      eng.setBlend('opaque');
    }
    if (r.hurtT > 0) {
      eng.setBlend('add');
      eng.drawBillboard(x, bodyY, z, 3.4, 3.4, { tex: game.tex.glow, color: [1.0, 0.2, 0.2], alpha: 0.52 * (r.hurtT / 0.55) });
      eng.setBlend('opaque');
    }
  }

  function _drawHpBar(eng, g, x, y, z, hp, maxHp, width = 1.45, col = [1.0, 0.26, 0.32]) {
    const frac = clamp(hp / maxHp, 0, 1);
    eng.draw(g.box, { pos: [x, y, z], scale: [width + 0.1, 0.16, 0.08], color: [0.06, 0.08, 0.14], unlit: true });
    if (frac > 0.01) {
      eng.draw(g.box, {
        pos: [x - (1 - frac) * width * 0.5, y, z + 0.05],
        scale: [width * frac, 0.10, 0.06],
        color: col, emissive: col, unlit: true,
      });
    }
  }

  function drawEntities(game) {
    const r = game.rambo;
    if (!r || game.state === 'rambo_cutscene') return;
    const eng = game.engine;
    const g = eng.geo;

    // Ground shadows & Boss charge telegraph lane!
    eng.setBlend('alpha');
    for (const e of r.enemies) {
      const ss = e.boss ? 3.4 : e.brute ? 2.4 : 1.9;
      eng.draw(g.plane, { pos: [e.x, 0.02, e.z], scale: [ss, 1, ss], tex: game.tex.shadow, unlit: true, alpha: 0.72 });
      if ((e.boss || e.charger) && e.chargeState === 'windup') {
        const pulse = 0.42 + 0.38 * Math.sin(game.time * 32);
        const wLane = e.boss ? 2.9 : 1.65;
        eng.draw(g.box, { pos: [e.chargeX, 0.05, e.z + 15], scale: [wLane, 0.03, 30], color: [1.0, 0.12, 0.24], emissive: [1.0, 0.12, 0.24], unlit: true, alpha: pulse });
      }
    }
    for (const p of r.pickups) {
      eng.draw(g.plane, { pos: [p.x, 0.025, p.z], scale: [1.7, 1, 1.7], tex: game.tex.shadow, unlit: true, alpha: 0.55 });
    }
    eng.setBlend('opaque');

    // Road powerup pickups
    for (const p of r.pickups) {
      const bob = Math.sin(p.phase) * 0.18;
      const col = p.kind === 'heal' ? [0.10, 0.96, 0.46]
        : p.kind === 'rapid' ? [0.05, 0.90, 1.0]
        : p.kind === 'nuke' ? [1.0, 0.18, 0.52]
        : [1.0, 0.78, 0.08];
      eng.draw(g.box, { pos: [p.x, p.y + bob, p.z], rx: p.phase * 0.6, ry: p.phase, scale: [0.68, 0.68, 0.68], color: col, emissive: [col[0] * 0.6, col[1] * 0.6, col[2] * 0.6], spec: 0.95 });
      eng.setBlend('add');
      eng.drawBillboard(p.x, p.y + bob, p.z, 2.1, 2.1, { tex: game.tex.glow, color: col, alpha: 0.48 });
      eng.setBlend('opaque');
    }

    // Horde enemies
    const darkIron = [0.22, 0.25, 0.32];
    const bronze = [0.72, 0.48, 0.20];
    const legCol = [0.24, 0.22, 0.18];
    for (const e of r.enemies) {
      const sprint = Math.sin(game.time * (e.boss ? 7.5 : e.brute ? 8.5 : 11.5) + e.phase);
      const bob = Math.abs(sprint) * (e.boss ? 0.16 : 0.12);
      const ey = e.y + bob;
      const tilt = Math.cos(game.time * 9 + e.phase) * 0.09;
      const sc = e.boss ? 1.55 : e.brute ? 1.24 : e.golden ? 1.12 : 1.0;

      for (const sd of [-1, 1]) {
        eng.draw(g.cylFull, {
          pos: [e.x + sd * 0.28 * sc, 0.38 * sc + bob * 0.4, e.z + sd * sprint * 0.18 * sc],
          rx: sd * sprint * 0.68, scale: [0.13 * sc, 0.66 * sc, 0.13 * sc], color: legCol,
        });
      }

      if (e.barrel) {
        game._drawLog(e.x, ey, e.z, 1.5, 0.48, false, e.flash, 0, 0, Math.PI / 2, false, e.flash, true);
      } else {
        const len = e.boss ? 2.18 : e.brute ? 1.66 : e.charger ? 1.42 : e.golden ? 1.52 : 1.28;
        const rad = e.boss ? 0.88 : e.brute ? 0.56 : e.charger ? 0.44 : e.golden ? 0.48 : 0.40;
        const bodyCol = (e.golden || e.boss) ? [1, 0.88, 0.48] : e.charger ? [0.95, 0.22, 0.26] : e.brute ? [0.56, 0.44, 0.34] : [0.78, 0.64, 0.48];
        const em = e.burn > 0 ? [0.9, 0.32, 0.06] : e.flash > 0.1 ? [0.98, 0.55, 0.25] : (e.charger ? [0.42, 0.04, 0.08] : ((e.golden || e.boss) ? [0.22, 0.14, 0.02] : [0, 0, 0]));
        eng.draw(g.cylSide, {
          pos: [e.x, ey, e.z], rz: tilt, scale: [rad * 2, len, rad * 2],
          tex: (e.golden || e.boss) ? game.tex.barkGold : game.tex.bark,
          color: bodyCol, emissive: em, spec: (e.golden || e.boss || e.charger) ? 0.55 : 0.2,
        });
        eng.draw(g.cylCaps, {
          pos: [e.x, ey, e.z], rz: tilt, scale: [rad * 2, len, rad * 2],
          tex: (e.golden || e.boss) ? game.tex.ringGold : game.tex.ring,
        });

        // Armored bands for Brutes & King Timber
        if (e.brute || e.boss) {
          const bandCol = e.boss ? [0.25, 0.28, 0.36] : bronze;
          for (const bo of [-0.35, 0.35]) {
            eng.draw(g.cylSide, {
              pos: [e.x, ey + bo * len, e.z], rz: tilt,
              scale: [rad * 2.12, 0.18 * sc, rad * 2.12],
              color: e.flash > 0.2 ? [1, 0.9, 0.7] : bandCol, spec: 0.85,
            });
          }
          // Shoulder pauldrons on brute/boss
          for (const sd of [-1, 1]) {
            eng.draw(g.box, { pos: [e.x + sd * rad * 1.15, ey + 0.25 * sc, e.z], rz: sd * -0.25, scale: [0.28 * sc, 0.34 * sc, 0.44 * sc], color: darkIron, spec: 0.8 });
          }
        }
        if (e.boss) {
          eng.draw(g.cylFull, { pos: [e.x, ey + 1.28, e.z], scale: [0.92, 0.36, 0.92], color: [1, 0.78, 0.12], spec: 0.95 });
        }
      }

      _drawFierceFace(eng, g, e.x, ey, e.z + (e.boss ? 0.88 : e.brute ? 0.56 : e.barrel ? 0.50 : 0.42), e.boss ? 1.5 : e.brute ? 1.12 : 0.92, e.kind, e.flash);

      // World-space micro-HP bar on multi-HP enemies
      if (e.maxHp > 1 && !e.boss) {
        _drawHpBar(eng, g, e.x, ey + (e.brute ? 1.22 : 1.05), e.z + 0.2, e.hp, e.maxHp, e.brute ? 1.45 : 1.2, e.golden ? [1, 0.82, 0.15] : [1, 0.46, 0.12]);
      }
    }

    // Tears (cutscene/effects)
    for (const tr of r.tears) {
      eng.draw(g.sphere, {
        pos: [tr.x, tr.y, tr.z], scale: [tr.size * 1.3, tr.size * 1.6, tr.size * 1.1],
        color: [0.25, 0.88, 1.0], emissive: [0.15, 0.5, 0.8], unlit: true,
      });
    }

    // Projectiles
    for (const p of r.projectiles) {
      if (p.kind === 'saw') {
        const bodyCol = p.gold ? [1.0, 0.82, 0.18] : [0.05, 0.88, 1.0];
        const bladeEm = p.gold ? [0.65, 0.42, 0.05] : [0.12, 0.55, 0.72];
        eng.draw(g.box, { pos: [p.x, p.y, p.z], ry: p.spin, scale: [0.24, 0.18, 1.48], color: [0.92, 0.96, 1.0], spec: 0.95, shininess: 85, emissive: bladeEm });
        eng.draw(g.box, { pos: [p.x, p.y, p.z], ry: p.spin + Math.PI / 2, scale: [0.20, 0.15, 1.06], color: bodyCol, spec: 0.75 });
      } else if (p.kind === 'flame') {
        const k = 1 - p.life / p.maxLife, sz = (0.95 + k * 2.65);
        eng.setBlend('add');
        eng.drawBillboard(p.x, p.y, p.z, sz, sz, { tex: game.tex.fireGlow, color: k < 0.4 ? [1.0, 0.85, 0.35] : [1.0, 0.36, 0.06], alpha: 0.78 * (1 - k * 0.6) });
        eng.setBlend('opaque');
      } else {
        eng.draw(g.box, { pos: [p.x, p.y, p.z], scale: [0.13, 0.13, 1.35], color: [1.0, 0.94, 0.42], emissive: [1.0, 0.58, 0.12], unlit: true });
      }
    }
  }

  function drawDrones(game) {
    const r = game.rambo;
    if (!r || r.weapon !== 'drone' || game.state !== 'rambo') return;
    const eng = game.engine, g = eng.geo;
    for (let k = 0; k < 2; k++) {
      const a = r.droneA + k * Math.PI;
      const x = game.saw.x + Math.cos(a) * 2.5, z = game.saw.z - 2.6 + Math.sin(a) * 1.9;
      eng.draw(g.cylFull, { pos: [x, 1.15, z], scale: [1.28, 0.10, 1.28], ry: a * 6, color: [0.85, 0.9, 1.0], spec: 0.95, shininess: 90, emissive: [0.15, 0.25, 0.48] });
      eng.draw(g.cylFull, { pos: [x, 1.15, z], scale: [0.46, 0.22, 0.46], color: [0.68, 0.32, 1.0], spec: 0.8 });
      for (let t = 0; t < 8; t++) {
        const ta = a * 6 + t * Math.PI / 4;
        eng.draw(g.box, { pos: [x + Math.cos(ta) * 0.65, 1.15, z + Math.sin(ta) * 0.65], ry: -ta, scale: [0.16, 0.14, 0.12], color: [1, 1, 1], spec: 0.9 });
      }
      eng.setBlend('add');
      eng.drawBillboard(x, 1.15, z, 2.3, 2.3, { tex: game.tex.glow, color: [0.65, 0.35, 1.0], alpha: 0.38 });
      eng.setBlend('opaque');
    }
  }

  window.RamboMode = { WEAPONS, weaponUnlocked, nextUnlock, start, stop, startCutscene, skipCutscene, setWeapon, triggerDash, drawDrones, pointerDown, pointerMove, pointerUp, update, drawHero, drawEntities };
})();
