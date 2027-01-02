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
    wood: { name: 'Wood Crate', icon: '📦', ms: 30 * 60e3, rolls: 1, odds: { coin: 55, rare: 35, epic: 10, legendary: 0 }, coins: [0.6, 1.2] },
    iron: { name: 'Iron Crate', icon: '🧰', ms: 60 * 60e3, rolls: 1, odds: { coin: 35, rare: 40, epic: 20, legendary: 5 }, coins: [1.3, 2.4] },
    gold: { name: 'Gold Crate', icon: '👑', ms: 3 * 60 * 60e3, rolls: 2, odds: { coin: 15, rare: 32, epic: 35, legendary: 18 }, coins: [2.8, 4.8] },
  };
  // Economy unit U = real average payout per cleared stage at player's maxLevel + upgrades.
  // Keeps chests, wheel prizes, daily bounties & streaks tightly aligned with live stage earnings.
  const UPGRADE_STEPS = 28;
  function unit() {
    const lv = Math.max(1, (G && G.save.maxLevel) || 1);
    const up = (G && G.save.upgrades) || {};
    const f = Object.values(up).reduce((a, b) => a + (b || 0), 0) / UPGRADE_STEPS;
    return Math.round((115 + Math.min(lv, 40) * 26) * (1 + 0.55 * Math.min(1, f)));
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

  function streakMultPct(streak) { return streak <= 1 ? 0 : Math.min(25, (streak - 1) * 5); }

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
      ? `<div class="ret-lvup">RANK ${s.rank} · ${rm.name.toUpperCase()} (${rewardLabel(info.leveled[info.leveled.length - 1].reward)})</div>` : '';
    const chips = [];
    if (s.winStreak > 0) chips.push(`<span class="ret-chip fire">${s.winStreak} Streak${s.winStreak > 1 ? ` +${streakMultPct(s.winStreak)}%` : ''}</span>`);
    if (s.shields > 0) chips.push(`<span class="ret-chip shield">${s.shields} Shield${s.shields > 1 ? 's' : ''}</span>`);
    if (spinAvailable()) chips.push(`<span class="ret-chip spin">Spin Ready</span>`);
    host.innerHTML = `${lvTag}
      <div class="ret-row">
        <span class="ret-rank">${rm.icon} Rank ${s.rank} · ${rm.name}</span>
        <span class="ret-xp">${xpGain}</span>
      </div>
      <div class="ret-bar"><i style="width:${pct}%"></i></div>
      <div class="ret-meta"><span>${s.xp}/${need} XP</span>${chips.length ? `<span class="ret-chips">${chips.join('')}</span>` : ''}</div>`;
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
      { label: `+${Math.round(U * 1.2)}`, sub: 'LOGS', col: '#f2b830', txt: '#2c1706', it: { type: 'coin', amount: Math.round(U * 1.2), rarity: 'common' } },
      { label: 'WOOD', sub: 'CHEST', col: '#7c4a24', txt: '#fff5e0', it: { type: 'crate', crate: 'wood' } },
      { label: 'SHIELD', sub: 'STREAK', col: '#3d6e82', txt: '#fff5e0', it: { type: 'shield' } },
      { label: `+${Math.round(U * 2.5)}`, sub: 'LOGS', col: '#228b4d', txt: '#fff9eb', it: { type: 'coin', amount: Math.round(U * 2.5), rarity: 'rare' } },
      { label: 'BOOST', sub: 'RAMBO', col: '#b83c2d', txt: '#fff5e0', it: { type: 'booster', booster: 'rambo' } },
      { label: 'IRON', sub: 'CHEST', col: '#546478', txt: '#fff5e0', it: { type: 'crate', crate: 'iron' } },
      { label: `+${Math.round(U * 4.5)}`, sub: 'JACKPOT', col: '#ffcf54', txt: '#2c1706', it: { type: 'coin', amount: Math.round(U * 4.5), rarity: 'epic' } },
      { label: 'GOLD', sub: 'CHEST', col: '#4a2f1d', txt: '#ffe07d', it: { type: 'crate', crate: 'gold' } },
    ];
    const o = overlay(`<div class="meta-card wheel-card"><div class="modal-ribbon win-ribbon">LUCKY WHEEL</div>
      <div class="wheel-sub">${isFree ? 'Daily FREE spin ready!' : tokens > 0 ? `${tokens} Spin Token${tokens > 1 ? 's' : ''} ready!` : 'Earn spins from 3-star clears & Rank-Ups'}</div>
      <div class="wheel-wrap">
        <div class="wheel-pin" aria-hidden="true">
          <svg viewBox="0 0 36 38" width="34" height="36"><path d="M18 36L4 8Q18 0 32 8Z" fill="#d9452f" stroke="#ffe07d" stroke-width="3" stroke-linejoin="round"/><circle cx="18" cy="11" r="4" fill="#ffe07d"/></svg>
        </div>
        <canvas id="lucky-wheel-cv" width="320" height="320"></canvas>
      </div>
      <div class="wheel-odds">Odds: Logs 44% · Wood 18% · Iron 12% · Gold 6% · Boost/Shield 20%</div>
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
        ctx.arc(0, 0, 144, a0, a0 + arc);
        ctx.closePath();
        ctx.fillStyle = sl.col;
        ctx.fill();
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#24150c';
        ctx.stroke();

        ctx.save();
        ctx.rotate(a0 + arc / 2);
        ctx.textAlign = 'right';
        ctx.fillStyle = sl.txt;
        ctx.font = '400 17px "Titan One", "Fredoka", sans-serif';
        ctx.fillText(sl.label, 126, -2);
        ctx.font = '700 10px "Fredoka", sans-serif';
        ctx.fillText(sl.sub, 126, 13);
        ctx.restore();
      }
      // Forged brass rim + studs
      ctx.beginPath(); ctx.arc(0, 0, 146, 0, Math.PI * 2); ctx.lineWidth = 12; ctx.strokeStyle = '#3b2416'; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 146, 0, Math.PI * 2); ctx.lineWidth = 4; ctx.strokeStyle = '#e8b858'; ctx.stroke();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 146, Math.sin(a) * 146, i % 2 === 0 ? 4.2 : 2.6, 0, Math.PI * 2);
        ctx.fillStyle = i % 2 === 0 ? '#fff0ad' : '#b87d28';
        ctx.fill();
      }
      ctx.beginPath(); ctx.arc(0, 0, 28, 0, Math.PI * 2); ctx.fillStyle = '#3b2416'; ctx.fill(); ctx.lineWidth = 4.5; ctx.strokeStyle = '#f2c152'; ctx.stroke();
      ctx.fillStyle = '#ffe07d'; ctx.font = '400 20px "Titan One", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('★', 0, 1);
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

      const weights = [20, 18, 10, 16, 10, 12, 8, 6];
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
  const RAR_RANK = { common: 0, rare: 1, epic: 2, legendary: 3 };
  const RAR_COLOR = { common: '#ffe2a6', rare: '#38bdf8', epic: '#c084fc', legendary: '#ffd43b' };
  const RAR_LABEL = { common: 'COMMON', rare: 'RARE', epic: 'EPIC', legendary: 'LEGENDARY' };
  function bestRarityOf(items) {
    let best = 'common';
    for (const it of items) {
      const r = itemView(it).rarity || 'common';
      if ((RAR_RANK[r] || 0) > (RAR_RANK[best] || 0)) best = r;
    }
    return best;
  }
  function itemView(it) {
    if (it.type === 'coin') return { icon: '🪵', name: `+${it.amount} Logs`, sub: 'TIMBER HAUL', rarity: it.rarity || 'common' };
    if (it.type === 'crate') return { icon: CRATES[it.crate].icon, name: CRATES[it.crate].name, sub: 'ADDED TO SLOTS', rarity: it.crate === 'gold' ? 'epic' : 'rare' };
    if (it.type === 'booster') return { icon: '🔥', name: 'Rambo Boost', sub: 'NEXT LEVEL START', rarity: 'rare' };
    if (it.type === 'trail') { const t = TRAILS.find((x) => x.id === it.id); return { icon: t.icon, name: t.name + ' Trail', sub: it.rarity.toUpperCase() + ' TRAIL', rarity: it.rarity }; }
    const k = SAW_SKINS.find((x) => x.id === it.id);
    const swatch = window.buildSawSVG ? window.buildSawSVG(k, 'loot-saw-svg') : '🪚';
    return { swatch, name: k.name + ' Saw', sub: (k.rarity || 'common').toUpperCase() + ' SKIN', rarity: k.rarity || 'common' };
  }
  function cardHtml(it, extra = '') {
    const v = itemView(it);
    return `<div class="loot-card r-${v.rarity} ${extra}"><div class="loot-art">${v.swatch || v.icon}</div><div class="loot-name">${v.name}</div><div class="loot-sub">${v.sub}</div></div>`;
  }
  function flipCardHtml(it, idx) {
    const v = itemView(it);
    const r = v.rarity || 'common';
    return `<button type="button" class="loot-flip r-${r}" data-i="${idx}" style="--rc:${RAR_COLOR[r] || RAR_COLOR.common}" aria-label="Reveal reward">
      <div class="loot-flip-inner">
        <div class="loot-face loot-back">
          <div class="loot-back-ring"></div>
          <div class="loot-back-q">?</div>
          <div class="loot-back-tag">${RAR_LABEL[r] || 'LOOT'}</div>
        </div>
        <div class="loot-face loot-front r-${r}">
          <div class="foil-sheen"></div>
          <div class="loot-rar-badge">${RAR_LABEL[r] || 'COMMON'}</div>
          <div class="loot-art">${v.swatch || v.icon}</div>
          <div class="loot-name">${v.name}</div>
          <div class="loot-sub">${v.sub}</div>
        </div>
      </div>
    </button>`;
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

  // ---------------- illustrated 3D SVG treasure chests & prize wheel ----------------
  function chestSVG(type = 'wood', cls = 'chest-svg') {
    const p = {
      wood: { lid1: '#c67d39', lid2: '#8a4c1d', body1: '#a05d27', body2: '#5f3112', band1: '#5b524c', band2: '#2e2722', trim: '#e0a94d', gem: '#ffd25e', stroke: '#23140b', hi: 'rgba(255,228,176,0.45)', crown: false },
      iron: { lid1: '#8ea0b5', lid2: '#4d5d70', body1: '#6e8094', body2: '#374454', band1: '#cfd8e3', band2: '#7d8fa4', trim: '#dbe6f2', gem: '#4cc3ff', stroke: '#19222d', hi: 'rgba(255,255,255,0.42)', crown: false },
      gold: { lid1: '#ffe074', lid2: '#d48212', body1: '#f0b12a', body2: '#9c5609', band1: '#fff0a8', band2: '#c98014', trim: '#fff4be', gem: '#ff4757', stroke: '#3a1d06', hi: 'rgba(255,253,224,0.62)', crown: true },
    }[type] || null;
    if (!p) {
      return `<svg class="${cls} empty-chest-svg" viewBox="0 0 64 56" fill="none" aria-hidden="true">
        <path d="M11 26Q11 11 32 11Q53 11 53 26V45Q53 49 49 49H15Q11 49 11 45Z" stroke="rgba(232,184,88,0.42)" stroke-width="2.4" stroke-dasharray="5 4" fill="rgba(232,184,88,0.05)"/>
        <path d="M11 27H53" stroke="rgba(232,184,88,0.3)" stroke-width="2"/>
        <circle cx="32" cy="31" r="9" fill="rgba(36,23,16,0.55)" stroke="rgba(232,184,88,0.45)" stroke-width="1.8"/>
        <path d="M32 27V35M28 31H36" stroke="rgba(255,224,125,0.65)" stroke-width="2.2" stroke-linecap="round"/>
      </svg>`;
    }
    const uid = type + Math.floor(Math.random() * 1e6);
    return `<svg class="${cls}" viewBox="0 0 64 56" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="lid-${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${p.lid1}"/><stop offset="100%" stop-color="${p.lid2}"/></linearGradient>
        <linearGradient id="bdy-${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${p.body1}"/><stop offset="100%" stop-color="${p.body2}"/></linearGradient>
        <linearGradient id="bnd-${uid}" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="${p.band2}"/><stop offset="50%" stop-color="${p.band1}"/><stop offset="100%" stop-color="${p.band2}"/></linearGradient>
      </defs>
      <ellipse cx="32" cy="51" rx="23" ry="4" fill="rgba(0,0,0,0.42)"/>
      ${p.crown ? `<path d="M23 14L26 6L32 10L38 6L41 14Z" fill="#ffe074" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>` : ''}
      <!-- Main body -->
      <rect x="9" y="25" width="46" height="24" rx="5" fill="url(#bdy-${uid})" stroke="${p.stroke}" stroke-width="2.6"/>
      <line x1="11" y1="33" x2="53" y2="33" stroke="${p.stroke}" stroke-opacity="0.35" stroke-width="1.6"/>
      <line x1="11" y1="41" x2="53" y2="41" stroke="${p.stroke}" stroke-opacity="0.35" stroke-width="1.6"/>
      <!-- Arched lid -->
      <path d="M7 27C7 14 14 10 32 10C50 10 57 14 57 27Z" fill="url(#lid-${uid})" stroke="${p.stroke}" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M13 21C15 15 21 13.5 32 13.5C43 13.5 49 15 51 21" stroke="${p.hi}" stroke-width="2.6" stroke-linecap="round"/>
      <!-- Vertical reinforcement straps -->
      <rect x="16" y="12.5" width="6.5" height="36.2" rx="1.5" fill="url(#bnd-${uid})" stroke="${p.stroke}" stroke-width="1.9"/>
      <rect x="41.5" y="12.5" width="6.5" height="36.2" rx="1.5" fill="url(#bnd-${uid})" stroke="${p.stroke}" stroke-width="1.9"/>
      <!-- Lid horizontal seam -->
      <rect x="7" y="24" width="50" height="5" rx="2" fill="url(#bnd-${uid})" stroke="${p.stroke}" stroke-width="2"/>
      <!-- Rivets -->
      <circle cx="19.2" cy="18" r="1.2" fill="${p.trim}"/><circle cx="44.8" cy="18" r="1.2" fill="${p.trim}"/>
      <circle cx="19.2" cy="43.5" r="1.2" fill="${p.trim}"/><circle cx="44.8" cy="43.5" r="1.2" fill="${p.trim}"/>
      <!-- Center clasp plate & gem -->
      <rect x="25.5" y="21.5" width="13" height="14" rx="3.5" fill="${p.trim}" stroke="${p.stroke}" stroke-width="2.2"/>
      <circle cx="32" cy="28.5" r="3.6" fill="${p.gem}" stroke="${p.stroke}" stroke-width="1.6"/>
      <circle cx="30.9" cy="27.4" r="1.1" fill="#fff" opacity="0.85"/>
    </svg>`;
  }

  function spinWheelMiniSVG() {
    const segs = ['#f2b830', '#7c4a24', '#228b4d', '#f5e4be', '#b83c2d', '#546478', '#e0901f', '#1d6b41'];
    const cx = 50, cy = 50, r = 41, N = segs.length;
    let wedges = '';
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2 - Math.PI / 2;
      const a1 = ((i + 1) / N) * Math.PI * 2 - Math.PI / 2;
      const x0 = (cx + Math.cos(a0) * r).toFixed(2), y0 = (cy + Math.sin(a0) * r).toFixed(2);
      const x1 = (cx + Math.cos(a1) * r).toFixed(2), y1 = (cy + Math.sin(a1) * r).toFixed(2);
      wedges += `<path d="M${cx},${cy} L${x0},${y0} A${r},${r} 0 0,1 ${x1},${y1} Z" fill="${segs[i]}" stroke="#24150c" stroke-width="2"/>`;
    }
    let studs = '';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      studs += `<circle cx="${(cx + Math.cos(a) * 44.5).toFixed(1)}" cy="${(cy + Math.sin(a) * 44.5).toFixed(1)}" r="2.6" fill="#fff0ad"/>`;
    }
    return `<svg class="sw-fab-wheel" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="47" fill="#3b2416" stroke="#e8b858" stroke-width="3.2"/>
      ${wedges}
      <circle cx="50" cy="50" r="42" fill="none" stroke="#e8b858" stroke-width="2"/>
      ${studs}
      <circle cx="50" cy="50" r="12" fill="#3b2416" stroke="#ffe07d" stroke-width="2.6"/>
      <text x="50" y="54.5" text-anchor="middle" font-size="13" fill="#ffe07d" font-family="Titan One, Fredoka, sans-serif">★</text>
    </svg>`;
  }

  function chestOpenSVG(type = 'wood', cls = 'gacha-chest-svg') {
    const p = {
      wood: { lid1: '#c67d39', lid2: '#8a4c1d', body1: '#a05d27', body2: '#5f3112', band1: '#5b524c', band2: '#2e2722', trim: '#e0a94d', gem: '#ffd25e', stroke: '#23140b', hi: 'rgba(255,228,176,0.48)', crown: false },
      iron: { lid1: '#8ea0b5', lid2: '#4d5d70', body1: '#6e8094', body2: '#374454', band1: '#cfd8e3', band2: '#7d8fa4', trim: '#dbe6f2', gem: '#4cc3ff', stroke: '#19222d', hi: 'rgba(255,255,255,0.45)', crown: false },
      gold: { lid1: '#ffe074', lid2: '#d48212', body1: '#f0b12a', body2: '#9c5609', band1: '#fff0a8', band2: '#c98014', trim: '#fff4be', gem: '#ff4757', stroke: '#3a1d06', hi: 'rgba(255,253,224,0.65)', crown: true },
    }[type] || { lid1: '#c67d39', lid2: '#8a4c1d', body1: '#a05d27', body2: '#5f3112', band1: '#5b524c', band2: '#2e2722', trim: '#e0a94d', gem: '#ffd25e', stroke: '#23140b', hi: 'rgba(255,228,176,0.48)', crown: false };
    const uid = 'op' + type + Math.floor(Math.random() * 1e6);
    return `<svg class="${cls}" viewBox="0 0 80 76" fill="none" aria-hidden="true" overflow="visible">
      <defs>
        <linearGradient id="ol-${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${p.lid1}"/><stop offset="100%" stop-color="${p.lid2}"/></linearGradient>
        <linearGradient id="ob-${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${p.body1}"/><stop offset="100%" stop-color="${p.body2}"/></linearGradient>
        <linearGradient id="on-${uid}" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="${p.band2}"/><stop offset="50%" stop-color="${p.band1}"/><stop offset="100%" stop-color="${p.band2}"/></linearGradient>
        <radialGradient id="og-${uid}" cx="50%" cy="60%" r="55%"><stop offset="0%" stop-color="#ffffff"/><stop offset="45%" stop-color="var(--aura, #ffd43b)"/><stop offset="100%" stop-color="transparent"/></radialGradient>
      </defs>
      <ellipse cx="40" cy="68" rx="28" ry="5" fill="rgba(0,0,0,0.46)"/>
      <!-- Expanding light rays leaking from cracked chest mouth -->
      <g class="cs-leak-rays">
        <polygon points="40,42 12,-28 28,-30" fill="var(--aura, #ffd43b)" opacity="0.55"/>
        <polygon points="40,42 35,-36 47,-36" fill="#ffffff" opacity="0.78"/>
        <polygon points="40,42 54,-30 70,-26" fill="var(--aura, #ffd43b)" opacity="0.55"/>
        <polygon points="40,42 -10,-6 -2,12" fill="var(--aura, #ffd43b)" opacity="0.4"/>
        <polygon points="40,42 82,12 90,-6" fill="var(--aura, #ffd43b)" opacity="0.4"/>
      </g>
      <!-- Inner treasure glow core -->
      <ellipse class="cs-inner-glow" cx="40" cy="41" rx="26" ry="11" fill="url(#og-${uid})"/>
      <!-- Chest lower body (fixed base) -->
      <g class="cs-base-grp">
        <rect x="14" y="40" width="52" height="27" rx="5.5" fill="url(#ob-${uid})" stroke="${p.stroke}" stroke-width="2.8"/>
        <ellipse cx="40" cy="40.5" rx="23" ry="3.4" fill="#1d0f06"/>
        <ellipse class="cs-mouth-glow" cx="40" cy="40.5" rx="21" ry="3" fill="var(--aura, #ffd43b)"/>
        <line x1="16" y1="49" x2="64" y2="49" stroke="${p.stroke}" stroke-opacity="0.38" stroke-width="1.8"/>
        <line x1="16" y1="58" x2="64" y2="58" stroke="${p.stroke}" stroke-opacity="0.38" stroke-width="1.8"/>
        <rect x="22" y="40" width="7.2" height="26.5" rx="1.5" fill="url(#on-${uid})" stroke="${p.stroke}" stroke-width="2"/>
        <rect x="50.8" y="40" width="7.2" height="26.5" rx="1.5" fill="url(#on-${uid})" stroke="${p.stroke}" stroke-width="2"/>
        <circle cx="25.6" cy="59.5" r="1.4" fill="${p.trim}"/><circle cx="54.4" cy="59.5" r="1.4" fill="${p.trim}"/>
        <!-- Bright seam flare -->
        <rect class="cs-seam-flare" x="10" y="38.2" width="60" height="4.2" rx="2.1" fill="#ffffff"/>
      </g>
      <!-- Articulated hinged upper lid (pivots open & blasts off on burst!) -->
      <g class="cs-lid-grp">
        ${p.crown ? `<path d="M29 21L32.5 8.5L40 14.5L47.5 8.5L51 21Z" fill="#ffe074" stroke="${p.stroke}" stroke-width="2.2" stroke-linejoin="round"/>` : ''}
        <path d="M11 41C11 26 20 20 40 20C60 20 69 26 69 41Z" fill="url(#ol-${uid})" stroke="${p.stroke}" stroke-width="2.8" stroke-linejoin="round"/>
        <path d="M18 33C20.5 26.5 27.5 24 40 24C52.5 24 59.5 26.5 62 33" stroke="${p.hi}" stroke-width="2.8" stroke-linecap="round"/>
        <rect x="22" y="23" width="7.2" height="17.5" rx="1.5" fill="url(#on-${uid})" stroke="${p.stroke}" stroke-width="2"/>
        <rect x="50.8" y="23" width="7.2" height="17.5" rx="1.5" fill="url(#on-${uid})" stroke="${p.stroke}" stroke-width="2"/>
        <rect x="11" y="37" width="58" height="6" rx="2.2" fill="url(#on-${uid})" stroke="${p.stroke}" stroke-width="2.2"/>
        <circle cx="25.6" cy="29.5" r="1.4" fill="${p.trim}"/><circle cx="54.4" cy="29.5" r="1.4" fill="${p.trim}"/>
        <!-- Center clasp lock & jewel -->
        <rect x="33" y="34" width="14" height="15" rx="3.8" fill="${p.trim}" stroke="${p.stroke}" stroke-width="2.3"/>
        <circle cx="40" cy="41.5" r="4" fill="${p.gem}" stroke="${p.stroke}" stroke-width="1.8"/>
        <circle cx="38.8" cy="40.2" r="1.25" fill="#fff" opacity="0.88"/>
      </g>
    </svg>`;
  }

  function spawnSparkBurst(host, color, n = 22) {
    for (let i = 0; i < n; i++) {
      const sp = el('i', 'gacha-spark');
      const ang = (i / n) * Math.PI * 2 + rnd(-0.18, 0.18);
      const dist = rnd(75, 195);
      sp.style.setProperty('--tx', `${Math.cos(ang) * dist}px`);
      sp.style.setProperty('--ty', `${Math.sin(ang) * dist - 20}px`);
      sp.style.background = i % 3 === 0 ? '#ffffff' : color;
      sp.style.width = sp.style.height = `${rnd(6, 12)}px`;
      host.appendChild(sp);
      setTimeout(() => sp.remove(), 820);
    }
  }

  // Opens a crate (or any list of pre-rolled items) with escalating 3-tap gacha suspense!
  function openGacha(crateKey, items, onDone, titleText) {
    const c = CRATES[crateKey];
    const bestRar = bestRarityOf(items);
    const aura = RAR_COLOR[bestRar] || RAR_COLOR.common;
    const o = overlay(`<div class="meta-card gacha r-aura-${bestRar}" style="--aura:${aura}">
      <div class="gacha-rays"></div>
      <div class="gacha-flash"></div>
      <div class="gacha-title">${titleText || c.name}</div>
      <div class="gacha-pips"><i class="gp"></i><i class="gp"></i><i class="gp"></i></div>
      <div class="gacha-stage">
        <div class="gacha-crate">${chestOpenSVG(crateKey, 'gacha-chest-svg')}</div>
      </div>
      <div class="gacha-hint">TAP TO CRACK OPEN!</div>
      <div class="gacha-items"></div>
      <button class="btn btn-start gacha-collect hidden"><span class="btn-shine"></span><span>COLLECT</span></button>
    </div>`, '', false);
    const card = o.querySelector('.meta-card');
    const crate = o.querySelector('.gacha-crate');
    const stageEl = o.querySelector('.gacha-stage');
    const hint = o.querySelector('.gacha-hint');
    const box = o.querySelector('.gacha-items');
    const btn = o.querySelector('.gacha-collect');
    const rays = o.querySelector('.gacha-rays');
    const flash = o.querySelector('.gacha-flash');
    const pips = [...o.querySelectorAll('.gp')];
    let taps = 0, burstDone = false, allRevealed = false, collected = false;
    const flipped = new Array(items.length).fill(false);

    const collect = () => {
      if (!allRevealed || collected) return;
      collected = true;
      sound.playClick();
      items.forEach(grant);
      o.remove(); render();
      if (onDone) onDone();
    };

    const finishCheck = () => {
      if (flipped.every(Boolean) && !allRevealed) {
        allRevealed = true;
        hint.textContent = bestRar === 'legendary' ? '★ LEGENDARY HAUL! ★' : bestRar === 'epic' ? 'EPIC SCORE!' : 'AWESOME HAUL!';
        setTimeout(() => btn.classList.remove('hidden'), 240);
      }
    };

    const flipCard = (idx) => {
      if (flipped[idx]) return;
      flipped[idx] = true;
      const elCard = box.querySelector(`.loot-flip[data-i="${idx}"]`);
      if (!elCard) return;
      elCard.classList.add('flipped');
      const r = itemView(items[idx]).rarity || 'common';
      sound.playLootReveal && sound.playLootReveal(r);
      if (r === 'epic' || r === 'legendary') {
        confetti(o, r === 'legendary' ? 48 : 26);
        spawnSparkBurst(elCard, RAR_COLOR[r], r === 'legendary' ? 18 : 10);
      }
      finishCheck();
    };

    const triggerBurst = () => {
      burstDone = true;
      crate.classList.remove('crack-1', 'crack-2', 'crack-3');
      crate.classList.add('burst-open');
      flash.classList.add('pop');
      rays.classList.add('on');
      card.classList.add('burst-done');
      sound.playChestBurst && sound.playChestBurst(bestRar);
      spawnSparkBurst(stageEl, aura, bestRar === 'legendary' ? 32 : bestRar === 'epic' ? 24 : 18);
      confetti(o, bestRar === 'legendary' ? 56 : bestRar === 'epic' ? 38 : 24);
      setTimeout(() => { stageEl.classList.add('gone'); }, 480);

      // Deal mystery face-down cards with tension, then flip one by one!
      hint.textContent = items.length > 1 ? 'REVEALING LOOT...' : 'TAP CARD TO REVEAL!';
      box.innerHTML = items.map((it, idx) => flipCardHtml(it, idx)).join('');
      const cardEls = [...box.querySelectorAll('.loot-flip')];
      cardEls.forEach((ce, idx) => {
        ce.style.animationDelay = `${idx * 100}ms`;
        ce.classList.add('deal-in');
        ce.addEventListener('click', (e) => { e.stopPropagation(); flipCard(idx); });
      });
      // Staggered suspenseful auto-flip so it plays like a cinema reveal even if user watches!
      cardEls.forEach((_, idx) => {
        setTimeout(() => flipCard(idx), 680 + idx * 720);
      });
    };

    const onTap = () => {
      if (taps >= 3 || burstDone) return;
      taps += 1;
      pips[taps - 1].classList.add('lit');
      if (taps === 1) {
        crate.classList.add('crack-1');
        card.classList.add('tense-1');
        hint.textContent = "IT'S RATTLING! TAP AGAIN!";
        sound.playChestTap && sound.playChestTap(1, bestRar);
      } else if (taps === 2) {
        crate.classList.remove('crack-1');
        crate.classList.add('crack-2');
        card.classList.add('tense-2');
        hint.textContent = bestRar === 'legendary' ? '★ GOLDEN LIGHT! ONE MORE! ★' : bestRar === 'epic' ? 'GLOWING STRONG! ONE MORE!' : 'ALMOST OPEN! ONE MORE TAP!';
        sound.playChestTap && sound.playChestTap(2, bestRar);
      } else {
        crate.classList.remove('crack-2');
        crate.classList.add('crack-3');
        card.classList.add('tense-3');
        hint.textContent = 'HERE IT COMES...';
        sound.playChestTap && sound.playChestTap(3, bestRar);
        sound.playGachaRiser && sound.playGachaRiser(0.66, bestRar);
        setTimeout(triggerBurst, 680);
      }
    };

    crate.addEventListener('click', onTap);
    stageEl.addEventListener('click', onTap);
    o.addEventListener('click', (e) => {
      if (e.target === o) {
        if (taps < 3) onTap();
        else if (allRevealed) collect();
      }
    });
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
      <div class="gacha-flash"></div>
      <div class="gacha-title">KEY CHEST!</div>
      <div class="gacha-hint">Pick one treasure chest to keep</div>
      <div class="chest-row">${[0, 1, 2].map((i) => `<button class="chest" data-i="${i}"><span class="chest-lid">${chestSVG(i === 1 ? 'gold' : 'iron', 'pick-chest-svg')}</span><span class="chest-reveal"></span></button>`).join('')}</div>
      <button class="btn btn-start gacha-collect hidden"><span class="btn-shine"></span><span>NICE!</span></button>
    </div>`, '', false);
    const chests = [...o.querySelectorAll('.chest')], btn = o.querySelector('.gacha-collect'), hint = o.querySelector('.gacha-hint'), flash = o.querySelector('.gacha-flash');
    let chosen = -1, readyClose = false;
    const finishChest = () => { sound.playClick(); o.remove(); G.save.pendingChest = 0; persist(); render(); if (done) done(); };
    const fillReveal = (b, it) => {
      const v = itemView(it);
      b.querySelector('.chest-reveal').innerHTML = `<span class="cr-art">${v.swatch || v.icon}</span><span class="cr-name">${v.name}</span>`;
      b.classList.add('open', 'r-' + v.rarity);
    };
    chests.forEach((b) => b.addEventListener('click', () => {
      if (chosen >= 0) return;
      chosen = +b.dataset.i;
      const r = itemView(rewards[chosen]).rarity || 'common';
      hint.textContent = 'UNLOCKING...';
      b.classList.add('shake');
      b.style.setProperty('--aura', RAR_COLOR[r] || RAR_COLOR.common);
      sound.playChestTap && sound.playChestTap(2, r);
      sound.playGachaRiser && sound.playGachaRiser(0.52, r);
      setTimeout(() => {
        b.classList.remove('shake');
        flash.style.setProperty('--aura', RAR_COLOR[r] || RAR_COLOR.common);
        flash.classList.add('pop');
        fillReveal(b, rewards[chosen]); b.classList.add('picked');
        sound.playChestBurst && sound.playChestBurst(r);
        spawnSparkBurst(b, RAR_COLOR[r] || RAR_COLOR.common, r === 'legendary' ? 24 : 14);
        confetti(o, r === 'legendary' ? 48 : 30);
        hint.textContent = r === 'legendary' ? '★ LEGENDARY PICK! ★' : r === 'epic' ? 'EPIC PICK!' : 'NICE FIND!';
        grant(rewards[chosen]);
        // near-miss: peek at what the other two held
        chests.forEach((o2, i) => {
          if (i !== chosen) setTimeout(() => {
            fillReveal(o2, rewards[i]);
            o2.classList.add('missed');
            sound.playLootReveal && sound.playLootReveal('common');
          }, 620 + (i === 0 ? 0 : 320));
        });
        setTimeout(() => { readyClose = true; btn.classList.remove('hidden'); }, 1450);
      }, 540);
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
    const o = overlay(`<div class="meta-card"><div class="modal-ribbon win-ribbon">BOUNTIES</div>
      ${rows}
      <div class="b-chest ${all && !s.daily.chestClaimed ? 'ready' : ''}">${chestSVG('gold', 'bounty-chest-svg')}<div>Golden Timber Chest<small>${s.daily.chestClaimed ? 'Claimed today — see you tomorrow!' : all ? 'Ready to open!' : 'Finish all 3 to unlock'}</small></div></div>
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

    // Left hero: worthy 3D illustrated treasure chest dock
    ui.crates = el('div', 'crate-dock'); title.appendChild(ui.crates);

    // Right hero: unmistakable floating animated prize wheel button
    ui.spinFab = el('button', 'spin-fab',
      `<span class="sw-halo" aria-hidden="true"></span>` +
      `<span class="sw-pointer" aria-hidden="true"><svg viewBox="0 0 24 26" width="22" height="24"><path d="M12 24L2 5Q12 0 22 5Z" fill="#d9452f" stroke="#ffe07d" stroke-width="2.4" stroke-linejoin="round"/></svg></span>` +
      `<span class="sw-rot">${spinWheelMiniSVG()}</span>` +
      `<span class="sw-label" id="spin-fab-label">SPIN</span>`
    );
    ui.spinFab.id = 'title-spin-btn';
    ui.spinFab.type = 'button';
    ui.spinFab.setAttribute('aria-label', 'Lucky Spin Wheel');
    ui.spinFab.onclick = () => { sound.unlock(); sound.playClick(); showSpinWheel(); };
    title.appendChild(ui.spinFab);

    // Top-left: paired rank pill right next to bank pill
    const topLeft = title.querySelector('.title-top-left') || title;
    ui.rankPill = el('button', 'title-rank-pill');
    ui.rankPill.type = 'button';
    ui.rankPill.onclick = () => { sound.unlock(); sound.playClick(); showRankTrack(); };
    topLeft.appendChild(ui.rankPill);

    // Progressive More popover menu items
    const svgRank = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4a2 2 0 0 1-2-2V5h4M18 9h2a2 2 0 0 0 2-2V5h-4M6 4h12v5a6 6 0 0 1-12 0V4zM12 15v4M8 20h8"/></svg>';
    const svgGoal = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>';
    const svgFire = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="3"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="16" y1="2" x2="16" y2="6"/></svg>';
    const svgGear = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1.02 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';

    const popSlot = document.getElementById('more-meta-slot');
    const pop = document.getElementById('more-menu-popover');
    const moreBtn = document.getElementById('more-menu-btn');
    const closeMore = () => {
      if (pop) pop.classList.add('hidden');
      if (moreBtn) moreBtn.setAttribute('aria-expanded', 'false');
    };
    ui.row = el('div', 'pop-list',
      `<button id="title-rank-btn" class="pop-item" type="button" role="menuitem"><span class="pop-ico">${svgRank}</span><span class="pop-txt"><strong>TIMBER RANK</strong><small>XP track &amp; rewards</small></span></button>` +
      `<button id="title-daily-btn" class="pop-item" type="button" role="menuitem"><span class="pop-ico">${svgGoal}</span><span class="pop-txt"><strong>BOUNTIES</strong><small>Daily goals &amp; gold chest</small></span><span class="notif-dot hidden" id="daily-dot"></span></button>` +
      `<button id="title-streak-btn" class="pop-item" type="button" role="menuitem"><span class="pop-ico">${svgFire}</span><span class="pop-txt"><strong>DAILY REWARD</strong><small>7-day login streak</small></span><span class="notif-dot hidden" id="streak-dot"></span></button>` +
      `<button id="title-settings-btn" class="pop-item" type="button" role="menuitem"><span class="pop-ico">${svgGear}</span><span class="pop-txt"><strong>SETTINGS</strong><small>Audio, quality &amp; save</small></span></button>`
    );
    if (popSlot) popSlot.appendChild(ui.row);
    ui.tools = ui.row;

    const ramboBtn = document.getElementById('title-rambo-btn');
    if (ramboBtn) ramboBtn.addEventListener('click', closeMore);
    ui.row.querySelector('#title-rank-btn').onclick = () => { closeMore(); sound.unlock(); sound.playClick(); showRankTrack(); };
    ui.row.querySelector('#title-daily-btn').onclick = () => { closeMore(); sound.unlock(); sound.playClick(); showBounties(); };
    ui.row.querySelector('#title-streak-btn').onclick = () => { closeMore(); sound.unlock(); sound.playClick(); showStreak(); };
    ui.row.querySelector('#title-settings-btn').onclick = () => { closeMore(); sound.unlock(); sound.playClick(); showSettings(); };

    if (moreBtn && pop) {
      moreBtn.onclick = (e) => {
        e.stopPropagation();
        sound.unlock();
        sound.playClick();
        const open = pop.classList.toggle('hidden') === false;
        moreBtn.setAttribute('aria-expanded', String(open));
      };
      document.addEventListener('click', (e) => {
        if (!pop.classList.contains('hidden') && !pop.contains(e.target) && !moreBtn.contains(e.target)) closeMore();
      });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMore(); });
    }

    render();
    syncClock(); setInterval(syncClock, 5 * 60e3);
    setInterval(tick, 1000);
    setTimeout(onTitle, 600);
  }
  function render() {
    if (!G || !ui.bar) return;
    ensureSave(G);
    const s = G.save;
    // next world teaser — sleek inline strip right under stage selector
    const lv = Math.max(1, s.level), inW = (lv - 1) % WORLD_SIZE, away = WORLD_SIZE - inW;
    const nk = biomeKeyForLevel(lv + WORLD_SIZE - inW);
    const near = away <= 3;
    ui.bar.innerHTML = `<div class="nw-track">${Array.from({ length: WORLD_SIZE }, (_, i) => `<i class="${i < inW ? 'on' : i === inW ? 'now' : ''}"></i>`).join('')}</div>
      <div class="nw-text">${away === 1 ? '<b>1</b> to next world' : `<b>${away}</b> to ${near ? BIOMES[nk].name : 'next world'}`}</div>`;
    // Worthy 3D SVG Treasure Chest slots
    ui.crates.innerHTML = s.crates.map((c, i) => {
      if (!c) return `<div class="crate-slot empty" title="Empty Chest Slot">${chestSVG(null)}<span class="cs-empty-lbl">EMPTY</span></div>`;
      const def = CRATES[c.type];
      const left = c.readyAt - now(), rdy = left <= 0;
      const pct = rdy ? 100 : Math.max(4, Math.min(100, Math.round((1 - left / def.ms) * 100)));
      return `<button class="crate-slot ${rdy ? 'ready' : ''} t-${c.type}" data-i="${i}" title="${def.name}" type="button">
        <span class="cs-rays" aria-hidden="true"></span>
        <span class="cs-badge">${c.type.toUpperCase()}</span>
        ${chestSVG(c.type)}
        <span class="cs-pill"><small class="cs-time">${rdy ? 'OPEN!' : fmt(left)}</small></span>
        ${rdy ? '' : `<span class="cs-bar"><i style="width:${pct}%"></i></span>`}
      </button>`;
    }).join('');
    ui.crates.querySelectorAll('button').forEach((b) => { b.onclick = () => { sound.unlock(); openSlot(+b.dataset.i); }; });

    // Spin Wheel FAB state
    const canSpin = spinAvailable();
    const tok = s.spinTokens || 0;
    if (ui.spinFab) {
      ui.spinFab.classList.toggle('is-ready', canSpin);
      const lbl = ui.spinFab.querySelector('#spin-fab-label');
      if (lbl) lbl.textContent = s.spinDay !== today() ? 'FREE SPIN!' : tok > 0 ? `SPIN (${tok})` : 'SPIN';
    }

    // Notification dots (combined on top-right More menu button)
    const dd = ui.row.querySelector('#daily-dot'), sd = ui.row.querySelector('#streak-dot');
    const dailyReady = dailyDone() && !s.daily.chestClaimed;
    const streakReady = streakInfo().claimable;
    if (dd) dd.classList.toggle('hidden', !dailyReady);
    if (sd) sd.classList.toggle('hidden', !streakReady);
    const md = document.getElementById('more-dot');
    if (md) md.classList.toggle('hidden', !(dailyReady || streakReady));

    if (ui.rankPill) {
      const rm = rankMeta(s.rank), need = xpForRank(s.rank), pct = Math.min(100, Math.round((s.xp / need) * 100));
      ui.rankPill.innerHTML = `<span class="rp-top">${rm.icon} <b>Lv.${s.rank}</b>${s.winStreak > 1 ? ` <em class="rp-streak">x${s.winStreak}</em>` : ''}</span><span class="rp-bar"><i style="width:${pct}%"></i></span>`;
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
