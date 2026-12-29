// Meta-progression: crates (gacha), key chests, daily bounties, login streak, next-world teaser, blade trails.
// Everything here is presentation + save data; gameplay hooks are tiny calls from game.js.
(function () {
  const { SAW_SKINS, TRAILS, BIOMES, BIOME_ORDER, WORLD_SIZE, WORLD_INFO, biomeKeyForLevel } = window.GameData;
  const sound = window.soundEngine;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const rint = (a, b) => Math.floor(rnd(a, b + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
  // ---- trusted clock: the host server's Date header beats the (editable) device clock
  let clockOffset = 0, clockTrusted = false;
  const now = () => Date.now() + clockOffset;
  async function syncClock() {
    try {
      if (!/^https?:/.test(location.protocol)) return;
      const r = await fetch(location.href.split('#')[0], { method: 'HEAD', cache: 'no-store' });
      const d = r.headers.get('date');
      if (d) { clockOffset = new Date(d).getTime() - Date.now(); clockTrusted = true; }
    } catch (e) { /* offline / file:// -> device clock with rollback guard */ }
    guardClock();
    if (G) render();
  }
  // If the clock was wound back, freeze crate timers by the rewound amount (no free instant-opens, no punishment either)
  function guardClock() {
    if (!G) return;
    const s = G.save, t = now();
    if (s.lastSeen && t < s.lastSeen - 120000) {
      const back = s.lastSeen - t;
      (s.crates || []).forEach((c) => { if (c) c.readyAt += back; });
      s.lastSeen = t;
    }
    s.lastSeen = Math.max(s.lastSeen || 0, t);
    if (s.streak && s.streak.last && dayDiff(s.streak.last, today()) < 0) s.streak.last = today();   // rewound calendar
    G._persist();
  }
  const today = () => new Date(now()).toLocaleDateString('en-CA');
  const dayDiff = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);

  const CRATES = {
    wood: { name: 'Wood Crate', icon: '📦', ms: 30 * 60e3, rolls: 1, odds: { coin: 70, rare: 25, epic: 5, legendary: 0 }, coins: [0.4, 0.9] },
    iron: { name: 'Iron Crate', icon: '🧰', ms: 60 * 60e3, rolls: 1, odds: { coin: 48, rare: 34, epic: 15, legendary: 3 }, coins: [1.2, 2.4] },
    gold: { name: 'Gold Crate', icon: '👑', ms: 3 * 60 * 60e3, rolls: 2, odds: { coin: 28, rare: 32, epic: 28, legendary: 12 }, coins: [3.5, 7] },
  };
  // Economy unit U = what a casual player earns per cleared level at their current upgrade level.
  // All side-income (crates, chests, streaks) is expressed in U so it stays a fixed ~10-30% of income at every stage.
  const UPGRADE_STEPS = 28;
  function unit() {
    const up = (G && G.save.upgrades) || {};
    const f = Object.values(up).reduce((a, b) => a + (b || 0), 0) / UPGRADE_STEPS;
    return Math.round(140 * (1 + 2.6 * Math.min(1, f)));
  }
  const SKIP_COINS = { wood: 0.4, iron: 1.2, gold: 3.5 };   // x unit
  const RARITY_COL = { common: '#9fb3d9', rare: '#4aa8ff', epic: '#b45cff', legendary: '#ffb521' };

  const STREAK = [
    { d: 1, label: '1 level of logs', icon: '🪵', units: 1 },
    { d: 2, label: '2 levels of logs', icon: '🪵', units: 2 },
    { d: 3, label: 'Rambo Boost', icon: '🔥', booster: 'rambo' },
    { d: 4, label: 'Iron Crate', icon: '🧰', crate: 'iron' },
    { d: 5, label: '4 levels of logs', icon: '💰', units: 4 },
    { d: 6, label: 'Gold Crate', icon: '👑', crate: 'gold' },
    { d: 7, label: 'MAGMA SAW', icon: '🌋', skin: 'lava' },
  ];

  const TASKS = [
    { id: 'logs',    text: 'Slice 150 logs',               goal: 150, mode: 'add' },
    { id: 'clear',   text: 'Clear 4 levels',               goal: 4,   mode: 'add' },
    { id: 'quad',    text: 'Hit a Quad Shred (4X bonus)',  goal: 1,   mode: 'add' },
    { id: 'chain',   text: 'Reach a x12 chain',            goal: 12,  mode: 'max' },
    { id: 'stars',   text: 'Earn 6 stars',                 goal: 6,   mode: 'add' },
    { id: 'perfect', text: 'Get a Perfect clear',          goal: 1,   mode: 'add' },
    { id: 'rambo',   text: 'Play Rambo Mode 2 times',      goal: 2,   mode: 'add', needsRambo: true },
  ];

  let G = null, ui = {}, lastTick = 0, streakShown = false;

  // ---------------- save helpers ----------------
  function ensureSave(game) {
    const s = game.save;
    if (!Array.isArray(s.crates)) s.crates = [null, null, null];
    while (s.crates.length < 3) s.crates.push(null);
    if (!Array.isArray(s.trails)) s.trails = ['none'];
    if (!s.trail) s.trail = 'none';
    if (!s.boosters) s.boosters = { rambo: 0 };
    if (!s.streak) s.streak = { day: 0, last: '', claimed: '' };
    if (!s.daily || s.daily.date !== today()) s.daily = newDaily(game);
    if (!s.keyChests) s.keyChests = {};
    if (typeof s.xp !== 'number') s.xp = 0;
    if (typeof s.rank !== 'number') s.rank = 1;
    if (typeof s.winStreak !== 'number') s.winStreak = 0;
    if (typeof s.bestStreak !== 'number') s.bestStreak = 0;
    if (typeof s.shields !== 'number') s.shields = 0;
    if (typeof s.spinTokens !== 'number') s.spinTokens = 0;
    if (typeof s.spinDay !== 'string') s.spinDay = '';
    if (typeof s.gemsTotal !== 'number') s.gemsTotal = 0;
  }

  // ---------------- Rank XP Track, Win Streak & Lucky Spin ----------------
  const RANK_TITLES = [
    { min: 1, name: 'Sapling', icon: '🌱' },
    { min: 2, name: 'Twig Cutter', icon: '🪓' },
    { min: 3, name: 'Chopper', icon: '🪵' },
    { min: 5, name: 'Timber Ace', icon: '⚡' },
    { min: 7, name: 'Blade Master', icon: '🗡️' },
    { min: 10, name: 'Forest King', icon: '👑' },
    { min: 14, name: 'Mythic Saw', icon: '🔥' },
  ];
  const rankMeta = (r) => {
    let cur = RANK_TITLES[0];
    for (const t of RANK_TITLES) if (r >= t.min) cur = t;
    return cur;
  };
  const xpForRank = (r) => Math.round(180 + (r - 1) * 140 + Math.pow(Math.max(0, r - 1), 1.35) * 40);
  const spinAvailable = () => !!(G && (G.save.spinDay !== today() || (G.save.spinTokens || 0) > 0));

  function rankRewardFor(r) {
    if (r % 4 === 0) return { type: 'crate', crate: 'gold' };
    if (r % 3 === 0) return { type: 'spin' };
    if (r % 2 === 0) return { type: 'crate', crate: 'iron' };
    return { type: 'coin', amount: Math.round(unit() * (1.2 + r * 0.25)), rarity: 'rare' };
  }

  function addXP(game, amount) {
    ensureSave(game);
    const s = game.save;
    s.xp += Math.max(0, Math.round(amount));
    const leveled = [];
    while (s.xp >= xpForRank(s.rank)) {
      s.xp -= xpForRank(s.rank);
      s.rank += 1;
      const rw = rankRewardFor(s.rank);
      if (rw.type === 'spin') s.spinTokens += 1;
      else if (rw.type === 'shield') s.shields += 1;
      else grant(rw);
      leveled.push({ rank: s.rank, title: rankMeta(s.rank), reward: rw });
    }
    return { leveled, xpGain: Math.round(amount), xp: s.xp, need: xpForRank(s.rank), rank: s.rank };
  }

  function streakMultPct(streak) { return streak <= 1 ? 0 : Math.min(50, (streak - 1) * 10); }

  function rewardLabel(rw) {
    if (!rw) return '';
    if (rw.type === 'coin') return `+${rw.amount} Logs`;
    if (rw.type === 'crate') return `${CRATES[rw.crate].icon} ${CRATES[rw.crate].name}`;
    if (rw.type === 'spin') return '🎡 +1 Free Spin';
    if (rw.type === 'shield') return '🛡️ Streak Shield';
    if (rw.type === 'booster') return '🔥 Rambo Boost';
    return 'Bonus!';
  }

  function renderPostRunBar(cardEl, info) {
    if (!cardEl || !G) return;
    let host = cardEl.querySelector('.retention-box');
    if (!host) {
      host = el('div', 'retention-box');
      const anchor = cardEl.querySelector('.btn-start, .btn-retry');
      if (anchor) cardEl.insertBefore(host, anchor);
      else cardEl.appendChild(host);
    }
    const s = G.save, need = xpForRank(s.rank), pct = Math.min(100, Math.round((s.xp / need) * 100));
    const rm = rankMeta(s.rank);
    const xpGain = info && info.xpGain ? `+${info.xpGain} XP` : '';
    const lvTag = info && info.leveled && info.leveled.length
      ? `<div class="ret-lvup">🎉 RANK ${s.rank} ${rm.icon} ${rm.name}! (${rewardLabel(info.leveled[info.leveled.length - 1].reward)})</div>` : '';
    const streakLine = s.winStreak > 0
      ? `<span class="ret-chip fire">🔥 ${s.winStreak} Streak${s.winStreak > 1 ? ` (+${streakMultPct(s.winStreak)}%)` : ''}</span>`
      : `<span class="ret-chip">Win to start a 🔥 Streak</span>`;
    const shieldLine = s.shields > 0 ? `<span class="ret-chip shield">🛡️ ${s.shields}</span>` : '';
    const spinLine = spinAvailable() ? `<span class="ret-chip spin">🎡 Spin Ready!</span>` : '';
    host.innerHTML = `${lvTag}
      <div class="ret-row">
        <span class="ret-rank">${rm.icon} Rank ${s.rank} · ${rm.name}</span>
        <span class="ret-xp">${xpGain}</span>
      </div>
      <div class="ret-bar"><i style="width:${pct}%"></i></div>
      <div class="ret-meta">${s.xp}/${need} XP to next reward · ${streakLine} ${shieldLine} ${spinLine}</div>`;
    if (info && info.leveled && info.leveled.length) {
      setTimeout(() => { confetti(cardEl.parentElement || document.body, 36); sound.playBonusSlice && sound.playBonusSlice(5); }, 350);
    }
  }

  function showRankTrack() {
    ensureSave(G);
    const s = G.save, need = xpForRank(s.rank), pct = Math.min(100, Math.round((s.xp / need) * 100));
    const rm = rankMeta(s.rank);
    const rows = Array.from({ length: 6 }, (_, i) => {
      const r = Math.max(1, s.rank - 1) + i;
      const t = rankMeta(r), rw = rankRewardFor(r);
      const done = r <= s.rank, next = r === s.rank + 1;
      return `<div class="rank-row ${done ? 'done' : ''} ${next ? 'next' : ''}">
        <span class="rr-num">${t.icon} Lv.${r}</span>
        <span class="rr-name">${t.name}</span>
        <span class="rr-rw">${done ? '✓' : rewardLabel(rw)}</span>
      </div>`;
    }).join('');
    const o = overlay(`<div class="meta-card"><div class="modal-ribbon win-ribbon">🏆 TIMBER RANK</div>
      <div class="rank-hero">
        <div class="rh-icon">${rm.icon}</div>
        <div class="rh-mid">
          <b>Rank ${s.rank} · ${rm.name}</b>
          <div class="ret-bar big"><i style="width:${pct}%"></i></div>
          <small>${s.xp} / ${need} XP · Best Streak 🔥 ${s.bestStreak} · 💎 ${s.gemsTotal}</small>
        </div>
      </div>
      <div class="rank-stats">
        <div><span>🔥</span><b>${s.winStreak}</b><small>Streak</small></div>
        <div><span>🛡️</span><b>${s.shields}</b><small>Shields</small></div>
        <div><span>🎡</span><b>${(s.spinTokens || 0) + (s.spinDay !== today() ? 1 : 0)}</b><small>Spins</small></div>
      </div>
      <div class="rank-list">${rows}</div>
      <button class="btn btn-start" id="rk-spin"><span class="btn-shine"></span><span>🎡 OPEN LUCKY WHEEL</span></button>
      <button class="btn btn-ghost" id="rk-close">CLOSE</button></div>`);
    o.querySelector('#rk-close').onclick = () => { sound.playClick(); o.remove(); };
    o.querySelector('#rk-spin').onclick = () => { sound.playClick(); o.remove(); showSpinWheel(); };
  }

  // ---------------- Interactive Canvas Lucky Spin Wheel ----------------
  function showSpinWheel() {
    ensureSave(G);
    const s = G.save;
    const isFree = s.spinDay !== today();
    const tokens = s.spinTokens || 0;
    const canSpin = isFree || tokens > 0;
    const U = unit();
    const slices = [
      { label: `+${Math.round(U * 1.2)}`, sub: 'LOGS', col: '#ffd23f', txt: '#0f1d4a', it: { type: 'coin', amount: Math.round(U * 1.2), rarity: 'common' } },
      { label: 'WOOD', sub: 'CRATE', col: '#ff8a3d', txt: '#fff', it: { type: 'crate', crate: 'wood' } },
      { label: 'SHIELD', sub: 'STREAK', col: '#2ee6f6', txt: '#0f1d4a', it: { type: 'shield' } },
      { label: `+${Math.round(U * 2.5)}`, sub: 'LOGS', col: '#25d46b', txt: '#0f1d4a', it: { type: 'coin', amount: Math.round(U * 2.5), rarity: 'rare' } },
      { label: 'RAMBO', sub: 'BOOST', col: '#ff3d8a', txt: '#fff', it: { type: 'booster', booster: 'rambo' } },
      { label: 'IRON', sub: 'CRATE', col: '#7c9cff', txt: '#fff', it: { type: 'crate', crate: 'iron' } },
      { label: `+${Math.round(U * 4.5)}`, sub: 'JACKPOT', col: '#ffd23f', txt: '#0f1d4a', it: { type: 'coin', amount: Math.round(U * 4.5), rarity: 'epic' } },
      { label: 'GOLD', sub: 'CRATE', col: '#b45cff', txt: '#fff', it: { type: 'crate', crate: 'gold' } },
    ];
    const o = overlay(`<div class="meta-card wheel-card"><div class="modal-ribbon shop-ribbon">🎡 LUCKY SPIN</div>
      <div class="wheel-sub">${isFree ? 'Daily FREE spin ready!' : tokens > 0 ? `${tokens} Spin Token${tokens > 1 ? 's' : ''} ready!` : 'Earn spins from 3★ clears & Rank-Ups'}</div>
      <div class="wheel-wrap">
        <div class="wheel-pin">▼</div>
        <canvas id="lucky-wheel-cv" width="320" height="320"></canvas>
      </div>
      <div id="wheel-res" class="wheel-res"></div>
      <button class="btn btn-start" id="wh-spin" ${canSpin ? '' : 'disabled'}><span class="btn-shine"></span><span>${isFree ? 'SPIN FREE!' : tokens > 0 ? 'USE SPIN TOKEN' : 'COME BACK TOMORROW'}</span></button>
      <button class="btn btn-ghost" id="wh-close">CLOSE</button></div>`);

    const cv = o.querySelector('#lucky-wheel-cv'), ctx = cv.getContext('2d');
    const N = slices.length, arc = (Math.PI * 2) / N;
    let angle = -Math.PI / 2 - arc / 2, spinning = false, lastTickIdx = -1;

    const drawWheel = (ang) => {
      ctx.clearRect(0, 0, 320, 320);
      ctx.save();
      ctx.translate(160, 160);
      ctx.rotate(ang);
      for (let i = 0; i < N; i++) {
        const a0 = i * arc, sl = slices[i];
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 146, a0, a0 + arc);
        ctx.closePath();
        ctx.fillStyle = sl.col;
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#0f1d4a';
        ctx.stroke();

        ctx.save();
        ctx.rotate(a0 + arc / 2);
        ctx.textAlign = 'right';
        ctx.fillStyle = sl.txt;
        ctx.font = '400 18px "Titan One", "Fredoka", sans-serif';
        ctx.fillText(sl.label, 130, -2);
        ctx.font = '700 11px "Fredoka", sans-serif';
        ctx.fillText(sl.sub, 130, 14);
        ctx.restore();
      }
      ctx.beginPath(); ctx.arc(0, 0, 146, 0, Math.PI * 2); ctx.lineWidth = 8; ctx.strokeStyle = '#0f1d4a'; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = '#0f1d4a'; ctx.stroke();
      ctx.fillStyle = '#ff3d8a'; ctx.font = '400 18px "Titan One", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('★', 0, 1);
      ctx.restore();
    };
    drawWheel(angle);

    o.querySelector('#wh-close').onclick = () => { if (!spinning) { sound.playClick(); o.remove(); } };
    const spinBtn = o.querySelector('#wh-spin'), resEl = o.querySelector('#wheel-res');
    spinBtn.onclick = () => {
      if (spinning || !spinAvailable()) return;
      spinning = true;
      spinBtn.disabled = true;
      if (s.spinDay !== today()) s.spinDay = today();
      else s.spinTokens = Math.max(0, (s.spinTokens || 0) - 1);
      persist(); render();

      const weights = [26, 20, 14, 16, 10, 8, 4, 2];
      const tot = weights.reduce((a, b) => a + b, 0);
      let pickR = Math.random() * tot, winIdx = 0;
      for (let i = 0; i < weights.length; i++) { if ((pickR -= weights[i]) < 0) { winIdx = i; break; } }

      const startAng = angle;
      const targetSliceCenter = winIdx * arc + arc / 2;
      const finalMod = ((-Math.PI / 2) - targetSliceCenter) % (Math.PI * 2);
      let delta = finalMod - (startAng % (Math.PI * 2));
      if (delta <= 0) delta += Math.PI * 2;
      const totalRot = Math.PI * 2 * 6 + delta;
      const dur = 4200, t0 = performance.now();

      const step = (ts) => {
        const k = Math.min(1, (ts - t0) / dur);
        const eased = 1 - Math.pow(1 - k, 4);
        angle = startAng + totalRot * eased;
        drawWheel(angle);
        const norm = (((-Math.PI / 2) - angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
        const idx = Math.floor(norm / arc) % N;
        if (idx !== lastTickIdx) { lastTickIdx = idx; sound.playClick(); }
        if (k < 1) { requestAnimationFrame(step); return; }

        spinning = false;
        const win = slices[winIdx];
        if (win.it.type === 'shield') { s.shields = (s.shields || 0) + 1; persist(); }
        else grant(win.it);
        sound.playVictory && sound.playVictory();
        confetti(o, 42);
        resEl.textContent = `WON: ${rewardLabel(win.it.type === 'shield' ? { type: 'shield' } : win.it)}!`;
        const leftFree = s.spinDay !== today(), leftTok = s.spinTokens || 0;
        spinBtn.disabled = !(leftFree || leftTok > 0);
        spinBtn.querySelector('span:last-child').textContent = leftFree ? 'SPIN FREE!' : leftTok > 0 ? `SPIN AGAIN (${leftTok})` : 'COME BACK TOMORROW';
        render();
      };
      requestAnimationFrame(step);
    };
  }
  function newDaily(game) {
    const d = today();
    let h = 0; for (const c of d) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const pool = TASKS.filter((t) => !t.needsRambo || game.save.ramboUnlocked);
    const chosen = [];
    while (chosen.length < 3) { h = (h * 1103515245 + 12345) >>> 0; const t = pool[(h >>> 8) % pool.length]; if (!chosen.includes(t)) chosen.push(t); }
    return { date: d, tasks: chosen.map((t) => ({ id: t.id, prog: 0 })), chestClaimed: false };
  }
  const persist = () => G && G._persist();

  // ---------------- loot ----------------
  function rollRarity(odds) {
    const tot = odds.coin + odds.rare + odds.epic + odds.legendary;
    let r = Math.random() * tot;
    for (const k of ['coin', 'rare', 'epic', 'legendary']) { if ((r -= odds[k]) < 0) return k; }
    return 'coin';
  }
  function lootPool(rarity) {
    const s = G.save;
    const skins = SAW_SKINS.filter((k) => k.src !== 'streak' && k.id !== 'classic' && (k.rarity || 'common') === rarity && !s.unlocked.includes(k.id)).map((k) => ({ type: 'skin', id: k.id, rarity }));
    const trails = TRAILS.filter((t) => t.id !== 'none' && t.rarity === rarity && !s.trails.includes(t.id)).map((t) => ({ type: 'trail', id: t.id, rarity }));
    return skins.concat(trails);
  }
  function rollItem(crateKey) {
    const c = CRATES[crateKey];
    let rar = rollRarity(c.odds);
    const U = unit();
    const coinAmt = () => Math.round(U * rnd(c.coins[0], c.coins[1]));
    // pity: a rare+ at least every 8 crate rolls, an epic+ at least every 24 (no endless dry streaks)
    const pity = G.save.pity || (G.save.pity = { rare: 0, epic: 0 });
    pity.rare++; pity.epic++;
    if (pity.epic >= 24) rar = 'epic'; else if (pity.rare >= 8 && rar === 'coin') rar = 'rare';
    if (rar === 'coin') return { type: 'coin', amount: Math.random() < 0.06 ? coinAmt() * 2 : coinAmt(), rarity: 'common' };
    // fall back down if the pool is exhausted
    const order = ['legendary', 'epic', 'rare'];
    for (let i = order.indexOf(rar); i < order.length; i++) { const p = lootPool(order[i]); if (p.length) { const it = pick(p); if (order[i] !== 'rare') pity.epic = 0; pity.rare = 0; return it; } }
    return { type: 'coin', amount: coinAmt(), rarity: 'common' };
  }
  function grant(item) {
    const s = G.save;
    if (item.type === 'coin') s.bank += item.amount;
    else if (item.type === 'skin') { if (!s.unlocked.includes(item.id)) s.unlocked.push(item.id); }
    else if (item.type === 'trail') { if (!s.trails.includes(item.id)) s.trails.push(item.id); }
    else if (item.type === 'crate') addCrate(item.crate, true);
    else if (item.type === 'booster') s.boosters[item.booster] = (s.boosters[item.booster] || 0) + 1;
    persist(); G._updateHUD();
  }
  function itemView(it) {
    if (it.type === 'coin') return { icon: '🪵', name: `+${it.amount} Logs`, sub: 'COIN HAUL', rarity: it.rarity || 'common' };
    if (it.type === 'crate') return { icon: CRATES[it.crate].icon, name: CRATES[it.crate].name, sub: 'ADDED TO SLOTS', rarity: it.crate === 'gold' ? 'epic' : 'rare' };
    if (it.type === 'booster') return { icon: '🔥', name: 'Rambo Boost', sub: 'NEXT LEVEL START', rarity: 'rare' };
    if (it.type === 'trail') { const t = TRAILS.find((x) => x.id === it.id); return { icon: t.icon, name: t.name + ' Trail', sub: it.rarity.toUpperCase() + ' TRAIL', rarity: it.rarity }; }
    const k = SAW_SKINS.find((x) => x.id === it.id);
    const rgb = (a) => `rgb(${a.map((v) => Math.round(v * 255)).join(',')})`;
    return { swatch: `<div class="skin-swatch" style="--shell:${rgb(k.body)};--trim:${rgb(k.trim)};--handle:${rgb(k.handle)};--blade:${rgb(k.blade)};--cap:${rgb(k.accent)}"><span class="sw-handle"></span><span class="sw-body"></span><span class="sw-bar"></span><span class="sw-eye"></span><span class="sw-cap"></span></div>`, name: k.name + ' Saw', sub: (k.rarity || 'common').toUpperCase() + ' SKIN', rarity: k.rarity || 'common' };
  }
  function cardHtml(it, extra = '') {
    const v = itemView(it);
    return `<div class="loot-card r-${v.rarity} ${extra}"><div class="loot-art">${v.swatch || v.icon}</div><div class="loot-name">${v.name}</div><div class="loot-sub">${v.sub}</div></div>`;
  }

  // ---------------- crates ----------------
  function addCrate(type, quiet) {
    const s = G.save;
    const i = s.crates.findIndex((c) => !c);
    if (i < 0) { const sc = Math.round(SKIP_COINS[type] * unit()); s.bank += sc; toast(`Slots full! ${CRATES[type].icon} → +${sc} logs`); persist(); return -1; }
    s.crates[i] = { type, readyAt: now() + CRATES[type].ms };
    persist();
    if (!quiet) toast(`${CRATES[type].icon} ${CRATES[type].name} added!`);
    render();
    return i;
  }
  function fmt(ms) {
    const t = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
  }
  function toast(text) {
    const t = el('div', 'meta-toast', text);
    G.popupLayer.appendChild(t);
    setTimeout(() => t.remove(), 2400);
  }
  function overlay(inner, cls = '', dismissable = true) {
    const o = el('section', 'modal-backdrop meta-overlay ' + cls, inner);
    o.style.zIndex = 70;
    if (dismissable) {
      o.addEventListener('click', (e) => {
        if (e.target === o) { sound.playClick(); o.remove(); }
      });
    }
    document.getElementById('game-root').appendChild(o);
    return o;
  }
  function confetti(o, n = 36) {
    const cols = ['#ff3d8a', '#ffd23f', '#2ee6f6', '#25d46b', '#b45cff'];
    for (let i = 0; i < n; i++) {
      const c = el('i', 'cf'); c.style.left = rnd(5, 95) + '%'; c.style.background = pick(cols);
      c.style.animationDelay = rnd(0, 0.5) + 's'; c.style.setProperty('--dx', rnd(-90, 90) + 'px');
      o.appendChild(c); setTimeout(() => c.remove(), 2600);
    }
  }

  // Opens a crate (or any list of pre-rolled items) with a gacha reveal
  function openGacha(crateKey, items, onDone, titleText) {
    const c = CRATES[crateKey];
    const o = overlay(`<div class="meta-card gacha">
      <div class="gacha-title">${titleText || c.name}</div>
      <div class="gacha-crate">${c.icon}</div>
      <div class="gacha-hint">TAP TO OPEN</div>
      <div class="gacha-items"></div>
      <button class="btn btn-start gacha-collect hidden"><span class="btn-shine"></span><span>COLLECT</span></button>
    </div>`, '', false);
    const crate = o.querySelector('.gacha-crate'), hint = o.querySelector('.gacha-hint'), box = o.querySelector('.gacha-items'), btn = o.querySelector('.gacha-collect');
    let stage = 0;
    const collect = () => {
      if (stage !== 2) return;
      stage = 3;
      sound.playClick();
      items.forEach(grant);
      o.remove(); render();
      if (onDone) onDone();
    };
    const reveal = () => {
      if (stage) return; stage = 1;
      hint.textContent = '';
      crate.classList.add('shake');
      sound.playClick();
      setTimeout(() => {
        crate.classList.remove('shake'); crate.classList.add('burst'); setTimeout(() => { crate.style.display = 'none'; }, 520);
        sound.playExplosion && sound.playExplosion();
        confetti(o, 30);
        items.forEach((it, i) => setTimeout(() => {
          const rar = itemView(it).rarity;
          box.insertAdjacentHTML('beforeend', cardHtml(it, 'pop'));
          sound.playBonusSlice(rar === 'legendary' ? 5 : rar === 'epic' ? 4 : rar === 'rare' ? 3 : 1);
          if (rar === 'legendary' || rar === 'epic') confetti(o, 40);
          if (i === items.length - 1) setTimeout(() => { stage = 2; btn.classList.remove('hidden'); }, 450);
        }, 500 + i * 650));
      }, 900);
    };
    crate.addEventListener('click', reveal);
    o.addEventListener('click', (e) => { if (e.target === o) { if (stage === 0) reveal(); else if (stage === 2) collect(); } });
    btn.addEventListener('click', collect);
  }

  function openSlot(i) {
    const slot = G.save.crates[i];
    if (!slot) return;
    const left = slot.readyAt - now();
    if (left > 0) { sound.playClang && sound.playClang(); toast(`${CRATES[slot.type].icon} unlocking… ${fmt(left)}`); return; }
    const c = CRATES[slot.type];
    const items = [];
    for (let k = 0; k < c.rolls; k++) {
      let it = rollItem(slot.type);
      items.push(it);
    }
    // never show the same unique item twice in one crate
    const seen = new Set();
    for (let k = 0; k < items.length; k++) { const key = items[k].type + items[k].id; if (items[k].id && seen.has(key)) items[k] = { type: 'coin', amount: Math.round(unit() * rnd(c.coins[0], c.coins[1])), rarity: 'common' }; seen.add(key); }
    G.save.crates[i] = null; persist();
    render();
    openGacha(slot.type, items);
  }

  // ---------------- key chest pick (every 3 levels) ----------------
  function chestRewards(lv) {
    const base = Math.round(unit() * 0.8);
    const rolls = [];
    const make = () => {
      const r = Math.random();
      if (r < 0.50) return { type: 'coin', amount: Math.round(base * rnd(0.8, 1.6)), rarity: 'common' };
      if (r < 0.70) return { type: 'crate', crate: 'wood' };
      if (r < 0.82) return { type: 'crate', crate: 'iron' };
      if (r < 0.86) return { type: 'crate', crate: 'gold' };
      if (r < 0.94) { const p = lootPool('rare'); if (p.length) return pick(p); }
      if (r < 0.985) { const p = lootPool('epic'); if (p.length) return pick(p); }
      return { type: 'coin', amount: Math.round(base * 3), rarity: 'epic' };
    };
    for (let i = 0; i < 3; i++) rolls.push(make());
    return rolls;
  }
  function showChestPick(done) {
    const lv = G.save.pendingChest || 3;
    const rewards = chestRewards(lv);
    const o = overlay(`<div class="meta-card chestpick">
      <div class="gacha-title">🔑 KEY CHEST!</div>
      <div class="gacha-hint">Pick one — the others stay closed forever…</div>
      <div class="chest-row">${[0, 1, 2].map((i) => `<button class="chest" data-i="${i}"><span class="chest-lid">🎁</span><span class="chest-reveal"></span></button>`).join('')}</div>
      <button class="btn btn-start gacha-collect hidden"><span class="btn-shine"></span><span>NICE!</span></button>
    </div>`, '', false);
    const chests = [...o.querySelectorAll('.chest')], btn = o.querySelector('.gacha-collect');
    let chosen = -1, readyClose = false;
    const finishChest = () => { sound.playClick(); o.remove(); G.save.pendingChest = 0; persist(); render(); if (done) done(); };
    const fillReveal = (b, it) => { const v = itemView(it); b.querySelector('.chest-reveal').innerHTML = `<span class="cr-art">${v.swatch ? '🪚' : v.icon}</span><span class="cr-name">${v.name}</span>`; b.classList.add('open', 'r-' + v.rarity); };
    chests.forEach((b) => b.addEventListener('click', () => {
      if (chosen >= 0) return;
      chosen = +b.dataset.i;
      sound.playClick(); b.classList.add('shake');
      setTimeout(() => {
        b.classList.remove('shake');
        fillReveal(b, rewards[chosen]); b.classList.add('picked');
        sound.playBonusSlice(4); confetti(o, 36);
        grant(rewards[chosen]);
        // near-miss: peek at what the other two held
        chests.forEach((o2, i) => { if (i !== chosen) setTimeout(() => { fillReveal(o2, rewards[i]); o2.classList.add('missed'); sound.playClick(); }, 600 + (i === 0 ? 0 : 380)); });
        setTimeout(() => { readyClose = true; btn.classList.remove('hidden'); }, 1500);
      }, 550);
    }));
    o.addEventListener('click', (e) => { if (e.target === o && readyClose) finishChest(); });
    btn.addEventListener('click', finishChest);
  }
  function hasPendingChest() { return !!(G && G.save.pendingChest); }

  // ---------------- daily bounties + streak ----------------
  function taskDef(id) { return TASKS.find((t) => t.id === id); }
  function dailyDone() { return G.save.daily.tasks.every((t) => t.prog >= taskDef(t.id).goal); }
  function event(game, type, val = 1) {
    G = game; ensureSave(game);
    let dirty = false;
    for (const t of game.save.daily.tasks) {
      if (t.id !== type) continue;
      const d = taskDef(t.id);
      const before = t.prog;
      t.prog = d.mode === 'max' ? Math.max(t.prog, val) : t.prog + val;
      t.prog = Math.min(t.prog, d.goal);
      if (before < d.goal && t.prog >= d.goal) { toast(`🎯 Bounty done: ${d.text}`); if (dailyDone()) toast('🏆 All bounties done! Claim your Golden Chest'); }
      dirty = true;
    }
    if (dirty) { persist(); render(); }
  }
  function showBounties() {
    const s = G.save, all = dailyDone();
    const rows = s.daily.tasks.map((t) => { const d = taskDef(t.id); const pct = Math.round(100 * t.prog / d.goal); const done = t.prog >= d.goal;
      return `<div class="bounty ${done ? 'done' : ''}"><div class="b-text">${done ? '✅' : '🎯'} ${d.text}</div><div class="b-bar"><i style="width:${pct}%"></i></div><div class="b-num">${t.prog}/${d.goal}</div></div>`; }).join('');
    const o = overlay(`<div class="meta-card"><div class="modal-ribbon shop-ribbon">🎯 LUMBERJACK BOUNTIES</div>
      ${rows}
      <div class="b-chest ${all && !s.daily.chestClaimed ? 'ready' : ''}">👑<div>Golden Timber Chest<small>${s.daily.chestClaimed ? 'Claimed today — see you tomorrow!' : all ? 'Ready!' : 'Finish all 3 to unlock'}</small></div></div>
      <button class="btn btn-start" id="b-claim" ${all && !s.daily.chestClaimed ? '' : 'disabled'}><span class="btn-shine"></span><span>${s.daily.chestClaimed ? 'CLAIMED' : 'OPEN CHEST'}</span></button>
      <button class="btn btn-ghost" id="b-close">CLOSE</button></div>`);
    o.querySelector('#b-close').onclick = () => { sound.playClick(); o.remove(); };
    o.querySelector('#b-claim').onclick = () => {
      if (!all || s.daily.chestClaimed) return;
      s.daily.chestClaimed = true; persist(); o.remove(); render();
      const items = [rollItem('gold'), rollItem('gold')];
      openGacha('gold', items, null, '🏆 GOLDEN TIMBER CHEST');
    };
  }
  function streakInfo() {
    const st = G.save.streak, t = today();
    if (st.claimed === t) return { claimable: false, day: st.day };
    let day;
    if (!st.last) day = 1;
    else {
      const gap = dayDiff(st.last, t);
      day = gap <= 1 ? st.day + 1 : Math.max(1, st.day);   // missing days only pauses / steps back, never wipes
      if (day > 7) day = 1;
    }
    return { claimable: true, day };
  }
  function showStreak() {
    const info = streakInfo(), cur = info.claimable ? info.day : G.save.streak.day;
    const tiles = STREAK.map((r) => `<div class="s-tile ${r.d < cur || (r.d === cur && !info.claimable) ? 'got' : ''} ${r.d === cur && info.claimable ? 'today' : ''}"><small>DAY ${r.d}</small><span>${r.icon}</span><b>${r.label}</b></div>`).join('');
    const o = overlay(`<div class="meta-card"><div class="modal-ribbon win-ribbon">🔥 7-DAY STREAK</div>
      <div class="s-grid">${tiles}</div>
      <p class="modal-tip">Miss a day? No wipe — you just step back, never to zero.</p>
      <button class="btn btn-start" id="s-claim" ${info.claimable ? '' : 'disabled'}><span class="btn-shine"></span><span>${info.claimable ? 'CLAIM DAY ' + info.day : 'COME BACK TOMORROW'}</span></button>
      <button class="btn btn-ghost" id="s-close">CLOSE</button></div>`);
    o.querySelector('#s-close').onclick = () => { sound.playClick(); o.remove(); };
    o.querySelector('#s-claim').onclick = () => {
      if (!info.claimable) return;
      const r = STREAK[info.day - 1], st = G.save.streak;
      st.day = info.day; st.last = today(); st.claimed = today(); persist();
      o.remove();
      let it;
      if (r.units) it = { type: 'coin', amount: Math.round(r.units * unit()), rarity: 'common' };
      else if (r.booster) it = { type: 'booster', booster: r.booster };
      else if (r.crate) it = { type: 'crate', crate: r.crate };
      else it = G.save.unlocked.includes(r.skin) ? { type: 'coin', amount: unit() * 6, rarity: 'legendary' } : { type: 'skin', id: r.skin, rarity: 'legendary' };
      openGacha('iron', [it], null, `🔥 DAY ${info.day} REWARD`);
    };
  }

  function showSettings() {
    const o = overlay(`<div class="meta-card"><div class="modal-ribbon shop-ribbon">⚙️ SETTINGS</div>
      <button class="btn btn-menu settings-row" id="st-sound"><span class="btn-shine"></span><span>🔊 SOUND ON / OFF</span></button>
      <button class="btn btn-menu settings-row" id="st-tut"><span class="btn-shine"></span><span>🎓 REPLAY TUTORIAL</span></button>
      <button class="btn btn-menu settings-row" id="st-quality"><span class="btn-shine"></span><span id="st-q-label"></span></button>
      <button class="btn btn-menu settings-row" id="st-backup"><span class="btn-shine"></span><span>💾 BACKUP / RESTORE SAVE</span></button>
      <button class="btn btn-ghost settings-row" id="st-reset">🗑 RESET ALL PROGRESS</button>
      <p class="modal-tip" id="st-note">Erases levels, logs, skins, upgrades, crates and streaks.</p>
      <button class="btn btn-ghost" id="st-close">CLOSE</button></div>`);
    o.querySelector('#st-close').onclick = () => { sound.playClick(); o.remove(); };
    o.querySelector('#st-sound').onclick = () => { G.ui.muteBtn.click(); };
    o.querySelector('#st-tut').onclick = () => { sound.playClick(); o.remove(); if (window.Tutorial) window.Tutorial.replay(); };
    const ql = () => { o.querySelector('#st-q-label').textContent = '🎞 GRAPHICS: ' + ({ auto: 'AUTO', high: 'HIGH', low: 'BATTERY SAVER' })[G.save.quality || 'auto']; };
    ql();
    o.querySelector('#st-quality').onclick = () => { const order = ['auto', 'high', 'low']; G.save.quality = order[(order.indexOf(G.save.quality || 'auto') + 1) % 3]; persist(); G.applyQuality(); sound.playClick(); ql(); };
    o.querySelector('#st-backup').onclick = () => { sound.playClick(); showBackup(); };
    const rb = o.querySelector('#st-reset'); let armed = 0, timer = 0;
    rb.onclick = () => {
      if (!armed) {
        armed = 1; rb.textContent = '⚠️ TAP AGAIN TO ERASE EVERYTHING'; rb.style.background = '#ff3d6e'; rb.style.color = '#fff';
        timer = setTimeout(() => { armed = 0; rb.textContent = '🗑 RESET ALL PROGRESS'; rb.style.background = ''; rb.style.color = ''; }, 4000);
        return;
      }
      clearTimeout(timer);
      try { localStorage.removeItem('chainsaw_cut_save_v2'); } catch (e) {}
      G._persist = () => {};
      location.reload();
    };
  }

  const SAVE_KEY = 'chainsaw_cut_save_v2';
  function encodeSave() { return 'CSC1.' + btoa(unescape(encodeURIComponent(JSON.stringify(G.save)))); }
  function decodeSave(code) {
    const c = code.trim();
    if (!c.startsWith('CSC1.')) throw new Error('Not a Chainsaw Cut backup code');
    const obj = JSON.parse(decodeURIComponent(escape(atob(c.slice(5)))));
    if (typeof obj !== 'object' || obj === null || typeof obj.bank !== 'number' || typeof obj.level !== 'number') throw new Error('Backup looks damaged');
    return obj;
  }
  function showBackup() {
    const o = overlay(`<div class="meta-card"><div class="modal-ribbon shop-ribbon">💾 SAVE BACKUP</div>
      <p class="modal-tip">Progress lives on this device. Copy your code somewhere safe (notes, chat) to restore it later or move to a new phone.</p>
      <textarea id="bk-code" class="bk-code" rows="4" spellcheck="false"></textarea>
      <div class="btn-row"><button class="btn btn-menu" id="bk-copy"><span class="btn-shine"></span><span>COPY</span></button><button class="btn btn-menu" id="bk-file"><span class="btn-shine"></span><span>DOWNLOAD</span></button></div>
      <button class="btn btn-ghost settings-row" id="bk-restore">⬆ RESTORE FROM CODE ABOVE</button>
      <p class="modal-tip" id="bk-msg"></p><button class="btn btn-ghost" id="bk-close">CLOSE</button></div>`);
    const ta = o.querySelector('#bk-code'), msg = o.querySelector('#bk-msg');
    ta.value = encodeSave();
    o.querySelector('#bk-close').onclick = () => { sound.playClick(); o.remove(); };
    o.querySelector('#bk-copy').onclick = async () => { ta.select(); try { await navigator.clipboard.writeText(ta.value); msg.textContent = 'Copied!'; } catch (e) { document.execCommand && document.execCommand('copy'); msg.textContent = 'Selected — press copy.'; } };
    o.querySelector('#bk-file').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ta.value], { type: 'text/plain' })); a.download = 'chainsaw-cut-save.txt'; a.click(); };
    o.querySelector('#bk-restore').onclick = () => {
      try {
        const obj = decodeSave(ta.value);
        localStorage.setItem(SAVE_KEY, JSON.stringify(obj));
        G._persist = () => {}; msg.textContent = 'Restored! Reloading…'; setTimeout(() => location.reload(), 600);
      } catch (e) { msg.textContent = '⚠ ' + e.message; }
    };
  }

  // ---------------- title UI ----------------
  function build(game) {
    G = game; ensureSave(game);
    const title = document.getElementById('title-screen');
    const sel = title.querySelector('.level-selector');
    ui.bar = el('div', 'next-world'); sel.after(ui.bar);
    ui.crates = el('div', 'crate-dock'); title.appendChild(ui.crates);
    const svgSpin = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4"/></svg>';
    const svgRank = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4a2 2 0 0 1-2-2V5h4M18 9h2a2 2 0 0 0 2-2V5h-4M6 4h12v5a6 6 0 0 1-12 0V4zM12 15v4M8 20h8"/></svg>';
    const svgGoal = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>';
    const svgFire = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2c.5 4.5-3 6-3 10a4 4 0 0 0 8 0c0-2-1-3.5-2-5-.5 2-2 2.5-2 2.5S15 6 12 2z"/></svg>';
    const svgGear = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1.02 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
    ui.tools = el('div', 'meta-tools',
      `<button id="title-spin-btn" class="round-meta spin-btn" aria-label="Lucky Spin" title="Lucky Spin">${svgSpin}<small>SPIN</small><span class="notif-dot hidden" id="spin-dot"></span></button>` +
      `<button id="title-rank-btn" class="round-meta" aria-label="Rank Track" title="Rank Track">${svgRank}<small>RANK</small></button>` +
      `<button id="title-daily-btn" class="round-meta" aria-label="Bounties" title="Bounties">${svgGoal}<small>GOALS</small><span class="notif-dot hidden" id="daily-dot"></span></button>` +
      `<button id="title-streak-btn" class="round-meta" aria-label="Streak" title="Daily Streak">${svgFire}<small>DAILY</small><span class="notif-dot hidden" id="streak-dot"></span></button>` +
      `<button id="title-settings-btn" class="round-meta" aria-label="Settings" title="Settings">${svgGear}<small>OPTS</small></button>`
    );
    ui.tools.querySelector('#title-settings-btn').onclick = () => { sound.unlock(); sound.playClick(); showSettings(); };
    ui.tools.querySelector('#title-spin-btn').onclick = () => { sound.unlock(); sound.playClick(); showSpinWheel(); };
    ui.tools.querySelector('#title-rank-btn').onclick = () => { sound.unlock(); sound.playClick(); showRankTrack(); };
    title.appendChild(ui.tools);
    ui.row = ui.tools;
    ui.tools.querySelector('#title-daily-btn').onclick = () => { sound.unlock(); sound.playClick(); showBounties(); };
    ui.tools.querySelector('#title-streak-btn').onclick = () => { sound.unlock(); sound.playClick(); showStreak(); };
    ui.rankPill = el('button', 'title-rank-pill');
    ui.rankPill.onclick = () => { sound.unlock(); sound.playClick(); showRankTrack(); };
    title.appendChild(ui.rankPill);
    render();
    syncClock(); setInterval(syncClock, 5 * 60e3);
    setInterval(tick, 1000);
    setTimeout(onTitle, 600);
  }
  function render() {
    if (!G || !ui.bar) return;
    ensureSave(G);
    const s = G.save;
    // next world teaser
    const lv = Math.max(1, s.level), inW = (lv - 1) % WORLD_SIZE, away = WORLD_SIZE - inW;
    const nk = biomeKeyForLevel(lv + WORLD_SIZE - inW), ck = biomeKeyForLevel(lv);
    const near = away <= 3;
    ui.bar.innerHTML = `<div class="nw-track">${Array.from({ length: WORLD_SIZE }, (_, i) => `<i class="${i < inW ? 'on' : i === inW ? 'now' : ''}"></i>`).join('')}</div>
      <div class="nw-text">${WORLD_INFO[nk].icon} ${away === 1 ? '<b>1 level</b>' : `<b>${away} levels</b>`} to ${near ? BIOMES[nk].name : 'the next world'}</div>`;
    // crate slots with clear labels, distinct icons, and progress fill
    const tierIcons = { wood: '📦', iron: '🛡️', gold: '👑' };
    ui.crates.innerHTML = s.crates.map((c, i) => {
      if (!c) return `<div class="crate-slot empty"><span>＋</span></div>`;
      const def = CRATES[c.type];
      const left = c.readyAt - now(), rdy = left <= 0;
      const pct = rdy ? 100 : Math.max(4, Math.min(100, Math.round((1 - left / def.ms) * 100)));
      return `<button class="crate-slot ${rdy ? 'ready' : ''} t-${c.type}" data-i="${i}" title="${def.name}">
        <span class="cs-icon">${tierIcons[c.type] || def.icon}</span>
        <span class="cs-tier">${c.type.toUpperCase()}</span>
        <small class="cs-time">${rdy ? 'OPEN!' : fmt(left)}</small>
        <i class="cs-prog" style="width:${pct}%"></i>
      </button>`;
    }).join('');
    ui.crates.querySelectorAll('button').forEach((b) => { b.onclick = () => { sound.unlock(); openSlot(+b.dataset.i); }; });
    // dots
    const dd = ui.row.querySelector('#daily-dot'), sd = ui.row.querySelector('#streak-dot'), spd = ui.row.querySelector('#spin-dot');
    dd.classList.toggle('hidden', !(dailyDone() && !s.daily.chestClaimed));
    sd.classList.toggle('hidden', !streakInfo().claimable);
    if (spd) spd.classList.toggle('hidden', !spinAvailable());
    if (ui.rankPill) {
      const rm = rankMeta(s.rank), need = xpForRank(s.rank), pct = Math.min(100, Math.round((s.xp / need) * 100));
      ui.rankPill.innerHTML = `<span class="rp-top">${rm.icon} <b>Lv.${s.rank}</b> ${s.winStreak > 1 ? `· 🔥${s.winStreak}` : ''}</span><span class="rp-bar"><i style="width:${pct}%"></i></span>`;
    }
  }
  function tick() {
    if (!G || !ui.crates) return;
    if (!clockTrusted) guardClock();
    const t = document.getElementById('title-screen');
    if (t && t.classList.contains('hidden')) return;
    render();
  }
  function onTitle() {
    if (!G) return;
    render();
    if (!streakShown && G.save.tutorialDone && streakInfo().claimable) { streakShown = true; setTimeout(() => { if (G.state === 'title' && document.querySelector('.meta-overlay') === null && document.getElementById('map-screen').classList.contains('hidden')) showStreak(); }, 700); }
    if (hasPendingChest()) setTimeout(() => { if (G.state === 'title' && !document.querySelector('.meta-overlay')) showChestPick(); }, 900);
  }

  // ---------------- game hooks ----------------
  function crateForRun(chain, perfect) {
    let tier = chain >= 20 ? 'gold' : chain >= 12 ? 'iron' : chain >= 7 ? 'wood' : null;
    if (perfect && tier === 'wood') tier = 'iron';
    if (perfect && !tier) tier = 'wood';
    return tier;
  }
  function onChain(game) {
    G = game;
    if (game.runMaxChain >= 7 && !game._frenzyBanner) { game._frenzyBanner = true; game._showComboBanner('📦 ASMR FRENZY! CRATE INCOMING', true); }
  }
  function onLevelComplete(game, info) {
    G = game; ensureSave(game);
    const s = game.save;
    event(game, 'clear', 1);
    event(game, 'logs', info.logs);
    event(game, 'stars', info.stars);
    event(game, 'chain', info.chain);
    if (info.perfect) event(game, 'perfect', 1);
    if (info.tier >= 4) event(game, 'quad', 1);

    // Hot Win Streak multiplier + periodic Streak Crate & Shield rewards!
    s.winStreak = (s.winStreak || 0) + 1;
    s.bestStreak = Math.max(s.bestStreak || 0, s.winStreak);
    const pct = streakMultPct(s.winStreak);
    const streakBonus = pct > 0 ? Math.round((game.lastEarned || 0) * pct / 100) : 0;
    if (s.winStreak % 3 === 0) { addCrate('iron', true); toast(`🔥 ${s.winStreak}-WIN STREAK! Bonus Iron Crate!`); }
    if (s.stats.cleared % 5 === 0) { s.shields = (s.shields || 0) + 1; toast(`🛡️ Streak Shield earned!`); }

    // Spin Token earned on 3-star clears!
    let spinEarned = false;
    if (info.stars >= 3) { s.spinTokens = (s.spinTokens || 0) + 1; spinEarned = true; }

    // Track gems + grant Rank XP
    s.gemsTotal = (s.gemsTotal || 0) + (info.gems || 0);
    const xpGain = 55 + info.logs * 3 + info.stars * 25 + (info.gems || 0) * 30 + (info.perfect ? 45 : 0);
    const xpRes = addXP(game, xpGain);

    const tier = crateForRun(info.chain, info.perfect);
    let crate = null;
    if (tier) { addCrate(tier, true); crate = tier; }
    if (info.level % 3 === 0 && !s.keyChests[info.level]) { s.keyChests[info.level] = 1; s.pendingChest = info.level; }
    persist(); render();
    return Object.assign({ crate, chest: info.level % 3 === 0, streak: s.winStreak, streakBonus, spinEarned }, xpRes);
  }

  function onRunFail(game, info) {
    G = game; ensureSave(game);
    const s = game.save;
    let note = '';
    if (s.winStreak > 1) {
      if (s.shields > 0) {
        s.shields -= 1;
        note = `🛡️ Shield saved your 🔥${s.winStreak} streak!`;
      } else {
        note = `🔥${s.winStreak} streak lost`;
        s.winStreak = 0;
      }
    } else {
      s.winStreak = 0;
    }
    s.gemsTotal = (s.gemsTotal || 0) + ((info && info.gems) || 0);
    const xpRes = addXP(game, 18 + ((info && info.logs) || 0) * 2 + ((info && info.gems) || 0) * 20);
    persist(); render();
    return Object.assign({ note }, xpRes);
  }
  function trailTick(game, dt) {
    const s = game.save; if (!s.trail || s.trail === 'none') return;
    if (game.state !== 'flying' && game.state !== 'sliding') return;
    game._trailCd = (game._trailCd || 0) - dt; if (game._trailCd > 0) return;
    game._trailCd = 0.018;
    const t = TRAILS.find((x) => x.id === s.trail); if (!t) return;
    const col = t.color === 'rainbow' ? hsv((game.time * 0.9) % 1) : t.color;
    for (let i = 0; i < 2; i++) game.particles.push({ kind: 'spark', x: game.saw.x + rnd(-0.2, 0.2), y: game.saw.y + 0.5 + rnd(-0.2, 0.2), z: game.saw.z + rnd(0, 0.6), vx: rnd(-0.8, 0.8), vy: rnd(0, 1.2), vz: rnd(1, 3), size: rnd(0.3, 0.5), color: col, life: 0.5, maxLife: 0.5, grav: 0 });
  }
  function hsv(h) { const i = Math.floor(h * 6), f = h * 6 - i, q = 1 - f; return [[1, f, 0], [q, 1, 0], [0, 1, f], [0, q, 1], [f, 0, 1], [1, 0, q]][i % 6]; }
  function applyBooster(game) {
    ensureSave(game);
    if (game.save.boosters.rambo > 0) {
      game.save.boosters.rambo -= 1; persist();
      game.chain = Math.max(game.chain, 8); game.chainTimer = game.chainWindow();
      game._showComboBanner('🔥 RAMBO BOOST! CHAIN x8', true);
    }
  }
  function renderTrails(game, grid) {
    G = game; ensureSave(game);
    grid.appendChild(el('div', 'trail-title', '✨ BLADE TRAILS'));
    TRAILS.forEach((t) => {
      const owned = game.save.trails.includes(t.id), active = game.save.trail === t.id;
      const cost = t.cost || 0;
      const canBuy = !owned && cost > 0 && game.save.bank >= cost;
      const card = el('button', 'skin-card trail-card' + (active ? ' active' : '') + (!owned && !canBuy ? ' locked' : ''));
      card.dataset.rarity = t.rarity;
      card.innerHTML = `<div class="skin-swatch">${t.icon}</div><div class="skin-name">${t.name}</div><div class="skin-status">${active ? 'EQUIPPED' : owned ? 'SELECT' : cost > 0 ? `🪵 ${cost}` : '📦 CRATES'}</div>`;
      card.onclick = () => {
        sound.unlock();
        if (owned) {
          game.save.trail = t.id; sound.playClick(); persist(); game._renderSkinsDrawer();
        } else if (cost > 0 && game.save.bank >= cost) {
          game.save.bank -= cost;
          game.save.trails.push(t.id);
          game.save.trail = t.id;
          sound.playFinishCross();
          persist(); game._updateHUD(); game._renderSkinsDrawer();
        } else {
          sound.playFail();
          game._shake(card);
        }
      };
      grid.appendChild(card);
    });
  }

  window.Meta = { unit, now, init: build, render, onTitle, event, onChain, onLevelComplete, onRunFail, renderPostRunBar, showRankTrack, showSpinWheel, trailTick, applyBooster, renderTrails, showChestPick, hasPendingChest, addCrate, CRATES, ensureSave };
})();
