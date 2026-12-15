const { MAX_TEXT } = require('../utils/limits');
const fs = require('fs');
const path = require('path');
const db = require('../config/db').promise();
const { loadMessage, canAccess, roomsOf, isBlocked } = require('../utils/messages');
const { getLinkPreview, firstUrl } = require('../utils/linkPreview');
const { UPLOAD_DIR, storedName } = require('../middleware/upload');
const { EXPIRES_SQL, getTimer } = require('../utils/disappearing');

// Potano message ketla minute sudhi edit thay (.env ma MESSAGE_EDIT_MINUTES). 0 = hammesha edit thay.
const EDIT_MINUTES = Math.max(Number(process.env.MESSAGE_EDIT_MINUTES ?? 0) || 0, 0);
const MAX_FORWARD_TARGETS = 10;
const MAX_BULK_DELETE = 100; // ek vaar ma ketla message delete thay

// Message ma link hoy to preview lavi ne DB ma save karo ane badha ne mokalo (message pehla j jaay, preview pachhi)
// GIF / sticker vala message ma preview nahi
function attachLinkPreview(io, message) {
  if (!message?.text || message.media || !firstUrl(message.text)) return;
  getLinkPreview(message.text)
    .then(async (preview) => {
      if (!preview) return;
      await db.query('UPDATE messages SET link_preview = ? WHERE id = ?', [JSON.stringify(preview), message.id]);
      io.to(roomsOf(message)).emit('message_updated', { id: message.id, link_preview: preview });
    })
    .catch((err) => console.error('❌ Link preview error:', err.message));
}

// Reply kareli message aa j chat no hovo joie (biji chat no message quote na thay)
function isSameChat(target, { groupId, me, otherId }) {
  if (!target) return false;
  if (groupId) return target.group_id === groupId;
  if (target.group_id) return false;
  return (
    (target.sender_id === me && target.receiver_id === otherId) ||
    (target.sender_id === otherId && target.receiver_id === me)
  );
}

