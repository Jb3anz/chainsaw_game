// Cozy Golden-Hour biomes, skins, oscillating ASMR log stacks & handcrafted courses

const BIOMES = {
  sunset: {
    name: 'Golden Ridge',
    skyTop: [0.64, 0.44, 0.62],
    skyMid: [0.95, 0.69, 0.56],
    skyHorizon: [1.0, 0.89, 0.68],
    sunColor: [1.0, 0.92, 0.62],
    sunPos: [0.50, 0.69],
    lightDir: [0.22, 0.58, -0.78],
    lightColor: [1.0, 0.88, 0.68],
    skyColor: [0.96, 0.80, 0.72],
    groundColor: [0.56, 0.42, 0.24],
    fogColor: [0.98, 0.83, 0.66],
    fogStart: 42,
    fogEnd: 132,
    hillColor: [0.66, 0.58, 0.26],
    hillColorFar: [0.76, 0.62, 0.58],
    canopyPalette: [
      [0.84, 0.46, 0.16], // warm amber pine
      [0.72, 0.30, 0.20], // terracotta rust
      [0.24, 0.46, 0.24], // mossy forest green
      [0.92, 0.64, 0.22], // golden ochre
      [0.48, 0.54, 0.24], // olive spruce
    ],
    bushPalette: [
      [0.86, 0.52, 0.18],
      [0.34, 0.48, 0.22],
      [0.72, 0.32, 0.18],
    ],
    trunkColor: [0.34, 0.20, 0.12],
    fenceColor: [0.56, 0.32, 0.18],
    roadTint: [1.0, 0.96, 0.92],
    cloudColor: [1.0, 0.86, 0.76],
    leafType: 'pine',
    ambient: 'leaves',
  },
  meadow: {
    name: 'Blossom Meadow',
    skyTop: [0.22, 0.64, 0.94],
    skyMid: [0.56, 0.86, 0.99],
    skyHorizon: [0.96, 0.96, 0.86],
    sunColor: [1.0, 0.95, 0.72],
    sunPos: [0.50, 0.72],
    lightDir: [0.36, 0.78, 0.46],
    lightColor: [1.0, 0.96, 0.84],
    skyColor: [0.78, 0.91, 1.0],
    groundColor: [0.46, 0.56, 0.24],
    fogColor: [0.90, 0.96, 0.88],
    fogStart: 46,
    fogEnd: 138,
    hillColor: [0.52, 0.72, 0.26],
    hillColorFar: [0.56, 0.76, 0.64],
    canopyPalette: [
      [0.22, 0.58, 0.20],
      [0.34, 0.68, 0.22],
      [0.18, 0.48, 0.22],
      [0.62, 0.74, 0.24],
      [0.96, 0.62, 0.74],
      [0.98, 0.76, 0.84],
    ],
    bushPalette: [
      [0.28, 0.58, 0.20],
      [0.52, 0.68, 0.22],
      [0.96, 0.66, 0.78],
      [0.98, 0.84, 0.40],
    ],
    trunkColor: [0.40, 0.24, 0.14],
    fenceColor: [0.64, 0.40, 0.22],
    roadTint: [0.80, 0.68, 0.52],
    cloudColor: [1.0, 0.98, 0.94],
    leafType: 'pine',
    ambient: 'petals',
  },
  autumn: {
    name: 'Amber Woods',
    skyTop: [0.46, 0.50, 0.78],
    skyMid: [0.88, 0.72, 0.76],
    skyHorizon: [1.0, 0.88, 0.66],
    sunColor: [1.0, 0.88, 0.56],
    sunPos: [0.50, 0.70],
    lightDir: [-0.36, 0.68, -0.60],
    lightColor: [1.0, 0.90, 0.72],
    skyColor: [0.92, 0.82, 0.88],
    groundColor: [0.62, 0.40, 0.20],
    fogColor: [0.98, 0.84, 0.68],
    fogStart: 42,
    fogEnd: 130,
    hillColor: [0.76, 0.54, 0.22],
    hillColorFar: [0.74, 0.54, 0.52],
    canopyPalette: [
      [0.90, 0.40, 0.14],
      [0.94, 0.62, 0.18],
      [0.70, 0.24, 0.16],
      [0.34, 0.50, 0.24],
    ],
    bushPalette: [
      [0.86, 0.44, 0.16],
      [0.92, 0.64, 0.20],
      [0.64, 0.26, 0.16],
    ],
    trunkColor: [0.34, 0.20, 0.12],
    fenceColor: [0.56, 0.34, 0.18],
    roadTint: [1.0, 0.95, 0.89],
    cloudColor: [1.0, 0.91, 0.82],
    leafType: 'pine',
    ambient: 'leaves',
  },
  snow: {
    name: 'Frosty Peaks',
    skyTop: [0.28, 0.54, 0.84],
    skyMid: [0.64, 0.82, 0.96],
    skyHorizon: [0.96, 0.96, 0.94],
    sunColor: [1.0, 0.97, 0.86],
    sunPos: [0.50, 0.72],
    lightDir: [0.36, 0.74, -0.52],
    lightColor: [1.0, 0.97, 0.92],
    skyColor: [0.80, 0.90, 1.0],
    groundColor: [0.62, 0.72, 0.84],
    fogColor: [0.92, 0.95, 0.98],
    fogStart: 44,
    fogEnd: 136,
    hillColor: [0.86, 0.92, 0.96],
    hillColorFar: [0.74, 0.84, 0.94],
    canopyPalette: [
      [0.18, 0.48, 0.38],
      [0.24, 0.58, 0.46],
      [0.86, 0.93, 0.98],
      [0.16, 0.38, 0.34],
    ],
    bushPalette: [
      [0.22, 0.48, 0.38],
      [0.84, 0.90, 0.96],
      [0.62, 0.48, 0.34],
    ],
    trunkColor: [0.34, 0.22, 0.16],
    fenceColor: [0.52, 0.38, 0.28],
    roadTint: [0.96, 0.98, 1.0],
    cloudColor: [0.99, 0.97, 0.95],
    leafType: 'pine',
    ambient: 'snow',
  },
};


