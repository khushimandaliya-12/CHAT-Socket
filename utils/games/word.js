// Word guess: ek jan shabd aape, bijo ek-ek akshar dhare. LIVES khota akshar = shabd aapnar jite.
const LIVES = 6;
const MAX_HINT = 60;

const cleanWord = (word) => {
  const text = typeof word === 'string' ? word.trim().toUpperCase() : '';
  return /^[A-Z]{3,12}$/.test(text) ? text : null;
};

const wrongCount = ({ word, guessed }) => guessed.filter((letter) => !word.includes(letter)).length;

module.exports = {
  setup: ({ first }) => ({ setter: first, word: '', hint: '', guessed: [] }),

  // move = { word, hint } (shabd aapnar), pachhi 'A'..'Z' (dharnar)
  play(data, { by, other, move }) {
    if (!data.word) {
      const word = cleanWord(move?.word);
      if (!word) return null;
      data.word = word;
      data.hint = typeof move.hint === 'string' ? move.hint.trim().slice(0, MAX_HINT) : '';
      return { turn: other };
    }
    if (typeof move !== 'string' || !/^[A-Z]$/.test(move) || data.guessed.includes(move)) return null;
    data.guessed.push(move);
    if ([...data.word].every((letter) => data.guessed.includes(letter))) return { winner: by };
    return wrongCount(data) >= LIVES ? { winner: other } : { turn: by };
  },

  // Dharnar ne na malela akshar null dekhay, dav puro thay tyare aakho shabd
  view(data, { me, over }) {
    const { setter, word, hint, guessed } = data;
    const showAll = over || me === setter;
    return {
      setter,
      hint,
      guessed,
      letters: [...word].map((letter) => (showAll || guessed.includes(letter) ? letter : null)),
      wrong: guessed.filter((letter) => !word.includes(letter)),
      lives: LIVES - wrongCount(data),
      maxLives: LIVES,
    };
  },
};
