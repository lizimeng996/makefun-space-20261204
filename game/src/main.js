// Starlight Prospector — main loop: state, input, simulation and rendering.

import { mulberry32, createWorld } from './map.js';
import { SITE_KINDS } from './planets.js';
import { RESOURCE_INFO, createCargo } from './resources.js';
import { createLog } from './log.js';
import { createAudio } from './audio.js';
import { createShip, updateShip, drawShip } from './ship.js';

// ----------------------------------------------------------------- tuning

const SHIP_START_X = 640;
const SHIP_START_Y = 400;
const CARGO_TARGET = 500;

const SCAN_START_RADIUS = 10;
const SCAN_SPEED = 420;
const SCAN_MAX_RADIUS = 260;
const SCAN_COST = 2;
const SCAN_COOLDOWN = 3;

const PROXIMITY_RANGE = 70;
const GHOST_RANGE = 130;
const MINE_RANGE_PAD = 26;
const MINE_SECONDS = 1.6;
const MINE_DECAY_PER_SECOND = 1.5;

const WIND_MIN = 18;
const WIND_MAX = 30;
const WIND_IMPULSE_MIN = 60;
const WIND_IMPULSE_MAX = 110;
const GUST_MESSAGE_TIME = 3;

const FUEL_LOW_AT = 25;
const STRAND_SPEED = 4;

const LAUNCH_LINE = `Launched from the home drift — contract: ${CARGO_TARGET} cr of salvage.`;

const RUIN_FLAVOUR = [
  'Something old hums beneath the regolith.',
  'The ruin drinks the starlight and says nothing.',
  'Glyphs shift when you are not looking.',
  'A door that was not there before stands ajar.',
  'The dust here remembers footsteps.',
];

// The log stores short kind tags; the stylesheet spells two of them out, so
// only the DOM class is remapped. Entries keep the tag they were given.
const LOG_CLASS = { find: 'discovery', warn: 'warning', info: 'info' };

// --------------------------------------------------------------- dom/state

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const titleEl = document.getElementById('title');
const bannerEl = document.getElementById('banner');
const warnEl = document.getElementById('warn');
const fuelFill = document.getElementById('fuel');
const cargoValueEl = document.getElementById('cargo-value');
const cargoTargetEl = document.getElementById('cargo-target');
const scanStateEl = document.getElementById('scan-state');
const logList = document.getElementById('log');
const resCounts = {
  iron: document.querySelector('#res-iron .res-count'),
  ice: document.querySelector('#res-ice .res-count'),
  artifact: document.querySelector('#res-artifact .res-count'),
};

const params = new URLSearchParams(window.location.search);
const seedParam = Number(params.get('seed'));
const seed = Number.isFinite(seedParam) && seedParam !== 0 ? seedParam : 7;
const shot = params.get('shot');
const shotMode = Boolean(shot);

const audio = createAudio();
const log = createLog(logList);
const bgGradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
bgGradient.addColorStop(0, '#04060f');
bgGradient.addColorStop(1, '#0a1030');

let world = createWorld(seed);
let ship = createShip(SHIP_START_X, SHIP_START_Y);
let cargo = createCargo(CARGO_TARGET);
let windRng = mulberry32(seed + 99);

const state = {
  mode: 'title',
  paused: false,
  scan: { cooldown: 0, ring: 0, cx: 0, cy: 0 },
  mining: { site: null, progress: 0 },
  windTimer: 0,
  gustTimer: 0,
  fuelWarned: false,
  time: 0,
  lastTime: 0,
};

const keys = new Set();

function nextWindDelay() {
  return WIND_MIN + windRng() * (WIND_MAX - WIND_MIN);
}

state.windTimer = nextWindDelay();

// ----------------------------------------------------------------- helpers

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

/** Nearest revealed, non-depleted site to the ship. */
function nearestSite(sites) {
  const list = sites || world.sites;
  let best = null;
  let bestDistance = Infinity;
  for (const site of list) {
    if (!site.revealed || site.depleted) continue;
    const distance = dist(ship.x, ship.y, site.x, site.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = site;
    }
  }
  return best;
}

