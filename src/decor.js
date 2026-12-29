// Seasonal ambience + background scenery: falling leaves, petals, snow, fireflies, windmills, cabins, balloons, birds.
// Pure presentation: never touches gameplay or the saw.
(function () {
  const rnd = (a, b) => a + Math.random() * (b - a);
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  const KINDS = {
    leaves:    { n: 46, fall: [0.9, 1.7], colors: [[0.95, 0.45, 0.10], [0.88, 0.22, 0.10], [1.0, 0.72, 0.15], [0.70, 0.30, 0.08]], size: [0.16, 0.26], sway: 1.6 },
    petals:    { n: 52, fall: [0.5, 1.0], colors: [[1.0, 0.72, 0.82], [1.0, 0.86, 0.90], [0.98, 0.60, 0.76]], size: [0.12, 0.2], sway: 1.2 },
    snow:      { n: 90, fall: [0.7, 1.5], colors: [[1, 1, 1]], size: [0.07, 0.15], sway: 0.7, glow: true },
    fireflies: { n: 44, fall: [-0.05, 0.05], colors: [[1.0, 0.95, 0.45], [0.7, 1.0, 0.6]], size: [0.18, 0.3], sway: 0.9, glow: true, blink: true },
    pollen:    { n: 40, fall: [-0.1, 0.2], colors: [[1.0, 0.95, 0.6], [1.0, 1.0, 0.85]], size: [0.1, 0.18], sway: 0.6, glow: true },
  };

  const Decor = {
    parts: [],
    props: [],
    kind: null,
    levelNum: -1,

    init(game) {
      const lvl = game.level;
      this.kind = lvl.biome.ambient || 'pollen';
      this.levelNum = lvl.levelNum;
      const cfg = KINDS[this.kind];
      const cz = game.cam ? game.cam.z : 8;
      this.parts = [];
      const nn = Math.round(cfg.n * [1, 0.6, 0.3][game.qTier || 0]);
      for (let i = 0; i < nn; i++) this.parts.push(this._spawn(cfg, cz, true));
      this._buildProps(game);
    },

    _spawn(cfg, cz, anywhere) {
      return {
        x: rnd(-15, 15), y: rnd(0.3, 9), z: anywhere ? rnd(cz - 70, cz + 6) : cz - 70 + rnd(0, 6),
        vy: rnd(cfg.fall[0], cfg.fall[1]), ph: rnd(0, 6.28), sp: rnd(0.6, 1.6),
        c: cfg.colors[Math.floor(Math.random() * cfg.colors.length)], s: rnd(cfg.size[0], cfg.size[1]),
        rx: rnd(0, 6), rz: rnd(0, 6), vr: rnd(-3, 3),
      };
    },

    _buildProps(game) {
      const lvl = game.level, key = lvl.biomeKey, fz = lvl.finishZ;
      const seed = lvl.levelNum * 17 + 5;
      const pools = {
        sunset: ['windmill', 'barn', 'balloon', 'birds'],
        meadow: ['cabin', 'balloon', 'birds', 'windmill'],
        summer: ['barn', 'windmill', 'balloon', 'birds'],
        autumn: ['barn', 'cabin', 'birds', 'scarecrow'],
        snow:   ['cabin', 'snowman', 'snowman', 'balloon'],
        night:  ['cabin', 'snowman', 'cabin', 'snowman'],
      }[key] || ['cabin'];
      this.props = [];
      const count = 5;
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5 + (hash(seed + i) - 0.5) * 0.5) / count;
        const type = pools[Math.floor(hash(seed * 3 + i * 7) * pools.length)];
        const side = (i % 2 ? 1 : -1);
        const z = 8 - t * (fz + 30) - 4;
        if (type === 'balloon' || type === 'birds') {
          this.props.push({ type, side, x: side * rnd(10, 26), y: rnd(11, 18), z: z - 20, ph: rnd(0, 6), hue: Math.floor(hash(seed + i * 5) * 4) });
        } else {
          this.props.push({ type, side, x: side * (22 + hash(seed + i * 11) * 5), z, ry: side * 0.5 + (hash(seed + i) - 0.5) * 0.5, ph: rnd(0, 6) });
        }
      }
      // Build cozy roadside glowing timber lanterns every ~16m along the fence
      this.lanterns = [];
      for (let z = -4; z > fz + 4; z -= 16) {
        for (const side of [-1, 1]) {
          this.lanterns.push({ x: side * 4.55, z: z + (side > 0 ? -4 : 0), ph: hash(z * 3 + side * 7) * 6.28 });
        }
      }
      // a flock for every world
      this.props.push({ type: 'birds', side: 1, x: -8, y: 15, z: -fz * 0.3, ph: 1.3, hue: 0 });
    },

    update(game, dt) {
      if (!game.level) return;
      if (this.levelNum !== game.level.levelNum || !this.parts.length || this._tier !== game.qTier) { this._tier = game.qTier; this.init(game); }
      const cfg = KINDS[this.kind], cz = game.cam.z, t = game.time;
      for (const p of this.parts) {
        p.y -= p.vy * dt;
        p.x += Math.sin(t * p.sp + p.ph) * cfg.sway * dt;
        p.z += Math.cos(t * p.sp * 0.7 + p.ph) * 0.5 * dt;
        p.rx += p.vr * dt; p.rz += p.vr * 0.7 * dt;
        if (p.y < 0.1) { p.y = rnd(7, 10); p.x = rnd(-15, 15); }
        if (p.y > 11) p.y = 0.5;
        if (p.z > cz + 6) { p.z -= 76; p.x = rnd(-15, 15); }
        else if (p.z < cz - 70) p.z += 76;
      }
    },

    // Particles: call inside the additive/alpha billboard pass
    drawParticles(game, eng, g) {
      const cfg = KINDS[this.kind]; if (!cfg) return;
      const t = game.time;
      if (cfg.glow) {
        eng.setBlend('add');
        for (const p of this.parts) {
          const a = cfg.blink ? 0.25 + 0.75 * Math.max(0, Math.sin(t * p.sp * 2.2 + p.ph)) : (this.kind === 'snow' ? 0.85 : 0.5);
          const sz = p.s * (cfg.blink ? 2.6 : 2.0);
          eng.drawBillboard(p.x, p.y, p.z, sz, sz, { tex: game.tex.glow, color: p.c, alpha: a });
        }
        eng.setBlend('opaque');
      } else {
        eng.setBlend('opaque');
        for (const p of this.parts) {
          eng.draw(g.box, { pos: [p.x, p.y, p.z], scale: [p.s, 0.012, p.s * 0.65], rx: p.rx, rz: p.rz, ry: p.ph, color: p.c, unlit: true });
        }
      }

      // Soft warm glowing halos around roadside lanterns
      if (this.lanterns && (game.qTier || 0) < 2) {
        const key = game.level.biomeKey;
        const glowPower = key === 'night' ? 0.85 : (key === 'sunset' || key === 'autumn') ? 0.52 : 0.24;
        eng.setBlend('add');
        for (const l of this.lanterns) {
          if (l.z > game.cam.z + 8 || l.z < game.cam.z - 95) continue;
          const flick = 0.88 + 0.12 * Math.sin(t * 7.5 + l.ph);
          const sz = (key === 'night' ? 2.5 : 1.7) * flick;
          eng.drawBillboard(l.x, 2.08, l.z, sz, sz, { tex: game.tex.fireGlow, color: [1.0, 0.78, 0.34], alpha: glowPower * flick });
        }
        eng.setBlend('opaque');
      }
    },

    // Scenery: call in the opaque world pass (after hills, before logs is fine)
    drawProps(game, eng, g, hillY) {
      if ((game.qTier || 0) >= 2) return;
      const t = game.time, key = game.level.biomeKey;
      const snowy = key === 'snow' || key === 'night';
      const night = key === 'night';
      const cozyLit = night || key === 'sunset' || key === 'autumn';
      const wall = snowy ? [0.78, 0.50, 0.34] : [0.80, 0.34, 0.24];
      const roof = snowy ? [0.96, 0.98, 1.0] : [0.36, 0.22, 0.18];

      // Timber lantern posts along the road edge
      if (this.lanterns) {
        for (const l of this.lanterns) {
          if (l.z > game.cam.z + 10 || l.z < game.cam.z - 95) continue;
          eng.draw(g.box, { pos: [l.x, 1.25, l.z], scale: [0.16, 1.55, 0.16], color: [0.34, 0.20, 0.12], spec: 0.08 });
          eng.draw(g.box, { pos: [l.x - Math.sign(l.x) * 0.18, 2.02, l.z], scale: [0.52, 0.12, 0.14], color: [0.28, 0.16, 0.10], spec: 0.08 });
          const lx = l.x - Math.sign(l.x) * 0.34;
          eng.draw(g.box, { pos: [lx, 1.84, l.z], scale: [0.26, 0.32, 0.26], color: cozyLit ? [1.0, 0.88, 0.45] : [0.92, 0.86, 0.72], emissive: cozyLit ? [0.65, 0.38, 0.08] : [0.12, 0.08, 0.02], unlit: cozyLit });
          eng.draw(g.cylFull, { pos: [lx, 2.04, l.z], scale: [0.36, 0.12, 0.36], color: [0.20, 0.18, 0.22], spec: 0.6 });
        }
      }

      for (const p of this.props) {
        if (p.z > game.cam.z + 14 || p.z < game.cam.z - 125) continue;
        if (p.type === 'windmill') {
          const gy = hillY(p.x, p.z);
          eng.draw(g.cylFull, { pos: [p.x, gy + 2.6, p.z], scale: [2.4, 5.2, 2.4], color: [0.94, 0.90, 0.80], spec: 0.05 });
          eng.draw(g.cylFull, { pos: [p.x, gy + 5.6, p.z], scale: [2.9, 0.9, 2.9], color: [0.62, 0.26, 0.2], spec: 0.05 });
          const ax = p.x - Math.sign(p.x) * 1.4, ay = gy + 5.3;
          eng.draw(g.sphere, { pos: [ax, ay, p.z], scale: [0.7, 0.7, 0.7], color: [0.4, 0.28, 0.2] });
          for (let k = 0; k < 4; k++) {
            const a = t * 0.8 + k * Math.PI / 2;
            eng.draw(g.box, { pos: [ax - Math.sign(p.x) * 0.2, ay + Math.sin(a) * 2.0, p.z + Math.cos(a) * 2.0], scale: [0.12, 0.35, 3.6], rx: a, color: [0.98, 0.95, 0.88], spec: 0.02 });
          }
        } else if (p.type === 'cabin' || p.type === 'barn') {
          const gy = hillY(p.x, p.z), barn = p.type === 'barn';
          const w = barn ? 5.4 : 3.8, h = barn ? 3.4 : 2.4, d = barn ? 4.2 : 3.4;
          const col = barn ? [0.74, 0.20, 0.18] : wall;
          eng.draw(g.box, { pos: [p.x, gy + h / 2, p.z], scale: [w, h, d], ry: p.ry, color: col, spec: 0.04 });
          const r = 0.5, L = (w / 2) / Math.cos(r) + 0.35, cy = Math.cos(p.ry), sy = Math.sin(p.ry);
          for (const s of [-1, 1]) {
            const ox = s * (w / 4);
            eng.draw(g.box, { pos: [p.x + cy * ox, gy + h + (w / 4) * Math.tan(r) + 0.05, p.z - sy * ox], scale: [L, 0.22, d + 0.5], ry: p.ry, rz: -s * r, color: roof, spec: 0.05 });
          }
          // stone chimney + drifting cozy smoke puffs
          if (!barn) {
            const chx = p.x + p.side * 0.8, chz = p.z - 0.5, chy = gy + h + 1.3;
            eng.draw(g.box, { pos: [chx, chy, chz], scale: [0.65, 1.3, 0.65], color: [0.56, 0.52, 0.50], spec: 0.05 });
            for (let k = 0; k < 3; k++) {
              const pt = (t * 0.45 + k / 3 + p.ph) % 1;
              eng.draw(g.sphere, {
                pos: [chx + Math.sin(t * 1.4 + k) * 0.35 + pt * 1.1, chy + 0.9 + pt * 2.4, chz],
                scale: [0.42 + pt * 0.8, 0.35 + pt * 0.5, 0.42 + pt * 0.8],
                color: [0.96, 0.94, 0.92], unlit: true,
              });
            }
          }
          // window (warmly lit at sunset, autumn & night)
          eng.draw(g.box, { pos: [p.x - p.side * (w / 2 + 0.02), gy + h * 0.55, p.z], scale: [0.06, 0.8, 0.8], color: cozyLit ? [1.0, 0.86, 0.42] : [0.7, 0.88, 1.0], emissive: cozyLit ? [0.45, 0.28, 0.05] : [0, 0, 0], unlit: cozyLit });
          eng.draw(g.box, { pos: [p.x + (p.side > 0 ? -1 : 1) * 0.3, gy + 0.55, p.z], scale: [0.2, 1.1, 0.2], color: [0.3, 0.2, 0.15], spec: 0 });
        } else if (p.type === 'snowman') {
          const gy = hillY(p.x, p.z);
          eng.draw(g.sphere, { pos: [p.x, gy + 0.9, p.z], scale: [1.8, 1.8, 1.8], color: [0.97, 0.98, 1.0], spec: 0.1 });
          eng.draw(g.sphere, { pos: [p.x, gy + 2.2, p.z], scale: [1.3, 1.3, 1.3], color: [0.97, 0.98, 1.0], spec: 0.1 });
          eng.draw(g.sphere, { pos: [p.x, gy + 3.1, p.z], scale: [0.95, 0.95, 0.95], color: [0.97, 0.98, 1.0], spec: 0.1 });
          eng.draw(g.cylFull, { pos: [p.x, gy + 3.72, p.z], scale: [0.7, 0.45, 0.7], color: [0.15, 0.15, 0.2] });
          eng.draw(g.box, { pos: [p.x - p.side * 0.5, gy + 3.1, p.z], scale: [0.5, 0.14, 0.14], color: [1.0, 0.5, 0.1] });
        } else if (p.type === 'scarecrow') {
          const gy = hillY(p.x, p.z);
          eng.draw(g.box, { pos: [p.x, gy + 1.4, p.z], scale: [0.14, 2.8, 0.14], color: [0.45, 0.3, 0.18] });
          eng.draw(g.box, { pos: [p.x, gy + 2.1, p.z], scale: [0.14, 0.14, 2.4], color: [0.45, 0.3, 0.18] });
          eng.draw(g.box, { pos: [p.x, gy + 1.7, p.z], scale: [0.7, 1.0, 0.5], color: [0.3, 0.45, 0.75] });
          eng.draw(g.sphere, { pos: [p.x, gy + 2.7, p.z], scale: [0.6, 0.6, 0.6], color: [0.95, 0.78, 0.4] });
          eng.draw(g.cylFull, { pos: [p.x, gy + 3.05, p.z], scale: [0.95, 0.1, 0.95], color: [0.75, 0.55, 0.2] });
          eng.draw(g.cylFull, { pos: [p.x, gy + 3.2, p.z], scale: [0.5, 0.3, 0.5], color: [0.75, 0.55, 0.2] });
        } else if (p.type === 'balloon') {
          const y = p.y + Math.sin(t * 0.5 + p.ph) * 0.6;
          const cols = [[0.95, 0.30, 0.30], [0.98, 0.78, 0.20], [0.25, 0.70, 0.95], [0.60, 0.40, 0.90]];
          const c = cols[p.hue];
          eng.draw(g.sphere, { pos: [p.x, y, p.z], scale: [3.6, 4.4, 3.6], color: c, spec: 0.2, rim: 0.2 });
          eng.draw(g.box, { pos: [p.x, y + 0.2, p.z], scale: [3.7, 0.45, 3.7], color: [1.0, 0.96, 0.85], spec: 0.1 }); // stripe
          eng.draw(g.box, { pos: [p.x, y - 3.3, p.z], scale: [0.9, 0.7, 0.9], color: [0.55, 0.36, 0.2] });
          for (const s of [-1, 1]) eng.draw(g.box, { pos: [p.x + s * 0.4, y - 2.5, p.z], scale: [0.04, 1.6, 0.04], color: [0.3, 0.2, 0.12] });
        } else if (p.type === 'birds') {
          for (let k = 0; k < 5; k++) {
            const bx = p.x + (k - 2) * 1.6 + Math.sin(t * 0.4 + p.ph) * 3, by = p.y + Math.abs(k - 2) * 0.5 + Math.sin(t * 1.2 + k) * 0.3, bz = p.z + Math.abs(k - 2) * 0.8;
            const fl = Math.sin(t * 7 + k * 1.3) * 0.6;
            for (const s of [-1, 1]) eng.draw(g.box, { pos: [bx + s * 0.35, by + Math.abs(fl) * 0.1, bz], scale: [0.7, 0.05, 0.22], rz: s * fl, color: night ? [0.7, 0.75, 0.95] : [0.18, 0.2, 0.3] });
          }
        }
      }
    },
  };
  window.Decor = Decor;
})();
