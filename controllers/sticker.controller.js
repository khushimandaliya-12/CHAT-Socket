const fs = require('fs');
const path = require('path');
const db = require('../config/db').promise();
const { UPLOAD_DIR, storedName } = require('../middleware/upload');

// Ek user vadhu ma vadhu ketla sticker save kari shake
const MAX_STICKERS = 60;

// Disk parthi file kadho (error aave to chalse)
const removeFile = (name) => name && fs.unlink(path.join(UPLOAD_DIR, name), () => {});

// GET /stickers -> mara saved sticker, navo pehla
async function listStickers(req, res) {
  try {
    const [rows] = await db.query(
      'SELECT id, file_url, created_at FROM user_stickers WHERE user_id = ? ORDER BY created_at DESC, id DESC',
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// POST /stickers (form-data "file") -> navo sticker save karo
async function addSticker(req, res) {
  if (!req.file) return res.status(400).json({ error: 'Select a sticker image' });
  try {
    const me = req.user.id;
    const [[count]] = await db.query('SELECT COUNT(*) AS c FROM user_stickers WHERE user_id = ?', [me]);
    if (count.c >= MAX_STICKERS) {
      removeFile(req.file.filename); // limit puri, upload thayeli file pan kadhi nakho
      return res.status(400).json({ error: `You can save up to ${MAX_STICKERS} stickers` });
    }
    const fileUrl = `/uploads/${req.file.filename}`;
    const [result] = await db.query('INSERT INTO user_stickers (user_id, file_url) VALUES (?, ?)', [me, fileUrl]);
    const [[row]] = await db.query('SELECT id, file_url, created_at FROM user_stickers WHERE id = ?', [result.insertId]);
    res.status(201).json(row);
  } catch (err) {
    removeFile(req.file.filename);
    res.status(500).json({ error: err.message });
  }
}

// DELETE /stickers/:id -> fakt maro j. Koi message ma vaparato na hoy to j file disk parthi kadho.
async function deleteSticker(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid sticker' });
    const [[sticker]] = await db.query('SELECT id, file_url FROM user_stickers WHERE id = ? AND user_id = ?', [
      id,
      req.user.id,
    ]);
    if (!sticker) return res.status(404).json({ error: 'Sticker not found' });

    await db.query('DELETE FROM user_stickers WHERE id = ?', [id]);
    const [[used]] = await db.query(
      `SELECT (SELECT COUNT(*) FROM messages WHERE media_url = ? OR file_url = ?)
            + (SELECT COUNT(*) FROM user_stickers WHERE file_url = ?) AS c`,
      [sticker.file_url, sticker.file_url, sticker.file_url]
    );
    if (!used.c) removeFile(storedName(sticker.file_url));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = { listStickers, addSticker, deleteSticker };
