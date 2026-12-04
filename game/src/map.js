// Starlight Prospector — seeded world generation.

import { createSites } from './planets.js';

const WORLD_WIDTH = 1280;
const WORLD_HEIGHT = 800;
const STAR_COUNT = 170;

/** Mulberry32: small, fast, seeded PRNG returning floats in [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Build the whole world for a seed: a star field plus 14 sites. */
export function createWorld(seed) {
  const rng = mulberry32(seed);
  const stars = [];

  for (let i = 0; i < STAR_COUNT; i += 1) {
    stars.push({
      x: rng() * WORLD_WIDTH,
      y: rng() * WORLD_HEIGHT,
      r: 0.6 + rng() * 1.3,
      tw: rng() * 6.28,
    });
  }

  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    stars,
    sites: createSites(rng),
  };
}
