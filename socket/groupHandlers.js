const db = require('../config/db').promise();
const { MAX_TEXT } = require('../utils/limits');
const { loadMessage } = require('../utils/messages');
const { notifyMessage } = require('../utils/push');
const { checkMedia } = require('../utils/media');
const { EXPIRES_SQL, getTimer } = require('../utils/disappearing');
const { cleanEffect } = require('../utils/effects');
const { cleanReplyId, attachLinkPreview } = require('./messageActions');

// Group chat na socket event. socket/index.js dar navi connection par aa function bolave.
//   io, socket = socket.io, me = token mathi user id, checkFile = file details check karva
function registerGroupHandlers({ io, socket, me, checkFile }) {
  const room = (groupId) => `group_${groupId}`;

  // Aa user DB pramane aa group no member che?
  const isMember = async (groupId) => {
    const [rows] = await db.query('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [groupId, me]);
    return rows.length > 0;
  };

  // 1) Connect thata j mara badha group na room ma jodo (group_7 ...)
  db.query('SELECT group_id FROM group_members WHERE user_id = ?', [me])
    .then(([rows]) => rows.forEach((r) => socket.join(room(r.group_id))))
    .catch((err) => console.error('❌ Group join error:', err.message));

  // @naam thi jemne bolavya e members ne khas "mentioned" event (mute hoy to pan notification aave)
  const notifyMentions = async (groupId, msg) => {
    if (!msg.text || !msg.text.includes('@')) return;
    const [members] = await db.query(
      `SELECT u.id, u.name, g.name AS group_name FROM group_members gm
       JOIN users u ON u.id = gm.user_id JOIN chat_groups g ON g.id = gm.group_id
       WHERE gm.group_id = ? AND gm.user_id <> ?`,
      [groupId, me]
    );
    const lower = msg.text.toLowerCase();
    for (const m of members) {
      // "@nir" pachhi akshar/ank na hoy (etle "@nirav" ma "nir" na gannay)
      const re = new RegExp(`@${m.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'u');
      if (re.test(lower)) {
        io.to(`user_${m.id}`).emit('mentioned', { group_id: groupId, group_name: m.group_name, message: msg });
      }
    }
  };

  // 2) Group message: { group_id, text, file?, media?, reply_to_id?, client_id? }, reply(ack) - private jevu j
  //    silent = members ne notification nahi
  socket.on('group_message', async ({ group_id, text, file, media, reply_to_id, client_id, silent, effect } = {}, reply) => {
    const done = (result) => typeof reply === 'function' && reply(result);
    try {
      const groupId = Number(group_id);
      if (!Number.isInteger(groupId) || !(await isMember(groupId))) return done({ error: 'You are not in this group' });
      const cleanText = typeof text === 'string' ? text.trim() : '';
      if (cleanText.length > MAX_TEXT) return done({ error: `Message is too long (max ${MAX_TEXT} characters)` });
      const cleanFile = checkFile(file, me);
      const cleanMedia = await checkMedia(media, me);
      if (!cleanText && !cleanFile && !cleanMedia) {
        return done({ error: media ? 'Invalid sticker or GIF' : 'Message is empty' });
      }
      const replyToId = await cleanReplyId(reply_to_id, { groupId });
      const timer = await getTimer('group', me, groupId); // disappearing chalu hoy to expires_at

      const [result] = await db.query(
        `INSERT INTO messages (sender_id, group_id, reply_to_id, text, file_url, file_name, file_type, file_size,
                               media_kind, media_url, media_w, media_h, silent, effect, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${EXPIRES_SQL})`,
        [
          me,
          groupId,
          replyToId,
          cleanText,
          cleanFile?.file_url ?? null,
          cleanFile?.file_name ?? null,
          cleanFile?.file_type ?? null,
          cleanFile?.file_size ?? null,
          cleanMedia?.kind ?? null,
          cleanMedia?.url ?? null,
          cleanMedia?.w ?? null,
          cleanMedia?.h ?? null,
          Boolean(silent),
          cleanEffect(effect),
          timer,
          timer,
        ]
      );
      const msg = await loadMessage(result.insertId);
      io.to(room(groupId)).except(`user_${me}`).emit('receive_message', msg);
      io.to(`user_${me}`).emit('receive_message', { ...msg, client_id: client_id || null });
      notifyMessage(msg);
      done({ ok: true, id: msg.id });
      attachLinkPreview(io, msg);
      notifyMentions(groupId, msg).catch((err) => console.error('❌ Mention error:', err.message));
    } catch (err) {
      console.error('❌ Group message error:', err.message);
      done({ error: 'Message could not be sent' });
    }
  });

  // 3) Group vanchyo: { group_id } -> maru "chhellu joyelu message" aagal vadharo.
  //    Badha members e joi lidhu hoy to mokalnar ne blue ✓✓ dekhay.
  socket.on('mark_group_read', async ({ group_id } = {}) => {
    try {
      const groupId = Number(group_id);
      if (!Number.isInteger(groupId)) return;
      const [[last]] = await db.query('SELECT MAX(id) AS id FROM messages WHERE group_id = ?', [groupId]);
      if (!last?.id) return;
      // Message info mate: bija na je message haju na vanchya hoy e badha "vanchya" tarike nondho (samay sathe)
      await db.query(
        `INSERT IGNORE INTO message_reads (message_id, user_id)
         SELECT m.id, ? FROM messages m
         JOIN group_members gm ON gm.group_id = m.group_id AND gm.user_id = ?
         WHERE m.group_id = ? AND m.sender_id <> ? AND m.id > COALESCE(gm.last_read_message_id, 0)`,
        [me, me, groupId, me]
      );
      const [result] = await db.query(
        `UPDATE group_members SET last_read_message_id = ?
         WHERE group_id = ? AND user_id = ? AND (last_read_message_id IS NULL OR last_read_message_id < ?)`,
        [last.id, groupId, me, last.id]
      );
      if (result.affectedRows) {
        io.to(room(groupId)).emit('group_read', { group_id: groupId, user_id: me, last_read_message_id: last.id });
      }
    } catch (err) {
      console.error('❌ Group read error:', err.message);
    }
  });

  // 4) Group ma typing: { group_id, typing } -> mara sivay group na badha ne
  //    Room ma hoy etle j member (group chhode tyare room mathi nikali devay che)
  socket.on('group_typing', ({ group_id, typing } = {}) => {
    const groupId = Number(group_id);
    if (!Number.isInteger(groupId) || !socket.rooms.has(room(groupId))) return;
    socket.to(room(groupId)).emit('typing', { user_id: me, group_id: groupId, typing: Boolean(typing) });
  });
}

module.exports = registerGroupHandlers;
