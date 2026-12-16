const { serverError } = require('../utils/http');
const db = require('../config/db').promise();
const { cleanText } = require('../utils/username');
const { connect, removeRequest, listRequests, hasBlocked, searchPeople } = require('../utils/contacts');
const { notifyContact } = require('../utils/push');

// Banne na khula tab ne kaho: request / contact ni yaadi fari lavo
const tell = (req, ids, event) => req.app.get('io').to(ids.map((id) => `user_${id}`)).emit(event);

const PERSON_SQL = 'SELECT id, username, name, avatar_url, about FROM users WHERE banned_at IS NULL AND';

// URL nu :id -> sacho bijo user, nahi to 404
async function findOther(req, res) {
  const id = Number(req.params.id);
  const [[user]] = Number.isInteger(id) && id !== req.user.id ? await db.query(`${PERSON_SQL} id = ?`, [id]) : [[]];
  if (!user) res.status(404).json({ error: 'User not found' });
  return user;
}

// GET /contacts/requests -> { received, sent }
async function getRequests(req, res) {
  try {
    res.json(await listRequests(req.user.id));
  } catch (err) {
    serverError(res, err);
  }
}

// GET /contacts/search?q=mahi -> [{ id, username, name, avatar_url, relation }]
//   SURAKSHA: ochha ma ochha 2 akshar ane thoda j parinaam, jethi koi badha user ni yaadi na kadhi shake.
async function search(req, res) {
  try {
    const query = cleanText(req.query.q).replace(/^@/, '').slice(0, 100);
    res.json(query.length < 2 ? [] : await searchPeople(req.user.id, query));
  } catch (err) {
    serverError(res, err);
  }
}

// POST /contacts/:id -> request moklo. Emni request aaveli hoy to Accept. -> { relation }
async function connectWith(req, res) {
  try {
    const me = req.user.id;
    const other = await findOther(req, res);
    if (!other) return;
    if (await hasBlocked(me, other.id)) return res.status(400).json({ error: 'Unblock this person first' });

    const { relation, changed } = await connect(me, other.id);
    if (changed) {
      const accepted = relation === 'contact';
      // Emne mane block karyo hoy to emne kai na kaho (ane mane pan khabar na pade)
      const hidden = await hasBlocked(other.id, me);
      tell(req, hidden ? [me] : [me, other.id], 'contacts_changed');
      if (accepted) tell(req, [me, other.id], 'users_changed'); // banne ni chat list ma navi chat
      if (!hidden) {
        const [[from]] = await db.query(`${PERSON_SQL} id = ?`, [me]);
        req.app.get('io').to(`user_${other.id}`).emit('contact_request', { user: from, accepted });
        notifyContact(other.id, { fromId: me, accepted });
      }
    }
    res.json({ relation });
  } catch (err) {
    serverError(res, err);
  }
}

// DELETE /contacts/:id -> baki request kadho (aaveli ne na pado, ke mokleli pachhi khecho)
async function deleteRequest(req, res) {
  try {
    const other = await findOther(req, res);
    if (!other) return;
    if (await removeRequest(req.user.id, other.id)) tell(req, [req.user.id, other.id], 'contacts_changed');
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = { getRequests, search, connectWith, deleteRequest };
