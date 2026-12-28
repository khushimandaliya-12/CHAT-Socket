const { rollDice, isIndex } = require('./helpers');

// Ludo (be jan, dar ek ni 4 kukri). Kukri na dagla:
//   0 = ghar ma, 1..51 = bahar no rasto, 52..56 = potani galli, 57 = pahochi gayi
// 6 thi j kukri nikle. 6, kukri mare, ke kukri pahoche to fari vaaro. Tran vaar 6 = vaaro gayo.
const TOKENS = 4;
const TRACK = 52;
const LAST_ON_TRACK = 51;
const HOME = 57;
const START = [0, 26]; // banne khiladi no rasto kya thi sharu (saamsaame)
const SAFE = [0, 8, 13, 21, 26, 34, 39, 47]; // ahi kukri na mare

// Bahar na rasta par kayu khanu. Ghar ke galli ma hoy to null
const trackCell = (seat, steps) => (steps >= 1 && steps <= LAST_ON_TRACK ? (START[seat] + steps - 1) % TRACK : null);

const canMove = (steps, value) => (steps === 0 ? value === 6 : steps + value <= HOME);

// Kukri aagal chalavo. true = fari vaaro (kukri mari ke pahochi)
function advance(data, { by, other, players, value }, token) {
  const mine = data.tokens[by];
  mine[token] = mine[token] === 0 ? 1 : mine[token] + value;
  if (mine[token] === HOME) return true;

  const cell = trackCell(players.indexOf(by), mine[token]);
  if (cell === null || SAFE.includes(cell)) return false;
  const seat = players.indexOf(other);
  const hit = data.tokens[other].some((steps) => trackCell(seat, steps) === cell);
  if (hit) data.tokens[other] = data.tokens[other].map((steps) => (trackCell(seat, steps) === cell ? 0 : steps));
  return hit;
}

function endMove(data, { by, other, value }, bonus) {
  data.movable = [];
  if (data.tokens[by].every((steps) => steps === HOME)) return { winner: by };
  if (value === 6 || bonus) return { turn: by };
  data.sixes = 0;
  return { turn: other };
}

module.exports = {
  setup: ({ players }) => ({
    tokens: Object.fromEntries(players.map((id) => [id, Array(TOKENS).fill(0)])),
    movable: [], // paaso padyo, have aa mathi kukri pasand karvani. Khali = paaso nakho
    last: null, // { by, value }
    rolls: 0,
    sixes: 0, // lagataar ketla 6
  }),

  // move = 'roll' ke kukri no number
  play(data, { by, other, players, move }) {
    if (data.movable.length) {
      if (!isIndex(move, TOKENS) || !data.movable.includes(move)) return null;
      const turn = { by, other, players, value: data.last.value };
      return endMove(data, turn, advance(data, turn, move));
    }

    if (move !== 'roll') return null;
    const value = rollDice();
    data.last = { by, value };
    data.rolls += 1;
    data.sixes = value === 6 ? data.sixes + 1 : 0;
    if (data.sixes === 3) {
      data.sixes = 0;
      return { turn: other };
    }
    const turn = { by, other, players, value };
    const mine = data.tokens[by];
    const movable = mine.map((_, i) => i).filter((i) => canMove(mine[i], value));
    if (!movable.length) return endMove(data, turn, false);
    // Badhi ek j khana par hoy to pasand karva jevu kashu nathi: jate j chale
    if (new Set(movable.map((i) => mine[i])).size === 1) return endMove(data, turn, advance(data, turn, movable[0]));
    data.movable = movable;
    return { turn: by };
  },

  view: ({ tokens, movable, last, rolls }) => ({
    tokens,
    movable,
    last,
    rolls,
    safe: SAFE,
    points: Object.fromEntries(Object.entries(tokens).map(([id, list]) => [id, list.filter((s) => s === HOME).length])),
  }),
};
