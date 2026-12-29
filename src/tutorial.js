// Interactive onboarding for level 1: the game FREEZES until the player performs each action.
(function () {
  const sound = window.soundEngine;
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
  const fine = window.matchMedia && window.matchMedia('(pointer:fine)').matches;

  const STEPS = [
    { id: 'welcome', type: 'card', icon: '🪚', title: 'Meet Buddy!', text: 'He\'s a chainsaw that <b>LEAPS</b> through the air. Slice every log you pass to build combos and earn logs.', btn: "LET'S GO!" },
    { id: 'left', type: 'task', hand: 'left', title: 'AIM LEFT', text: `<b>Press &amp; HOLD</b> anywhere, then <b>DRAG LEFT</b> ◀${fine ? ' (or press ←)' : ''}`, done: (g) => g.state === 'aiming' && g.aim.dx < -1.6 },
    { id: 'right', type: 'task', hand: 'right', title: 'NOW AIM RIGHT', text: `Keep holding and <b>DRAG RIGHT</b> ▶${fine ? ' (or press →)' : ''}`, done: (g) => g.state === 'aiming' && g.aim.dx > 1.6 },
    { id: 'far', type: 'task', hand: 'up', title: 'POWER UP', text: `Drag <b>UP</b> for a longer leap, <b>DOWN</b> for a shorter one ▲${fine ? ' (or ↑ ↓)' : ''}`, done: (g) => g.state === 'aiming' && g.aim.range >= Math.min(17, g.maxRange() - 1.5) },
    { id: 'lock', type: 'task', hand: 'center', title: 'LOCK ON', text: 'Steer back to the <b>MIDDLE</b> until the logs <b>glow GOLD</b>. Red means danger!', done: (g) => g.state === 'aiming' && Math.abs(g.aim.dx) < 0.9 && g.aim.count >= 2 && !g.aim.danger },
    { id: 'release', type: 'task', hand: 'release', title: 'RELEASE TO LEAP!', text: '<b>Let go</b> to launch Buddy through the logs!', done: (g) => g.state === 'flying' },
    { id: 'fly', type: 'toast', text: '✂️ Fly through the logs to SLICE them!', done: (g) => g.state !== 'flying' },
    { id: 'chain', type: 'card', icon: '🔥', spot: '#chain-hud', skipIf: (g) => g.logsCut === 0, title: 'CHAIN COMBO', text: 'Slice logs back-to-back to grow your <b>CHAIN</b>. Every 6 in a row bumps your multiplier up to x4!', btn: 'GOT IT' },
    { id: 'fuel', type: 'card', icon: '⛽', spot: '#fuel-wrap', title: 'WATCH YOUR FUEL', text: 'Every leap burns <b>fuel</b>. Slicing logs <b>refills</b> it, golden logs refill the most. Run dry and you\'re stuck!', btn: 'GOT IT' },
    { id: 'again', type: 'toast', text: '⭐ Leap again — chase the <b>GOLD</b> logs!', done: (g) => g.state === 'flying' },
    { id: 'free', type: 'free' },
  ];

  const T = { g: null, active: false, i: -1, root: null, card: null, spot: null, hand: null, dim: null, okAt: 0, stumpShown: false, finaleShown: false, toastTimer: 0 };

  function build() {
    T.root = el('div', 'tut hidden');
    T.dim = el('div', 'tut-dim');
    T.spot = el('div', 'tut-spot hidden');
    T.hand = el('div', 'tut-hand hidden', '👆');
    T.card = el('div', 'tut-card');
    T.root.append(T.dim, T.spot, T.hand, T.card);
    document.getElementById('game-root').appendChild(T.root);
  }

  function dots() {
    const n = STEPS.filter((s) => s.type !== 'free' && s.type !== 'toast').length;
    let k = 0, cur = -1;
    STEPS.forEach((s, idx) => { if (s.type !== 'free' && s.type !== 'toast') { if (idx <= T.i) cur = k; k++; } });
    return Array.from({ length: n }, (_, j) => `<i class="${j < cur ? 'done' : j === cur ? 'now' : ''}"></i>`).join('');
  }

  function show(step) {
    const g = T.g;
    T.root.classList.remove('hidden');
    T.card.className = 'tut-card ' + step.type;
    T.dim.classList.toggle('on', step.type === 'card' && !step.spot);
    T.dim.style.pointerEvents = step.type === 'card' ? 'auto' : 'none';
    T.spot.classList.add('hidden');
    if (step.type === 'card' && step.spot) {
      const t = document.querySelector(step.spot);
      if (t) {
        const r = t.getBoundingClientRect(), root = document.getElementById('game-root').getBoundingClientRect(), pad = 8;
        Object.assign(T.spot.style, { left: r.left - root.left - pad + 'px', top: r.top - root.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
        T.spot.classList.remove('hidden');
      }
    }
    if (step.type === 'toast') {
      T.card.innerHTML = `<div class="tut-toast">${step.text}</div>`;
    } else {
      T.card.innerHTML = `<div class="tut-avatar">${step.icon || '🪚'}</div><div class="tut-body"><div class="tut-title">${step.title}</div><div class="tut-text">${step.text}</div>${step.btn ? `<button class="btn btn-start tut-btn"><span class="btn-shine"></span><span>${step.btn}</span></button>` : '<div class="tut-wait"><i></i><i></i><i></i></div>'}</div><div class="tut-dots">${dots()}</div><button class="tut-skip">Skip tutorial</button>`;
      const b = T.card.querySelector('.tut-btn');
      if (b) b.onclick = () => { sound.playClick(); next(); };
      T.card.querySelector('.tut-skip').onclick = () => { sound.playClick(); finish(false); };
    }
    if (step.hand) { T.hand.className = 'tut-hand ' + step.hand; T.hand.classList.remove('hidden'); } else T.hand.classList.add('hidden');
    // freeze policy: cards freeze hard; aim tasks freeze the world but keep input alive
    g.tutFreeze = step.type === 'card' ? 'hard' : step.type === 'task' ? 'soft' : false;
    T.card.classList.remove('pop'); void T.card.offsetWidth; T.card.classList.add('pop');
  }

  function enter(idx) {
    const g = T.g;
    while (idx < STEPS.length && STEPS[idx].skipIf && STEPS[idx].skipIf(g)) idx++;
    T.i = idx; T.okAt = 0;
    const s = STEPS[idx];
    if (!s) return finish(true);
    if (s.type === 'free') { T.root.classList.add('hidden'); g.tutFreeze = false; return; }
    show(s);
  }
  function next() {
    // the stump card is an interrupt: afterwards drop back into free play so the finale tip can still fire
    if (STEPS[T.i] && STEPS[T.i].id === 'stump') {
      T.i = STEPS.findIndex((x) => x.id === 'free'); T.okAt = 0;
      T.root.classList.add('hidden'); T.g.tutFreeze = false; return;
    }
    enter(T.i + 1);
  }

  function finish(completed) {
    const g = T.g;
    T.active = false; g.tutFreeze = false; T.root.classList.add('hidden');
    g.save.tutorialDone = true; g._persist();
    if (!completed) g.ui.hint.classList.remove('hidden');
  }

  function flash(text) {
    const n = el('div', 'tut-flash', text); T.root.appendChild(n); setTimeout(() => n.remove(), 1400);
  }

  const Tutorial = {
    init(game) {
      T.g = game; build();
      // veterans skip it
      const s = game.save;
      if (!s.tutorialDone && ((s.maxLevel || 1) > 1 || (s.stats && s.stats.cleared > 0))) { s.tutorialDone = true; game._persist(); }
    },
    begin() {
      const g = T.g;
      if (g.save.tutorialDone || !g.level || g.level.levelNum !== 1) { T.active = false; g.tutFreeze = false; T.root.classList.add('hidden'); return; }
      T.active = true; T.stumpShown = false; T.finaleShown = false;
      g.ui.hint.classList.add('hidden');
      enter(g.save.tutSeen ? STEPS.findIndex((s) => s.id === 'left') : 0);
      g.save.tutSeen = true;
    },
    replay() {
      const g = T.g;
      g.save.tutorialDone = false; g.save.tutSeen = false; g._persist();
      g.save.level = 1; g.loadLevel(1); g.startPlay();
    },
    // game.launchSaw asks: may the player launch right now?
    blocksLaunch() {
      if (!T.active) return false;
      const s = STEPS[T.i];
      if (s && (s.id === 'left' || s.id === 'right' || s.id === 'far' || s.id === 'lock')) { flash('Keep holding & follow the hand 👆'); return true; }
      if (s && s.type === 'card') return true;
      return false;
    },
    update(game) {
      if (!T.active) return;
      const s = STEPS[T.i];
      if (!s) return;
      if (game.state === 'complete' || game.state === 'bonus' && s.type !== 'free') { if (s.type !== 'free') { T.root.classList.add('hidden'); game.tutFreeze = false; } }
      if (game.state === 'failed') { T.root.classList.add('hidden'); game.tutFreeze = false; T.okAt = 0; return; }
      if (T.root.classList.contains('hidden') && s.type !== 'free' && game.state !== 'complete') { if (game.state !== 'title') show(s); }
      if (s.type === 'free') {
        const st = game.level.stumps[0];
        if (!T.stumpShown && st && (game.state === 'ready' || game.state === 'sliding') && game.saw.z < st.z + 13) {
          T.stumpShown = true;
          STEPS.push({ id: 'stump', type: 'card', icon: '🛑', title: 'STUMP AHEAD!', text: 'Hitting a <b>stump</b> blows Buddy up! If your aim ring turns <b>RED</b>, adjust until it is green or gold — leap <b>over</b> it.', btn: 'GOT IT' });
          T.i = STEPS.length - 1; show(STEPS[T.i]); return;
        }
        if (!T.finaleShown && game.state === 'bonus') {
          T.finaleShown = true;
          T.root.classList.remove('hidden'); T.card.className = 'tut-card toast pop';
          T.card.innerHTML = '<div class="tut-toast">🏁 FINALE! Slice the multiplier logs — the more you cut, the bigger the bonus!</div>';
          T.hand.classList.add('hidden'); T.dim.classList.remove('on'); T.spot.classList.add('hidden');
          setTimeout(() => { if (T.card.querySelector('.tut-toast')) T.root.classList.add('hidden'); }, 4200);
        }
        return;
      }
      if (s.type === 'card' || s.type === 'toast' || s.type === 'task') {
        if (s.done && s.done(game)) {
          if (!T.okAt) { T.okAt = performance.now(); if (s.type === 'task') { T.card.classList.add('ok'); sound.playBonusSlice && sound.playBonusSlice(2); } }
          if (performance.now() - T.okAt > (s.type === 'task' && s.id !== 'release' ? 420 : 60)) next();
        } else if (T.okAt) { T.okAt = 0; T.card.classList.remove('ok'); }
      }
      // steps that end on their own once the player is back in control
      if (s.id === 'chain' && game.state === 'flying') next();
    },
    onWin() {
      const g = T.g;
      if (!T.active && g.save.tutRewarded) return;
      if (g.level.levelNum === 1 && !g.save.tutRewarded) {
        g.save.tutRewarded = true; g.save.bank += 100; g._persist(); g._updateHUD();
        g.ui.winExtra.textContent += ' · 🎓 Tutorial complete +100 logs!';
      }
      T.active = false; g.tutFreeze = false; T.root.classList.add('hidden');
      g.save.tutorialDone = true; g._persist();
    },
  };
  window.Tutorial = Tutorial;
})();
