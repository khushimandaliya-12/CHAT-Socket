const { isIndex } = require('./helpers');

// Line banavvani ramato: tic-tac-toe, four in a row, five in a row.
// cells = [null | userId], dabi thi jamni, upar thi niche. need = saranga ketla joie.
// drops = sikko column ma sauthi niche pade (move = column), nahi to move = khanu.
const DIRECTIONS = [[1, 0], [0, 1], [1, 1], [1, -1]];

// Chhelli chaal thi line bani? Baneli hoy to e khana, nahi to null
function winningLine(cells, { cols, rows, need }, index) {
  const at = (x, y) => (x >= 0 && x < cols && y >= 0 && y < rows ? cells[y * cols + x] : null);
  const x = index % cols;
  const y = Math.floor(index / cols);
  for (const [dx, dy] of DIRECTIONS) {
    const line = [index];
    for (const side of [1, -1]) {
      for (let i = side; at(x + dx * i, y + dy * i) === cells[index]; i += side) line.push((y + dy * i) * cols + x + dx * i);
    }
    if (line.length >= need) return line;
  }
  return null;
}

// Sikko kya khana ma padshe. Column bharayelu hoy to -1
function landing(cells, { cols, rows }, column) {
  let index = column + cols * (rows - 1);
  while (index >= 0 && cells[index] !== null) index -= cols;
  return index;
}

const gridRules = (grid) => ({
  setup: () => ({ cells: Array(grid.cols * grid.rows).fill(null), line: [] }),

  play(data, { by, other, move }) {
    if (!isIndex(move, grid.drops ? grid.cols : data.cells.length)) return null;
    const index = grid.drops ? landing(data.cells, grid, move) : move;
    if (data.cells[index] !== null) return null; // bharelu
    data.cells[index] = by;
    const line = winningLine(data.cells, grid, index);
    if (line) {
      data.line = line;
      return { winner: by };
    }
    return data.cells.includes(null) ? { turn: other } : { winner: 'draw' };
  },

  view: ({ cells, line }) => ({ cells, line, cols: grid.cols }),
});

module.exports = gridRules;
