const fs = require('fs');
const path = require('path');
const db = require('../config/db').promise();
const { UPLOAD_DIR, storedName } = require('../middleware/upload');

// Aa type browser ma j khule (photo, video, audio, pdf, txt). Baki badhi file download thay.
const INLINE_TYPES = /^(image|audio|video)\/|^application\/pdf$|^text\/plain$/;

// GET /uploads/:name  -> file aapo, pan FAKT jene adhikar hoy ene:
//   (a) jene file upload kari (naam "<userId>-..." thi sharu thay), athva
//   (b) je message ma aa file che eno sender ke receiver, athva (c) e group no member
async function serveFile(req, res) {
  try {
    const me = req.user.id;
    const name = storedName(`/uploads/${req.params.name}`);
    const fullPath = name && path.join(UPLOAD_DIR, name);
    if (!name || !fs.existsSync(fullPath)) return res.status(404).json({ error: 'File not found' });

    const [rows] = await db.query(
      `SELECT file_name, file_type FROM messages
       WHERE file_url = ?
         AND (sender_id = ? OR receiver_id = ?
              OR group_id IN (SELECT group_id FROM group_members WHERE user_id = ?))
       LIMIT 1`,
      [`/uploads/${name}`, me, me, me]
    );
    const isUploader = name.startsWith(`${me}-`);
    // (d) koi user ni profile photo (login hoy e badha joi shake), (e) mara group ni photo
    let isAvatar = false;
    if (!rows.length && !isUploader) {
      const [avatars] = await db.query(
        `SELECT 1 FROM users WHERE avatar_url = ?
         UNION SELECT 1 FROM chat_groups g JOIN group_members gm ON gm.group_id = g.id
               WHERE g.avatar_url = ? AND gm.user_id = ?
         LIMIT 1`,
        [`/uploads/${name}`, `/uploads/${name}`, me]
      );
      isAvatar = avatars.length > 0;
    }
    if (!rows.length && !isUploader && !isAvatar) return res.status(403).json({ error: 'You don\'t have access to this file' });

    const originalName = rows[0]?.file_name || name;
    const type = rows[0]?.file_type || (isAvatar ? 'image/' : '');
    res.set('X-Content-Type-Options', 'nosniff'); // browser file no type badli ne (jem ke HTML) na chalave
    res.set('Cache-Control', 'private, max-age=86400'); // ek divas browser ma cache, bija mate nahi
    if (INLINE_TYPES.test(type)) {
      res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(originalName)}`);
    } else {
      res.attachment(originalName); // download thay, sacha naam sathe
    }
    res.sendFile(fullPath);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = { serveFile };
