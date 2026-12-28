const test = require('node:test');
const assert = require('node:assert/strict');
const { isGame, createGame, startRound, playMove, gameView, drawableBoard, gameBoard } = require('../utils/games');

const [A, B] = [11, 22];
const TYPES = ['ttt', 'four', 'five', 'rps', 'reversi', 'memory', 'dots', 'snakes', 'ludo', 'word'];
const BIG_TYPES = ['carrom', 'pool', 'penalty', 'archery', 'bowling', 'tanks', 'chess', 'cards'];
const TOGETHER = ['rps', 'penalty']; // vaara nathi
const random = (min, max) => min + Math.random() * (max - min);
const aim = (from, to) => Math.atan2(to.y - from.y, to.x - from.x) + random(-0.03, 0.03);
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
    case 'carrom': {
      const from = { x: random(200, 800), y: view.players[0] === by ? 863 : 137 };
      return { x: from.x, angle: aim(from, pick(view.pieces)), power: random(0.3, 1) };
    }
    case 'pool': {
      const cue = view.inHand ? { x: random(20, 980), y: random(20, 480) } : undefined;
      const from = cue || view.balls.find((b) => b.id === 0);
      return { angle: aim(from, pick(view.balls.filter((b) => b.id))), power: random(0.4, 1), cue };
    }
    case 'penalty': return { x: random(-1, 1), y: random(0, 1), power: random(0, 1) };
    case 'archery': return { x: random(-60, 60), y: random(-60, 60) };
    case 'bowling': return { x: random(0, 1), aim: random(-0.5, 0.5), spin: random(-1, 1), power: random(0, 1) };
    case 'tanks': return { angle: view.players[0] === by ? random(30, 80) : random(100, 150), power: random(40, 100) };
    case 'chess': return pick(view.moves);
    case 'cards': {
      const card = pick(view.hand.filter((c) => c.ok));
      return card ? { card: card.id, color: 'red' } : view.canPass ? 'pass' : 'draw';
    }
    default: return pick(free(view.cells));
  }
}

for (const type of [...TYPES, ...BIG_TYPES]) {
  test(`${type}: random games always finish and score once`, () => {
    for (let n = 0; n < (BIG_TYPES.includes(type) ? 6 : 40); n += 1) {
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
      if (!TOGETHER.includes(type)) assert.equal(game.turn, B); // bijo dav bijo sharu kare
    }
  });

  test(`${type}: bad moves are refused`, () => {
    const game = start(type);
    const before = JSON.stringify(gameView(game, A));
    for (const move of [undefined, null, -1, 1.5, 9999, NaN, '', 'x', '__proto__', [], {}, { word: 5 }, { word: 'a b' }]) {
      assert.equal(playMove(game, A, move), false);
    }
    if (!TOGETHER.includes(type)) assert.equal(playMove(game, B, anyMove(gameView(game, A), A)), false); // B no vaaro nathi
    assert.equal(JSON.stringify(gameView(game, A)), before);
  });
}

