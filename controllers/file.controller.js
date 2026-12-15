const { serverError } = require('../utils/http');
const fs = require('fs');
const path = require('path');
const db = require('../config/db').promise();
const { UPLOAD_DIR, storedName } = require('../middleware/upload');

// Aa type browser ma j khule (photo, video, audio, pdf, txt). Baki badhi file download thay.
const INLINE_TYPES = /^(image|audio|video)\/|^application\/pdf$|^text\/plain$/;

// GET /uploads/:name  -> file aapo, pan FAKT jene adhikar hoy ene:
//   (a) jene file upload kari (naam "<userId>-..." thi sharu thay), athva
//   (b) je message ma aa file che (file athva sticker tarike media_url) eno sender ke receiver, athva (c) e group no member
//   (f) mara potana saved sticker (user_stickers)
async function serveFile(req, res) {
  try {
    const me = req.user.id;
    const name = storedName(`/uploads/${req.params.name}`);
    const fullPath = name && path.join(UPLOAD_DIR, name);
    if (!name || !fs.existsSync(fullPath)) return res.status(404).json({ error: 'File not found' });

    // View once photo: link thi KYAREY nahi (mokalnar mate pan). Fakt POST /messages/:id/view-once thi ek vaar.
    const [viewOnce] = await db.query('SELECT 1 FROM messages WHERE file_url = ? AND view_once = 1 LIMIT 1', [
      `/uploads/${name}`,
    ]);
    if (viewOnce.length) return res.status(403).json({ error: 'This photo can only be viewed once in the chat' });

    const [rows] = await db.query(
      `SELECT file_name, file_type, media_kind FROM messages
       WHERE (file_url = ? OR media_url = ?)
         AND (sender_id = ? OR receiver_id = ?
              OR group_id IN (SELECT group_id FROM group_members WHERE user_id = ?))
       LIMIT 1`,
      [`/uploads/${name}`, `/uploads/${name}`, me, me, me]
    );
    const isUploader = name.startsWith(`${me}-`);
    // Sticker file: message ma media tarike aavi hoy athva mara saved sticker ma hoy -> photo tarike khule
    let isSticker = rows.some((r) => r.media_kind);
    if (!isSticker) {
      const [mine] = await db.query('SELECT 1 FROM user_stickers WHERE user_id = ? AND file_url = ? LIMIT 1', [
        me,
        `/uploads/${name}`,
      ]);
      isSticker = mine.length > 0;
    }
    // (d) koi user ni profile photo (login hoy e badha joi shake), (e) mara group ni photo
    let isAvatar = false;
    if (!rows.length && !isUploader && !isSticker) {
      const [avatars] = await db.query(
        `SELECT 1 FROM users WHERE avatar_url = ?
         UNION SELECT 1 FROM chat_groups g JOIN group_members gm ON gm.group_id = g.id
               WHERE g.avatar_url = ? AND gm.user_id = ?
         LIMIT 1`,
        [`/uploads/${name}`, `/uploads/${name}`, me]
      );
      isAvatar = avatars.length > 0;
    }
    if (!rows.length && !isUploader && !isAvatar && !isSticker) return res.status(403).json({ error: 'You don\'t have access to this file' });

    const fileRow = rows.find((r) => r.file_name || r.file_type);
    const originalName = fileRow?.file_name || name;
    const type = fileRow?.file_type || (isAvatar || isSticker ? 'image/' : '');
    res.set('X-Content-Type-Options', 'nosniff'); // browser file no type badli ne (jem ke HTML) na chalave
    res.set('Cache-Control', 'private, max-age=86400'); // ek divas browser ma cache, bija mate nahi
    if (INLINE_TYPES.test(type)) {
      res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(originalName)}`);
    } else {
      res.attachment(originalName); // download thay, sacha naam sathe
    }
    res.sendFile(fullPath);
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = { serveFile };
