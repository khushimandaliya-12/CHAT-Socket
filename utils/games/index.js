// ======================================================================
//  "Saathe ramo" ni ramato (be jan). Kon jityu e server j nakki kare, etle koi chhetri na shake.
//
//  Dar ramat = ek "rules" object:
//    setup({ players, first })                  -> data (aa dav ni mahiti)
//    play(data, { by, other, players, move })   -> null (niyam bahar), { turn } ke { winner: userId | 'draw' }
//    view(data, { me, over })                   -> browser ne mokalva jevu (chhupu hoy e ahi j kadhi nakhvu)
//    together: true                             -> vaara nathi, banne ek saathe rame
//    boardFor / boardView                       -> drawing board vali ramat (sketch.js)
//  view ma "shot" { id, ... } hoy to browser pehla eni animation batave, pachhi parinaam.
//
//  Navi ramat: ahi file banavi RULES ma umero, pachhi frontend utils/games.js ane components/Together/GameTogether.js
//  Socket na event: socket/togetherHandlers.js
// ======================================================================
const grid = require('./grid');

const RULES = {
  ttt: grid({ cols: 3, rows: 3, need: 3 }),
  four: grid({ cols: 7, rows: 6, need: 4, drops: true }),
  five: grid({ cols: 10, rows: 10, need: 5 }),
  rps: require('./hands'),
  reversi: require('./reversi'),
  memory: require('./memory'),
  dots: require('./dots'),
  snakes: require('./snakes'),
  ludo: require('./ludo'),
  word: require('./word'),
  carrom: require('./carrom'),
  pool: require('./pool'),
  penalty: require('./penalty'),
  archery: require('./archery'),
  bowling: require('./bowling'),
  tanks: require('./tanks'),
  chess: require('./chess'),
  cards: require('./cards'),
  sketch: require('./sketch'),
};

const isGame = (type) => typeof type === 'string' && Object.hasOwn(RULES, type);

// round = kayo dav chale che (juna dav ni late aaveli chaal na ganay)
const createGame = (players) => ({ type: null, round: 0, players, scores: {}, turn: null, winner: null, data: null });

// Navo dav. Chalu dav e j ramat ma fari sharu na thay. Dar dav pahelo vaaro badlay.
function startRound(game, type) {
  const changed = game.type !== type;
  if (!changed && !game.winner) return false;
  if (changed) {
    game.type = type;
    game.scores = Object.fromEntries(game.players.map((id) => [id, 0]));
  }
  const rules = RULES[type];
  const first = game.players[game.round % 2];
  game.round += 1;
  game.winner = null; // userId | 'draw'
  game.turn = rules.together ? null : first;
  game.data = rules.setup({ players: game.players, first });
  return true;
}

// Niyam bahar ni chaal hoy to false. move browser thi aave che, etle dar ramat ene pote tapase.
function playMove(game, by, move) {
  if (!game.type || game.winner) return false;
  const rules = RULES[game.type];
  if (!rules.together && game.turn !== by) return false;
  const other = game.players.find((id) => id !== by);
  const result = rules.play(game.data, { by, other, players: game.players, move });
  if (!result) return false;
  game.winner = result.winner ?? null;
  game.turn = game.winner ? null : (result.turn ?? null);
  if (game.winner && game.winner !== 'draw') game.scores[game.winner] += 1;
  return true;
}

// Ek jan ne batavva jevu
function gameView({ data, ...common }, me) {
  if (!common.type) return common;
  return { ...common, ...RULES[common.type].view(data, { me, over: Boolean(common.winner) }) };
}

// Aa user atyare je drawing board par dori shake (nahi to null)
const drawableBoard = (game, me) => (game.type && !game.winner && RULES[game.type].boardFor?.(game.data, me)) || null;

// Refresh pachhi board fari batavva (drawing vali ramat na hoy to null)
const gameBoard = (game) => (game.type && RULES[game.type].boardView?.(game.data)) || null;

module.exports = { isGame, createGame, startRound, playMove, gameView, drawableBoard, gameBoard };
