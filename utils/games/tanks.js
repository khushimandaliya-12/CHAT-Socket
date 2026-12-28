const { randomInt } = require('crypto');
const { isBetween, randomBetween, leader } = require('./helpers');

// Tank battle: pahad par be tank, angle ane jor set kari ne gola fenko. Pavan gola ne khenche, dhadako pahad khode.
// Duniya 1000 x 600, y niche thi upar. ground = dar 10 px ni unchai.
const WIDTH = 1000;
const CELL = 10;
const GRAVITY = 220;
const SPEED = 5; // jor 100 = 500 px / second
const BLAST = 75;
const CRATER = 48;
const TANK = 16;
const MAX_SHOTS = 60; // aatla pachhi jeni health vadhare e jite
const FPS = 30;
const SUBSTEPS = 8;

const newWind = () => randomInt(-10, 11);

function makeGround() {
  const waves = [1, 2, 3, 5].map((n) => ({ n, size: randomBetween(20, 90) / n ** 0.7, shift: randomBetween(0, 6.28) }));
  return Array.from({ length: WIDTH / CELL + 1 }, (_, i) => {
    const at = (i / (WIDTH / CELL)) * Math.PI * 2;
    const hill = waves.reduce((sum, w) => sum + Math.sin(at * w.n * 0.5 + w.shift) * w.size, 0);
    return Math.round(Math.max(40, Math.min(330, 170 + hill)));
  });
}

function groundAt(ground, x) {
  const at = Math.max(0, Math.min(WIDTH, x)) / CELL;
  const i = Math.min(Math.floor(at), ground.length - 2);
  return ground[i] + (ground[i + 1] - ground[i]) * (at - i);
}

function dig(ground, x, y) {
  return ground.map((height, i) => {
    const across = i * CELL - x;
    if (Math.abs(across) >= CRATER) return height;
    const floor = y - Math.sqrt(CRATER ** 2 - across ** 2);
    return Math.round(Math.max(10, Math.min(height, floor)));
  });
}

module.exports = {
  setup({ players }) {
    const ground = makeGround();
    const spots = [randomInt(70, 220), randomInt(780, 930)];
    return {
      ground,
      tanks: Object.fromEntries(players.map((id, i) => [id, { x: spots[i], y: Math.round(groundAt(ground, spots[i])) }])),
      points: Object.fromEntries(players.map((id) => [id, 100])), // health
      wind: newWind(),
      shot: null,
    };
  },

  // move = { angle 0..180 (0 = jamni baju, 90 = upar), power 10..100 }
  play(data, { by, other, players, move }) {
    if (!isBetween(move?.angle, 0, 180) || !isBetween(move.power, 10, 100)) return null;
    const { tanks, points, wind } = data;
    const angle = (move.angle * Math.PI) / 180;
    const ball = {
      x: tanks[by].x + Math.cos(angle) * 26,
      y: tanks[by].y + 12 + Math.sin(angle) * 26,
      vx: Math.cos(angle) * move.power * SPEED,
      vy: Math.sin(angle) * move.power * SPEED,
    };
    const path = [Math.round(ball.x), Math.round(ball.y)];
    const step = 1 / FPS / SUBSTEPS;
    let boom = null;
    for (let i = 1; !boom && i < FPS * SUBSTEPS * 12; i += 1) {
      ball.vx += wind * 5 * step;
      ball.vy -= GRAVITY * step;
      ball.x += ball.vx * step;
      ball.y += ball.vy * step;
      if (ball.x < -150 || ball.x > WIDTH + 150) break;
      const hitTank = Object.values(tanks).some((t) => i > SUBSTEPS * 3 && Math.hypot(ball.x - t.x, ball.y - t.y - 8) < TANK);
      const hitGround = ball.x >= 0 && ball.x <= WIDTH && ball.y <= groundAt(data.ground, ball.x);
      if (hitTank || hitGround) boom = { x: Math.round(ball.x), y: Math.round(ball.y) };
      else if (ball.y < -50) break;
      if (boom || i % SUBSTEPS === 0) path.push(Math.round(ball.x), Math.round(ball.y));
    }

    const before = { ground: data.ground, tanks: structuredClone(tanks), points: { ...points } };
    const damage = {};
    if (boom) {
      data.ground = dig(data.ground, boom.x, boom.y);
      for (const id of players) {
        const away = Math.max(0, Math.hypot(boom.x - tanks[id].x, boom.y - tanks[id].y - 8) - TANK);
        damage[id] = Math.min(points[id], Math.round(55 * Math.max(0, 1 - away / BLAST)));
        points[id] -= damage[id];
        tanks[id].y = Math.round(groundAt(data.ground, tanks[id].x));
      }
    }
    data.shot = { id: (data.shot?.id || 0) + 1, by, angle: move.angle, wind, path, boom, damage, before };
    data.wind = newWind();
    if (players.some((id) => !points[id]) || data.shot.id >= MAX_SHOTS) return { winner: leader(points, players) };
    return { turn: other };
  },

  view: (data) => ({ ...data, speed: SPEED }),
};