// reply_to_id browser thi aave: sacho ane aa j chat no hoy to j rakho, nahi to null
async function cleanReplyId(replyToId, chat) {
  const id = Number(replyToId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return isSameChat(await loadMessage(id), chat) ? id : null;
}

// Message par thata kaam: react, edit, delete, forward.
// Badhe pehla check: aa user aa message jovano adhikar dharave che? (canAccess)
function registerMessageActions({ io, socket, me, tabCount }) {
  // Message badlayo -> aa message jemne dekhay e badha ne fakt badlayela field mokalo
  const broadcastUpdate = (message, changes) => io.to(roomsOf(message)).emit('message_updated', { id: message.id, ...changes });

  const load = async (messageId) => {
    const id = Number(messageId);
    if (!Number.isInteger(id)) return null;
    const message = await loadMessage(id);
    return (await canAccess(message, me)) ? message : null;
  };

  // 1) React: { message_id, emoji }. Same emoji fari aape ke emoji khali hoy to reaction hatay.
  socket.on('react_message', async ({ message_id, emoji } = {}) => {
    try {
      const message = await load(message_id);
      if (!message || message.deleted_at) return;
      const value = typeof emoji === 'string' ? emoji.trim().slice(0, 32) : '';
      const mine = message.reactions.find((r) => r.user_id === me);

      const removing = !value || mine?.emoji === value;
      if (removing) {
        await db.query('DELETE FROM message_reactions WHERE message_id = ? AND user_id = ?', [message.id, me]);
      } else {
        await db.query(
          `INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE emoji = VALUES(emoji), created_at = CURRENT_TIMESTAMP`,
          [message.id, me, value]
        );
        // Bija na message par react karyu -> message lakhnar ne notification
        if (message.sender_id !== me) {
          io.to(`user_${message.sender_id}`).emit('reaction_added', {
            message_id: message.id,
            emoji: value,
            user_id: me,
            user_name: socket.user.name,
            group_id: message.group_id,
            text: message.text,
            file_name: message.file_name,
            file_type: message.file_type,
            media_kind: message.media?.kind || null,
          });
        }
      }
      const updated = await loadMessage(message.id);
      broadcastUpdate(message, { reactions: updated.reactions });
    } catch (err) {
      console.error('❌ React error:', err.message);
    }
  });

  // 2) Edit: { message_id, text }. Fakt potano, delete na thayelo (ane EDIT_MINUTES hoy to eni andar).
  socket.on('edit_message', async ({ message_id, text } = {}, reply) => {
    const done = (result) => typeof reply === 'function' && reply(result);
    try {
      if (typeof text === 'string' && text.trim().length > MAX_TEXT) {
        return done({ error: `Message is too long (max ${MAX_TEXT} characters)` });
      }
      const message = await load(message_id);
      if (!message || message.sender_id !== me || message.deleted_at) return done({ error: 'This message can\'t be edited' });
      const age = Date.now() - new Date(message.created_at).getTime();
      if (EDIT_MINUTES && age > EDIT_MINUTES * 60 * 1000) {
        return done({ error: `Messages can only be edited within ${EDIT_MINUTES} minutes` });
      }
      const clean = typeof text === 'string' ? text.trim() : '';
      // GIF / sticker (text vagar), poll ane checklist edit na thay
      if ((message.media && !message.text) || message.poll || message.checklist || message.event) {
        return done({ error: 'This message can\'t be edited' });
      }
      if (!clean && !message.file_url && !message.media) return done({ error: 'Message can\'t be empty' });
      if (clean === message.text) return done({ ok: true });

      const editedAt = new Date();
      await db.query('UPDATE messages SET text = ?, edited_at = ? WHERE id = ?', [clean, editedAt, message.id]);
      broadcastUpdate(message, { text: clean, edited_at: editedAt });
      done({ ok: true });
    } catch (err) {
      console.error('❌ Edit error:', err.message);
      done({ error: 'Could not edit message' });
    }
  });

  // Ek message delete karo. true = thayu, false = adhikar nathi / pehlethi delete.
  //   forEveryone = true  -> fakt mokalnar j; text/file kadhi nakho, badha ne "delete thayo" dekhay
  //   forEveryone = false -> fakt mara mate chhupavo
  const deleteOne = async (messageId, forEveryone) => {
    const message = await load(messageId);
    if (!message) return false;

    if (!forEveryone) {
      await db.query('INSERT IGNORE INTO message_hidden (message_id, user_id) VALUES (?, ?)', [message.id, me]);
      io.to(`user_${me}`).emit('message_hidden', { id: message.id });
      return true;
    }

    if (message.sender_id !== me || message.deleted_at) return false;
    const deletedAt = new Date();
    await db.query(
      `UPDATE messages SET deleted_at = ?, text = '', file_url = NULL, file_name = NULL, file_type = NULL, file_size = NULL,
              media_kind = NULL, media_url = NULL, media_w = NULL, media_h = NULL
       WHERE id = ?`,
      [deletedAt, message.id]
    );
    await db.query('DELETE FROM message_reactions WHERE message_id = ?', [message.id]);
    broadcastUpdate(message, {
      deleted_at: deletedAt,
      text: '',
      file_url: null,
      file_name: null,
      file_type: null,
      file_size: null,
      media: null,
      reactions: [],
      reply_to: null,
    });

    // File have koi message ma na vaparati hoy (forward copy pan nahi) to disk mathi pan kadho
    const name = storedName(message.file_url);
    if (name) {
      // Sticker tarike save kareli file pan disk par rehva do
      const [[used]] = await db.query(
        `SELECT (SELECT COUNT(*) FROM messages WHERE file_url = ? OR media_url = ?)
              + (SELECT COUNT(*) FROM user_stickers WHERE file_url = ?) AS c`,
        [message.file_url, message.file_url, message.file_url]
      );
      if (!used.c) fs.unlink(path.join(UPLOAD_DIR, name), () => {});
    }
    return true;
  };

  // 3) Delete: { message_id, for_everyone }
  socket.on('delete_message', async ({ message_id, for_everyone } = {}) => {
    try {
      await deleteOne(message_id, Boolean(for_everyone));
    } catch (err) {
      console.error('❌ Delete error:', err.message);
    }
  });

  // 3b) Ghana message ek sathe: { message_ids: [..], for_everyone }, reply({ deleted })
  //     Ek ek karine deleteOne (dar message na adhikar alag tapasay). Ek vaar ma MAX_BULK_DELETE sudhi.
  socket.on('delete_messages', async ({ message_ids, for_everyone } = {}, reply) => {
    const done = (result) => typeof reply === 'function' && reply(result);
    try {
      const ids = Array.isArray(message_ids) ? [...new Set(message_ids.map(Number))].slice(0, MAX_BULK_DELETE) : [];
      let deleted = 0;
      for (const id of ids) {
        if (await deleteOne(id, Boolean(for_everyone))) deleted += 1;
      }
      done({ ok: true, deleted });
    } catch (err) {
      console.error('❌ Bulk delete error:', err.message);
      done({ error: 'Delete failed' });
    }
  });

  // 5) Pin: { message_id, pinned: true/false } -> chat ma koi pan member pin/unpin kari shake
  socket.on('pin_message', async ({ message_id, pinned } = {}) => {
    try {
      const message = await load(message_id);
      if (!message || message.deleted_at) return;
      const pinnedAt = pinned ? new Date() : null;
      await db.query('UPDATE messages SET pinned_at = ?, pinned_by = ? WHERE id = ?', [pinnedAt, pinned ? me : null, message.id]);
      broadcastUpdate(message, { pinned_at: pinnedAt, pinned_by: pinned ? me : null });
    } catch (err) {
      console.error('❌ Pin error:', err.message);
    }
  });

  // 4) Forward: { message_id, targets: [{ type: 'user' | 'group', id }] }
  //    Server pote copy banave (file sathe). Browser bija ni file no link muki na shake.
  socket.on('forward_message', async ({ message_id, targets } = {}, reply) => {
    const done = (result) => typeof reply === 'function' && reply(result);
    try {
      const message = await load(message_id);
      // Poll / checklist forward na thay (vote/tick bija group na hoy), view once photo pan nahi
      if (!message || message.deleted_at || message.poll || message.checklist || message.event || message.view_once) {
        return done({ error: 'This message can\'t be forwarded' });
      }
      const list = Array.isArray(targets) ? targets.slice(0, MAX_FORWARD_TARGETS) : [];
      let sent = 0;

      for (const t of list) {
        const id = Number(t?.id);
        if (!Number.isInteger(id)) continue;
        const isGroup = t.type === 'group';

        if (isGroup) {
          const [rows] = await db.query('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [id, me]);
          if (!rows.length) continue; // member nathi
        } else {
          const [rows] = await db.query('SELECT 1 FROM users WHERE id = ?', [id]);
          if (!rows.length || id === me || (await isBlocked(me, id))) continue; // block hoy to nahi
        }

        const deliveredAt = !isGroup && tabCount(id) > 0 ? new Date() : null;
        const timer = await getTimer(isGroup ? 'group' : 'user', me, id); // jya mokalyo e chat no timer
        const [result] = await db.query(
          `INSERT INTO messages (sender_id, receiver_id, group_id, text, file_url, file_name, file_type, file_size,
                                 media_kind, media_url, media_w, media_h, forwarded, delivered_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ${EXPIRES_SQL})`,
          [
            me,
            isGroup ? null : id,
            isGroup ? id : null,
            message.text || '',
            message.file_url,
            message.file_name,
            message.file_type,
            message.file_size,
            // GIF / sticker pan copy thay (asal message mathi)
            message.media?.kind ?? null,
            message.media?.url ?? null,
            message.media?.w ?? null,
            message.media?.h ?? null,
            deliveredAt,
            timer,
            timer,
          ]
        );
        const copy = await loadMessage(result.insertId);
        io.to(roomsOf(copy)).emit('receive_message', copy);
        if (copy.text && !copy.link_preview) attachLinkPreview(io, copy);
        sent += 1;
      }
      done({ ok: true, sent });
    } catch (err) {
      console.error('❌ Forward error:', err.message);
      done({ error: 'Could not forward message' });
    }
  });
}

module.exports = { registerMessageActions, cleanReplyId, attachLinkPreview };
