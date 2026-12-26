// ======================================================================
//  "Saathe ramo" ni ramato na niyam (be jan). Kon jityu e server j nakki kare, etle koi chhetri na shake.
//
//  Socket na event: socket/togetherHandlers.js, screen: frontend components/Together/GameTogether.js
// ======================================================================

// Khana vali ramat: cells = [null | userId], dabi thi jamni, upar thi niche. need = saranga ketla joie.
const GRIDS = {
  ttt: { cols: 3, rows: 3, need: 3 },
  four: { cols: 7, rows: 6, need: 4, drops: true }, // drops = sikko column ma sauthi niche pade
};
const HANDS = { rock: 'scissors', paper: 'rock', scissors: 'paper' }; // kon kone harave
const DIRECTIONS = [[1, 0], [0, 1], [1, 1], [1, -1]];

const isGame = (type) => type === 'rps' || (typeof type === 'string' && Object.hasOwn(GRIDS, type));

// round = kayo dav chale che (juna dav ni late aaveli chaal na ganay)
const createGame = (players) => ({ type: null, round: 0, players, scores: {}, turn: null, winner: null });

// Navo dav. Chalu dav e j ramat ma fari sharu na thay. Dar dav pahelo vaaro badlay.
function startRound(game, type) {
  const changed = game.type !== type;
  if (!changed && !game.winner) return false;
  if (changed) {
    game.type = type;
    game.scores = Object.fromEntries(game.players.map((id) => [id, 0]));
  }
  game.round += 1;
  game.winner = null; // userId | 'draw'
  game.line = []; // jitela khana
  game.picks = new Map(); // rock paper scissors: { userId: hand }
  game.cells = GRIDS[type] ? Array(GRIDS[type].cols * GRIDS[type].rows).fill(null) : null;
  game.turn = game.cells ? game.players[(game.round - 1) % 2] : null;
  return true;
}

function finishRound(game, winner) {
  game.winner = winner;
  game.turn = null;
  if (winner !== 'draw') game.scores[winner] += 1;
}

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

function playGrid(game, by, move) {
  const grid = GRIDS[game.type];
  if (game.turn !== by || !Number.isInteger(move) || move < 0) return false;
  let index = move;
  if (grid.drops) {
    if (move >= grid.cols) return false;
    index = move + grid.cols * (grid.rows - 1);
    while (index >= 0 && game.cells[index] !== null) index -= grid.cols;
  }
  if (game.cells[index] !== null) return false; // bharelu, ke board ni bahar
  game.cells[index] = by;
  game.turn = game.players.find((id) => id !== by);
  const line = winningLine(game.cells, grid, index);
  if (line) {
    game.line = line;
    finishRound(game, by);
  } else if (!game.cells.includes(null)) finishRound(game, 'draw');
  return true;
}

function playHand(game, by, hand) {
  if (typeof hand !== 'string' || !Object.hasOwn(HANDS, hand) || game.picks.has(by)) return false;
  game.picks.set(by, hand);
  const [a, b] = game.players;
  const [handA, handB] = [game.picks.get(a), game.picks.get(b)];
  if (!handA || !handB) return true; // bija ni raah
  if (handA === handB) finishRound(game, 'draw');
  else finishRound(game, HANDS[handA] === handB ? a : b);
  return true;
}

// move = khanu (ttt), column (four), ke 'rock' | 'paper' | 'scissors'. Niyam bahar hoy to false.
function playMove(game, by, move) {
  if (!game.type || game.winner) return false;
  return game.cells ? playGrid(game, by, move) : playHand(game, by, move);
}

// Ek jan ne batavva jevu. Samne vala no hath dav puro thay tyare j jay (pehla fakt "pasand karyu").
function gameView(game, me) {
  const { picks, ...view } = game;
  if (!game.type) return view;
  const shown = [...picks].filter(([id]) => id === me || game.winner);
  return { ...view, cols: GRIDS[game.type]?.cols, picked: [...picks.keys()], hands: Object.fromEntries(shown) };
}

module.exports = { isGame, createGame, startRound, playMove, gameView };