// Extra worlds derived from the originals so the map can hop through every season
BIOMES.summer = Object.assign({}, BIOMES.meadow, {
  name: 'Sunny Summer',
  skyTop: [0.10, 0.55, 0.96], skyMid: [0.40, 0.80, 1.0], skyHorizon: [1.0, 0.96, 0.78],
  sunColor: [1.0, 0.98, 0.78], lightColor: [1.0, 0.98, 0.86],
  groundColor: [0.50, 0.62, 0.20], hillColor: [0.58, 0.78, 0.22], hillColorFar: [0.50, 0.76, 0.66],
  fogColor: [0.92, 0.97, 0.86],
  canopyPalette: [[0.16, 0.56, 0.16], [0.30, 0.70, 0.18], [0.10, 0.46, 0.20], [0.56, 0.78, 0.18]],
  bushPalette: [[0.22, 0.60, 0.16], [0.50, 0.74, 0.18], [1.0, 0.82, 0.20], [0.98, 0.50, 0.30]],
  ambient: 'pollen',
  roadTint: [0.78, 0.64, 0.46],
});
BIOMES.night = Object.assign({}, BIOMES.snow, {
  name: 'Midnight Frost',
  skyTop: [0.03, 0.05, 0.22], skyMid: [0.10, 0.16, 0.42], skyHorizon: [0.34, 0.40, 0.70],
  sunColor: [0.80, 0.86, 1.0], sunPos: [0.72, 0.78],
  lightDir: [-0.3, 0.8, 0.45], lightColor: [0.62, 0.70, 1.0],
  skyColor: [0.20, 0.26, 0.55], groundColor: [0.70, 0.76, 0.92],
  fogColor: [0.20, 0.26, 0.50], hillColor: [0.62, 0.70, 0.90], hillColorFar: [0.36, 0.44, 0.72],
  cloudColor: [0.55, 0.62, 0.90],
  ambient: 'fireflies',
  roadTint: [0.62, 0.70, 0.92],
});

// Start right on the breathtaking Golden Ridge sunset biome!
// Candy-Crush style worlds: 10 levels each
const WORLD_SIZE = 10;
const BIOME_ORDER = ['sunset', 'meadow', 'summer', 'autumn', 'snow', 'night'];
const WORLD_INFO = {
  sunset: { icon: '🍂', season: 'Autumn' },
  meadow: { icon: '🌸', season: 'Spring' },
  summer: { icon: '☀️', season: 'Summer' },
  autumn: { icon: '🍁', season: 'Harvest' },
  snow: { icon: '❄️', season: 'Winter' },
  night: { icon: '🌙', season: 'Midnight' },
};
function biomeKeyForLevel(n) { return BIOME_ORDER[Math.floor((Math.max(1, n) - 1) / WORLD_SIZE) % BIOME_ORDER.length]; }

