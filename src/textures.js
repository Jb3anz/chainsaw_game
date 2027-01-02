// Procedural offscreen canvas textures for crisp, rich stylized 3D visuals

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { canvas: c, ctx: c.getContext('2d') };
}

function createBarkTexture(base = '#9a4f23', dark = '#5a2a10', light = '#c47238') {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle vertical bark grooves (run along cylinder length)
  for (let i = 0; i < 65; i++) {
    const x = (i / 65) * 256 + (Math.random() - 0.5) * 3;
    const w = 2 + Math.random() * 6;
    ctx.fillStyle = i % 3 === 0 ? light : dark;
    ctx.globalAlpha = 0.22 + Math.random() * 0.35;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 0; y <= 256; y += 32) {
      const wobble = Math.sin((y / 256) * Math.PI * 2 + i) * 3;
      ctx.lineTo(x + wobble, y);
    }
    for (let y = 256; y >= 0; y -= 32) {
      const wobble = Math.sin((y / 256) * Math.PI * 2 + i) * 3;
      ctx.lineTo(x + w + wobble, y);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Bark knots/chips
  for (let i = 0; i < 16; i++) {
    const kx = Math.random() * 256;
    const ky = Math.random() * 256;
    const rx = 5 + Math.random() * 10;
    const ry = 2 + Math.random() * 4;
    ctx.globalAlpha = 0.32;
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(kx, ky, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.2;
    ctx.strokeStyle = light;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return canvas;
}

function createWoodRingTexture(centerCol = '#ffe399', ringCol = '#d57c29', rimCol = '#7c3913') {
  const { canvas, ctx } = makeCanvas(256, 256);
  const cx = 128;
  const cy = 128;

  const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 126);
  grad.addColorStop(0, '#fff2c2');
  grad.addColorStop(0.75, centerCol);
  grad.addColorStop(0.9, '#e7a94f');
  grad.addColorStop(0.94, rimCol);
  grad.addColorStop(1, '#4b2109');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Concentric growth rings with organic wobble
  for (let r = 12; r < 114; r += 10 + Math.random() * 4) {
    ctx.beginPath();
    for (let a = 0; a <= Math.PI * 2 + 0.1; a += 0.2) {
      const rr = r + Math.sin(a * 3 + r) * 2.2 + Math.cos(a * 5) * 1.1;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = ringCol;
    ctx.globalAlpha = 0.35 + (r / 114) * 0.35;
    ctx.lineWidth = 2.6 + (r % 3 === 0 ? 1.5 : 0);
    ctx.stroke();
  }

  // Subtle radial cracks
  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = rimCol;
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const a = i * 1.6 + 0.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10);
    ctx.lineTo(cx + Math.cos(a + 0.04) * 78, cy + Math.sin(a + 0.04) * 78);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return canvas;
}

function createRoadTexture(theme = 'meadow') {
  const { canvas, ctx } = makeCanvas(512, 512);
  const styles = {
    meadow: { base: '#c4ae92', edge: '#a68b6b', curb: '#765b3e', center: '#d8c5a8', dash: '#fff4d9', rut: 'rgba(102,76,48,0.18)', speck: 'rgba(84,60,36,0.22)' },
    autumn: { base: '#c2a080', edge: '#9d795a', curb: '#6d4b31', center: '#d5b696', dash: '#fff2d2', rut: 'rgba(90,58,34,0.22)', speck: 'rgba(72,44,24,0.24)' },
    snow:   { base: '#b9cfe0', edge: '#90aec6', curb: '#6485a1', center: '#d4e5f2', dash: '#ffffff', rut: 'rgba(62,92,122,0.18)', speck: 'rgba(55,80,108,0.18)' },
    sunset: { base: '#bda18a', edge: '#967862', curb: '#684a36', center: '#d2b79e', dash: '#ffefd0', rut: 'rgba(78,48,30,0.24)', speck: 'rgba(64,38,22,0.26)' },
  };
  const s = styles[theme] || styles.meadow;

  // Warm compacted earth road gradient
  const g = ctx.createLinearGradient(0, 0, 512, 0);
  g.addColorStop(0, s.curb);
  g.addColorStop(0.055, s.edge);
  g.addColorStop(0.18, s.base);
  g.addColorStop(0.5, s.center);
  g.addColorStop(0.82, s.base);
  g.addColorStop(0.945, s.edge);
  g.addColorStop(1, s.curb);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  // Tire / blade track ruts for realistic grounded depth
  ctx.fillStyle = s.rut;
  ctx.fillRect(104, 0, 44, 512);
  ctx.fillRect(364, 0, 44, 512);
  ctx.fillRect(238, 0, 36, 512);

  // Fine compacted gravel & sawdust streaks
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,244,218,0.12)' : s.speck;
    ctx.fillRect(x, y, 2 + Math.random() * 4, 3 + Math.random() * 14);
  }

  // Edge ambient shadow under wooden rails
  const shL = ctx.createLinearGradient(0, 0, 54, 0);
  shL.addColorStop(0, 'rgba(35, 18, 8, 0.42)');
  shL.addColorStop(1, 'rgba(35, 18, 8, 0)');
  ctx.fillStyle = shL;
  ctx.fillRect(0, 0, 54, 512);
  const shR = ctx.createLinearGradient(512, 0, 458, 0);
  shR.addColorStop(0, 'rgba(35, 18, 8, 0.42)');
  shR.addColorStop(1, 'rgba(35, 18, 8, 0)');
  ctx.fillStyle = shR;
  ctx.fillRect(458, 0, 54, 512);

  // Subtle cream dashed lane dividers matching the cozy reference!
  ctx.fillStyle = s.dash;
  ctx.globalAlpha = 0.78;
  for (let y = 18; y < 512; y += 102) {
    ctx.fillRect(168, y, 12, 54);
    ctx.fillRect(332, y, 12, 54);
  }
  ctx.globalAlpha = 0.42;
  ctx.fillRect(32, 0, 8, 512);
  ctx.fillRect(472, 0, 8, 512);

  // Faint plank seams
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = s.curb;
  ctx.fillRect(0, 0, 512, 4);
  ctx.fillRect(0, 256, 512, 4);
  ctx.globalAlpha = 1;
  return canvas;
}

