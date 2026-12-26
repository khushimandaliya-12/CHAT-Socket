const db = require('../config/db').promise();
const { isBlocked } = require('./messages');
const { ANY_CASE } = require('./searchSql');

// ======================================================================
//  Contact + chat request. Contact hoy to j private message / call / group ma umeray.
//  Table contacts: be jan vachche ek j line, accepted_at NULL = request haju baki.
// ======================================================================
const PAIR_SQL = 'user_low = LEAST(?, ?) AND user_high = GREATEST(?, ?)';
const pairParams = (a, b) => [a, b, a, b];

async function isContact(a, b) {
  const [rows] = await db.query(`SELECT 1 FROM contacts WHERE ${PAIR_SQL} AND accepted_at IS NOT NULL`, pairParams(a, b));
  return rows.length > 0;
}

// Private message / call thai shake? Ha -> null, na -> user ne batavva nu karan
async function chatRefusal(me, other) {
  if (await isBlocked(me, other)) return "You can't contact this user (blocked)";
  if (!(await isContact(me, other))) return 'This person is not in your contacts. Send a chat request first';
  return null;
}

// ids badha mara contact che? (group ma fakt contact j umeray, nahi to request vagar message thai jay)
async function allContacts(me, ids) {
  const [[{ n }]] = await db.query(
    `SELECT COUNT(*) AS n FROM contacts
     WHERE accepted_at IS NOT NULL AND ((user_low = ? AND user_high IN (?)) OR (user_high = ? AND user_low IN (?)))`,
    [me, ids, me, ids]
  );
  return n === ids.length;
}

// Me e other sathe jodava kahyu -> { relation: 'sent' | 'contact', changed }
//   Emni request pehlethi aaveli hoy to e j sweekaray. Banne ek sathe mokle to pan ek j line.
async function connect(me, other) {
  const [added] = await db.query(
    'INSERT IGNORE INTO contacts (user_low, user_high, requested_by) VALUES (LEAST(?, ?), GREATEST(?, ?), ?)',
    [...pairParams(me, other), me]
  );
  if (added.affectedRows) return { relation: 'sent', changed: true };
  const [accepted] = await db.query(
    `UPDATE contacts SET accepted_at = NOW() WHERE ${PAIR_SQL} AND accepted_at IS NULL AND requested_by = ?`,
    [...pairParams(me, other), other]
  );
  if (accepted.affectedRows) return { relation: 'contact', changed: true };
  return { relation: (await isContact(me, other)) ? 'contact' : 'sent', changed: false };
}

// Baki request kadho (me na padi, pachhi khechi, ke block karya). Contact hoy e ne na ade.
async function removeRequest(a, b) {
  const [result] = await db.query(`DELETE FROM contacts WHERE ${PAIR_SQL} AND accepted_at IS NULL`, pairParams(a, b));
  return result.affectedRows > 0;
}

// Navo message gayo: banne ma thi jene chat list mathi kadhi hoy (chat_settings.hidden) ene pachhi dekhay
const showChat = (a, b) =>
  db.query(
    `UPDATE chat_settings SET hidden = 0
     WHERE chat_type = 'user' AND ((user_id = ? AND chat_id = ?) OR (user_id = ? AND chat_id = ?)) AND hidden = 1`,
    [a, b, b, a]
  );

// Mari baki request: { received: [...], sent: [...] }. Me block karela ni request na dekhay.
async function listRequests(me) {
  const [rows] = await db.query(
    `SELECT u.id, u.username, u.name, u.avatar_url, u.about, c.requested_by, c.created_at
     FROM contacts c JOIN users u ON u.id = IF(c.user_low = ?, c.user_high, c.user_low)
     WHERE (c.user_low = ? OR c.user_high = ?) AND c.accepted_at IS NULL AND u.banned_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = u.id)
     ORDER BY c.created_at DESC, c.id DESC`,
    [me, me, me, me]
  );
  const shape = ({ requested_by, ...person }) => person;
  return {
    received: rows.filter((r) => r.requested_by !== me).map(shape),
    sent: rows.filter((r) => r.requested_by === me).map(shape),
  };
}

const hasBlocked = async (blocker, blocked) =>
  (await db.query('SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?', [blocker, blocked]))[0].length > 0;

// Naam (koi pan shabd ni sharuaat) ke username thi nava loko shodho. Mara contact nahi: e browser pase che j.
//   relation = 'none' | 'sent' | 'received' | 'blocked' (me karelo). Jene MANE block karyo che e na dekhay.
const MAX_RESULTS = 10;
async function searchPeople(me, query) {
  const start = `${query.replace(/[%_\\]/g, '\\$&')}%`;
  const [rows] = await db.query(
    `SELECT u.id, u.username, u.name, u.avatar_url,
            CASE WHEN EXISTS(SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = u.id) THEN 'blocked'
                 WHEN c.id IS NULL THEN 'none'
                 WHEN c.requested_by = ? THEN 'sent'
                 ELSE 'received' END AS relation
     FROM users u
     LEFT JOIN contacts c ON c.user_low = LEAST(?, u.id) AND c.user_high = GREATEST(?, u.id)
     WHERE u.id <> ? AND u.banned_at IS NULL AND c.accepted_at IS NULL
       AND (u.name COLLATE ${ANY_CASE} LIKE ? OR u.name COLLATE ${ANY_CASE} LIKE ? OR u.username COLLATE ${ANY_CASE} LIKE ?)
       AND NOT EXISTS (SELECT 1 FROM user_blocks WHERE blocker_id = u.id AND blocked_id = ?)
     ORDER BY u.name, u.id LIMIT ?`,
    [me, me, me, me, me, start, `% ${start}`, start, me, MAX_RESULTS]
  );
  return rows;
}

module.exports = { chatRefusal, showChat, allContacts, connect, removeRequest, listRequests, hasBlocked, searchPeople };