// Skins cost logs AND (from the 3rd on) must be earned through performance.
const SAW_SKINS = [
  // body = shell, trim = dark frame, handle = arch, grip = rear tube, blade = bar & teeth, accent = fuel cap, eye = iris
  // style = extra 3D parts bolted on (ears, fins, horns, crown...) so skins differ in SHAPE, not just color
  // src: 'shop' (buy with logs, may need a goal) | 'crate' (gacha only) | 'streak' (7-day login reward)
  { id: 'classic', name: 'Buddy', style: 'none', rarity: 'common', src: 'shop', body: [0.10, 0.86, 0.98], trim: [0.05, 0.11, 0.30], handle: [1.0, 0.20, 0.55], grip: [0.80, 0.82, 0.86],
    blade: [0.22, 0.92, 1.0], accent: [1.0, 0.86, 0.2], eye: [0.15, 0.70, 0.95], glow: [0.30, 0.90, 1.0], neon: 0.15, cost: 0 },
  { id: 'kitty', name: 'Kitty', style: 'cat', rarity: 'common', src: 'shop', body: [1.0, 0.62, 0.80], trim: [0.36, 0.10, 0.28], handle: [1.0, 0.95, 0.60], grip: [1.0, 0.90, 0.95],
    blade: [1.0, 0.78, 0.90], accent: [0.55, 0.90, 1.0], eye: [0.30, 0.80, 0.40], glow: [1.0, 0.6, 0.85], neon: 0.22, cost: 160 },
  { id: 'volt', name: 'Rocket', style: 'rocket', rarity: 'common', src: 'shop', body: [1.0, 0.82, 0.12], trim: [0.16, 0.17, 0.26], handle: [0.20, 0.85, 1.0], grip: [0.86, 0.86, 0.90],
    blade: [1.0, 0.88, 0.32], accent: [0.20, 0.85, 1.0], eye: [0.95, 0.55, 0.10], glow: [0.40, 0.92, 1.0], neon: 0.28, cost: 280 },
  { id: 'chomp', name: 'Chomp', style: 'shark', rarity: 'rare', src: 'shop', body: [0.38, 0.55, 0.78], trim: [0.12, 0.18, 0.34], handle: [1.0, 0.45, 0.40], grip: [0.9, 0.93, 1.0],
    blade: [0.85, 0.95, 1.0], accent: [1.0, 0.35, 0.35], eye: [0.1, 0.1, 0.2], glow: [0.5, 0.8, 1.0], neon: 0.16, cost: 480,
    req: { stat: 'cleared', n: 3, text: '3 levels cleared' } },
  { id: 'emerald', name: 'Viper', style: 'viper', rarity: 'rare', src: 'shop', body: [0.07, 0.13, 0.10], trim: [0.04, 0.24, 0.10], handle: [0.30, 1.0, 0.22], grip: [0.16, 0.28, 0.18],
    blade: [0.22, 1.0, 0.34], accent: [0.76, 1.0, 0.08], eye: [1.0, 0.92, 0.08], glow: [0.22, 1.0, 0.34], neon: 0.72, cost: 650,
    req: { stat: 'maxChain', n: 8, text: 'Chain 8' } },
  { id: 'timber', name: 'Timber Bear', style: 'bear', rarity: 'rare', src: 'shop', body: [0.86, 0.48, 0.20], trim: [0.26, 0.14, 0.08], handle: [0.92, 0.20, 0.18], grip: [0.32, 0.22, 0.14],
    blade: [0.90, 0.74, 0.48], accent: [1.0, 0.80, 0.24], eye: [1.0, 0.78, 0.20], glow: [1.0, 0.62, 0.18], neon: 0.20, cost: 800,
    req: { stat: 'cleared', n: 8, text: '8 levels cleared' } },
  { id: 'bot', name: 'Mecha', style: 'robot', rarity: 'epic', src: 'shop', body: [0.68, 0.74, 0.84], trim: [0.14, 0.18, 0.26], handle: [1.0, 0.48, 0.10], grip: [0.22, 0.26, 0.34],
    blade: [0.24, 0.92, 1.0], accent: [1.0, 0.28, 0.12], eye: [1.0, 0.32, 0.10], glow: [1.0, 0.50, 0.16], neon: 0.48, cost: 1100,
    req: { stat: 'perfects', n: 2, text: '2 perfect clears' } },
  { id: 'royal', name: 'Royal', style: 'crown', rarity: 'epic', src: 'shop', body: [0.46, 0.16, 0.84], trim: [0.14, 0.06, 0.30], handle: [1.0, 0.80, 0.16], grip: [0.34, 0.12, 0.54],
    blade: [1.0, 0.84, 0.28], accent: [1.0, 0.26, 0.64], eye: [1.0, 0.90, 0.35], glow: [0.90, 0.46, 1.0], neon: 0.45, cost: 1400,
    req: { stat: 'topTier', n: 4, text: '4 top-bonus clears' } },
  { id: 'punk', name: 'Mohawk', style: 'punk', rarity: 'epic', src: 'crate', body: [0.12, 0.12, 0.18], trim: [0.02, 0.02, 0.06], handle: [1.0, 0.1, 0.6], grip: [0.5, 0.5, 0.6],
    blade: [1.0, 0.2, 0.7], accent: [0.2, 1.0, 0.5], eye: [1.0, 0.2, 0.7], glow: [1.0, 0.2, 0.7], neon: 0.6, cost: 0 },
  { id: 'plasma', name: 'Saturn', style: 'ufo', rarity: 'epic', src: 'shop', body: [0.09, 0.11, 0.24], trim: [0.03, 0.04, 0.12], handle: [1.0, 0.24, 0.78], grip: [0.22, 0.86, 1.0],
    blade: [0.24, 1.0, 1.0], accent: [0.30, 1.0, 1.0], eye: [0.20, 1.0, 1.0], glow: [0.30, 0.95, 1.0], neon: 0.78, cost: 1900,
    req: { stat: 'stars', n: 20, text: '20 stars earned' } },
  { id: 'inferno', name: 'Gold Shark', style: 'goldshark', rarity: 'legendary', src: 'crate', body: [1.0, 0.78, 0.16], trim: [0.34, 0.08, 0.06], handle: [1.0, 0.96, 0.82], grip: [1.0, 0.82, 0.32],
    blade: [1.0, 0.92, 0.42], accent: [1.0, 0.22, 0.14], eye: [1.0, 0.20, 0.12], glow: [1.0, 0.88, 0.26], neon: 0.55, cost: 0 },
  { id: 'lava', name: 'Magma', style: 'demon', rarity: 'legendary', src: 'streak', body: [0.16, 0.06, 0.06], trim: [0.05, 0.02, 0.02], handle: [1.0, 0.4, 0.05], grip: [0.3, 0.1, 0.08],
    blade: [1.0, 0.45, 0.05], accent: [1.0, 0.85, 0.2], eye: [1.0, 0.9, 0.2], glow: [1.0, 0.45, 0.05], neon: 1.0, cost: 0 },
  { id: 'halo', name: 'Archangel', style: 'halo', rarity: 'legendary', src: 'crate', body: [1.0, 0.98, 0.94], trim: [0.85, 0.75, 0.45], handle: [1.0, 0.85, 0.3], grip: [1.0, 1.0, 1.0],
    blade: [1.0, 0.95, 0.7], accent: [0.4, 0.88, 1.0], eye: [0.35, 0.85, 1.0], glow: [1.0, 0.95, 0.7], neon: 0.60, cost: 0 },
];

// Blade trails (cosmetic): equipped from the shop or Customize Garage, buyable with logs or found in crates
const TRAILS = [
  { id: 'none',    name: 'None',     icon: '·',  color: null, rarity: 'common', cost: 0 },
  { id: 'fire',    name: 'Blaze',    icon: '🔥', color: [1.0, 0.5, 0.1], rarity: 'rare', cost: 180 },
  { id: 'ice',     name: 'Frost',    icon: '❄️', color: [0.5, 0.9, 1.0], rarity: 'rare', cost: 180 },
  { id: 'toxic',   name: 'Toxic',    icon: '☣️', color: [0.5, 1.0, 0.2], rarity: 'rare', cost: 240 },
  { id: 'hearts',  name: 'Candy',    icon: '💖', color: [1.0, 0.45, 0.7], rarity: 'epic', cost: 420 },
  { id: 'rainbow', name: 'Rainbow',  icon: '🌈', color: 'rainbow', rarity: 'epic', cost: 550 },
  { id: 'gold',    name: 'Gold Dust',icon: '✨', color: [1.0, 0.85, 0.2], rarity: 'legendary', cost: 850 },
];

// Live 3D Customize Garage palettes
const CUSTOM_PAINTS = [
  { id: 'default', name: 'Stock',   hex: 'linear-gradient(135deg,#94a3b8,#334155)', rgb: null, cost: 0 },
  { id: 'cyan',    name: 'Turbo',   hex: '#00e5ff', rgb: [0.06, 0.88, 1.0],  cost: 0 },
  { id: 'orange',  name: 'Blaze',   hex: '#ff6a1a', rgb: [1.0, 0.42, 0.10],  cost: 120 },
  { id: 'magenta', name: 'Hyper',   hex: '#ff2e88', rgb: [1.0, 0.18, 0.53],  cost: 120 },
  { id: 'lime',    name: 'Nitro',   hex: '#39ff14', rgb: [0.22, 1.0, 0.14],  cost: 160 },
  { id: 'gold',    name: 'Midas',   hex: '#ffd23f', rgb: [1.0, 0.82, 0.18],  cost: 280 },
  { id: 'violet',  name: 'Plasma',  hex: '#9b5cff', rgb: [0.60, 0.34, 1.0],  cost: 220 },
  { id: 'crimson', name: 'Fury',    hex: '#ff1f3d', rgb: [0.96, 0.12, 0.22], cost: 180 },
  { id: 'carbon',  name: 'Stealth', hex: '#1e293b', rgb: [0.11, 0.14, 0.20], cost: 240 },
  { id: 'arctic',  name: 'Arctic',  hex: '#f1f5f9', rgb: [0.94, 0.96, 0.99], cost: 200 },
];

