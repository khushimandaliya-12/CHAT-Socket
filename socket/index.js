const { Server } = require('socket.io');
const db = require('../config/db').promise();
const { verifyToken } = require('../utils/token');

// ---------- ONLINE TRACKING ----------
// { userId: ketla socket (tab) khula che }. Ek user na 2 tab hoy to banne bandh thay tyare j offline.
// Memory ma rahe che: server restart thay to badha fari connect thay ane list pachhi bani jaay.
const onlineCount = new Map();

// Aa function ne http server aapvano. Express ane socket BANNE ek j server (port 5000) par chalse.
function initSocket(server) {
  const io = new Server(server, {
    cors: {
      origin: process.env.CLIENT_URL || 'http://localhost:3000', // React app aa URL par chale che (.env ma CLIENT_URL)
    },
  });

  // Connect thata PEHLA token check karo. Token khotu hoy to connection j nahi thay.
  // React aa rite mokle che: io(url, { auth: { token } })
  io.use((socket, next) => {
    try {
      socket.user = verifyToken(socket.handshake.auth?.token); // { id, name }
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  // Jyare pan koi browser (React) socket thi connect thay, tyare aa function chale
  io.on('connection', (socket) => {
    const me = socket.user.id; // TOKEN mathi aavyu, browser badli na shake
    console.log(`🟢 ${socket.user.name} connected:`, socket.id);

    // 1) Ene potana ROOM "user_5" ma mukko. Room = ek group.
    //    Ek j user na 2 tab khula hoy to banne aa room ma aavi jaay.
    socket.join(`user_${me}`);
    io.emit('users_changed'); // badha ne kaho: user list fari lavo (navo user aavyo hoy shake)

    // Online: aa user no PEHLO tab hoy to badha ne kaho ke e online thayo
    const count = (onlineCount.get(me) || 0) + 1;
    onlineCount.set(me, count);
    if (count === 1) io.emit('presence', { user_id: me, online: true });
    // Navo aavelo user ne atyare kon kon online che e list aapo
    socket.emit('online_users', [...onlineCount.keys()]);
    // React jyare mange tyare pan list aapo: socket.emit('get_online_users', (ids) => ...)
    socket.on('get_online_users', (reply) => {
      if (typeof reply === 'function') reply([...onlineCount.keys()]);
    });

    // 2) Private message: { receiver_id, text }
    //    sender_id browser thi nahi levano, nahi to koi bija na naam thi message mokli shake.
    socket.on('private_message', async ({ receiver_id, text } = {}) => {
      try {
        const receiverId = Number(receiver_id);
        if (!Number.isInteger(receiverId) || typeof text !== 'string' || !text.trim()) return;

        // pehla DB ma SAVE karo, jethi refresh pachhi pan message rahe
        const [result] = await db.query(
          'INSERT INTO messages (sender_id, receiver_id, text) VALUES (?, ?, ?)',
          [me, receiverId, text.trim()]
        );
        const [rows] = await db.query('SELECT * FROM messages WHERE id = ?', [result.insertId]);
        const msg = rows[0];

        // pachhi FAKT sender ane receiver na room ma mokalo (badha ne nahi!)
        io.to(`user_${receiverId}`).to(`user_${me}`).emit('receive_message', msg);
      } catch (err) {
        console.error('❌ Message save error:', err.message);
      }
    });

    // 3) Typing: { receiver_id, typing: true/false }
    //    Fakt samne vala na room ma mokalo. "Kon type kare che" token mathi (me), browser thi nahi.
    socket.on('typing', ({ receiver_id, typing } = {}) => {
      const receiverId = Number(receiver_id);
      if (!Number.isInteger(receiverId)) return;
      io.to(`user_${receiverId}`).emit('typing', { user_id: me, typing: Boolean(typing) });
    });

    // Jyare user tab bandh kare / internet jaay
    socket.on('disconnect', async () => {
      console.log('🔴 User disconnected:', socket.id);

      // Haju bija tab khula hoy to online j rahe
      const left = (onlineCount.get(me) || 1) - 1;
      if (left > 0) {
        onlineCount.set(me, left);
        return;
      }
      onlineCount.delete(me);

      // Chhello tab pan bandh: last_seen DB ma save karo ane badha ne kaho ke offline thayo
      const lastSeen = new Date();
      io.emit('presence', { user_id: me, online: false, last_seen: lastSeen });
      try {
        await db.query('UPDATE users SET last_seen = ? WHERE id = ?', [lastSeen, me]);
      } catch (err) {
        console.error('❌ last_seen save error:', err.message);
      }
    });
  });

  return io;
}

module.exports = initSocket;
