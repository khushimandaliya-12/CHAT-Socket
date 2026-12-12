// SURAKSHA: server ma bhul (DB vagere) thay tyare ENI ANDAR NI VIGAT user ne na mokalo
// (table naam, SQL, file path thi hacker ne madad male). Sachi bhul fakt server na log ma.
function serverError(res, err) {
  console.error(`❌ ${res.req?.method} ${res.req?.originalUrl?.replace(/([?&]token=)[^&]+/, '$1***')}:`, err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}

module.exports = { serverError };