const CUSTOM_BLADES = [
  { id: 'default', name: 'Stock',   hex: 'linear-gradient(135deg,#e2e8f0,#64748b)', blade: null, glow: null, cost: 0 },
  { id: 'cyan',    name: 'Cyan',    hex: '#00e5ff', blade: [0.20, 0.95, 1.0],  glow: [0.25, 0.92, 1.0],  cost: 0 },
  { id: 'solar',   name: 'Solar',   hex: '#ffd23f', blade: [1.0, 0.85, 0.24],  glow: [1.0, 0.82, 0.18],  cost: 140 },
  { id: 'magma',   name: 'Molten',  hex: '#ff521b', blade: [1.0, 0.36, 0.12],  glow: [1.0, 0.44, 0.12],  cost: 180 },
  { id: 'pink',    name: 'Laser',   hex: '#ff2e88', blade: [1.0, 0.24, 0.62],  glow: [1.0, 0.28, 0.68],  cost: 200 },
  { id: 'acid',    name: 'Acid',    hex: '#5dff2b', blade: [0.36, 1.0, 0.22],  glow: [0.42, 1.0, 0.24],  cost: 160 },
  { id: 'chrome',  name: 'Chrome',  hex: '#e2e8f0', blade: [0.94, 0.97, 1.0],  glow: [0.75, 0.92, 1.0],  cost: 260 },
];

const CUSTOM_GRIPS = [
  { id: 'default', name: 'Stock',   hex: 'linear-gradient(135deg,#475569,#1e293b)', handle: null, grip: null, cost: 0 },
  { id: 'pink',    name: 'Neon',    hex: '#ff2e7e', handle: [1.0, 0.18, 0.50], grip: [0.16, 0.18, 0.24], cost: 0 },
  { id: 'gold',    name: 'Gold',    hex: '#ffb800', handle: [1.0, 0.72, 0.08], grip: [0.16, 0.14, 0.12], cost: 100 },
  { id: 'cyan',    name: 'Ice',     hex: '#00e5ff', handle: [0.06, 0.88, 1.0], grip: [0.90, 0.96, 1.0],  cost: 100 },
  { id: 'white',   name: 'Pro',     hex: '#f8fafc', handle: [0.96, 0.98, 1.0], grip: [0.22, 0.26, 0.34], cost: 120 },
  { id: 'dark',    name: 'Ops',     hex: '#334155', handle: [0.20, 0.24, 0.32], grip: [0.08, 0.10, 0.14], cost: 120 },
];

