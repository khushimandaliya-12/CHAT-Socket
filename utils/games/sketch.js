const { shuffle, leader } = require('./helpers');
const { createBoard, boardView } = require('../board');
const WORDS = require('./sketchWords');

// Draw and guess: ek jan shabd pasand kari ne dore, bijo SECONDS ma dhare. Vara-farti, darek 2 vaar dore.
// Lines nu aap-le: socket/togetherHandlers.js (boardFor). Samay server ganay, browser fakt "puro thayo" kahe.
const TURNS = 4;
const SECONDS = 80;
const CHOICES = 3;
const MAX_GUESS = 40;
const EARLY_MS = 500; // browser ni ghadiyal thodi aagal hoy to pan chale

const plain = (text) => text.toLowerCase().replace(/[^a-z]/g, '');

// Ek j akshar no farak che? ("Close!" kaheva)
function isClose(a, b) {
  if (Math.abs(a.length - b.length) > 1 || b.length < 4) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const rest = (s, skip) => s.slice(i + skip);
  return rest(a, 1) === rest(b, 1) || rest(a, 1) === rest(b, 0) || rest(a, 0) === rest(b, 1);
}

const msLeft = ({ endsAt }) => (endsAt ? Math.max(0, endsAt - Date.now()) : null);

function nextTurn(data, drawer) {
  data.turnNo += 1;
  Object.assign(data, { drawer, choices: data.words.splice(0, CHOICES), word: null, endsAt: null, guesses: [], board: createBoard() });
}

module.exports = {
  together: true,

  setup({ players, first }) {
    const data = { words: shuffle(WORDS), turnNo: 0, points: Object.fromEntries(players.map((id) => [id, 0])), last: null };
    nextTurn(data, first);
    return data;
  },

  // move = { pick } (dornar shabd pasand kare) | { guess } (bijo) | { timeUp: turnNo } (koi pan)
  play(data, { by, players, move }) {
    const drawing = data.drawer === by;
    if (!data.word) {
      if (!drawing || !Number.isInteger(move?.pick) || !data.choices[move.pick]) return null;
      data.word = data.choices[move.pick];
      data.endsAt = Date.now() + SECONDS * 1000;
      return {};
    }

    const finishTurn = (guessed) => {
      data.last = { word: data.word, guessed, drawer: data.drawer };
      if (data.turnNo === TURNS) return { winner: leader(data.points, players) };
      nextTurn(data, players.find((id) => id !== data.drawer));
      return {};
    };
    if (move?.timeUp === data.turnNo && msLeft(data) <= EARLY_MS) {
      return finishTurn(false);
    }
    const guess = typeof move?.guess === 'string' ? move.guess.trim().slice(0, MAX_GUESS) : '';
    if (drawing || !plain(guess)) return null;
    if (plain(guess) !== plain(data.word)) {
      data.guesses = [...data.guesses, { text: guess, close: isClose(plain(guess), plain(data.word)) }].slice(-6);
      return {};
    }
    data.points[by] += 10 + Math.round((10 * msLeft(data)) / (SECONDS * 1000)); // jaldi = vadhare
    data.points[data.drawer] += 10;
    return finishTurn(true);
  },

  // Shabd fakt dornar ne. Bija ne fakt ketla akshar (khali jagya = '-')
  view: ({ drawer, choices, word, guesses, turnNo, points, last, board, ...data }, { me, over }) => ({
    drawer,
    choices: me === drawer && !word ? choices : null,
    word: me === drawer || over ? word : null,
    blanks: word && [...word].map((c) => (c === ' ' ? '-' : '_')).join(''),
    guesses,
    turnNo,
    turnCount: TURNS,
    points,
    last,
    epoch: board.epoch,
    msLeft: msLeft(data),
    seconds: SECONDS,
  }),

  // Atyare aa user dori shake e board (nahi to null)
  boardFor: (data, me) => (data.word && data.drawer === me ? data.board : null),
  boardView: (data) => ({ turnNo: data.turnNo, ...boardView(data.board) }),
};