// roundRect fallback for Safari < 16 / older browsers (path only, caller fills)
function roundRectPath(ctx, x, y, w, h, r) {
  if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function createCheckeredTexture() {
  const { canvas, ctx } = makeCanvas(512, 256);
  const cols = 10;
  const rows = 5;
  const cw = 512 / cols;
  const ch = 256 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#fffaf2' : '#7b1122';
      ctx.fillRect(c * cw, r * ch, cw + 0.5, ch + 0.5);
    }
  }
  // Golden edge trim at front & back
  ctx.fillStyle = '#ffb82e';
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 246, 512, 10);
  return canvas;
}

function createBannerTexture(text = 'FINISH') {
  // Royal-blue cloth banner with a gold border, checkered end caps and a scalloped hem
  const { canvas, ctx } = makeCanvas(1024, 256);
  const cloth = ctx.createLinearGradient(0, 0, 0, 256);
  cloth.addColorStop(0, '#3a66e0');
  cloth.addColorStop(1, '#14286a');
  ctx.fillStyle = cloth;
  ctx.fillRect(0, 0, 1024, 256);

  // soft diagonal sheen
  ctx.globalAlpha = 0.10;
  ctx.fillStyle = '#ffffff';
  for (let x = -256; x < 1024; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x + 64, 0); ctx.lineTo(x + 64 - 90, 256); ctx.lineTo(x - 90, 256);
    ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // checkered end caps
  const sq = 32;
  for (let y = 0; y < 224; y += sq) {
    for (let x = 0; x < 160; x += sq) {
      const dark = ((x / sq + y / sq) % 2 === 0);
      ctx.fillStyle = dark ? '#101a44' : '#ffffff';
      ctx.fillRect(x, y, sq, sq);
      ctx.fillStyle = dark ? '#101a44' : '#ffffff';
      ctx.fillRect(1024 - 160 + x, y, sq, sq);
    }
  }

  // gold border
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, 1012, 232);
  ctx.strokeStyle = '#fff3b0';
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, 996, 216);

  // lettering: navy outline, white-gold gradient fill
  ctx.font = '400 150px "Titan One", "Fredoka", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 26;
  ctx.strokeStyle = '#0b1440';
  ctx.strokeText(text, 512, 118);
  const tg = ctx.createLinearGradient(0, 50, 0, 190);
  tg.addColorStop(0, '#ffffff');
  tg.addColorStop(0.5, '#ffe680');
  tg.addColorStop(1, '#ffa81e');
  ctx.fillStyle = tg;
  ctx.fillText(text, 512, 118);

  // stars either side of the word
  ctx.fillStyle = '#ffd23f';
  for (const [sx, sy, sr] of [[205, 118, 22], [819, 118, 22]]) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rr = i % 2 === 0 ? sr : sr * 0.45;
      ctx.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }

  // scalloped hem (transparent bites)
  ctx.globalCompositeOperation = 'destination-out';
  for (let x = 32; x < 1024; x += 64) {
    ctx.beginPath();
    ctx.arc(x, 262, 38, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  return canvas;
}

function createBonusPadTexture(text = '1X') {
  const { canvas, ctx } = makeCanvas(512, 128);
  // Warm golden bevel glass plaque like the reference image!
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#ffe696');
  g.addColorStop(0.5, '#f4a836');
  g.addColorStop(1, '#c97416');
  ctx.fillStyle = g;
  ctx.beginPath();
  roundRectPath(ctx, 10, 10, 492, 108, 28);
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#fff5cf';
  ctx.stroke();

  ctx.font = '700 72px "Fredoka", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 11;
  ctx.strokeStyle = '#5c2a08';
  ctx.strokeText(text, 256, 66);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, 256, 66);
  return canvas;
}

function createHazardRingTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  const cx = 128, cy = 128;
  ctx.clearRect(0, 0, 256, 256);

  // Soft outer red danger halo
  const g = ctx.createRadialGradient(cx, cy, 46, cx, cy, 124);
  g.addColorStop(0, 'rgba(255, 55, 35, 0)');
  g.addColorStop(0.6, 'rgba(255, 55, 35, 0.45)');
  g.addColorStop(0.85, 'rgba(255, 25, 25, 0.72)');
  g.addColorStop(1, 'rgba(255, 25, 25, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fill();

  // Crisp dashed warning circle
  ctx.strokeStyle = 'rgba(255, 235, 160, 0.92)';
  ctx.lineWidth = 7;
  ctx.setLineDash([22, 14]);
  ctx.beginPath();
  ctx.arc(cx, cy, 98, 0, Math.PI * 2);
  ctx.stroke();
  return canvas;
}

function createShadowTexture() {
  const { canvas, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, 'rgba(18, 30, 48, 0.48)');
  g.addColorStop(0.55, 'rgba(18, 30, 48, 0.22)');
  g.addColorStop(1, 'rgba(18, 30, 48, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return canvas;
}

function createGlowTexture(inner = 'rgba(255,240,150,0.95)', mid = 'rgba(255,160,40,0.45)') {
  const { canvas, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, inner);
  g.addColorStop(0.4, mid);
  g.addColorStop(1, 'rgba(255,120,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return canvas;
}

function createRingTexture(color = '#ffe552') {
  const { canvas, ctx } = makeCanvas(128, 128);
  ctx.strokeStyle = color;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(64, 64, 48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(64, 64, 48, 0, Math.PI * 2);
  ctx.stroke();
  return canvas;
}

// Tileable (vertically) scrolling chevron pad for boost strips
function createBoostPadTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0, 'rgba(255,160,30,0.0)');
  g.addColorStop(0.12, 'rgba(255,190,40,0.55)');
  g.addColorStop(0.5, 'rgba(255,230,120,0.78)');
  g.addColorStop(0.88, 'rgba(255,190,40,0.55)');
  g.addColorStop(1, 'rgba(255,160,30,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const cy of [64, 192]) {
    ctx.beginPath();
    ctx.moveTo(52, cy + 26);
    ctx.lineTo(128, cy - 30);
    ctx.lineTo(204, cy + 26);
    ctx.lineWidth = 30;
    ctx.strokeStyle = '#7a3008';
    ctx.stroke();
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#fff6c8';
    ctx.stroke();
  }
  return canvas;
}

// Painted stylized hillside terrain texture with organic sunlit patches, grass strokes & wildflowers
function createTerrainTexture(theme = 'sunset') {
  const { canvas, ctx } = makeCanvas(512, 512);
  const cfg = {
    sunset: { base: '#9e8c3e', patchA: '#b49e46', patchB: '#7a6f30', blade: 'rgba(255,232,140,0.22)', flower: ['#ffd26a', '#ff9b54', '#fff0b8'] },
    meadow: { base: '#78b03c', patchA: '#92cc4a', patchB: '#568d2c', blade: 'rgba(220,255,155,0.24)', flower: ['#ff9ecb', '#fff5a0', '#ffffff'] },
    summer: { base: '#84be32', patchA: '#a2d640', patchB: '#5c9422', blade: 'rgba(255,250,150,0.26)', flower: ['#ffe03b', '#ff8c42', '#fff8d4'] },
    autumn: { base: '#b67d34', patchA: '#d09440', patchB: '#8e5722', blade: 'rgba(255,212,120,0.22)', flower: ['#e85828', '#ffba3b', '#b8321c'] },
    snow:   { base: '#dcebf5', patchA: '#f2f9ff', patchB: '#b9cfe2', blade: 'rgba(255,255,255,0.45)', flower: ['#cfe6f8', '#eaf5ff'] },
    night:  { base: '#8ba1c9', patchA: '#a8bce0', patchB: '#667ca6', blade: 'rgba(220,235,255,0.32)', flower: ['#9cd6ff', '#d6f0ff'] },
  }[theme] || { base: '#78b03c', patchA: '#92cc4a', patchB: '#568d2c', blade: 'rgba(220,255,155,0.24)', flower: ['#fff5a0'] };

  ctx.fillStyle = cfg.base;
  ctx.fillRect(0, 0, 512, 512);

  // Soft painterly organic terrain mottling
  for (let i = 0; i < 120; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 18 + Math.random() * 44;
    ctx.fillStyle = i % 2 === 0 ? cfg.patchA : cfg.patchB;
    ctx.globalAlpha = 0.24 + Math.random() * 0.2;
    ctx.beginPath();
    ctx.ellipse(x, y, r * (0.8 + Math.random() * 0.6), r * 0.7, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stylized grass / snow drift strokes (wrap-safe-looking scatter)
  ctx.lineCap = 'round';
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.strokeStyle = i % 3 === 0 ? cfg.patchB : cfg.blade;
    ctx.globalAlpha = i % 3 === 0 ? 0.22 : 0.3;
    ctx.lineWidth = 2 + Math.random() * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 10, y - 8 - Math.random() * 14);
    ctx.stroke();
  }

  // Tiny scattered wildflowers / autumn leaves / frost sparkles
  for (let i = 0; i < 75; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillStyle = cfg.flower[i % cfg.flower.length];
    ctx.globalAlpha = theme === 'snow' || theme === 'night' ? 0.6 : 0.75;
    ctx.beginPath();
    ctx.arc(x, y, 2 + Math.random() * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return canvas;
}

// Shimmering animated water caustic texture for bridge crossings
function createWaterTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, '#0f4c81');
  g.addColorStop(0.5, '#1976b5');
  g.addColorStop(1, '#125a94');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(180, 240, 255, 0.35)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 36; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const w = 18 + Math.random() * 34;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + w * 0.5, y - 6 + Math.random() * 12, x + w, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  for (let i = 0; i < 24; i++) {
    ctx.beginPath();
    ctx.ellipse(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 8, 1.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

// Tactile planked timber bridge deck texture
function createBridgePlankTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = '#5c361a';
  ctx.fillRect(0, 0, 256, 256);
  const planks = 8;
  const ph = 256 / planks;
  for (let i = 0; i < planks; i++) {
    const y = i * ph;
    const shade = (i % 2 === 0 ? '#a96c38' : '#965d2f');
    const pg = ctx.createLinearGradient(0, y, 0, y + ph);
    pg.addColorStop(0, '#c2834c');
    pg.addColorStop(0.2, shade);
    pg.addColorStop(0.88, shade);
    pg.addColorStop(1, '#583116');
    ctx.fillStyle = pg;
    ctx.fillRect(4, y + 2, 248, ph - 4);

    // Subtle grain & nails
    ctx.fillStyle = 'rgba(60, 28, 10, 0.16)';
    ctx.fillRect(10, y + 9, 236, 2);
    ctx.fillRect(10, y + ph - 11, 236, 2);
    ctx.fillStyle = '#3b2416';
    for (const nx of [20, 236]) {
      ctx.beginPath(); ctx.arc(nx, y + ph * 0.5, 3, 0, Math.PI * 2); ctx.fill();
    }
  }
  return canvas;
}

// Glowing golden geometric podium ring for the hero chainsaw title showcase
function createPodiumRingTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  const cx = 128, cy = 128;
  const glow = ctx.createRadialGradient(cx, cy, 24, cx, cy, 120);
  glow.addColorStop(0, 'rgba(255, 240, 160, 0.25)');
  glow.addColorStop(0.68, 'rgba(255, 200, 60, 0.42)');
  glow.addColorStop(0.82, 'rgba(255, 230, 110, 0.85)');
  glow.addColorStop(0.92, 'rgba(255, 190, 40, 0.3)');
  glow.addColorStop(1, 'rgba(255, 160, 20, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(255, 248, 200, 0.9)';
  ctx.lineWidth = 4;
  ctx.setLineDash([18, 12]);
  ctx.beginPath();
  ctx.arc(cx, cy, 102, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255, 224, 110, 0.75)';
  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.stroke();
  return canvas;
}

// Crisp anime/arcade 8-point impact starburst flash (Katana Zero / Hi-Fi Rush hit frame!)
function createStarburstTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  const cx = 128, cy = 128;
  // Soft core halo
  const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, 118);
  halo.addColorStop(0, 'rgba(255,255,255,1)');
  halo.addColorStop(0.18, 'rgba(255,248,200,0.85)');
  halo.addColorStop(0.5, 'rgba(255,190,60,0.22)');
  halo.addColorStop(1, 'rgba(255,140,20,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 256, 256);

  // Sharp spiked starburst rays
  const spikes = 10;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2;
    const isOuter = i % 2 === 0;
    const r = isOuter ? ((i % 4 === 0) ? 124 : 84) : 14;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  const sg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 124);
  sg.addColorStop(0, 'rgba(255,255,255,1)');
  sg.addColorStop(0.35, 'rgba(255,252,220,0.95)');
  sg.addColorStop(0.75, 'rgba(255,220,100,0.65)');
  sg.addColorStop(1, 'rgba(255,180,40,0)');
  ctx.fillStyle = sg;
  ctx.fill();
  return canvas;
}

// Tapered crescent blade slash arc (razor-sharp white core + glowing edge!)
function createSlashArcTexture() {
  const { canvas, ctx } = makeCanvas(512, 128);
  const g = ctx.createLinearGradient(0, 64, 512, 64);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.65)');
  g.addColorStop(0.5, 'rgba(255,255,255,1)');
  g.addColorStop(0.78, 'rgba(255,255,255,0.65)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  // Outer curved glow
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(10, 86);
  ctx.quadraticCurveTo(256, 4, 502, 86);
  ctx.quadraticCurveTo(256, 56, 10, 86);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur = 18;
  ctx.fill();
  // Razor white inner edge
  ctx.beginPath();
  ctx.moveTo(42, 80);
  ctx.quadraticCurveTo(256, 20, 470, 80);
  ctx.quadraticCurveTo(256, 48, 42, 80);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.98)';
  ctx.fill();
  ctx.restore();
  return canvas;
}