// Permanent upgrades bought with banked logs (balanced progression, 4 levels each!)
const UPGRADES = [
  { id: 'power',  icon: '🪓', name: 'Blade Power',   desc: '+1 chop damage vs tough logs',   costs: [110, 260, 560, 1100] },
  { id: 'tank',   icon: '⛽', name: 'Fuel Tank',     desc: '+20 max fuel per level',         costs: [85, 200, 440, 880] },
  { id: 'leap',   icon: '🚀', name: 'Leap Reach',    desc: '+1.4 max leap distance',         costs: [95, 230, 490, 960] },
  { id: 'blade',  icon: '⚡', name: 'Blade Width',   desc: 'Wider cutting blade',            costs: [95, 230, 490, 960] },
  { id: 'magnet', icon: '🎯', name: 'Pickup Radius', desc: 'Bigger mid-air cut window',      costs: [80, 190, 420, 840] },
  { id: 'value',  icon: '💰', name: 'Log Value',     desc: '+20% payout per level',          costs: [120, 280, 600, 1200] },
  { id: 'chain',  icon: '🔥', name: 'Combo Start',   desc: 'Start chain +2, slower decay',   costs: [110, 250, 540, 1060] },
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateLevel(levelNum) {
  const biomeKey = biomeKeyForLevel(levelNum);
  const biome = BIOMES[biomeKey];
  const rng = mulberry32(levelNum * 2027 + 91);

  const logs = [];
  const stumps = [];
  const props = [];
  const clouds = [];
  const bridges = [];   // narrow bridge zones: landing outside |x| < half is a fall
  const pads = [];      // boost strips that turbo-charge a slide

  // Supports elevated mid-air logs, left-right oscillation, forward/back rolling (zAmp),
  // and unsliceable iron beams (extra.iron).
  const makeLog = (x, z, y = 2.05, len = 2.45, radius = 0.38, golden = false, moveAmp = 0, moveSpd = 0, movePhase = 0, extra = null) => Object.assign({
    baseX: x,
    baseY: y,
    baseZ: z,
    x, z, y,
    len,
    radius,
    golden,
    iron: false,
    barrel: false,
    moveAmp,
    moveSpd,
    movePhase,
    zAmp: 0,
    zSpd: 0,
    zPhase: 0,
    roll: 0,
    bobPhase: rng() * Math.PI * 2,
    sliced: false,
    clanged: false,
    highlight: 0,
    warn: 0,
    hp: 1,
    maxHp: 1,
    tier: golden ? 'gold' : 'pine',
    dmgFlash: 0,
    shakeT: 0,
    lastHitAt: -10,
  }, extra || {});

  const makeIron = (x, z, y = 1.9, len = 1.6) => makeLog(x, z, y, len, 0.34, false, 0, 0, 0, { iron: true });

  const makeStump = (x, z, scale = 0.90) => ({
    x, z,
    radius: 0.86 * scale,
    height: 1.38 * scale,
    scale,
    axeAngle: (rng() - 0.5) * 0.4,
    pulse: rng() * Math.PI * 2,
    minD: 99,
    passed: false,
  });

  const makeBarrel = (x, z, y = 1.9) => makeLog(x, z, y, 2.0, 0.5, false, 0, 0, 0, { barrel: true });

  const makePad = (x, z) => ({ x, z, cool: 0 });

  let finishZ = -68;

  if (levelNum === 1) {
    // Elevated mid-air log ribbons right along your parabolic flight path — super juicy & intuitive!
    logs.push(makeLog(0, -8.5,  1.65, 2.55, 0.38, false));
    logs.push(makeLog(0, -11.4, 2.35, 2.55, 0.38, false));
    logs.push(makeLog(0, -14.3, 2.55, 2.55, 0.38, false));
    logs.push(makeLog(0, -17.2, 1.95, 2.60, 0.40, true));

    // A boost strip teaches the slide mechanic right away
    pads.push(makePad(0, -21.0));

    // Gentle rhythmic oscillating mid-air stack!
    for (let i = 0; i < 3; i++) {
      logs.push(makeLog(0, -24.5 - i * 2.8, 2.25 + (i === 1 ? 0.4 : 0), 2.45, 0.38, i === 2, 1.85, 1.35, i * 0.65));
    }

    // Sweeping elevated diagonal ribbon (high peak golden log in middle!)
    logs.push(makeLog(-1.6, -35.5, 1.75, 2.35, 0.37, false));
    logs.push(makeLog(-0.5, -38.4, 2.65, 2.35, 0.37, true));
    logs.push(makeLog( 0.6, -41.3, 2.45, 2.35, 0.37, false));
    logs.push(makeLog( 1.7, -44.2, 1.65, 2.45, 0.38, false));

    // Just ONE clean stump hazard on the floor with elevated flanking bonus arcs!
    stumps.push(makeStump(0, -51.5, 0.90));
    logs.push(makeLog(-2.45, -50.2, 2.1, 1.95, 0.36, false));
    logs.push(makeLog(-2.45, -53.0, 1.85, 1.95, 0.36, true));
    logs.push(makeLog( 2.45, -50.2, 2.1, 1.95, 0.36, false));
    logs.push(makeLog( 2.45, -53.0, 1.85, 1.95, 0.36, true));

    // Grand finale mid-air cascade straight into the checkered finish!
    logs.push(makeLog(0, -59.0, 1.8, 2.55, 0.38, false));
    logs.push(makeLog(0, -61.8, 2.5, 2.55, 0.38, false));
    logs.push(makeLog(0, -64.6, 2.0, 2.65, 0.40, true));
    finishZ = -70;
  } else {
    // Rich procedural pacing: difficulty scales smoothly 0 -> 1 over levels 1..30+,
    // with anti-repeat memory, guaranteed finale cascade, and 13 distinct set-pieces:
    //  0 arch · 1 oscillating wave · 2 diagonal sweep · 3 stump flanked by gold
    //  4 split lane · 5 rolling logs · 6 rhythm zig-zag · 7 narrow bridge · 8 explosive barrel
    //  9 twin stump slalom · 10 barrel chain reaction · 11 S-curve ribbon · 12 double-decker stack
    const diff = Math.min(1, (levelNum - 1) / 30);
    const pool = [0, 1, 2];
    if (levelNum >= 2) pool.push(11);
    if (levelNum >= 3) pool.push(4, 7);
    if (levelNum >= 4) pool.push(5, 12);
    if (levelNum >= 5) pool.push(6);
    if (levelNum >= 6) pool.push(8);
    if (levelNum >= 8) pool.push(9, 10);

    const segments = Math.min(9, 5 + Math.floor(levelNum / 4));
    const maxStumps = levelNum <= 2 ? 1 : Math.min(3, 2 + Math.floor(diff * 1.2));
    const maxBridges = levelNum >= 7 ? 2 : 1;
    let stumpsPlaced = 0;
    let bridgesPlaced = 0;
    let lastPattern = -1;
    let segsSincePad = 1;
    let cursorZ = -9.5;
    const speedScale = 1 + diff * 0.42;

    const pickPattern = (s) => {
      if (s === 0) return (levelNum >= 2 && rng() < 0.4) ? 11 : 0;
      const canStump = stumpsPlaced < maxStumps && s >= 2 && s < segments - 1;
      let candidates = pool.filter((p) => {
        if (p === lastPattern) return false;
        if (p === 7 && (bridgesPlaced >= maxBridges || s < 2 || s >= segments - 1)) return false;
        if (p === 9 && (!canStump || lastPattern === 3 || lastPattern === 7)) return false;
        return true;
      });
      if (!candidates.length) candidates = [0, 1, 2].filter((p) => p !== lastPattern);
      if (canStump && lastPattern !== 3 && lastPattern !== 9 && lastPattern !== 7 && rng() < 0.24) return 3;
      return candidates[Math.floor(rng() * candidates.length)];
    };

    for (let s = 0; s < segments; s++) {
      const pattern = pickPattern(s);
      lastPattern = pattern;

      // Smart boost strip placement before open/straight segments (never before bridges or twin stumps)
      const padFriendly = pattern !== 7 && pattern !== 9 && pattern !== 3;
      if (s >= 1 && padFriendly && (segsSincePad >= 3 || rng() < 0.28)) {
        pads.push(makePad((rng() - 0.5) * 1.4, cursorZ + 2.4));
        segsSincePad = 0;
      } else {
        segsSincePad += 1;
      }

      if (pattern === 0) {
        // Elevated parabolic arch stack (4–5 logs). From level 2 an iron beam may replace one log.
        const count = diff > 0.45 && rng() < 0.45 ? 5 : 4;
        const lane = (rng() < 0.5 ? -1 : 1) * rng() * (1.15 + diff * 0.45);
        const ironChance = 0.35 + diff * 0.30;
        const ironIdx = (levelNum >= 2 && s > 0 && rng() < ironChance) ? 1 + Math.floor(rng() * (count - 2)) : -1;
        for (let i = 0; i < count; i++) {
          const arcY = 1.65 + Math.sin((i / (count - 1)) * Math.PI) * 1.15;
          if (i === ironIdx) logs.push(makeIron(lane, cursorZ - i * 2.6, arcY, 1.68));
          else logs.push(makeLog(lane, cursorZ - i * 2.6, arcY, 2.45, 0.38, i === count - 1));
        }
        cursorZ -= count * 2.6 + 5.2;
      } else if (pattern === 1) {
        // Hypnotic oscillating mid-air wave (scales smoothly with level difficulty)
        const count = 3 + (rng() < 0.45 + diff * 0.25 ? 1 : 0);
        const amp = 1.6 + rng() * (0.65 + diff * 0.35);
        const spd = (1.2 + rng() * 0.65) * speedScale;
        const phaseStep = 0.55 + rng() * 0.4;
        for (let i = 0; i < count; i++) {
          const arcY = 1.85 + Math.sin((i / Math.max(1, count - 1)) * Math.PI) * 0.85;
          logs.push(makeLog(0, cursorZ - i * 2.7, arcY, 2.38, 0.37, i === count - 1 && rng() < 0.7, amp, spd, i * phaseStep));
        }
        cursorZ -= count * 2.7 + 5.6;
      } else if (pattern === 2) {
        // Sweeping ASMR diagonal arc
        const dir = rng() < 0.5 ? 1 : -1;
        const count = 4;
        for (let i = 0; i < count; i++) {
          const arcY = 1.65 + Math.sin((i / (count - 1)) * Math.PI) * 1.1;
          logs.push(makeLog(dir * (-1.75 + i * 1.18), cursorZ - i * 2.55, arcY, 2.4, 0.37, i === count - 1));
        }
        cursorZ -= count * 2.55 + 5.4;
      } else if (pattern === 3) {
        // Clean single stump flanked by elevated golden bonus arcs
        stumpsPlaced += 1;
        const sx = (rng() - 0.5) * 0.7;
        stumps.push(makeStump(sx, cursorZ - 2.0, 0.88));
        logs.push(makeLog(-2.45, cursorZ - 1.0, 2.05, 1.9, 0.36, false));
        logs.push(makeLog(-2.45, cursorZ - 3.6, 1.75, 1.9, 0.36, true));
        logs.push(makeLog( 2.45, cursorZ - 1.0, 2.05, 1.9, 0.36, false));
        logs.push(makeLog( 2.45, cursorZ - 3.6, 1.75, 1.9, 0.36, true));
        cursorZ -= 9.5;
      } else if (pattern === 4) {
        // SPLIT LANE — safe side: plain logs. Risky side: golden logs guarded by an iron beam.
        const safe = rng() < 0.5 ? -1 : 1;
        const risk = -safe;
        for (let i = 0; i < 3; i++) {
          logs.push(makeLog(safe * 2.05, cursorZ - i * 2.7, 1.8 + (i === 1 ? 0.35 : 0), 2.2, 0.37, false));
        }
        logs.push(makeLog(risk * 2.05, cursorZ,           1.8, 2.2, 0.37, true));
        logs.push(makeIron(risk * 2.05, cursorZ - 1.35, 1.95, 1.5));
        logs.push(makeLog(risk * 2.05, cursorZ - 2.7,     2.0, 2.2, 0.37, true));
        logs.push(makeLog(risk * 2.05, cursorZ - 5.4,     1.9, 2.2, 0.37, true));
        cursorZ -= 5.4 + 5.6;
      } else if (pattern === 5) {
        // ROLLING LOGS — logs rolling forward/back along the road
        const count = 3 + (diff > 0.6 ? 1 : 0);
        const spd = (1.45 + rng() * 0.55) * speedScale;
        for (let i = 0; i < count; i++) {
          logs.push(makeLog((i % 2 === 0 ? -0.45 : 0.45), cursorZ - i * 3.4, 1.95, 2.65, 0.4, i === count - 1, 0, 0, 0, { zAmp: 1.45, zSpd: spd, zPhase: i * 1.85 }));
        }
        cursorZ -= count * 3.4 + 5.6;
      } else if (pattern === 6) {
        // RHYTHM ZIG-ZAG — fast alternating lanes
        const count = 5;
        for (let i = 0; i < count; i++) {
          const lane = (i % 2 === 0 ? -1 : 1) * 1.25;
          logs.push(makeLog(lane, cursorZ - i * 2.3, 1.85 + (i % 2) * 0.5, 2.1, 0.36, i === count - 1, 0.85, 2.6 * speedScale, i * Math.PI));
        }
        cursorZ -= count * 2.3 + 5.4;
      } else if (pattern === 8) {
        // EXPLOSIVE BARREL — cut it and every log around it blows up with it
        const c = cursorZ;
        logs.push(makeLog(-1.7, c,       1.9, 2.2, 0.37, false));
        logs.push(makeLog( 1.7, c - 1.3, 2.1, 2.2, 0.37, false));
        logs.push(makeBarrel(0, c - 2.7, 1.9));
        logs.push(makeLog(-1.7, c - 4.1, 2.1, 2.2, 0.37, false));
        logs.push(makeLog( 1.7, c - 5.4, 1.9, 2.2, 0.37, true));
        logs.push(makeLog(0,    c - 8.2, 2.0, 2.4, 0.38, false));
        cursorZ -= 8.2 + 5.6;
      } else if (pattern === 9) {
        // TWIN STUMP SLALOM — two offset stumps with a golden ribbon threading right between!
        stumpsPlaced += 1;
        const side = rng() < 0.5 ? -1 : 1;
        stumps.push(makeStump(side * 1.9, cursorZ - 2.2, 0.84));
        stumps.push(makeStump(-side * 1.9, cursorZ - 7.8, 0.84));
        logs.push(makeLog(-side * 0.8, cursorZ - 1.8, 2.15, 2.0, 0.36, false));
        logs.push(makeLog(0,           cursorZ - 4.8, 2.55, 2.1, 0.38, true));
        logs.push(makeLog(side * 0.8,  cursorZ - 7.8, 2.05, 2.0, 0.36, true));
        cursorZ -= 12.6;
      } else if (pattern === 10) {
        // BARREL CHAIN REACTION — two explosive barrels flanking a golden cluster
        const c = cursorZ;
        logs.push(makeBarrel(-1.35, c - 1.8, 1.9));
        logs.push(makeLog( 0.8,     c - 0.6, 2.0, 2.1, 0.37, false));
        logs.push(makeLog(-2.2,     c - 3.6, 2.1, 1.9, 0.36, true));
        logs.push(makeBarrel( 1.35, c - 5.2, 1.9));
        logs.push(makeLog(-0.6,     c - 6.2, 2.1, 2.1, 0.37, true));
        logs.push(makeLog( 2.1,     c - 7.4, 1.95, 1.9, 0.36, true));
        cursorZ -= 12.8;
      } else if (pattern === 11) {
        // S-CURVE RIBBON — sweeping 6-log serpentine wave across the road
        const dir = rng() < 0.5 ? 1 : -1;
        const count = 6;
        for (let i = 0; i < count; i++) {
          const t = i / (count - 1);
          const x = Math.sin(t * Math.PI * 2) * 1.95 * dir;
          const arcY = 1.7 + Math.sin(t * Math.PI) * 1.1;
          logs.push(makeLog(x, cursorZ - i * 2.25, arcY, 2.3, 0.37, i === 2 || i === count - 1));
        }
        cursorZ -= count * 2.25 + 5.2;
      } else if (pattern === 12) {
        // DOUBLE-DECKER STACK — ground slide row underneath an elevated golden arc
        const lane = (rng() - 0.5) * 1.2;
        for (let i = 0; i < 4; i++) {
          logs.push(makeLog(lane, cursorZ - i * 2.5, 0.92, 2.55, 0.38, i === 3));
          if (i === 1 || i === 2) logs.push(makeLog(lane, cursorZ - i * 2.5, 2.85, 2.3, 0.38, true));
        }
        cursorZ -= 4 * 2.5 + 5.4;
      } else {
        // NARROW BRIDGE — stay on the planks! Landing in the water is a fail.
        bridgesPlaced += 1;
        const z0 = cursorZ + 2.5;
        const z1 = cursorZ - 21;
        bridges.push({ z0, z1, half: 1.9 });
        for (let i = 0; i < 4; i++) {
          const arcY = 1.7 + Math.sin((i / 3) * Math.PI) * 1.0;
          logs.push(makeLog((i % 2 === 0 ? -0.5 : 0.5), cursorZ - 1.5 - i * 2.8, arcY, 2.2, 0.37, i === 3));
        }
        cursorZ = z1 - 6.0;
      }
    }

    // Guaranteed grand finale cascade straight into the checkered finish gate!
    const finCount = 3 + (diff > 0.5 ? 1 : 0);
    for (let i = 0; i < finCount; i++) {
      const arcY = 1.75 + Math.sin((i / Math.max(1, finCount - 1)) * Math.PI) * 0.95;
      logs.push(makeLog(0, cursorZ - i * 2.55, arcY, 2.6, 0.39, i === finCount - 1));
    }
    finishZ = cursorZ - finCount * 2.55 - 4.2;
  }

  // Structured woodland corridor: 3 staggered pine rows + tidy fence-border bushes + fence-safe boulders.
  const roadHalf = 4.2;
  const hsh = (a, b) => {
    const v = Math.sin(a * 127.1 + b * 311.7 + levelNum * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const ROCK_TINTS = [
    [0.64, 0.62, 0.66], [0.54, 0.54, 0.60], [0.70, 0.66, 0.58],
    [0.48, 0.46, 0.46], [0.74, 0.74, 0.78], [0.60, 0.56, 0.50],
  ];
  // Variant half-width multipliers matching Engine3D makeRockData (variant 2 is wider flat slab)
  const ROCK_W_MULT = [1.18, 0.97, 1.65, 1.18, 1.30];
  const pushRock = (side, rx0, rz0, sc, k) => {
    const v = Math.floor(hsh(rx0, rz0 + k) * 5);
    const sx = 0.85 + hsh(rx0 + 1, rz0 + k) * 0.36;
    const sy = 0.78 + hsh(rz0, rx0 + k) * 0.42;
    const sz = 0.85 + hsh(rx0, rz0 + 2 + k) * 0.36;
    // Actual rendered half-width of the boulder along X (matching game.js draw scale + mesh w factor)
    const halfW = 1.0 * sc * sx * (ROCK_W_MULT[v] || 1.25);
    const minDist = roadHalf + 2.25 + halfW;
    const cameraPull = rz0 > -4 ? 2.4 : 0; // Keep title-screen camera lanes completely clear
    const absX = Math.max(Math.abs(rx0), minDist + cameraPull);
    const clampedX = side * absX;
    props.push({
      type: 'rock',
      variant: v,
      x: clampedX,
      z: rz0,
      scale: sc,
      sx, sy, sz,
      tilt: (hsh(rx0 + 3, rz0 + k) - 0.5) * 0.24,
      tilt2: (hsh(rx0, rz0 + 4 + k) - 0.5) * 0.24,
      tint: ROCK_TINTS[Math.floor(hsh(rx0 + 5, rz0 + k) * ROCK_TINTS.length)],
      tuft: hsh(rx0 + 6, rz0 + k) < 0.55,
      ry: hsh(rx0 + 7, rz0 + k) * Math.PI * 2,
    });
  };

  // Fence posts cleanly aligned along the road edge
  for (let z = 10; z > finishZ - 1; z -= 4.0) {
    props.push({ type: 'post', x: -roadHalf - 0.2, z, h: 1.08 });
    props.push({ type: 'post', x: roadHalf + 0.2, z, h: 1.08 });
  }

  // Organized 3-tier pine forest (staggered between left & right sides for lush, balanced framing)
  const pineRows = [
    { step: 6.8, baseD: roadHalf + 4.8,  jitterD: 1.2, minS: 0.96, varS: 0.34, stagger: 3.4 },
    { step: 8.2, baseD: roadHalf + 10.6, jitterD: 2.2, minS: 1.28, varS: 0.48, stagger: 4.1 },
    { step: 10.5, baseD: roadHalf + 17.8, jitterD: 3.4, minS: 1.62, varS: 0.62, stagger: 5.25 },
  ];
  pineRows.forEach((row, rIdx) => {
    for (const side of [-1, 1]) {
      const zStart = 12 - (side === 1 ? row.stagger : 0);
      let idx = 0;
      for (let z = zStart; z > finishZ - 48; z -= row.step) {
        const jz = (hsh(z + rIdx * 17, side) - 0.5) * 1.8;
        const pz = z + jz;
        const camExtra = (pz > -6 && rIdx === 0) ? 2.6 : 0; // Keep title camera unobstructed
        const dist = row.baseD + camExtra + hsh(side * 11, z + rIdx * 7) * row.jitterD;
        const colIdx = (idx + (side === 1 ? 2 : 0) + rIdx) % biome.canopyPalette.length;
        props.push({
          type: 'pine',
          x: side * dist,
          z: pz,
          scale: row.minS + hsh(z, rIdx + side * 3) * row.varS,
          color: biome.canopyPalette[colIdx],
          swayOffset: hsh(pz, dist) * Math.PI * 2,
        });
        idx++;
      }
    }
  });

  // Tidy border shrubs & fence-safe boulder clusters along the corridor
  for (let z = 10; z > finishZ - 44; z -= 5.2) {
    for (const side of [-1, 1]) {
      const bz = z + (side === 1 ? -2.4 : 0) + (hsh(z, side * 5) - 0.5) * 1.2;
      if (hsh(bz, side) < 0.72) {
        const bCam = bz > -4 ? 1.8 : 0;
        const bScale = 0.58 + hsh(side * 9, bz) * 0.34;
        props.push({
          type: 'bush',
          x: side * (roadHalf + 1.9 + bCam + hsh(bz, side + 2) * 1.9),
          z: bz,
          scale: bScale,
          color: biome.bushPalette[Math.floor(hsh(bz, side + 4) * biome.bushPalette.length)],
          ry: hsh(bz, side + 6) * Math.PI * 2,
        });
      }

      // Small-to-medium natural boulder clusters strictly behind the fence line
      const roll = hsh(z + 13, side * 7);
      if (roll < 0.34 && bz < -4) {
        const sc = 0.56 + hsh(z + 3, side) * 0.54;
        const baseX = side * (roadHalf + 5.8 + hsh(side, z + 5) * 5.2);
        pushRock(side, baseX, bz + 0.6, sc, 0);
        if (roll < 0.19) {
          pushRock(side, baseX + side * (1.2 + sc * 0.8), bz - 0.7, sc * 0.55, 1);
        }
        if (roll < 0.10) {
          pushRock(side, baseX - side * (0.9 * sc), bz + 1.5, sc * 0.36, 2);
        }
      }
    }
  }

  // Fluffy layered sunset clouds framing the sky cleanly
  for (let i = 0; i < 11; i++) {
    clouds.push({
      x: (i % 2 === 0 ? -1 : 1) * (12 + rng() * 34),
      y: 19 + rng() * 11,
      z: -32 - rng() * 92,
      scale: 2.3 + rng() * 2.8,
      speed: 0.28 + rng() * 0.45,
    });
  }

  // Glowing golden bonus multiplier plaques behind the finish line
  const maxTier = Math.min(5, 3 + Math.floor((levelNum - 1) / 2));
  const bonusLogs = [];
  for (let t = 0; t < maxTier; t++) {
    bonusLogs.push({
      tier: t + 1,
      label: `${t + 1}X`,
      x: 0,
      y: 0.85 + t * 1.18,
      z: finishZ - 7.2,
      len: 4.5 - t * 0.25,
      radius: 0.50,
      sliced: false,
    });
  }

  // Floating collectible crystal gems along juicy elevated arcs (award bonus logs, XP & spin progress!)
  const gems = [];
  const goldenLogs = logs.filter((l) => l.golden && !l.iron && !l.barrel);
  const gemCount = Math.min(3, Math.max(2, goldenLogs.length));
  for (let i = 0; i < gemCount; i++) {
    const gl = goldenLogs[Math.floor((i + 0.5) * goldenLogs.length / gemCount)] || null;
    if (gl) {
      gems.push({
        x: gl.baseX,
        y: gl.baseY + 1.25,
        z: gl.baseZ,
        ph: rng() * Math.PI * 2,
        collected: false,
      });
    } else {
      gems.push({
        x: (i % 2 === 0 ? -1.4 : 1.4),
        y: 2.8,
        z: -18 - i * 18,
        ph: rng() * Math.PI * 2,
        collected: false,
      });
    }
  }

  // Fast, explosive timber pacing: Pine (1 HP instant slice), Oak (2 HP crunchy armor),
  // Ironwood (3 HP juicy miniboss), Gold (1–2 HP) — Power Slash / Dive Slam / Fever shred right through!
  const cuttable = logs.filter((l) => !l.iron && !l.barrel);
  cuttable.forEach((l, idx) => {
    if (l.golden) {
      l.tier = 'gold';
      l.hp = l.maxHp = levelNum >= 8 ? 2 : 1;
      l.radius = Math.min(0.46, l.radius * 1.08);
      return;
    }
    const r = rng();
    const oakChance = levelNum >= 2 ? Math.min(0.32, 0.14 + levelNum * 0.015) : 0;
    const ironwoodChance = levelNum >= 4 ? Math.min(0.14, 0.04 + levelNum * 0.01) : 0;
    if (r < ironwoodChance && idx > 2) {
      l.tier = 'ironwood';
      l.hp = l.maxHp = 3;
      l.radius = Math.min(0.50, l.radius * 1.18);
    } else if (r < ironwoodChance + oakChance && idx > 1) {
      l.tier = 'oak';
      l.hp = l.maxHp = 2;
      l.radius = Math.min(0.47, l.radius * 1.10);
    } else {
      l.tier = 'pine';
      l.hp = l.maxHp = 1;
    }
  });
  // Sprinkle a couple juicy Oak logs from stage 3+ without bogging down flow
  if (levelNum >= 3) {
    let oakCount = cuttable.filter((l) => l.maxHp >= 2 && !l.golden).length;
    for (let i = 2; i < cuttable.length && oakCount < 2; i += 3) {
      const l = cuttable[i];
      if (!l.golden && l.maxHp < 2) {
        l.tier = 'oak'; l.hp = l.maxHp = 2; l.radius = Math.min(0.47, l.radius * 1.10); oakCount++;
      }
    }
  }

  return {
    levelNum,
    biomeKey,
    biome,
    logs,
    stumps,
    props,
    clouds,
    bridges,
    pads,
    gems,
    finishZ,
    bonusLogs,
  };
}

window.GameData = {
  BIOMES,
  BIOME_ORDER, WORLD_SIZE, WORLD_INFO, biomeKeyForLevel,
  SAW_SKINS,
  TRAILS,
  CUSTOM_PAINTS,
  CUSTOM_BLADES,
  CUSTOM_GRIPS,
  UPGRADES,
  generateLevel,
};