/** The `count` sites closest to a point, nearest first. */
function closestSites(x, y, count) {
  return world.sites
    .map((site) => ({ site, distance: dist(x, y, site.x, site.y) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, count)
    .map((entry) => entry.site);
}

function addLog(text, kind) {
  log.add(text, kind);
  const item = logList ? logList.firstElementChild : null;
  if (item) item.className = `log-${LOG_CLASS[kind] || kind}`;
}

function discoveryLine(site) {
  return `Discovered ${site.name} — ${SITE_KINDS[site.kind].label}`;
}

function miningLine(site) {
  const info = RESOURCE_INFO[site.resource];
  return `Mined 1 x ${info.label} from ${site.name} (+${info.value} cr)`;
}

// --------------------------------------------------------------- discovery

function revealSite(site) {
  if (!site || site.revealed) return;
  site.revealed = true;
  addLog(`Discovered ${site.name} — ${SITE_KINDS[site.kind].label}`, 'find');
  audio.chime();
  if (site.kind === 'ruin') {
    addLog(RUIN_FLAVOUR[site.id % RUIN_FLAVOUR.length], 'info');
  }
}

function startScan() {
  if (state.mode !== 'play' || state.scan.cooldown > 0 || ship.fuel < SCAN_COST) return;
  ship.fuel -= SCAN_COST;
  state.scan.ring = SCAN_START_RADIUS;
  state.scan.cx = ship.x;
  state.scan.cy = ship.y;
  state.scan.cooldown = SCAN_COOLDOWN;
  audio.ping();
}

function updateScan(dt) {
  const scanState = state.scan;
  if (scanState.cooldown > 0) scanState.cooldown = Math.max(0, scanState.cooldown - dt);
  if (scanState.ring <= 0) return;

  scanState.ring += SCAN_SPEED * dt;
  for (const site of world.sites) {
    if (site.revealed) continue;
    if (dist(ship.x, ship.y, site.x, site.y) <= scanState.ring + site.radius) revealSite(site);
  }
  if (scanState.ring >= SCAN_MAX_RADIUS) scanState.ring = 0;
}

/** Unrevealed sites close enough to touch show up on their own. */
function updateProximity() {
  for (const site of world.sites) {
    if (!site.revealed && dist(ship.x, ship.y, site.x, site.y) <= PROXIMITY_RANGE) {
      revealSite(site);
    }
  }
}

// ------------------------------------------------------------------ mining

function completeMining(site) {
  cargo.add(site.resource, 1);
  site.stock = Math.max(0, site.stock - 1);
  state.mining.progress = 0;
  addLog(miningLine(site), 'info');
  audio.clink();
  if (site.stock <= 0) {
    site.depleted = true;
    state.mining.site = null;
    addLog(`${site.name} depleted`, 'warn');
  }
}

/** Nearest revealed, non-depleted site inside mining range, or null. */
function miningTarget() {
  let best = null;
  let bestDistance = Infinity;
  for (const site of world.sites) {
    if (!site.revealed || site.depleted) continue;
    const distance = dist(ship.x, ship.y, site.x, site.y);
    if (distance <= site.radius + MINE_RANGE_PAD && distance < bestDistance) {
      bestDistance = distance;
      best = site;
    }
  }
  return best;
}

function updateMining(dt) {
  const mining = state.mining;
  const site = keys.has('KeyE') ? miningTarget() : null;

  if (site) {
    if (mining.site !== site) {
      mining.site = site;
      mining.progress = 0;
    }
    mining.progress += dt / MINE_SECONDS;
    if (mining.progress >= 1) completeMining(site);
    return;
  }

  // Releasing E or drifting out of range lets the drill spin down.
  mining.progress = Math.max(0, mining.progress - dt * MINE_DECAY_PER_SECOND);
  if (mining.progress <= 0) mining.site = null;
}

// -------------------------------------------------------------- solar wind

function updateWind(dt) {
  if (state.gustTimer > 0) state.gustTimer = Math.max(0, state.gustTimer - dt);
  state.windTimer -= dt;
  if (state.windTimer > 0) return;

  state.windTimer = nextWindDelay();
  const angle = windRng() * Math.PI * 2;
  const strength = WIND_IMPULSE_MIN + windRng() * (WIND_IMPULSE_MAX - WIND_IMPULSE_MIN);
  ship.vx += Math.cos(angle) * strength;
  ship.vy += Math.sin(angle) * strength;
  state.gustTimer = GUST_MESSAGE_TIME;
  addLog('Solar wind gust — course deflected', 'warn');
  audio.thud();
}

// ----------------------------------------------------------------- endings

function endGame(won) {
  state.mode = won ? 'won' : 'lost';
  ship.thrusting = false;
  bannerEl.hidden = false;
  bannerEl.className = won ? 'win' : 'lose';
  bannerEl.innerHTML = won
    ? `CONTRACT COMPLETE<br>${cargo.value} cr banked · ${Math.round(ship.fuel)} fuel remaining`
    : `STRANDED IN THE DEEP<br>${cargo.value} cr of ${cargo.target} cr recovered`;
  if (won) audio.chime();
}

function checkFuel() {
  if (state.fuelWarned || ship.fuel >= FUEL_LOW_AT) return;
  state.fuelWarned = true;
  addLog('Fuel low', 'warn');
  audio.alarm();
}

function checkEndings() {
  if (cargo.reached()) {
    endGame(true);
    return;
  }
  const speed = Math.hypot(ship.vx, ship.vy);
  if (ship.fuel <= 0 && speed < STRAND_SPEED && state.mining.progress <= 0) endGame(false);
}

// --------------------------------------------------------------- lifecycle

function startGame() {
  if (state.mode !== 'title') return;
  state.mode = 'play';
  titleEl.hidden = true;
  audio.unlock();
  addLog(LAUNCH_LINE, 'info');
}

function restart() {
  world = createWorld(seed);
  ship = createShip(SHIP_START_X, SHIP_START_Y);
  cargo = createCargo(CARGO_TARGET);
  windRng = mulberry32(seed + 99);

  state.mode = 'play';
  state.paused = false;
  state.scan = { cooldown: 0, ring: 0, cx: 0, cy: 0 };
  state.mining = { site: null, progress: 0 };
  state.windTimer = nextWindDelay();
  state.gustTimer = 0;
  state.fuelWarned = false;

  log.entries.length = 0;
  if (logList) logList.innerHTML = '';
  bannerEl.hidden = true;
  bannerEl.className = '';
  warnEl.hidden = true;
  titleEl.hidden = true;
  addLog(LAUNCH_LINE, 'info');
}

function readInput() {
  return {
    left: keys.has('ArrowLeft') || keys.has('KeyA'),
    right: keys.has('ArrowRight') || keys.has('KeyD'),
    up: keys.has('ArrowUp') || keys.has('KeyW'),
  };
}

function update(dt) {
  if (state.mode !== 'play') return;
  if (state.paused) return;
  updateShip(ship, readInput(), dt, world);
  updateScan(dt);
  updateMining(dt);
  updateWind(dt);
  updateProximity();
  checkFuel();
  checkEndings();
}

// ---------------------------------------------------------------- rendering

function drawWorld(context) {
  context.fillStyle = bgGradient;
  context.fillRect(0, 0, canvas.width, canvas.height);

  for (const star of world.stars) {
    const twinkle = 0.5 + 0.5 * Math.sin(state.time * 1.7 + star.tw);
    context.globalAlpha = 0.25 + 0.6 * twinkle;
    context.fillStyle = '#cfe0ff';
    context.beginPath();
    context.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
}

function drawSites(context) {
  for (const site of world.sites) {
    if (!site.revealed) {
      if (dist(ship.x, ship.y, site.x, site.y) <= GHOST_RANGE) drawGhost(context, site);
      continue;
    }
    if (site.depleted) drawDepletedSite(context, site);
    else drawRevealedSite(context, site);
  }
}

/** Sensor ghost: a faint question mark where something unreadable waits. */
function drawGhost(context, site) {
  context.save();
  context.fillStyle = 'rgba(150, 165, 190, 0.3)';
  context.beginPath();
  context.arc(site.x, site.y, 4.5, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = 'rgba(170, 185, 210, 0.6)';
  context.font = '9px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('?', site.x, site.y + 0.5);
  context.restore();
}

function drawRevealedSite(context, site) {
  const kind = SITE_KINDS[site.kind];
  const shine = state.time * 0.25 + site.spin;

  // Soft halo.
  const halo = context.createRadialGradient(
    site.x, site.y, site.radius * 0.5,
    site.x, site.y, site.radius * 2.4,
  );
  halo.addColorStop(0, kind.glow);
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  context.fillStyle = halo;
  context.beginPath();
  context.arc(site.x, site.y, site.radius * 2.4, 0, Math.PI * 2);
  context.fill();

  // Body, then a light arc and a crater for relief.
  context.fillStyle = kind.color;
  context.beginPath();
  context.arc(site.x, site.y, site.radius, 0, Math.PI * 2);
  context.fill();

  context.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  context.lineWidth = 2;
  context.beginPath();
  context.arc(site.x, site.y, site.radius * 0.6, shine, shine + 1.5);
  context.stroke();

  context.fillStyle = 'rgba(0, 0, 0, 0.18)';
  context.beginPath();
  context.arc(site.x - site.radius * 0.3, site.y + site.radius * 0.25, site.radius * 0.2, 0, Math.PI * 2);
  context.fill();

  if (site.kind === 'ruin') {
    context.strokeStyle = 'rgba(255, 215, 106, 0.55)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.ellipse(site.x, site.y, site.radius * 1.65, site.radius * 0.55, -0.35, 0, Math.PI * 2);
    context.stroke();
  }

  context.font = '11px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'top';
  context.fillStyle = 'rgba(190, 205, 230, 0.85)';
  context.fillText(site.name, site.x, site.y + site.radius + 8);

  // Remaining stock as pips under the name.
  const spacing = 7;
  const startX = site.x - ((site.stock - 1) * spacing) / 2;
  const pipY = site.y + site.radius + 22;
  context.fillStyle = kind.color;
  for (let i = 0; i < site.stock; i += 1) {
    context.beginPath();
    context.arc(startX + i * spacing, pipY, 2, 0, Math.PI * 2);
    context.fill();
  }
}

function drawDepletedSite(context, site) {
  context.fillStyle = '#5b6478';
  context.beginPath();
  context.arc(site.x, site.y, site.radius, 0, Math.PI * 2);
  context.fill();

  // Cracked hull.
  const crack = site.radius * 0.7;
  context.strokeStyle = 'rgba(8, 12, 22, 0.8)';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(site.x - crack, site.y - crack);
  context.lineTo(site.x + crack, site.y + crack);
  context.moveTo(site.x + crack, site.y - crack);
  context.lineTo(site.x - crack, site.y + crack);
  context.stroke();

  context.font = '11px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'top';
  context.fillStyle = 'rgba(130, 140, 160, 0.75)';
  context.fillText(site.name, site.x, site.y + site.radius + 8);
}

function drawOverlayHints(context) {
  if (state.mode !== 'play') return;

  // Navigation hint: dashed line to the nearest live site, distance midway.
  const target = nearestSite();
  if (target) {
    const distance = dist(ship.x, ship.y, target.x, target.y);
    context.save();
    context.setLineDash([6, 8]);
    context.strokeStyle = 'rgba(120, 170, 255, 0.35)';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(ship.x, ship.y);
    context.lineTo(target.x, target.y);
    context.stroke();
    context.setLineDash([]);

    const midX = (ship.x + target.x) / 2;
    const midY = (ship.y + target.y) / 2;
    const label = `${Math.round(distance)} px`;
    context.font = '10px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const width = context.measureText(label).width + 8;
    context.fillStyle = 'rgba(6, 10, 22, 0.75)';
    context.fillRect(midX - width / 2, midY - 8, width, 14);
    context.fillStyle = 'rgba(150, 190, 255, 0.9)';
    context.fillText(label, midX, midY);
    context.restore();
  }

  // Expanding scan ring, fading out as it reaches its range.
  if (state.scan.ring > 0) {
    const radius = Math.min(state.scan.ring, SCAN_MAX_RADIUS);
    const alpha = 0.15 + 0.75 * (1 - radius / SCAN_MAX_RADIUS);
    context.save();
    context.strokeStyle = `rgba(120, 235, 255, ${alpha.toFixed(3)})`;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(state.scan.cx, state.scan.cy, radius, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = `rgba(120, 235, 255, ${(alpha * 0.35).toFixed(3)})`;
    context.lineWidth = 8;
    context.beginPath();
    context.arc(state.scan.cx, state.scan.cy, radius, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }
}

function drawMiningArc(context) {
  const mining = state.mining;
  if (mining.progress <= 0 || !mining.site) return;
  const radius = mining.site.radius + 10;

  context.save();
  context.lineCap = 'round';
  context.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  context.lineWidth = 3;
  context.beginPath();
  context.arc(mining.site.x, mining.site.y, radius, 0, Math.PI * 2);
  context.stroke();

  context.strokeStyle = RESOURCE_INFO[mining.site.resource].color;
  context.lineWidth = 3;
  context.beginPath();
  context.arc(
    mining.site.x, mining.site.y, radius,
    -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * mining.progress,
  );
  context.stroke();
  context.restore();
}

function updateHud() {
  const fuel = Math.max(0, Math.min(100, ship.fuel));
  fuelFill.style.width = `${fuel.toFixed(1)}%`;
  fuelFill.classList.toggle('low', fuel < FUEL_LOW_AT);

  cargoValueEl.textContent = String(cargo.value);
  cargoTargetEl.textContent = String(cargo.target);

  const counts = { iron: cargo.counts.iron, ice: cargo.counts.ice, artifact: cargo.counts.artifact };
  for (const [resource, value] of Object.entries(counts)) {
    if (resCounts[resource]) resCounts[resource].textContent = String(value);
  }

  scanStateEl.textContent = state.scan.ring > 0
    ? 'SCANNING'
    : state.scan.cooldown > 0
      ? `RECHARGING ${Math.ceil(state.scan.cooldown)}s`
      : 'READY';
}

function updateWarn() {
  let text = state.paused ? 'PAUSED — press P to resume' : null;
  if (state.gustTimer > 0) text = 'Solar wind gust — course deflected';
  else if (state.mode === 'play' && ship.fuel < FUEL_LOW_AT) text = 'FUEL LOW';

  if (text) {
    if (warnEl.textContent !== text) warnEl.textContent = text;
    warnEl.hidden = false;
  } else {
    warnEl.hidden = true;
  }
}

function render() {
  drawWorld(ctx);
  drawSites(ctx);
  drawOverlayHints(ctx);
  drawShip(ctx, ship, state.time);
  drawMiningArc(ctx);
  updateHud();
  updateWarn();
}

// -------------------------------------------------------------- shot modes

/** Fill the hold one unit at a time so counts and value stay consistent. */
function loadCargo(counts) {
  for (const [resource, count] of Object.entries(counts)) {
    for (let i = 0; i < count; i += 1) cargo.add(resource, 1);
  }
}

/** Reveal without logging, so shot logs hold exactly the lines asked for. */
function revealQuiet(site) {
  if (site) site.revealed = true;
}

function composeShot(name) {
  document.body.classList.add('shot');

  if (name === 'title') {
    state.mode = 'title';
    return;
  }

  titleEl.hidden = true;
  state.mode = 'play';
  addLog(LAUNCH_LINE, 'info');

  if (name === 'scan') {
    ship.x = 430;
    ship.y = 430;
    ship.angle = -0.6;
    ship.thrusting = true;
    ship.fuel = 72;
    state.scan.ring = 170;
    state.scan.cx = ship.x;
    state.scan.cy = ship.y;
    state.scan.cooldown = 0;
    loadCargo({ iron: 9, ice: 3, artifact: 1 });

    // The four nearest sites read as a fresh sweep of the local drift.
    const near = closestSites(ship.x, ship.y, 4);
    for (const site of near) revealQuiet(site);
    addLog(discoveryLine(near[0]), 'find');
    addLog(discoveryLine(near[1]), 'find');
    return;
  }

  if (name === 'mine') {
    // Park beside the ruin closest to the home drift, drill already spinning.
    const ruin = closestSites(SHIP_START_X, SHIP_START_Y, world.sites.length)
      .find((site) => site.kind === 'ruin');
    ship.x = ruin.x - ruin.radius - 30;
    ship.y = ruin.y + 6;
    ship.angle = 0;
    ship.fuel = 41;
    state.mining.site = ruin;
    state.mining.progress = 0.6;
    loadCargo({ iron: 12, ice: 6, artifact: 2 });

    const others = closestSites(ship.x, ship.y, 6).filter((site) => site !== ruin).slice(0, 5);
    revealQuiet(ruin);
    for (const site of others) revealQuiet(site);

    addLog(discoveryLine(ruin), 'find');
    addLog(discoveryLine(others[0]), 'find');
    addLog(discoveryLine(others[1]), 'find');
    addLog(miningLine(others.find((site) => site.kind === 'ice') || others[0]), 'info');
    addLog(miningLine(ruin), 'info');
    return;
  }

  if (name === 'lowfuel') {
    ship.x = 980;
    ship.y = 240;
    ship.angle = 2.4;
    ship.fuel = 7;
    loadCargo({ iron: 14, ice: 9, artifact: 4 });

    const near = closestSites(ship.x, ship.y, 8);
    for (const site of near) revealQuiet(site);

    for (let i = 0; i < 4; i += 1) addLog(discoveryLine(near[i]), 'find');
    addLog(miningLine(near.find((site) => site.kind === 'iron') || near[0]), 'info');
    addLog(miningLine(near.find((site) => site.kind === 'ice') || near[1]), 'info');
    addLog('Fuel low', 'warn');
  }
}

// ------------------------------------------------------------------- input

const PREVENT_DEFAULT = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']);

window.addEventListener('keydown', (event) => {
  if (shotMode) return;
  if (PREVENT_DEFAULT.has(event.code)) event.preventDefault();
  audio.unlock();
  keys.add(event.code);
  if (event.repeat) return;

  if (event.code === 'KeyP' && state.mode === 'play') state.paused = !state.paused;
  if (event.code === 'KeyR') {
    restart();
    return;
  }
  if (event.code === 'Enter' && state.mode === 'title') {
    startGame();
    return;
  }
  if (event.code === 'Space' && state.mode === 'play') startScan();
});

window.addEventListener('keyup', (event) => {
  keys.delete(event.code);
});

window.addEventListener('blur', () => keys.clear());

canvas.addEventListener('click', () => {
  if (state.mode === 'title' && !shotMode) startGame();
});

// ---------------------------------------------------------------- main loop

function frame(now) {
  requestAnimationFrame(frame);
  if (shotMode) return;

  if (!state.lastTime) state.lastTime = now;
  const dt = Math.max(0, Math.min((now - state.lastTime) / 1000, 0.033));
  state.lastTime = now;

  state.time += dt;
  update(dt);
  render();
}

if (shotMode) composeShot(shot);
render();
requestAnimationFrame(frame);
