export const PALETTES = [
  { name: 'VERMILION',  left: 0xf2f0ea, right: 0xff3b1f, spark: 0xff7a59, tunnel: 0x3b2420 },
  { name: 'COBALT',     left: 0x4f7cff, right: 0xfbbf24, spark: 0x93c5fd, tunnel: 0x1c2744 },
  { name: 'ACID',       left: 0xbef264, right: 0xf43f5e, spark: 0xfef08a, tunnel: 0x24301c },
  { name: 'LASER',      left: 0xffffff, right: 0xff2a6d, spark: 0xff6b2b, tunnel: 0x361826 },
  { name: 'SOLARIS',    left: 0xff8c00, right: 0x38bdf8, spark: 0xfde047, tunnel: 0x332214 },
  { name: 'PHOSPHOR',   left: 0x34d399, right: 0xf97316, spark: 0xa7f3d0, tunnel: 0x152e26 },
  { name: 'CHAMPAGNE',  left: 0xfde68a, right: 0x6366f1, spark: 0xffffff, tunnel: 0x25243b },
  { name: 'GLACIER',    left: 0xe0f2fe, right: 0xfb7185, spark: 0x7dd3fc, tunnel: 0x1a2a38 },
  { name: 'SULFUR',     left: 0xfacc15, right: 0xdc2626, spark: 0xfef08a, tunnel: 0x332b14 },
  { name: 'ORCHID',     left: 0xe879f9, right: 0xf8fafc, spark: 0xf5d0fe, tunnel: 0x2e1836 },
  { name: 'EMERALD',    left: 0x10b981, right: 0xfbbf24, spark: 0x6ee7b7, tunnel: 0x132b24 },
  { name: 'COPPER',     left: 0xfb923c, right: 0x60a5fa, spark: 0xfed7aa, tunnel: 0x332016 },
  { name: 'INFRARED',   left: 0xe5e7eb, right: 0xef4444, spark: 0xfca5a5, tunnel: 0x2e1717 },
  { name: 'CHARTREUSE', left: 0xd9f99d, right: 0xec4899, spark: 0xffffff, tunnel: 0x262e1a },
  { name: 'ROYAL',      left: 0x818cf8, right: 0xfdba74, spark: 0xc7d2fe, tunnel: 0x1d1f3a },
  { name: 'LAVA',       left: 0xf1f5f9, right: 0xea580c, spark: 0xfb923c, tunnel: 0x361c12 },
];

export const RING_SHAPES = ['circle', 'hexagon', 'octagon', 'square', 'diamond', 'triangle'];
export const TUNNEL_MOTIONS = ['static', 'slow_roll', 'helix_twist', 'breathing', 'counter_spin'];
export const WARP_STYLES = ['starfield', 'hyper_needles', 'grid_rails', 'dual_helix'];
export const CORE_SHAPES = ['crystal', 'monolith', 'prism', 'geodesic'];
export const SHOCKWAVE_STYLES = ['triple_ring', 'polygon_lock', 'cross_flare', 'double_pulse'];

let lastPaletteIdx = -1;

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function getTrackSignatureCombo(track) {
  const sig = track?.signature || {};
  const palette = PALETTES.find((p) => p.name === sig.paletteName) || PALETTES[0];
  const ringShape = sig.ringShape || 'circle';
  const tunnelMotion = sig.tunnelMotion || 'slow_roll';
  const warpStyle = sig.warpStyle || 'starfield';
  const coreShape = sig.coreShape || 'crystal';
  const shockwaveStyle = sig.shockwaveStyle || 'triple_ring';

  return {
    theme: {
      left: palette.left,
      right: palette.right,
      spark: palette.spark,
      tunnel: palette.tunnel,
    },
    paletteName: palette.name,
    ringShape,
    tunnelMotion,
    warpStyle,
    coreShape,
    shockwaveStyle,
  };
}

export function rollRandomVisualCombo() {
  let pIdx = Math.floor(Math.random() * PALETTES.length);
  if (pIdx === lastPaletteIdx) {
    pIdx = (pIdx + 1 + Math.floor(Math.random() * (PALETTES.length - 1))) % PALETTES.length;
  }
  lastPaletteIdx = pIdx;
  const palette = PALETTES[pIdx];
  const ringShape = pick(RING_SHAPES);
  const tunnelMotion = pick(TUNNEL_MOTIONS);
  const warpStyle = pick(WARP_STYLES);
  const coreShape = pick(CORE_SHAPES);
  const shockwaveStyle = pick(SHOCKWAVE_STYLES);

  return {
    theme: {
      left: palette.left,
      right: palette.right,
      spark: palette.spark,
      tunnel: palette.tunnel,
    },
    paletteName: palette.name,
    ringShape,
    tunnelMotion,
    warpStyle,
    coreShape,
    shockwaveStyle,
  };
}
