var express = require('express');
var router = express.Router();
const db = require('../model/db_connect').promise(); // .promise() thi async/await vapri shakay

// POST /users  -> navo user add karo (jo name pehlethi hoy to e j user pacho aapo = simple login)
router.post('/', async (req, res) => {
  try {
    const name = (req.body.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Name jaruri che' });

    // ? = placeholder. Kyarey value string ma direct na jodo (SQL injection thi bachva)
    await db.query('INSERT IGNORE INTO users (name) VALUES (?)', [name]);
    const [rows] = await db.query('SELECT id, name FROM users WHERE name = ?', [name]);
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /users  -> badha users ni list
router.get('/', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT id, name FROM users ORDER BY name');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /users/:me/messages/:other  -> be user vacche na juna message (chat history)
router.get('/:me/messages/:other', async (req, res) => {
  try {
    const { me, other } = req.params;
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
});

module.exports = router;
