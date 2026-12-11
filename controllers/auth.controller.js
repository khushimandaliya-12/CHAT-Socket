const bcrypt = require('bcrypt');
const db = require('../config/db').promise(); // .promise() thi async/await vapri shakay
const { createToken } = require('../utils/token');

const SALT_ROUNDS = 10; // bcrypt ketlu mahenat kare. Vadhu = vadhu safe pan dhimu.

// body mathi name ane password lo ane check karo
function readBody(req) {
  const name = (req.body.name || '').trim();
  const password = req.body.password || '';
  if (!name || !password) return { error: 'Naam ane password banne jaruri che' };
  return { name, password };
}

// POST /auth/register -> navo user banavo
async function register(req, res) {
  try {
    const { name, password, error } = readBody(req);
    if (error) return res.status(400).json({ error });
    if (name.length > 100) return res.status(400).json({ error: 'Naam 100 akshar thi lambu na hovu joie' });
    if (password.length < 8) return res.status(400).json({ error: 'Password ochhama ochhu 8 akshar nu rakho' });

    // Plain password kyarey DB ma nahi. Fakt hash save karvano.
    const hash = await bcrypt.hash(password, SALT_ROUNDS);

    // ? = placeholder. Kyarey value string ma direct na jodo (SQL injection thi bachva)
    const [rows] = await db.query('SELECT id, password_hash FROM users WHERE name = ?', [name]);
    let id;
    if (rows.length === 0) {
      const [result] = await db.query('INSERT INTO users (name, password_hash) VALUES (?, ?)', [name, hash]);
      id = result.insertId;
    } else if (rows[0].password_hash === null) {
      // Juno user (password vagar no, pehla na login thi banelo) -> have password set karo
      id = rows[0].id;
      await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, id]);
    } else {
      return res.status(409).json({ error: 'Aa naam pehlethi vaparay che, biju naam rakho' });
    }

    const user = { id, name };
    res.status(201).json({ user, token: createToken(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// POST /auth/login -> naam + password check karo, barabar hoy to token aapo
async function login(req, res) {
  try {
    const { name, password, error } = readBody(req);
    if (error) return res.status(400).json({ error });

    const [rows] = await db.query('SELECT id, name, password_hash FROM users WHERE name = ?', [name]);
    const row = rows[0];

    // Naam khotu hoy ke password, banne ma EK j message. Kai khotu che e na kaho (koi naam guess na kari shake).
    const ok = row && row.password_hash && (await bcrypt.compare(password, row.password_hash));
    if (!ok) return res.status(401).json({ error: 'Naam ke password khotu che' });

    const user = { id: row.id, name: row.name };
    res.json({ user, token: createToken(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = { register, login };
