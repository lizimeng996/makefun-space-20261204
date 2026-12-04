// Starlight Prospector — the prospector ship: flight model and sprite.

const TURN_RATE = 2.6;
const THRUST = 150;
const FUEL_BURN = 5.5;
const DAMPING_PER_SECOND = 0.55;
const SHIP_RADIUS = 14;

/** Create a ship at rest, pointing up. */
export function createShip(x, y) {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    fuel: 100,
    thrusting: false,
  };
}

/** Advance the flight model by dt seconds. */
export function updateShip(ship, input, dt, world) {
  const { left, right, up } = input;

  if (left) ship.angle -= TURN_RATE * dt;
  if (right) ship.angle += TURN_RATE * dt;

  ship.thrusting = false;
  if (up && ship.fuel > 0) {
    ship.thrusting = true;
    ship.vx += Math.cos(ship.angle) * THRUST * dt;
    ship.vy += Math.sin(ship.angle) * THRUST * dt;
    ship.fuel = Math.max(0, ship.fuel - FUEL_BURN * dt);
  }

  const damping = Math.pow(DAMPING_PER_SECOND, dt);
  ship.vx *= damping;
  ship.vy *= damping;

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;

  // Soft bounce: keep the hull inside the world and kill outward motion.
  if (ship.x < SHIP_RADIUS) {
    ship.x = SHIP_RADIUS;
    if (ship.vx < 0) ship.vx = 0;
  } else if (ship.x > world.width - SHIP_RADIUS) {
    ship.x = world.width - SHIP_RADIUS;
    if (ship.vx > 0) ship.vx = 0;
  }
  if (ship.y < SHIP_RADIUS) {
    ship.y = SHIP_RADIUS;
    if (ship.vy < 0) ship.vy = 0;
  } else if (ship.y > world.height - SHIP_RADIUS) {
    ship.y = world.height - SHIP_RADIUS;
    if (ship.vy > 0) ship.vy = 0;
  }
}

/** Draw the ship: light hull, gold cockpit, wing fins, and a live exhaust. */
export function drawShip(ctx, ship, time) {
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);

  if (ship.thrusting) {
    const flicker = 0.65 + 0.35 * Math.sin(time * 45 + ship.x * 0.1);
    const flameLength = 16 + 12 * flicker;
    ctx.beginPath();
    ctx.moveTo(-7, -4);
    ctx.lineTo(-7 - flameLength, 0);
    ctx.lineTo(-7, 4);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 150, 60, 0.85)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-7, -2);
    ctx.lineTo(-7 - flameLength * 0.55, 0);
    ctx.lineTo(-7, 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 235, 170, 0.95)';
    ctx.fill();
  }

  // Wing fins.
  ctx.beginPath();
  ctx.moveTo(-3, -5);
  ctx.lineTo(-13, -11);
  ctx.lineTo(-8, -2);
  ctx.closePath();
  ctx.fillStyle = '#8f9fb8';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-3, 5);
  ctx.lineTo(-13, 11);
  ctx.lineTo(-8, 2);
  ctx.closePath();
  ctx.fillStyle = '#8f9fb8';
  ctx.fill();

  // Hull.
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.lineTo(-9, -8);
  ctx.lineTo(-5, 0);
  ctx.lineTo(-9, 8);
  ctx.closePath();
  ctx.fillStyle = '#e7edf7';
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 140, 175, 0.9)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Gold cockpit dot.
  ctx.beginPath();
  ctx.arc(2, 0, 2.6, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd76a';
  ctx.fill();

  ctx.restore();
}
