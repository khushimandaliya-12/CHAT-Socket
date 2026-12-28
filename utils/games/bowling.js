const { isBetween, randomBetween, leader } = require('./helpers');
const { simulate } = require('./physics');

// Bowling: 5 frame, dar frame ma 2 ball. Strike / spare na vadharana point sachi ramat jeva j.
// Lane upar thi: x = 0..420 (pahoLai), y = 0 (khiladi) thi 7320 (pehli pin). 4 = 1 cm.
const WIDTH = 420;
const PIN_Y = 7320;
const GAP = 122;
const FRAMES = 5;
const BALL = { r: 43, m: 4.6, friction: 0 };
const PIN = { r: 24, m: 1 };
const FALLING_R = 32; // padti pin aadi thay etle vadhare jagya roke
const GUTTER = 34; // gutter ma ball kinari thi aatli bahar
const SPEED = 3300;

const PIN_SPOTS = [0, 1, 2, 3].flatMap((row) =>
  Array.from({ length: row + 1 }, (_, i) => ({ x: WIDTH / 2 + (i - row / 2) * GAP, y: PIN_Y + row * GAP * 0.87 })),
);
const ALL_PINS = PIN_SPOTS.map((_, i) => i);

// Rolls -> frame: { rolls: [..], score (vadharana point baki hoy to null) }
function frameScores(rolls) {
  const list = [];
  let i = 0;
  let total = 0;
  for (let n = 0; n < FRAMES && i < rolls.length; n += 1) {
    const last = n === FRAMES - 1;
    const strike = rolls[i] === 10;
    const spare = !strike && rolls[i] + rolls[i + 1] === 10;
    const counted = strike || spare ? 3 : 2;
    const own = last ? counted : strike ? 1 : 2;
    const ready = i + counted <= rolls.length;
    if (ready) total += rolls.slice(i, i + counted).reduce((a, b) => a + b, 0);
    list.push({ rolls: rolls.slice(i, i + own), score: ready ? total : null });
    i += own;
  }
  return list;
}

const frameDone = ({ rolls }, n) => {
  const strike = rolls[0] === 10;
  const spare = !strike && rolls[0] + rolls[1] === 10;
  if (n === FRAMES - 1) return rolls.length === (strike || spare ? 3 : 2);
  return strike || rolls.length === 2;
};
const totalOf = (rolls) => frameScores(rolls).filter((f) => f.score !== null).pop()?.score ?? 0;

function roll(pins, { x, aim, spin, power }) {
  const speed = SPEED * (0.75 + power * 0.25);
  const ball = { ...BALL, x: 60 + x * (WIDTH - 120), y: 0, vx: aim * speed * 0.055 + randomBetween(-6, 6), vy: speed };
  const discs = [ball, ...pins.map((pin) => ({ ...PIN, ...PIN_SPOTS[pin], vx: 0, vy: 0, friction: 900 }))];
  const homes = discs.map((d) => ({ x: d.x, y: d.y }));
  let gutter = false;
  const start = discs.map((d, i) => ({ id: i ? pins[i - 1] : 'ball', x: Math.round(d.x), y: Math.round(d.y) }));
  const { frames, events } = simulate(discs, {
    walls: false,
    friction: 0,
    bounce: 0.7,
    maxSeconds: 4.5,
    onStep(list) {
      if (!gutter && ball.y < PIN_Y + 400 && (ball.x < 0 || ball.x > WIDTH)) {
        gutter = true;
        ball.x = ball.x < 0 ? -GUTTER : WIDTH + GUTTER;
        ball.vx = 0;
        ball.r = 1; // gutter ma pin ne na ade
      }
      if (!gutter) ball.vx += (spin * 140 * Math.min(1, ball.y / 4000)) / 240; // spin chhelle vadhare vale
      if (ball.y > PIN_Y + 900) ball.vy = ball.vx = 0;
      list.forEach((d, i) => {
        if (i && d.r === PIN.r && (d.vx || d.vy) && Math.hypot(d.x - homes[i].x, d.y - homes[i].y) > 5) d.r = FALLING_R;
      });
    },
  });
  const fallen = pins.filter((_, i) => discs[i + 1].r === FALLING_R);
  return { start, frames, events, fallen, gutter };
}

module.exports = {
  setup: ({ players }) => ({
    players,
    rolls: Object.fromEntries(players.map((id) => [id, []])),
    pins: ALL_PINS,
    note: null,
    shot: null,
  }),

  // move = { x 0..1 (kya thi), aim -1..1, spin -1..1, power 0..1 }
  play(data, { by, other, players, move }) {
    if (!isBetween(move?.x, 0, 1) || !isBetween(move.aim, -1, 1) || !isBetween(move.spin, -1, 1) || !isBetween(move.power, 0, 1)) {
      return null;
    }
    const { fallen, gutter, ...shot } = roll(data.pins, move);
    data.shot = { id: (data.shot?.id || 0) + 1, by, fallen, ...shot };
    const wasFull = data.pins.length === ALL_PINS.length;
    data.pins = data.pins.filter((pin) => !fallen.includes(pin));
    data.rolls[by].push(fallen.length);
    data.note = null;
    if (!data.pins.length) data.note = wasFull ? 'strike' : 'spare';
    else if (gutter) data.note = 'gutter';

    const frames = frameScores(data.rolls[by]);
    const done = frameDone(frames[frames.length - 1], frames.length - 1);
    if (done || !data.pins.length) data.pins = ALL_PINS;
    if (!done) return { turn: by };
    const finished = (id) => {
      const list = frameScores(data.rolls[id]);
      return list.length === FRAMES && frameDone(list[FRAMES - 1], FRAMES - 1);
    };
    if (!players.every(finished)) return { turn: other };
    return { winner: leader(Object.fromEntries(players.map((id) => [id, totalOf(data.rolls[id])])), players) };
  },

  view: ({ players, rolls, pins, note, shot }) => ({
    pins,
    note,
    shot,
    frameCount: FRAMES,
    frames: Object.fromEntries(players.map((id) => [id, frameScores(rolls[id])])),
    points: Object.fromEntries(players.map((id) => [id, totalOf(rolls[id])])),
  }),
};
