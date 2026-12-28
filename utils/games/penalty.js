const { isBetween, randomBetween } = require('./helpers');

// Penalty shootout: ek mare, bijo roke. Banne chhupi rite nakki kare, pachhi ek saathe dekhay.
// Goal: x = -1 (dabo pole) thi 1, y = 0 (jamin) thi 1 (upar no pole). 5-5 kick, sarkha rahe to aagal chalu.
const KICKS = 5;

// Jor vadhare = keeper ne pahochvu aghru, pan nishan pan thodu chuke
function resolve(kick, dive) {
  const wobble = 0.03 + kick.power * 0.1;
  const x = kick.x + randomBetween(-wobble, wobble);
  const y = Math.max(0.05, kick.y + randomBetween(-wobble, wobble));
  let result = 'goal';
  if (Math.abs(x) > 1 || y > 1) result = 'miss';
  else if (((x - dive.x) / (0.46 - kick.power * 0.16)) ** 2 + ((y - dive.y) / (0.6 - kick.power * 0.15)) ** 2 < 1) result = 'save';
  return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, result };
}

// Baki ni badhi kick ma pan na pahochi shake to samne valo jitya
function winnerOf(kicks, [a, b]) {
  const goals = (id) => kicks[id].filter((r) => r === 'goal').length;
  const limit = Math.max(KICKS, kicks[a].length, kicks[b].length);
  const best = (id) => goals(id) + limit - kicks[id].length;
  if (best(a) < goals(b)) return b;
  if (best(b) < goals(a)) return a;
  return null;
}

module.exports = {
  together: true,

  setup: ({ players, first }) => ({
    kicker: first,
    kicks: Object.fromEntries(players.map((id) => [id, []])),
    picks: new Map(),
    shot: null,
  }),

  // move = { x, y, power } (kick marnar), { x, y } (keeper)
  play(data, { by, other, players, move }) {
    const { picks, kicks, kicker } = data;
    if (picks.has(by)) return null;
    const isKick = by === kicker;
    const room = isKick ? 1.8 : 1;
    if (!isBetween(move?.x, -room, room) || !isBetween(move.y, 0, room) || (isKick && !isBetween(move.power, 0, 1))) return null;
    picks.set(by, isKick ? { x: move.x, y: move.y, power: move.power } : { x: move.x, y: move.y });
    if (!picks.has(other)) return {}; // bija ni raah

    const keeper = players.find((id) => id !== kicker);
    const [kick, dive] = [picks.get(kicker), picks.get(keeper)];
    const ball = resolve(kick, dive);
    kicks[kicker].push(ball.result);
    data.shot = { id: (data.shot?.id || 0) + 1, by: kicker, power: kick.power, dive, ...ball };
    data.kicker = keeper;
    data.picks = new Map();
    const winner = winnerOf(kicks, players);
    return winner ? { winner } : {};
  },

  view: ({ kicker, kicks, picks, shot }) => ({
    kicker,
    kicks,
    shot,
    kickCount: KICKS,
    picked: [...picks.keys()],
    points: Object.fromEntries(Object.entries(kicks).map(([id, list]) => [id, list.filter((r) => r === 'goal').length])),
  }),
};
