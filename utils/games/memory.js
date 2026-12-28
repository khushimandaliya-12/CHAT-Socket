const { shuffle, countBy, leader, isIndex } = require('./helpers');

// Memory match: be patta kholo. Sarkha nikle to tamara ane fari vaaro, nahi to samne vala no vaaro.
const SYMBOLS = ['🍕', '🚀', '🐼', '🌈', '⚽', '🎸', '🍩', '🦋', '👑', '🌵'];
const COLS = 5;

module.exports = {
  setup: ({ players }) => ({
    players,
    deck: shuffle([...SYMBOLS, ...SYMBOLS]),
    owners: Array(SYMBOLS.length * 2).fill(null), // kone jodi mali
    open: [], // khulla patta. Khoti jodi pachhi ni chaal sudhi dekhay, jethi banne joi shake
  }),

  play(data, { by, other, players, move }) {
    if (!isIndex(move, data.deck.length) || data.owners[move] !== null) return null;
    if (data.open.length === 1 && data.open[0] === move) return null; // e j patto fari
    if (data.open.length === 2) data.open = [];
    data.open.push(move);
    if (data.open.length === 1) return { turn: by };

    const [a, b] = data.open;
    if (data.deck[a] !== data.deck[b]) return { turn: other };
    data.owners[a] = by;
    data.owners[b] = by;
    data.open = [];
    return data.owners.includes(null) ? { turn: by } : { winner: leader(countBy(data.owners, players), players) };
  },

  // Bandh patta nu chitra kadi na mokalvu (nahi to browser ma joi levay)
  view({ players, deck, owners, open }) {
    const cards = countBy(owners, players);
    return {
      cols: COLS,
      cards: deck.map((symbol, i) => ({
        owner: owners[i],
        symbol: owners[i] !== null || open.includes(i) ? symbol : null,
      })),
      points: Object.fromEntries(players.map((id) => [id, cards[id] / 2])),
    };
  },
};
