const test = require('node:test');
const assert = require('node:assert/strict');
const { isGame, createGame, startRound, playMove, gameView } = require('../utils/games');

const [A, B] = [11, 22];
const TYPES = ['ttt', 'four', 'five', 'rps', 'reversi', 'memory', 'dots', 'snakes', 'ludo', 'word'];
const start = (type) => {
  const game = createGame([A, B]);
  assert.equal(startRound(game, type), true);
  return game;
};
const play = (game, by, ...moves) => moves.forEach((move) => assert.equal(playMove(game, by, move), true, `${by}: ${move}`));
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Fakt browser ne dekhatu chitra joi ne chaalo chalavo
function anyMove(view, by) {
  const free = (list) => list.flatMap((v, i) => (v === null ? [i] : []));
  switch (view.type) {
    case 'rps': return pick(['rock', 'paper', 'scissors']);
    case 'four': return pick(free(view.cells.slice(0, 7)));
    case 'reversi': return pick(view.moves);
    case 'memory': return pick(view.cards.flatMap((c, i) => (c.owner === null ? [i] : [])));
    case 'dots': return pick(free(view.edges));
    case 'snakes': return 'roll';
    case 'ludo': return view.movable.length ? pick(view.movable) : 'roll';
    case 'word': return view.setter === by ? { word: 'mango' } : pick([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter((l) => !view.guessed.includes(l)));
    default: return pick(free(view.cells));
  }
}

for (const type of TYPES) {
  test(`${type}: random games always finish and score once`, () => {
    for (let n = 0; n < 40; n += 1) {
      const game = start(type);
      let tries = 0;
      while (!game.winner) {
        assert.ok((tries += 1) < 20000, 'game never ends');
        const by = game.turn ?? [A, B].find((id) => !gameView(game, id).picked.includes(id));
        playMove(game, by, anyMove(gameView(game, by), by));
      }
      assert.ok([A, B, 'draw'].includes(game.winner));
      assert.equal(game.scores[A] + game.scores[B], game.winner === 'draw' ? 0 : 1);
      assert.equal(game.turn, null);
      assert.equal(startRound(game, type), true);
      if (type !== 'rps') assert.equal(game.turn, B); // bijo dav bijo sharu kare
    }
  });

  test(`${type}: bad moves are refused`, () => {
    const game = start(type);
    const before = JSON.stringify(gameView(game, A));
    for (const move of [undefined, null, -1, 1.5, 9999, NaN, '', 'x', '__proto__', [], {}, { word: 5 }, { word: 'a b' }]) {
      assert.equal(playMove(game, A, move), false);
    }
    if (type !== 'rps') assert.equal(playMove(game, B, anyMove(gameView(game, A), A)), false); // B no vaaro nathi
    assert.equal(JSON.stringify(gameView(game, A)), before);
  });
}

test('only known games', () => {
  TYPES.forEach((type) => assert.ok(isGame(type)));
  ['toString', '', null, {}].forEach((type) => assert.equal(isGame(type), false));
});

test('tic-tac-toe line wins', () => {
  const game = start('ttt');
  [[A, 0], [B, 3], [A, 1], [B, 4], [A, 2]].forEach(([by, move]) => play(game, by, move));
  assert.equal(game.winner, A);
  assert.deepEqual([...gameView(game, B).line].sort(), [0, 1, 2]);
});

test('rock paper scissors hides the first choice', () => {
  const game = start('rps');
  play(game, A, 'rock');
  assert.deepEqual(gameView(game, B).hands, {});
  assert.deepEqual(gameView(game, B).picked, [A]);
  play(game, B, 'paper');
  assert.equal(game.winner, B);
});

test('reversi opening has 4 moves and flips a disc', () => {
  const game = start('reversi');
  const { moves } = gameView(game, A);
  assert.equal(moves.length, 4);
  play(game, A, moves[0]);
  assert.deepEqual(gameView(game, A).points, { [A]: 4, [B]: 1 });
});

test('memory never sends closed cards, a pair keeps the turn, a miss passes it', () => {
  const game = start('memory');
  assert.ok(!JSON.stringify(gameView(game, A)).includes(game.data.deck[0]));
  game.data.deck = [...game.data.deck].sort();
  play(game, A, 0, 1);
  assert.equal(game.turn, A);
  assert.equal(gameView(game, A).points[A], 1);
  play(game, A, 2, 4);
  assert.equal(game.turn, B);
  assert.ok(gameView(game, B).cards[4].symbol); // khoti jodi haju dekhay
  play(game, B, 6);
  assert.equal(gameView(game, B).cards[4].symbol, null);
});

test('dots: closing a box keeps the turn', () => {
  const game = start('dots');
  [[A, 0], [B, 5], [A, 30], [B, 31]].forEach(([by, move]) => play(game, by, move));
  assert.equal(game.data.boxes[0], B);
  assert.equal(game.turn, B);
});

test('ludo: landing on a token sends it back, but not on a safe square', () => {
  const setup = (theirs) => {
    const game = start('ludo');
    game.data.tokens = { [A]: [1, 40, 0, 0], [B]: [theirs, 0, 0, 0] };
    Object.assign(game.data, { movable: [0, 1], last: { by: A, value: 4 } });
    return game;
  };
  const hit = setup(31); // B nu 31 = khanu 4 = A nu dagalu 5
  play(hit, A, 0);
  assert.equal(hit.data.tokens[B][0], 0);
  assert.equal(hit.turn, A);

  const safe = setup(35); // khanu 8 = star
  safe.data.tokens[A][0] = 5;
  play(safe, A, 0);
  assert.equal(safe.data.tokens[B][0], 35);
  assert.equal(safe.turn, B);
});

test('word guess hides the word until the end', () => {
  const game = start('word');
  play(game, A, { word: ' Mango ', hint: 'fruit' });
  play(game, B, 'M');
  assert.deepEqual(gameView(game, B).letters, ['M', null, null, null, null]);
  assert.ok(!JSON.stringify(gameView(game, B)).includes('MANGO'));
  assert.equal(gameView(game, A).letters.join(''), 'MANGO');
  play(game, B, ...'BCDEFH');
  assert.equal(game.winner, A);
  assert.equal(gameView(game, B).letters.join(''), 'MANGO');
});
