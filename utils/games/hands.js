// Rock paper scissors: banne chhupu pasand kare, pachhi ek saathe khule
const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' }; // kon kone harave

module.exports = {
  together: true,

  setup: () => ({ picks: new Map() }), // { userId: hand }

  play({ picks }, { by, other, move }) {
    if (typeof move !== 'string' || !Object.hasOwn(BEATS, move) || picks.has(by)) return null;
    picks.set(by, move);
    const theirs = picks.get(other);
    if (!theirs) return {}; // bija ni raah
    if (theirs === move) return { winner: 'draw' };
    return { winner: BEATS[move] === theirs ? by : other };
  },

  // Samne vala no hath dav puro thay tyare j jay (pehla fakt "pasand karyu")
  view: ({ picks }, { me, over }) => ({
    picked: [...picks.keys()],
    hands: Object.fromEntries([...picks].filter(([id]) => id === me || over)),
  }),
};