test('only known games', () => {
  [...TYPES, ...BIG_TYPES, 'sketch'].forEach((type) => assert.ok(isGame(type)));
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

// ---------- Moti ramato ----------
const UP = -Math.PI / 2;

test('carrom: pocketing your own piece keeps the turn, a foul gives one back', () => {
  const game = start('carrom');
  game.data.pieces = [
    { id: 0, color: 'queen', x: 300, y: 300 },
    { id: 1, color: 'white', x: 60, y: 200 },
    { id: 3, color: 'white', x: 700, y: 300 },
    { id: 2, color: 'black', x: 700, y: 600 },
  ];
  const angle = Math.atan2(200 - 863, 60 - 200);
  play(game, A, { x: 200, angle, power: 0.6 });
  assert.equal(gameView(game, B).points[A], 8);
  assert.equal(game.turn, A);
  assert.ok(gameView(game, B).shot.frames.length > 5);

  game.data.pieces = [{ id: 0, color: 'queen', x: 500, y: 500 }, { id: 3, color: 'white', x: 700, y: 300 }, { id: 2, color: 'black', x: 700, y: 600 }];
  play(game, A, { x: 200, angle: Math.atan2(964 - 863, 36 - 200), power: 0.5 }); // striker j khada ma
  assert.equal(gameView(game, A).note, 'foul');
  assert.equal(gameView(game, A).points[A], 7);
  assert.equal(game.turn, B);
});

test('carrom: the striker cannot be placed on a piece, and the last piece waits for the queen', () => {
  const game = start('carrom');
  game.data.pieces = [{ id: 0, color: 'queen', x: 500, y: 300 }, { id: 1, color: 'white', x: 60, y: 200 }, { id: 2, color: 'black', x: 400, y: 863 }];
  assert.equal(playMove(game, A, { x: 410, angle: UP, power: 0.5 }), false);
  play(game, A, { x: 200, angle: Math.atan2(200 - 863, 60 - 200), power: 0.6 });
  assert.equal(game.winner, null);
  assert.equal(gameView(game, A).note, 'queen-first');
  assert.equal(gameView(game, A).points[A], 8);
});

test('pool: groups, fouls and the 8 ball', () => {
  const game = start('pool');
  const line = (...ids) => [{ id: 0, x: 200, y: 100 }, ...ids.map((id, i) => ({ id, x: 100 - i * 40, y: 52 - i * 22 }))];
  const angle = Math.atan2(52 - 100, 100 - 200);
  Object.assign(game.data, { shots: 3, balls: [...line(3), { id: 8, x: 800, y: 400 }, { id: 9, x: 700, y: 300 }] });
  play(game, A, { angle, power: 0.35 });
  assert.deepEqual(gameView(game, A).groups, { [A]: 'solid', [B]: 'stripe' });
  assert.equal(game.turn, A);

  Object.assign(game.data, { balls: [{ id: 0, x: 200, y: 250 }, { id: 8, x: 800, y: 400 }, { id: 9, x: 400, y: 250 }] });
  play(game, A, { angle: 0, power: 0.2 }); // solid baki nathi, pan 9 ne adyu
  assert.equal(game.data.note, 'foul');
  assert.equal(game.turn, B);
  assert.equal(playMove(game, B, { angle: 0, power: 0.2, cue: { x: 800, y: 400 } }), false); // 8 ni upar na mukay

  Object.assign(game, { turn: A });
  Object.assign(game.data, { inHand: false, balls: [...line(8), { id: 9, x: 700, y: 300 }] });
  play(game, A, { angle, power: 0.35 });
  assert.equal(game.winner, A);

  const early = start('pool');
  Object.assign(early.data, { shots: 3, balls: [...line(8), { id: 3, x: 700, y: 300 }] });
  play(early, A, { angle, power: 0.35 });
  assert.equal(early.winner, B);
});

test('penalty: choices stay hidden, the keeper can save, an early lead ends it', () => {
  const game = start('penalty');
  play(game, A, { x: 0.8, y: 0.5, power: 0 });
  assert.ok(!JSON.stringify(gameView(game, B)).includes('0.8'));
  play(game, B, { x: 0.8, y: 0.5 });
  assert.equal(gameView(game, A).shot.result, 'save');
  assert.equal(gameView(game, A).kicker, B);
  const lead = start('penalty');
  lead.data.kicks = { [A]: ['goal', 'goal', 'goal'], [B]: ['miss', 'miss'] };
  lead.data.kicker = B;
  play(lead, B, { x: 1.7, y: 1.7, power: 0 });
  play(lead, A, { x: 0, y: 0 });
  assert.equal(lead.winner, A);
});

test('archery: the wind moves the arrow', () => {
  const game = start('archery');
  game.data.wind = 8;
  play(game, A, { x: -40, y: 0 });
  assert.equal(gameView(game, A).points[A], 10);
});

test('bowling: strike and spare bonuses, and the last frame', () => {
  const totalAfter = (rolls) => {
    const game = start('bowling');
    game.data.rolls[A] = rolls;
    return gameView(game, A).points[A];
  };
  assert.equal(totalAfter([10, 3, 4]), 24);
  assert.equal(totalAfter([6, 4, 5, 1]), 21);
  assert.equal(totalAfter([10, 10, 10, 10, 10, 10, 10]), 150);
  assert.equal(totalAfter([]), 0);

  const game = start('bowling');
  play(game, A, { x: 0, aim: -1, spin: 0, power: 1 });
  assert.equal(gameView(game, A).note, 'gutter');
  assert.equal(game.turn, A); // biji ball baki
  play(game, A, { x: 0, aim: -1, spin: 0, power: 1 });
  assert.equal(game.turn, B);
});

test('tanks: a direct hit hurts and digs the ground', () => {
  const game = start('tanks');
  game.data.ground = Array(101).fill(100);
  game.data.tanks = { [A]: { x: 200, y: 100 }, [B]: { x: 800, y: 100 } };
  game.data.wind = 0;
  const power = (Math.sqrt(220 * 560) / 5); // 45 degree e lagbhag 600 door
  play(game, A, { angle: 45, power });
  const { points, shot, ground } = gameView(game, B);
  assert.ok(points[B] < 60, String(points[B]));
  assert.equal(points[A], 100);
  assert.ok(shot.boom && ground[80] < 100);
});

test('color cards: hidden hands, +2 and drawing', () => {
  const game = start('cards');
  const card = (id, color, value) => ({ id, color, value });
  Object.assign(game.data, { top: card(200, 'red', '5'), color: 'red' });
  game.data.hands = { [A]: [card(201, 'red', '+2'), card(202, 'blue', '7'), card(203, null, 'wild')], [B]: [card(204, 'green', '1')] };
  const view = gameView(game, A);
  assert.deepEqual(view.hand.map((c) => c.ok), [true, false, true]);
  assert.deepEqual(view.counts, { [A]: 3, [B]: 1 });
  assert.ok(!JSON.stringify(view).includes('"id":204'));
  assert.equal(playMove(game, A, { card: 202 }), false);
  assert.equal(playMove(game, A, { card: 203 }), false); // rang joie
  play(game, A, { card: 201 });
  assert.equal(gameView(game, A).counts[B], 3);
  assert.equal(game.turn, A);
  play(game, A, { card: 203, color: 'green' });
  assert.equal(game.data.color, 'green');
  assert.equal(game.turn, B);
});

test('draw and guess: only the drawer sees the word and can draw', () => {
  const game = start('sketch');
  assert.equal(gameView(game, B).choices, null);
  assert.equal(playMove(game, B, { pick: 0 }), false);
  game.data.choices = ['ice cream', 'cat', 'dog'];
  play(game, A, { pick: 0 });
  assert.equal(gameView(game, A).word, 'ice cream');
  assert.ok(!JSON.stringify(gameView(game, B)).includes('ice cream'));
  assert.equal(gameView(game, B).blanks, '___-_____');
  assert.ok(drawableBoard(game, A));
  assert.equal(drawableBoard(game, B), null);
  assert.equal(gameBoard(game).turnNo, 1);

  play(game, B, { guess: 'icecreem' });
  assert.equal(gameView(game, B).guesses[0].close, true);
  assert.equal(playMove(game, A, { guess: 'ice cream' }), false);
  assert.equal(playMove(game, B, { timeUp: 1 }), false); // haju samay baki
  play(game, B, { guess: ' ICE cream ' });
  assert.deepEqual(gameView(game, A).points, { [A]: 10, [B]: 20 });
  assert.equal(gameView(game, A).drawer, B);

  for (const drawer of [B, A, B]) {
    play(game, drawer, { pick: 1 });
    game.data.endsAt = Date.now() - 1;
    const { turnNo } = game.data;
    play(game, A, { timeUp: turnNo });
    assert.equal(playMove(game, B, { timeUp: turnNo }), false); // banne ek saathe mokle to ek j vaar
  }
  assert.equal(game.winner, B);
});
