const db = require('../config/db').promise(); // .promise() thi async/await vapri shakay

// GET /users  -> badha users ni list + last_seen (password_hash kyarey bahar na mokalvo)
async function listUsers(req, res) {
  try {
    const [rows] = await db.query('SELECT id, name, last_seen FROM users ORDER BY name');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// GET /users/messages/:other  -> mara ane :other vacche na juna message (chat history)
// "Hu kon chhu" URL thi nahi, TOKEN thi (req.user.id). Etle koi bija ni chat vanchi na shake.
async function getMessages(req, res) {
  try {
    const me = req.user.id;
    const other = req.params.other;
    // ? = placeholder. Kyarey value string ma direct na jodo (SQL injection thi bachva)
    const [rows] = await db.query(
      `SELECT id, sender_id, receiver_id, text, created_at FROM messages
       WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
       ORDER BY created_at, id`,
      [me, other, other, me]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = { listUsers, getMessages };
