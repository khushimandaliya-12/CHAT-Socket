const MAX_PAGE = 100;

const positiveInt = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

// ?limit=50&before=123&from=99 -> { limit, before, from } (khotu ke na aapelu = undefined).
// Kai na hoy to aakhi chat (Export chat ne badhu joie).
function historyRange(query = {}) {
  const limit = positiveInt(query.limit);
  return {
    limit: limit && Math.min(limit, MAX_PAGE),
    before: positiveInt(query.before),
    from: positiveInt(query.from),
  };
}

module.exports = { historyRange, MAX_PAGE };
