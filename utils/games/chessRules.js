// ======================================================================
//  Chess na badha niyam (fakt chaal, screen nahi). Tapas: test/chess.test.js (perft)
//  state = { board: [64], white: true/false (kono vaaro), castle: 'KQkq', ep: khanu | null }
//  Khana: 0 = a8 (upar dabe), 63 = h1. Goti: moto akshar = safed (PNBRQK), nano = kali.
// ======================================================================
const START = 'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR';
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ALL = [...STRAIGHT, ...DIAGONAL];
const SLIDES = { b: DIAGONAL, r: STRAIGHT, q: ALL };

const newState = () => ({ board: [...START].map((c) => (c === '.' ? null : c)), white: true, castle: 'KQkq', ep: null });

const isWhite = (piece) => piece === piece.toUpperCase();
// (dx, dy) khasya pachhi nu khanu, board bahar hoy to -1
function step(from, dx, dy) {
  const [x, y] = [(from % 8) + dx, Math.floor(from / 8) + dy];
  return x >= 0 && x < 8 && y >= 0 && y < 8 ? y * 8 + x : -1;
}

// Aa khana par "byWhite" vala hamlo kari shake?
function attacked(board, square, byWhite) {
  const is = (i, kinds) => i >= 0 && board[i] && isWhite(board[i]) === byWhite && kinds.includes(board[i].toLowerCase());
  const pawnFrom = byWhite ? 1 : -1;
  if (is(step(square, 1, pawnFrom), 'p') || is(step(square, -1, pawnFrom), 'p')) return true;
  if (KNIGHT.some(([dx, dy]) => is(step(square, dx, dy), 'n'))) return true;
  if (ALL.some(([dx, dy]) => is(step(square, dx, dy), 'k'))) return true;
  return ALL.some(([dx, dy], n) => {
    let i = step(square, dx, dy);
    while (i >= 0 && !board[i]) i = step(i, dx, dy);
    return is(i, n < 4 ? 'rq' : 'bq');
  });
}

const inCheck = ({ board }, white) => attacked(board, board.indexOf(white ? 'K' : 'k'), !white);

// Raja khatra ma aave ke nahi e joya vagar ni chaal
function roughMoves({ board, white, castle, ep }) {
  const moves = [];
  const mine = (i) => board[i] && isWhite(board[i]) === white;
  const add = (from, to) => moves.push({ from, to });

  board.forEach((piece, from) => {
    if (!mine(from)) return;
    const kind = piece.toLowerCase();
    if (kind === 'p') {
      const dy = white ? -1 : 1;
      const row = Math.floor(from / 8);
      const addPawn = (to) => {
        if (to > 7 && to < 56) return add(from, to);
        return 'qrbn'.split('').forEach((promo) => moves.push({ from, to, promo }));
      };
      const ahead = step(from, 0, dy);
      if (!board[ahead]) {
        addPawn(ahead);
        const two = step(from, 0, dy * 2);
        if (row === (white ? 6 : 1) && !board[two]) add(from, two);
      }
      for (const dx of [-1, 1]) {
        const to = step(from, dx, dy);
        if (to >= 0 && ((board[to] && !mine(to)) || to === ep)) addPawn(to);
      }
      return;
    }
    if (SLIDES[kind]) {
      for (const [dx, dy] of SLIDES[kind]) {
        let to = step(from, dx, dy);
        while (to >= 0 && !board[to]) {
          add(from, to);
          to = step(to, dx, dy);
        }
        if (to >= 0 && !mine(to)) add(from, to);
      }
      return;
    }
    for (const [dx, dy] of kind === 'n' ? KNIGHT : ALL) {
      const to = step(from, dx, dy);
      if (to >= 0 && !mine(to)) add(from, to);
    }
    if (kind !== 'k') return;
    // Castling: vachche khali, raja check ma nahi ane khatra vala khana parthi nahi
    const [short, long] = white ? 'KQ' : 'kq';
    const clear = (...squares) => squares.every((i) => !board[i]);
    const safe = (...squares) => squares.every((i) => !attacked(board, i, !white));
    if (castle.includes(short) && clear(from + 1, from + 2) && safe(from, from + 1, from + 2)) add(from, from + 2);
    if (castle.includes(long) && clear(from - 1, from - 2, from - 3) && safe(from, from - 1, from - 2)) add(from, from - 2);
  });
  return moves;
}

const CORNERS = { 0: 'q', 7: 'k', 4: 'kq', 56: 'Q', 63: 'K', 60: 'KQ' }; // aa khanu badlay to kayu castling gayu

function applyMove({ board, white, castle, ep }, { from, to, promo }) {
  const next = [...board];
  const piece = board[from];
  const kind = piece.toLowerCase();
  next[from] = null;
  next[to] = promo ? (white ? promo.toUpperCase() : promo) : piece;
  if (kind === 'p' && to === ep) next[to + (white ? 8 : -8)] = null;
  if (kind === 'k' && Math.abs(to - from) === 2) {
    const [rook, spot] = to > from ? [from + 3, from + 1] : [from - 4, from - 1];
    next[spot] = next[rook];
    next[rook] = null;
  }
  const lost = (CORNERS[from] || '') + (CORNERS[to] || '');
  return {
    board: next,
    white: !white,
    castle: [...castle].filter((c) => !lost.includes(c)).join(''),
    ep: kind === 'p' && Math.abs(to - from) === 16 ? (from + to) / 2 : null,
  };
}

const legalMoves = (state) => roughMoves(state).filter((move) => !inCheck(applyMove(state, move), state.white));

// Banne pase mat karva jetli goti j nathi (fakt raja, athva ek ghodo / unt)
function tooFewPieces(board) {
  const rest = board.filter((p) => p && p.toLowerCase() !== 'k').map((p) => p.toLowerCase());
  return rest.length === 0 || (rest.length === 1 && 'bn'.includes(rest[0]));
}

module.exports = { newState, legalMoves, applyMove, inCheck, tooFewPieces };
