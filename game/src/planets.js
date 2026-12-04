// Starlight Prospector — procedural sites: naming, placement and kind data.

export const SITE_KINDS = {
  iron: { label: 'Ironfields', color: '#d0814f', glow: 'rgba(208,129,79,0.35)' },
  ice: { label: 'Icebound World', color: '#8fd8ff', glow: 'rgba(143,216,255,0.35)' },
  ruin: { label: 'Ancient Ruin', color: '#ffd76a', glow: 'rgba(255,215,106,0.4)' },
};

const WORLD_WIDTH = 1280;
const WORLD_HEIGHT = 800;
const CENTRE_X = 640;
const CENTRE_Y = 400;
const MIN_SEPARATION = 130;
const MIN_FROM_CENTRE = 90;
const EDGE_MARGIN = 40;

const NAME_STARTS = ['Ves', 'Khol', 'And', 'Mir', 'Tav', 'Or', 'Sel', 'Rhu'];
const NAME_MIDDLES = ['per', 'an', 'io', 'ek', 'ur'];
const NAME_ENDS = ['ine', 'os', 'ara', ' Prime', ' Minor', '-3', '-7'];

const STOCK_RANGES = { iron: [3, 6], ice: [2, 4], ruin: [1, 2] };

function pick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}

/** Build an original-sounding planet name from syllables. */
function makeName(rng) {
  return pick(rng, NAME_STARTS) + pick(rng, NAME_MIDDLES) + pick(rng, NAME_ENDS);
}

/** Prefer names not yet used by this world's sites. */
function makeUniqueName(rng, used) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const name = makeName(rng);
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  return makeName(rng);
}

function shuffle(rng, list) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function farEnough(x, y, placed) {
  for (const site of placed) {
    const dx = x - site.x;
    const dy = y - site.y;
    if (dx * dx + dy * dy < MIN_SEPARATION * MIN_SEPARATION) return false;
  }
  return true;
}

/** Rejection sampling first, with a coarse grid scan as a safety net. */
function findPosition(rng, placed) {
  const minX = EDGE_MARGIN;
  const maxX = WORLD_WIDTH - EDGE_MARGIN;
  const minY = EDGE_MARGIN;
  const maxY = WORLD_HEIGHT - EDGE_MARGIN;
  const centreLimit = MIN_FROM_CENTRE * MIN_FROM_CENTRE;

  for (let attempt = 0; attempt < 4000; attempt += 1) {
    const x = minX + rng() * (maxX - minX);
    const y = minY + rng() * (maxY - minY);
    const dx = x - CENTRE_X;
    const dy = y - CENTRE_Y;
    if (dx * dx + dy * dy < centreLimit) continue;
    if (farEnough(x, y, placed)) return { x, y };
  }

  for (let y = minY; y <= maxY; y += 20) {
    for (let x = minX; x <= maxX; x += 20) {
      const dx = x - CENTRE_X;
      const dy = y - CENTRE_Y;
      if (dx * dx + dy * dy < centreLimit) continue;
      if (farEnough(x, y, placed)) return { x, y };
    }
  }

  return { x: minX, y: minY };
}

function rollStock(rng, kind) {
  const [min, max] = STOCK_RANGES[kind];
  return min + Math.floor(rng() * (max - min + 1));
}

/** Create the 14 sites of a world, spread apart and away from the centre. */
export function createSites(rng) {
  const kinds = shuffle(rng, [
    'iron', 'iron', 'iron', 'iron', 'iron', 'iron',
    'ice', 'ice', 'ice', 'ice', 'ice',
    'ruin', 'ruin', 'ruin',
  ]);
  const usedNames = new Set();
  const sites = [];

  for (let i = 0; i < kinds.length; i += 1) {
    const kind = kinds[i];
    const { x, y } = findPosition(rng, sites);
    sites.push({
      id: i,
      x,
      y,
      radius: 16 + rng() * 14,
      kind,
      name: makeUniqueName(rng, usedNames),
      stock: rollStock(rng, kind),
      resource: kind === 'ruin' ? 'artifact' : kind,
      revealed: false,
      depleted: false,
      spin: rng() * 6.28,
    });
  }

  return sites;
}
