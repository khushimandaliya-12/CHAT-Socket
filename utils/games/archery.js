const { randomInt } = require('crypto');
const { isBetween, randomBetween, leader } = require('./helpers');

// Archery: darek ne 5 teer. Nishan no madhya (0, 0), 100 = bahar ni dhaar. Pavan teer ne khenche.
const ARROWS = 5;
const DRIFT = 5; // pavan 1 = teer aatlu khase
const newWind = () => randomInt(-8, 9);

const ringScore = (x, y) => Math.max(0, 10 - Math.floor(Math.hypot(x, y) / 10));

module.exports = {
  setup: ({ players }) => ({
    arrows: Object.fromEntries(players.map((id) => [id, []])),
    wind: newWind(),
    shot: null,
  }),

  // move = { x, y } (nishan kya hatu)
  play(data, { by, other, players, move }) {
    if (!isBetween(move?.x, -400, 400) || !isBetween(move.y, -400, 400)) return null;
    const x = Math.round(move.x + data.wind * DRIFT + randomBetween(-3, 3));
    const y = Math.round(move.y + randomBetween(-3, 3));
    const arrow = { x, y, score: ringScore(x, y) };
    data.arrows[by].push(arrow);
    data.shot = { id: (data.shot?.id || 0) + 1, by, wind: data.wind, ...arrow };
    data.wind = newWind();
    if (data.arrows[other].length < ARROWS) return { turn: other };
    return data.arrows[by].length < ARROWS ? { turn: other } : { winner: leader(this.view(data).points, players) };
  },

  view: ({ arrows, wind, shot }) => ({
    arrows,
    wind,
    shot,
    arrowCount: ARROWS,
    drift: DRIFT,
    points: Object.fromEntries(Object.entries(arrows).map(([id, list]) => [id, list.reduce((sum, a) => sum + a.score, 0)])),
  }),
};
