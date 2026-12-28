const { countBy, leader, isIndex } = require('./helpers');

// Dots and boxes: line doro, choras puru kare e ene male ane fari vaaro.
// edges = pehla aadi line (dar har ma SIZE), pachhi ubhi line (dar har ma SIZE + 1)
const SIZE = 5; // 25 choras = kadi draw na thay
const ACROSS = SIZE * (SIZE + 1); // aadi line ketli

const edgesOf = (box) => {
  const row = Math.floor(box / SIZE);
  const left = ACROSS + row * (SIZE + 1) + (box % SIZE);
  return [box, box + SIZE, left, left + 1];
};

module.exports = {
  setup: ({ players }) => ({
    players,
    edges: Array(ACROSS * 2).fill(null),
    boxes: Array(SIZE * SIZE).fill(null),
    last: null,
  }),

  play(data, { by, other, players, move }) {
    if (!isIndex(move, data.edges.length) || data.edges[move] !== null) return null;
    data.edges[move] = by;
    data.last = move;
    const closed = data.boxes
      .map((_, box) => box)
      .filter((box) => data.boxes[box] === null && edgesOf(box).every((edge) => data.edges[edge] !== null));
    closed.forEach((box) => (data.boxes[box] = by));
    if (!data.boxes.includes(null)) return { winner: leader(countBy(data.boxes, players), players) };
    return { turn: closed.length ? by : other };
  },

  view: ({ players, edges, boxes, last }) => ({ size: SIZE, edges, boxes, last, points: countBy(boxes, players) }),
};
