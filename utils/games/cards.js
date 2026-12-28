const { shuffle } = require('./helpers');

// Color cards: rang ke number malavo, pehla haath khali kare e jite. Be jan ma skip / reverse = fari maro vaaro.
//   +2 ane wild +4 = samne valo patta le ane eno vaaro jay.
const COLORS = ['red', 'yellow', 'green', 'blue'];
const HAND = 7;

function makeDeck() {
  const cards = [];
  for (const color of COLORS) {
    for (const value of ['0', ...'123456789123456789', 'skip', 'skip', 'reverse', 'reverse', '+2', '+2']) cards.push({ color, value });
  }
  for (let i = 0; i < 4; i += 1) cards.push({ color: null, value: 'wild' }, { color: null, value: '+4' });
  return shuffle(cards).map((card, i) => ({ id: i + 1, ...card }));
}

const isNumber = ({ value }) => /^\d$/.test(value);
const fits = (card, { top, color }) => !card.color || card.color === color || card.value === top.value;

module.exports = {
  setup({ players }) {
    const deck = makeDeck();
    const hands = Object.fromEntries(players.map((id) => [id, deck.splice(0, HAND)]));
    const [top] = deck.splice(deck.findIndex(isNumber), 1);
    return { deck, hands, pile: [top], top, color: top.color, drew: null, last: null };
  },

  // move = { card, color (wild mate) } | 'draw' | 'pass' (fakt patto lidha pachhi)
  play(data, { by, other, move }) {
    const { hands } = data;
    const take = (id, count) => {
      for (let i = 0; i < count; i += 1) {
        if (!data.deck.length) data.deck = shuffle(data.pile.splice(0, data.pile.length - 1)); // vaprayela fari gothvo
        if (!data.deck.length) return; // badha patta haath ma che
        hands[id].push(data.deck.pop());
      }
    };

    if (move === 'draw') {
      if (data.drew) return null;
      take(by, 1);
      const drawn = hands[by][hands[by].length - 1];
      const playable = fits(drawn, data);
      data.drew = playable ? drawn.id : null; // chale evo hoy to fakt e j rami shakay
      data.last = { by, action: 'draw' };
      return { turn: playable ? by : other };
    }
    if (move === 'pass') {
      if (!data.drew) return null;
      data.drew = null;
      return { turn: other };
    }

    const card = hands[by].find((c) => c.id === move?.card);
    if (!card || !fits(card, data) || (data.drew && data.drew !== card.id)) return null;
    if (!card.color && !COLORS.includes(move.color)) return null;
    hands[by] = hands[by].filter((c) => c !== card);
    data.pile.push(card);
    data.top = card;
    data.color = card.color || move.color;
    data.drew = null;
    data.last = { by, action: 'play' };
    if (!hands[by].length) return { winner: by };
    if (card.value === '+2') take(other, 2);
    if (card.value === '+4') take(other, 4);
    return { turn: ['+2', '+4', 'skip', 'reverse'].includes(card.value) ? by : other };
  },

  // Samne vala na patta kadi na mokalva, fakt ketla che
  view: ({ hands, top, color, drew, deck, last }, { me }) => ({
    hand: hands[me].map((card) => ({ ...card, ok: drew ? card.id === drew : fits(card, { top, color }) })),
    counts: Object.fromEntries(Object.entries(hands).map(([id, cards]) => [id, cards.length])),
    top,
    color,
    canPass: Boolean(drew),
    deckLeft: deck.length,
    last,
  }),
};
