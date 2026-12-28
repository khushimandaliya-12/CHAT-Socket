const { rollDice } = require('./helpers');

// Saap-sidi: 1 thi 100. 6 aave to fari vaaro. 100 par barabar pahochvu pade.
const GOAL = 100;
const JUMPS = {
  4: 14, 9: 31, 21: 42, 28: 84, 51: 67, 71: 91, 80: 100, // sidi
  17: 7, 54: 34, 62: 19, 64: 60, 87: 36, 93: 73, 95: 75, 98: 79, // saap
};

module.exports = {
  setup: ({ players }) => ({ places: Object.fromEntries(players.map((id) => [id, 1])), last: null, rolls: 0 }),

  play(data, { by, other, move }) {
    if (move !== 'roll') return null;
    const value = rollDice();
    const from = data.places[by];
    const landed = from + value > GOAL ? from : from + value;
    const to = JUMPS[landed] ?? landed;
    data.places[by] = to;
    data.last = { by, value, landed, to };
    data.rolls += 1;
    if (to === GOAL) return { winner: by };
    return { turn: value === 6 ? by : other };
  },

  view: (data) => ({ ...data, jumps: JUMPS }),
};
