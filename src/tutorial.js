// Lightweight, non-blocking onboarding hints anchored cleanly at the bottom edge.
// Never freezes gameplay, never covers the screen, and dismisses itself as you play.
(function () {
  const sound = window.soundEngine;
  const el = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  };

  const STEPS = [
    {
      id: 'aim',
      text: 'Drag anywhere to aim &bull; release to chop!',
      done: (g) => g.state === 'flying',
    },
    {
      id: 'multi',
      text: 'Tough logs take multiple hits &mdash; hold aim to charge Power Slash!',
      done: (g) => g.logsCut >= 2 || (g.saw && g.saw.z < -26),
    },
    {
      id: 'stump',
      text: 'Watch the ring: green = hit &bull; red = stump danger!',
      done: (g) => g.saw && g.saw.z < -48,
    },
  ];

  const T = { g: null, active: false, i: 0, root: null, pill: null, textEl: null, dismissed: false };

  function build() {
    if (T.root) return;
    T.root = el('div', 'tut-mini hidden');
    T.pill = el('div', 'tut-mini-pill',
      '<span class="tut-mini-arrow" aria-hidden="true">↗</span>' +
      '<span class="tut-mini-text"></span>' +
      '<button type="button" class="tut-mini-close" aria-label="Dismiss tip">&times;</button>'
    );
    T.textEl = T.pill.querySelector('.tut-mini-text');
    T.pill.querySelector('.tut-mini-close').onclick = (e) => {
      e.stopPropagation();
      sound.playClick();
      finish();
    };
    T.root.appendChild(T.pill);
    document.getElementById('game-root').appendChild(T.root);
  }

  function showCurrent() {
    if (!T.root || !T.active || T.dismissed) return;
    const s = STEPS[T.i];
    if (!s) { finish(); return; }
    T.textEl.innerHTML = s.text;
    T.root.classList.remove('hidden');
    T.pill.classList.remove('pop');
    void T.pill.offsetWidth;
    T.pill.classList.add('pop');
  }

  function finish() {
    const g = T.g;
    T.active = false;
    T.dismissed = true;
    if (g) g.tutFreeze = false;
    if (T.root) T.root.classList.add('hidden');
    if (g) {
      g.save.tutorialDone = true;
      g._persist();
    }
  }

  const Tutorial = {
    init(game) {
      T.g = game;
      build();
      const s = game.save;
      if (!s.tutorialDone && ((s.maxLevel || 1) > 1 || (s.stats && s.stats.cleared > 0))) {
        s.tutorialDone = true;
        game._persist();
      }
    },
    begin() {
      const g = T.g;
      g.tutFreeze = false;
      if (g.save.tutorialDone || !g.level || g.level.levelNum !== 1) {
        T.active = false;
        if (T.root) T.root.classList.add('hidden');
        return;
      }
      T.active = true;
      T.dismissed = false;
      T.i = 0;
      if (g.ui.hint) g.ui.hint.classList.add('hidden');
      showCurrent();
    },
    replay() {
      const g = T.g;
      g.save.tutorialDone = false;
      g.save.tutSeen = false;
      g._persist();
      g.save.level = 1;
      g.loadLevel(1);
      g.startPlay();
    },
    // Never block player launches!
    blocksLaunch() {
      return false;
    },
    update(game) {
      if (!T.active || T.dismissed) return;
      game.tutFreeze = false;
      if (game.state === 'title' || game.state === 'complete' || game.state === 'failed' || game.state === 'bonus' || game.state === 'customize' || game.state === 'rambo') {
        T.root.classList.add('hidden');
        return;
      }
      const s = STEPS[T.i];
      if (!s) { finish(); return; }
      if (s.done(game)) {
        T.i += 1;
        if (T.i >= STEPS.length) finish();
        else showCurrent();
      } else if (T.root.classList.contains('hidden')) {
        showCurrent();
      }
    },
    onWin() {
      const g = T.g;
      if (g && g.level && g.level.levelNum === 1 && !g.save.tutRewarded) {
        g.save.tutRewarded = true;
        g.save.bank += 120;
        g._persist();
        g._updateHUD();
        if (g.ui.winExtra) g.ui.winExtra.textContent += ' · +120 First-Clear Bonus!';
      }
      finish();
    },
  };
  window.Tutorial = Tutorial;
})();
