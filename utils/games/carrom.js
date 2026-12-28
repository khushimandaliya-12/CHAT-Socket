const { isBetween } = require('./helpers');
const { simulate, isFree, freeSpot } = require('./physics');

// Carrom: 9 safed (pahelo khiladi), 9 kali (bijo) ane queen. Board 1000 x 1000, pahelo niche bese.
//   Potani kukri nakho to fari vaaro. Queen pachhi potani ek kukri nakhvi pade ("cover"), nahi to queen pachhi aave.
//   Striker khada ma jay = foul: vaaro gayo ane potani ek kukri pachhi board par.
//   Potani badhi 9 gai ane queen cover thai gai hoy to jit.
const SIZE = 1000;
const COIN = { r: 22, m: 1 };
const STRIKER = { r: 29, m: 2.6 };
const BASE = 137; // striker ni line, potani dhaar thi
const BASE_FROM = 200;
const BASE_TO = 800;
const MAX_SPEED = 2700;
const PIECES = 9;
const TABLE = {
  width: SIZE,
  height: SIZE,
  friction: 950,
  bounce: 0.9,
  wallBounce: 0.72,
  pockets: [36, SIZE - 36].flatMap((x) => [36, SIZE - 36].map((y) => ({ x, y, r: 40 }))),
};
const CENTER = { x: SIZE / 2, y: SIZE / 2, r: COIN.r };

const COLORS = ['white', 'black'];
const colorOf = (players, id) => COLORS[players.indexOf(id)];
const baseline = (seat) => (seat === 0 ? SIZE - BASE : BASE);

// Queen vachche, 6 kukri aaspaas, pachhi 12, vara-farti rang
function rack() {
  const pieces = [{ color: 'queen', x: CENTER.x, y: CENTER.y }];
  const gap = COIN.r * 2 + 0.5;
  for (let i = 0; i < 6; i += 1) {
    const angle = (i * Math.PI) / 3;
    pieces.push({ color: COLORS[i % 2], x: CENTER.x + Math.cos(angle) * gap, y: CENTER.y + Math.sin(angle) * gap });
  }
  for (let i = 0; i < 12; i += 1) {
    const angle = (i * Math.PI) / 6;
    const far = gap * (i % 2 ? Math.sqrt(3) : 2);
    pieces.push({ color: COLORS[i % 2], x: CENTER.x + Math.cos(angle) * far, y: CENTER.y + Math.sin(angle) * far });
  }
  return pieces.map((piece, id) => ({ id, ...piece }));
}

const left = (pieces, color) => pieces.filter((p) => p.color === color).length;

module.exports = {
  setup: ({ players }) => ({ players, pieces: rack(), queenBy: null, pendingQueen: null, note: null, shot: null }),

  // move = { x (striker kya), angle (radian), power 0..1 }
  play(data, { by, other, players, move }) {
    const seat = players.indexOf(by);
    if (!isBetween(move?.x, BASE_FROM, BASE_TO) || !isBetween(move.angle, -7, 7) || !isBetween(move.power, 0.05, 1)) return null;
    const striker = { x: move.x, y: baseline(seat), ...STRIKER };
    const coins = data.pieces.map((p) => ({ ...p, ...COIN, vx: 0, vy: 0 }));
    if (!isFree(coins, striker)) return null;

    const speed = MAX_SPEED * move.power;
    const discs = [{ ...striker, vx: Math.cos(move.angle) * speed, vy: Math.sin(move.angle) * speed }, ...coins];
    const start = discs.map(({ id, color = 'striker', x, y }) => ({ id: id ?? 'striker', color, x: Math.round(x), y: Math.round(y) }));
    const { frames, events, potted } = simulate(discs, TABLE);
    data.shot = { id: (data.shot?.id || 0) + 1, by, start, frames, events };

    const mine = colorOf(players, by);
    const theirs = colorOf(players, other);
    const foul = potted.includes(0);
    const fell = potted.filter((i) => i > 0).map((i) => discs[i]);
    const pieces = coins.filter((c) => !fell.includes(discs[coins.indexOf(c) + 1]));
    // Board par pachhi muko (vachche, najik ni khali jagya e)
    const putBack = (color, id) => pieces.push({ id, color, ...freeSpot(pieces.map((p) => ({ ...p, ...COIN })), CENTER) });
    const missing = (color) => rack().filter((p) => p.color === color && !pieces.some((q) => q.id === p.id));

    data.note = null;
    const mineFell = fell.filter((c) => c.color === mine).length;
    const queenFell = fell.some((c) => c.color === 'queen');
    const hadPending = data.pendingQueen === by;

    if (foul) {
      data.note = 'foul';
      const [back] = missing(mine);
      if (back) putBack(mine, back.id);
    }
    if (queenFell || hadPending) {
      if (!foul && mineFell) {
        data.queenBy = by;
        data.pendingQueen = null;
        data.note = 'queen';
      } else if (queenFell && !foul) {
        data.pendingQueen = by; // aagla shot ma cover karvi pade
        data.note = 'cover';
      } else {
        data.pendingQueen = null;
        putBack('queen', 0);
        data.note = foul ? 'foul' : 'queen-back';
      }
    }
    // Queen haju baki hoy to koi ni chhelli kukri na jay: e pachhi aave
    for (const color of [mine, theirs]) {
      if (!left(pieces, color) && !data.queenBy) {
        putBack(color, missing(color)[0].id);
        data.note = 'queen-first';
      }
    }
    data.pieces = pieces.map(({ id, color, x, y }) => ({ id, color, x: Math.round(x), y: Math.round(y) }));

    if (!left(data.pieces, mine)) return { winner: by };
    if (!left(data.pieces, theirs)) return { winner: other };
    const again = !foul && (mineFell > 0 || data.pendingQueen === by);
    return { turn: again ? by : other };
  },

  view: ({ players: [a, b], pieces, queenBy, pendingQueen, note, shot }) => ({
    pieces,
    queenBy,
    pendingQueen,
    note,
    shot,
    points: { [a]: PIECES - left(pieces, 'white'), [b]: PIECES - left(pieces, 'black') },
  }),
};
