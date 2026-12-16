const db = require('../config/db').promise();
const { loadMessage, canAccess, roomsOf } = require('../utils/messages');
const { notifyMessage } = require('../utils/push');
const { checklistsFor, cleanChecklist, cleanText, MAX_ITEMS, MAX_ITEM_TEXT } = require('../utils/checklists');
const { EXPIRES_SQL, getTimer } = require('../utils/disappearing');

// Group checklist na socket event (shared to-do list: koi pan member tick kare / item umere).
//   io = socket.io server, socket = aa user nu connection, me = token mathi user id
function registerChecklistHandlers({ io, socket, me }) {
  // Message + access tapaso; checklist vado ane delete na thayelo hoy to j aage
  const loadChecklistMessage = async (messageId) => {
    const message = await loadMessage(Number(messageId));
    return message?.checklist && (await canAccess(message, me)) ? message : null;
  };

  // Badha ne taju checklist mokalo
  const broadcast = async (message) => {
    const fresh = (await checklistsFor([message.id]))[message.id];
    io.to(roomsOf(message)).emit('checklist_updated', { message_id: message.id, checklist: fresh });
  };

  // 1) Banavo: { group_id, title, items: ['Tent', 'Torch'], client_id? }, reply(ack)
  //    Checklist pan ek message j che (text = "✅ title"), etle list, search, reply, delete, pin chale.
  socket.on('create_checklist', async ({ group_id, title, items, client_id } = {}, reply) => {
    const done = (result) => typeof reply === 'function' && reply(result);
    try {
      const groupId = Number(group_id);
      if (!Number.isInteger(groupId)) return done({ error: 'Invalid group' });
      const [member] = await db.query('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [groupId, me]);
      if (!member.length) return done({ error: 'You are not in this group' });

      const list = cleanChecklist({ title, items });
      if (list.error) return done({ error: list.error });
      const timer = await getTimer('group', me, groupId);

      const conn = await db.getConnection();
      let messageId;
      try {
        await conn.beginTransaction();
        const [msg] = await conn.query(
          `INSERT INTO messages (sender_id, group_id, text, expires_at) VALUES (?, ?, ?, ${EXPIRES_SQL})`,
          [me, groupId, `✅ ${list.title}`, timer, timer]
        );
        messageId = msg.insertId;
        const [cl] = await conn.query('INSERT INTO checklists (message_id, title) VALUES (?, ?)', [messageId, list.title]);
        await conn.query('INSERT INTO checklist_items (checklist_id, text, position, added_by) VALUES ?', [
          list.items.map((text, i) => [cl.insertId, text, i, me]),
        ]);
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }

      const msg = await loadMessage(messageId);
      io.to(`group_${groupId}`).except(`user_${me}`).emit('receive_message', msg);
      io.to(`user_${me}`).emit('receive_message', { ...msg, client_id: client_id || null });
      notifyMessage(msg);
      done({ ok: true, id: msg.id });
    } catch (err) {
      console.error('❌ Create checklist error:', err.message);
      done({ error: 'Could not create checklist' });
    }
  });

  // 2) Tick / untick: { message_id, item_id, done: true/false }
  socket.on('toggle_checklist_item', async ({ message_id, item_id, done: isDone } = {}, reply) => {
    const done = (result) => typeof reply === 'function' && reply(result);
    try {
      const message = await loadChecklistMessage(message_id);
      const item = message?.checklist.items.find((i) => i.id === Number(item_id));
      if (!item) return done({ error: 'Item not found' });

      await db.query('UPDATE checklist_items SET done_by = ?, done_at = ? WHERE id = ?', [
        isDone ? me : null,
        isDone ? new Date() : null,
        item.id,
      ]);
      await broadcast(message);
      done({ ok: true });
    } catch (err) {
      console.error('❌ Checklist toggle error:', err.message);
      done({ error: 'Could not update item' });
    }
  });

  // 3) Navu item umero: { message_id, text }
  socket.on('add_checklist_item', async ({ message_id, text } = {}, reply) => {
    const done = (result) => typeof reply === 'function' && reply(result);
    try {
      const message = await loadChecklistMessage(message_id);
      if (!message) return done({ error: 'Checklist not found' });
      const clean = cleanText(text, MAX_ITEM_TEXT);
      if (!clean) return done({ error: 'Item is empty' });
      if (message.checklist.items.length >= MAX_ITEMS) return done({ error: `Max ${MAX_ITEMS} items` });

      await db.query(
        'INSERT INTO checklist_items (checklist_id, text, position, added_by) VALUES (?, ?, ?, ?)',
        [message.checklist.id, clean, message.checklist.items.length, me]
      );
      await broadcast(message);
      done({ ok: true });
    } catch (err) {
      console.error('❌ Checklist add error:', err.message);
      done({ error: 'Could not add item' });
    }
  });
}

module.exports = registerChecklistHandlers;
