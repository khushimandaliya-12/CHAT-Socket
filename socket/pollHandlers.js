const db = require('../config/db').promise();
const { loadMessage, canAccess, roomsOf } = require('../utils/messages');
const { notifyMessage } = require('../utils/push');
const { pollsFor, cleanPoll } = require('../utils/polls');
const { EXPIRES_SQL, getTimer } = require('../utils/disappearing');

// Group poll na socket event. socket/index.js dar navi connection par aa function bolave.
//   io = socket.io server, socket = aa user nu connection, me = token mathi user id
function registerPollHandlers({ io, socket, me }) {
  // 1) Poll banavo: { group_id, question, options: ['A', 'B'], multiple, client_id? }, reply(ack)
  //    Poll pan ek message j che (text = "📊 prashn"), etle list, search, reply, delete, pin badhu chale.
  socket.on('create_poll', async ({ group_id, question, options, multiple, client_id } = {}, reply) => {
    const done = (result) => typeof reply === 'function' && reply(result);
    try {
      const groupId = Number(group_id);
      if (!Number.isInteger(groupId)) return done({ error: 'Invalid group' });
      const [member] = await db.query('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [groupId, me]);
      if (!member.length) return done({ error: 'You are not in this group' });

      const poll = cleanPoll({ question, options, multiple });
      if (poll.error) return done({ error: poll.error });
      const timer = await getTimer('group', me, groupId); // disappearing chalu hoy to poll pan bhunsay

      // Message + poll + options ek sathe (adadhu save na thay)
      const conn = await db.getConnection();
      let messageId;
      try {
        await conn.beginTransaction();
        const [msg] = await conn.query(
          `INSERT INTO messages (sender_id, group_id, text, expires_at) VALUES (?, ?, ?, ${EXPIRES_SQL})`,
          [me, groupId, `📊 ${poll.question}`, timer, timer]
        );
        messageId = msg.insertId;
        const [p] = await conn.query('INSERT INTO polls (message_id, question, multiple) VALUES (?, ?, ?)', [
          messageId,
          poll.question,
          poll.multiple,
        ]);
        await conn.query('INSERT INTO poll_options (poll_id, text, position) VALUES ?', [
          poll.options.map((text, i) => [p.insertId, text, i]),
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
      console.error('❌ Create poll error:', err.message);
      done({ error: 'Could not create poll' });
    }
  });

  // 2) Vote: { message_id, option_ids: [3] } -> maro vote AA j banavo (juno badlay). [] = vote pacho lo.
  //    Ek j javab valo poll hoy to vadhu ma vadhu 1 option.
  socket.on('vote_poll', async ({ message_id, option_ids } = {}, reply) => {
    const done = (result) => typeof reply === 'function' && reply(result);
    try {
      const message = await loadMessage(Number(message_id));
      if (!message?.poll || !(await canAccess(message, me))) return done({ error: 'Poll not found' });
      const { poll } = message;

      const valid = new Set(poll.options.map((o) => o.id));
      const chosen = [...new Set((Array.isArray(option_ids) ? option_ids : []).map(Number))].filter((id) => valid.has(id));
      if (!poll.multiple && chosen.length > 1) return done({ error: 'Pick only one option' });

      const conn = await db.getConnection();
      try {
        await conn.beginTransaction();
        await conn.query('DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ?', [poll.id, me]);
        if (chosen.length) {
          await conn.query('INSERT INTO poll_votes (poll_id, option_id, user_id) VALUES ?', [
            chosen.map((optionId) => [poll.id, optionId, me]),
          ]);
        }
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }

      const fresh = (await pollsFor([message.id]))[message.id];
      io.to(roomsOf(message)).emit('poll_updated', { message_id: message.id, poll: fresh });
      done({ ok: true });
    } catch (err) {
      console.error('❌ Vote error:', err.message);
      done({ error: 'Could not save vote' });
    }
  });
}

module.exports = registerPollHandlers;
