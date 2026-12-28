const { randomInt } = require('crypto');

const rollDice = () => randomInt(1, 7);

function shuffle(items) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// Kona ketla khana: { userId: n }
const countBy = (cells, players) =>
  Object.fromEntries(players.map((id) => [id, cells.filter((owner) => owner === id).length]));

// Jena vadhu e jite, sarkha hoy to draw
function leader(points, [a, b]) {
  if (points[a] === points[b]) return 'draw';
  return points[a] > points[b] ? a : b;
}

const isIndex = (n, length) => Number.isInteger(n) && n >= 0 && n < length;

// Browser thi aavelo aankdo barabar che? (NaN / Infinity / akshar nahi)
const isBetween = (n, min, max) => typeof n === 'number' && n >= min && n <= max;

const randomBetween = (min, max) => min + (randomInt(10001) / 10000) * (max - min);

module.exports = { rollDice, shuffle, countBy, leader, isIndex, isBetween, randomBetween };
