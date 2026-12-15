const db = require('../config/db').promise();

// ---------- Group poll ----------
// Poll ek message sathe jodayelo che (polls.message_id). Browser ne aa aakar ma jaay:
//   { id, question, multiple, options: [{ id, text, voters: [userId, ...] }] }
const MAX_OPTIONS = 12;
const MAX_QUESTION = 300;
const MAX_OPTION_TEXT = 100;

// Message ids na poll: { messageId: poll }
async function pollsFor(messageIds) {
  if (!messageIds.length) return {};
  const [polls] = await db.query('SELECT id, message_id, question, multiple FROM polls WHERE message_id IN (?)', [
    messageIds,
  ]);
  if (!polls.length) return {};

  const pollIds = polls.map((p) => p.id);
  const [options] = await db.query(
    'SELECT id, poll_id, text FROM poll_options WHERE poll_id IN (?) ORDER BY position, id',
    [pollIds]
  );
  const [votes] = await db.query(
    'SELECT option_id, user_id FROM poll_votes WHERE poll_id IN (?) ORDER BY created_at, id',
    [pollIds]
  );

  const votersOf = {};
  for (const v of votes) (votersOf[v.option_id] ||= []).push(v.user_id);

  const map = {};
  for (const p of polls) {
    map[p.message_id] = {
      id: p.id,
      question: p.question,
      multiple: Boolean(p.multiple),
      options: options
        .filter((o) => o.poll_id === p.id)
        .map((o) => ({ id: o.id, text: o.text, voters: votersOf[o.id] || [] })),
    };
  }
  return map;
}

// Browser e mokalelo poll saaf karo. Khoto hoy to { error }.
function cleanPoll({ question, options, multiple }) {
  const q = typeof question === 'string' ? question.trim() : '';
  if (!q) return { error: 'Poll question is required' };
  if (q.length > MAX_QUESTION) return { error: `Question is too long (max ${MAX_QUESTION} characters)` };

  const list = Array.isArray(options) ? options : [];
  const opts = list.map((o) => (typeof o === 'string' ? o.trim() : '')).filter(Boolean);
  // "Pizza" ane "pizza" ek j gannay (frontend jem j)
  if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) return { error: 'Options must be different' };
  if (opts.length < 2) return { error: 'Add at least 2 different options' };
  if (opts.length > MAX_OPTIONS) return { error: `Max ${MAX_OPTIONS} options` };
  if (opts.some((o) => o.length > MAX_OPTION_TEXT)) return { error: `Option is too long (max ${MAX_OPTION_TEXT} characters)` };

  return { question: q, options: opts, multiple: Boolean(multiple) };
}

module.exports = { pollsFor, cleanPoll };
