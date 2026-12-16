const db = require('../config/db').promise();
const { loadMessage, canAccess, roomsOf } = require('../utils/messages');
const { notifyMessage } = require('../utils/push');
const { eventsFor, cleanEvent, RSVP } = require('../utils/events');
const { EXPIRES_SQL, getTimer } = require('../utils/disappearing');

// Group plan / event na socket event: plan banavo ane Going / Maybe / No.
//   io = socket.io server, socket = aa user nu connection, me = token mathi user id
function registerEventHandlers({ io, socket, me }) {
  // 1) Plan banavo: { group_id, title, location?, starts_at (ISO), client_id? }, reply(ack)
  //    Plan pan ek message j che (text = "📅 title"). Banavnar jate "Going".
  socket.on('create_event', async ({ group_id, title, location, starts_at, client_id } = {}, reply) => {
    const done = (result) => typeof reply === 'function' && reply(result);
    try {
      const groupId = Number(group_id);
      if (!Number.isInteger(groupId)) return done({ error: 'Invalid group' });
      const [member] = await db.query('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [groupId, me]);
      if (!member.length) return done({ error: 'You are not in this group' });

      const plan = cleanEvent({ title, location, starts_at });
      if (plan.error) return done({ error: plan.error });
      const timer = await getTimer('group', me, groupId);

      const conn = await db.getConnection();
      let messageId;
      try {
        await conn.beginTransaction();
        const [msg] = await conn.query(
          `INSERT INTO messages (sender_id, group_id, text, expires_at) VALUES (?, ?, ?, ${EXPIRES_SQL})`,
          [me, groupId, `📅 ${plan.title}`, timer, timer]
        );
        messageId = msg.insertId;
        const [ev] = await conn.query(
          'INSERT INTO events (message_id, title, location, starts_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))',
          [messageId, plan.title, plan.location, plan.delay]
        );
        await conn.query("INSERT INTO event_rsvps (event_id, user_id, status) VALUES (?, ?, 'going')", [ev.insertId, me]);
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
      console.error('❌ Create event error:', err.message);
      done({ error: 'Could not create plan' });
    }
  });

  // 2) Javab: { message_id, status: 'going' | 'maybe' | 'no' | null } (null = javab pacho lo)
  socket.on('rsvp_event', async ({ message_id, status } = {}, reply) => {
    const done = (result) => typeof reply === 'function' && reply(result);
    try {
      const message = await loadMessage(Number(message_id));
      if (!message?.event || !(await canAccess(message, me))) return done({ error: 'Plan not found' });
      if (status !== null && !RSVP.includes(status)) return done({ error: 'Invalid answer' });

      const eventId = message.event.id;
      if (status) {
        await db.query(
          `INSERT INTO event_rsvps (event_id, user_id, status) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE status = VALUES(status), updated_at = CURRENT_TIMESTAMP`,
          [eventId, me, status]
        );
      } else {
        await db.query('DELETE FROM event_rsvps WHERE event_id = ? AND user_id = ?', [eventId, me]);
      }
      const fresh = (await eventsFor([message.id]))[message.id];
      io.to(roomsOf(message)).emit('event_updated', { message_id: message.id, event: fresh });
      done({ ok: true });
    } catch (err) {
      console.error('❌ RSVP error:', err.message);
      done({ error: 'Could not save answer' });
    }
  });
}

module.exports = registerEventHandlers;
