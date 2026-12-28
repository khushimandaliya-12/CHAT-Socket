const { newState, legalMoves, applyMove, inCheck, tooFewPieces } = require('./chessRules');

// Chess: dar dav je pahelo chale e safed. Niyam: chessRules.js
const keyOf = ({ board, white, castle, ep }) => `${board.map((p) => p || '.').join('')}${white}${castle}${ep}`;

module.exports = {
  setup({ first }) {
    const state = newState();
    return {
      whiteId: first,
      state,
      moves: legalMoves(state),
      last: null,
      taken: [], // levayeli goti
      quiet: 0, // pyada chalya ke goti levaya vagar ni chaal
      seen: { [keyOf(state)]: 1 },
      ending: null, // 'checkmate' | 'stalemate' | 'pieces' | 'repeat' | 'fifty'
    };
  },

  // move = { from, to, promo } (promo fakt pyado chhelle pahoche tyare: q r b n)
  play(data, { by, other, move }) {
    const chosen = data.moves.find((m) => m.from === move?.from && m.to === move?.to && m.promo === (move?.promo ?? undefined));
    if (!chosen) return null;
    const { board } = data.state;
    const pawn = board[chosen.from].toLowerCase() === 'p';
    const gone = board[chosen.to] || (pawn && chosen.to === data.state.ep ? (data.state.white ? 'p' : 'P') : null);
    if (gone) data.taken.push(gone);
    data.quiet = gone || pawn ? 0 : data.quiet + 1;
    data.state = applyMove(data.state, chosen);
    data.last = { from: chosen.from, to: chosen.to };
    data.moves = legalMoves(data.state);
    const key = keyOf(data.state);
    data.seen[key] = (data.seen[key] || 0) + 1;

    if (!data.moves.length) {
      data.ending = inCheck(data.state, data.state.white) ? 'checkmate' : 'stalemate';
      return { winner: data.ending === 'checkmate' ? by : 'draw' };
    }
    if (tooFewPieces(data.state.board)) data.ending = 'pieces';
    else if (data.seen[key] >= 3) data.ending = 'repeat';
    else if (data.quiet >= 100) data.ending = 'fifty';
    return data.ending ? { winner: 'draw' } : { turn: other };
  },

  view: ({ whiteId, state, moves, last, taken, ending }, { over }) => ({
    whiteId,
    board: state.board,
    moves: over ? [] : moves,
    last,
    taken,
    ending,
    check: inCheck(state, state.white) ? state.board.indexOf(state.white ? 'K' : 'k') : null,
  }),
};
