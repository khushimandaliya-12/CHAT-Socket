const { countBy, leader, isIndex } = require('./helpers');

// Reversi: samne vala ni goti ne be baju thi ghero etle e tamari thai jay. Chhelle jeni vadhu e jite.
const SIZE = 8;
const DIRECTIONS = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => [dx, dy])).filter(([dx, dy]) => dx || dy);

// Ahi muke to kai goti palte. Ek pan na palte to chaal khoti.
function flipsFor(cells, index, by) {
  if (cells[index] !== null) return [];
  const x = index % SIZE;
  const y = Math.floor(index / SIZE);
  return DIRECTIONS.flatMap(([dx, dy]) => {
    const run = [];
    for (let cx = x + dx, cy = y + dy; cx >= 0 && cx < SIZE && cy >= 0 && cy < SIZE; cx += dx, cy += dy) {
      const owner = cells[cy * SIZE + cx];
      if (owner === null) return [];
      if (owner === by) return run;
      run.push(cy * SIZE + cx);
    }
    return []; // board puru, potani goti na mali
  });
}

const movesFor = (cells, by) => cells.map((_, i) => i).filter((i) => flipsFor(cells, i, by).length);

module.exports = {
  setup({ players, first }) {
    const second = players.find((id) => id !== first);
    const cells = Array(SIZE * SIZE).fill(null);
    [cells[27], cells[36]] = [second, second];
    [cells[28], cells[35]] = [first, first];
    return { players, cells, moves: movesFor(cells, first), last: null, skipped: null };
  },

  play(data, { by, other, players, move }) {
    if (!isIndex(move, data.cells.length)) return null;
    const flips = flipsFor(data.cells, move, by);
    if (!flips.length) return null;
    [move, ...flips].forEach((i) => (data.cells[i] = by));
    data.last = move;

    // Samne vala pase chaal na hoy to vaaro pachho mane. Banne pase na hoy to ramat puri.
    const theirs = movesFor(data.cells, other);
    data.skipped = theirs.length ? null : other;
    data.moves = theirs.length ? theirs : movesFor(data.cells, by);
    if (!data.moves.length) return { winner: leader(countBy(data.cells, players), players) };
    return { turn: theirs.length ? other : by };
  },

  view: ({ players, cells, moves, last, skipped }) => ({
    cells,
    cols: SIZE,
    moves,
    skipped,
    line: last === null ? [] : [last],
    points: countBy(cells, players),
  }),
};
