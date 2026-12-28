const { shuffle, isBetween } = require('./helpers');
const { simulate, isFree, freeSpot } = require('./physics');

// 8 Ball Pool: table 1000 x 500. Ball 0 = safed (cue), 1..7 solid, 8 kali, 9..15 stripe.
//   Pehli ball nakho e pramane solid ke stripe male. Potani 7 pachhi 8 nakho = jit. 8 vahela nakhi = har.
//   Foul (safed ball padi, kai na adyu, ke khoti ball ne pehla adyu) = samne valo safed ball gamey tya muke.
const WIDTH = 1000;
const HEIGHT = 500;
const BALL = { r: 14, m: 1 };
const MAX_SPEED = 2300;
const CUE_SPOT = { x: 250, y: 250 };
const RACK_SPOT = { x: 720, y: 250 };
const TABLE = {
  width: WIDTH,
  height: HEIGHT,
  friction: 470,
  bounce: 0.95,
  wallBounce: 0.78,
  maxSeconds: 9,
  pockets: [
    ...[4, WIDTH - 4].flatMap((x) => [4, HEIGHT - 4].map((y) => ({ x, y, r: 28 }))),
    { x: WIDTH / 2, y: -4, r: 25, side: true },
    { x: WIDTH / 2, y: HEIGHT + 4, r: 25, side: true },
  ],
};

const groupOf = (ball) => (ball === 0 || ball === 8 ? null : ball < 8 ? 'solid' : 'stripe');
const asDisc = (ball) => ({ ...ball, ...BALL, vx: 0, vy: 0 });

function rack() {
  const [solids, stripes] = [shuffle([1, 2, 3, 4, 5, 6, 7]), shuffle([9, 10, 11, 12, 13, 14, 15])];
  const corners = shuffle([solids.pop(), stripes.pop()]); // pachhal na be khuna ma alag alag
  const rest = shuffle([...solids, ...stripes]);
  const balls = [{ id: 0, ...CUE_SPOT }];
  for (let row = 0; row < 5; row += 1) {
    for (let i = 0; i <= row; i += 1) {
      let id;
      if (row === 2 && i === 1) id = 8;
      else if (row === 4 && (i === 0 || i === 4)) id = corners.pop();
      else id = rest.pop();
      const gap = BALL.r * 2 + 0.4;
      balls.push({ id, x: RACK_SPOT.x + row * gap * 0.87, y: RACK_SPOT.y + (i - row / 2) * gap });
    }
  }
  return balls;
}

const left = (balls, group) => balls.filter((b) => groupOf(b.id) === group).length;

module.exports = {
  setup: () => ({ balls: rack(), groups: null, inHand: false, shots: 0, note: null, shot: null }),

  // move = { angle, power 0..1, cue: { x, y } (fakt foul pachhi) }
  play(data, { by, other, move }) {
    if (!isBetween(move?.angle, -7, 7) || !isBetween(move.power, 0.03, 1)) return null;
    const others = data.balls.filter((b) => b.id !== 0);
    let cue = data.balls.find((b) => b.id === 0);
    if (move.cue !== undefined) {
      if (!data.inHand) return null;
      const { r } = BALL;
      if (!isBetween(move.cue?.x, r, WIDTH - r) || !isBetween(move.cue.y, r, HEIGHT - r)) return null;
      cue = { id: 0, x: move.cue.x, y: move.cue.y };
      if (!isFree(others.map(asDisc), { ...cue, ...BALL })) return null;
    }

    const speed = MAX_SPEED * move.power;
    const discs = [cue, ...others].map(asDisc);
    Object.assign(discs[0], { vx: Math.cos(move.angle) * speed, vy: Math.sin(move.angle) * speed });
    const start = discs.map(({ id, x, y }) => ({ id, x: Math.round(x), y: Math.round(y) }));
    const { frames, events, potted, contacts } = simulate(discs, TABLE);
    data.shot = { id: (data.shot?.id || 0) + 1, by, start, frames, events };
    data.shots += 1;

    const fell = potted.map((i) => discs[i].id);
    const firstHit = contacts.length ? discs[contacts.find(([a]) => a === 0)?.[1]]?.id : undefined;
    const mine = data.groups?.[by];
    const target = mine && !left(others, mine) ? 8 : mine; // 8 | 'solid' | 'stripe' | undefined (haju nakki nathi)
    let wrongBall = false;
    if (target === 8) wrongBall = firstHit !== 8;
    else if (firstHit !== undefined) wrongBall = target ? groupOf(firstHit) !== target : firstHit === 8;
    const foul = fell.includes(0) || firstHit === undefined || wrongBall;

    const balls = discs.filter((d) => !fell.includes(d.id)).map(({ id, x, y }) => ({ id, x, y }));
    const place = (id, spot) => balls.push({ id, ...freeSpot(balls.map(asDisc), { ...spot, ...BALL }) });
    if (fell.includes(0)) place(0, CUE_SPOT);
    const eightFell = fell.includes(8);
    const isBreak = data.shots === 1;
    if (eightFell && isBreak) place(8, RACK_SPOT);
    data.balls = balls.map(({ id, x, y }) => ({ id, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }));
    data.inHand = foul;
    data.note = foul ? 'foul' : null;
    if (eightFell && !isBreak) return { winner: target === 8 && !foul ? by : other };

    const colored = fell.filter((id) => groupOf(id));
    if (!data.groups && !foul && !isBreak && colored.length) {
      const group = groupOf(colored[0]);
      data.groups = { [by]: group, [other]: group === 'solid' ? 'stripe' : 'solid' };
      data.note = 'groups';
    }
    const scored = data.groups ? colored.some((id) => groupOf(id) === data.groups[by]) : colored.length > 0;
    return { turn: !foul && scored ? by : other };
  },

  view: ({ balls, groups, inHand, note, shot }) => ({
    balls,
    groups,
    inHand,
    note,
    shot,
    points: groups && Object.fromEntries(Object.entries(groups).map(([id, group]) => [id, 7 - left(balls, group)])),
  }),
};
