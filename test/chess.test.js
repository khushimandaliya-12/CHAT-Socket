const test = require('node:test');
const assert = require('node:assert/strict');
const { newState, legalMoves, applyMove } = require('../utils/games/chessRules');
const { createGame, startRound, playMove, gameView } = require('../utils/games');

const [A, B] = [11, 22];
const square = (name) => (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]);
const fen = (rows, castle = '') => ({
  board: [...rows.replaceAll('/', '')].flatMap((c) => (/\d/.test(c) ? Array(Number(c)).fill(null) : [c])),
  white: true,
  castle,
  ep: null,
});
// Perft: N chaal sudhi ketli sthiti bane. Aa aankda chess ni duniya ma jaanita che.
const perft = (state, depth) =>
  depth === 0 ? 1 : legalMoves(state).reduce((sum, move) => sum + perft(applyMove(state, move), depth - 1), 0);

test('every legal move is found (known perft numbers)', () => {
  assert.deepEqual([1, 2, 3].map((n) => perft(newState(), n)), [20, 400, 8902]);
  const busy = fen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R', 'KQkq');
  assert.deepEqual([1, 2].map((n) => perft(busy, n)), [48, 2039]);
  assert.equal(perft(fen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8'), 3), 2812); // en passant ane pin
  assert.equal(perft(fen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1', 'kq'), 2), 264); // promotion
});

const start = () => {
  const game = createGame([A, B]);
  startRound(game, 'chess');
  return game;
};
const play = (game, moves) =>
  moves.split(' ').forEach((m) => {
    const move = { from: square(m.slice(0, 2)), to: square(m.slice(2, 4)) };
    assert.equal(playMove(game, game.turn, move), true, m);
  });

test('checkmate wins', () => {
  const game = start();
  play(game, 'f2f3 e7e5 g2g4 d8h4');
  assert.equal(game.winner, B);
  assert.equal(gameView(game, A).ending, 'checkmate');
  assert.equal(gameView(game, A).check, square('e1'));
});

test('castling moves the rook, the same position 3 times is a draw', () => {
  const game = start();
  play(game, 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 e1g1');
  assert.equal(gameView(game, A).board[square('f1')], 'R');
  const again = start();
  play(again, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8');
  assert.equal(again.winner, 'draw');
  assert.equal(gameView(again, A).ending, 'repeat');
});