// Continuous tapered energy ribbon texture (V=0..1 across width, U=0..1 tail->head)
function createRibbonTexture() {
  const { canvas, ctx } = makeCanvas(256, 64);
  const vg = ctx.createLinearGradient(0, 0, 0, 64);
  vg.addColorStop(0, 'rgba(255,255,255,0)');
  vg.addColorStop(0.24, 'rgba(255,255,255,0.62)');
  vg.addColorStop(0.5, 'rgba(255,255,255,1)');
  vg.addColorStop(0.76, 'rgba(255,255,255,0.62)');
  vg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, 256, 64);
  // Mask out tail softly with alpha fade left->right
  ctx.globalCompositeOperation = 'destination-in';
  const hg = ctx.createLinearGradient(0, 0, 256, 0);
  hg.addColorStop(0, 'rgba(255,255,255,0)');
  hg.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  hg.addColorStop(0.85, 'rgba(255,255,255,1)');
  hg.addColorStop(1, 'rgba(255,255,255,0.92)');
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, 256, 64);
  ctx.globalCompositeOperation = 'source-over';
  return canvas;
}

// Elongated sharp diamond spark streak (for velocity-aligned spark particles!)
function createSparkStreakTexture() {
  const { canvas, ctx } = makeCanvas(128, 32);
  ctx.beginPath();
  ctx.moveTo(0, 16);
  ctx.quadraticCurveTo(64, 0, 128, 16);
  ctx.quadraticCurveTo(64, 32, 0, 16);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, 16, 128, 16);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.78, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fill();
  return canvas;
}

window.GameTextures = {
  createBoostPadTexture,
  createBarkTexture,
  createWoodRingTexture,
  createRoadTexture,
  createCheckeredTexture,
  createBannerTexture,
  createBonusPadTexture,
  createHazardRingTexture,
  createShadowTexture,
  createGlowTexture,
  createRingTexture,
  createTerrainTexture,
  createWaterTexture,
  createBridgePlankTexture,
  createPodiumRingTexture,
  createStarburstTexture,
  createSlashArcTexture,
  createRibbonTexture,
  createSparkStreakTexture,
};
