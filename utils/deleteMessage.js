const fs = require('fs');
const path = require('path');
const db = require('../config/db').promise();
const { roomsOf } = require('./messages');
const { UPLOAD_DIR, storedName } = require('../middleware/upload');

// "Badha mate delete": text / file / media kadho, reactions kadho, badha ne "delete thayo" mokalo.
// Mokalnar (socket/messageActions.js) ane admin (report par) banne aa j vapre.
// message = loadMessage() nu (deleted_at hoy to kai nahi). Thayu to true.
async function deleteForEveryone(io, message) {
  if (!message || message.deleted_at) return false;
  // file_url browser na aakar ma (view once ma) null hoy, etle DB mathi sachu
  const [[row]] = await db.query('SELECT file_url FROM messages WHERE id = ?', [message.id]);
  const deletedAt = new Date();
  await db.query(
    `UPDATE messages SET deleted_at = ?, text = '', file_url = NULL, file_name = NULL, file_type = NULL, file_size = NULL,
            media_kind = NULL, media_url = NULL, media_w = NULL, media_h = NULL
     WHERE id = ?`,
    [deletedAt, message.id]
  );
  await db.query('DELETE FROM message_reactions WHERE message_id = ?', [message.id]);
  io.to(roomsOf(message)).emit('message_updated', {
    id: message.id,
    deleted_at: deletedAt,
    text: '',
    file_url: null,
    file_name: null,
    file_type: null,
    file_size: null,
    media: null,
    reactions: [],
    reply_to: null,
    poll: null,
    checklist: null,
    event: null,
  });

  // File have koi message ma na vaparati hoy (forward copy pan nahi) ane saved sticker na hoy to disk mathi kadho
  const name = storedName(row?.file_url);
  if (name) {
    const [[used]] = await db.query(
      `SELECT (SELECT COUNT(*) FROM messages WHERE file_url = ? OR media_url = ?)
            + (SELECT COUNT(*) FROM user_stickers WHERE file_url = ?) AS c`,
      [row.file_url, row.file_url, row.file_url]
    );
    if (!used.c) fs.unlink(path.join(UPLOAD_DIR, name), () => {});
  }
  return true;
}

module.exports = { deleteForEveryone };
