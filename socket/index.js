const { Server } = require('socket.io');
const db = require('../model/db_connect').promise();

// Aa function ne http server aapvano. Express ane socket BANNE ek j server (port 5000) par chalse.
function initSocket(server) {
  const io = new Server(server, {
    cors: {
      origin: 'http://localhost:3000', // React app aa URL par chale che, ene allow karo
    },
  });

  // Jyare pan koi browser (React) socket thi connect thay, tyare aa function chale
  io.on('connection', (socket) => {
    console.log('🟢 User connected:', socket.id);

    // 1) Login pachhi React kahe "hu user 5 chhu" -> ene potana ROOM "user_5" ma mukko.
    //    Room = ek group. Ek j user na 2 tab khula hoy to banne aa room ma aavi jaay.
    socket.on('join', (userId) => {
      socket.join(`user_${userId}`);
      console.log(`👤 ${socket.id} joined room user_${userId}`);
      io.emit('users_changed'); // badha ne kaho: user list fari lavo (navo user aavyo hoy shake)
    });

    // 2) Private message: { sender_id, receiver_id, text }
    socket.on('private_message', async ({ sender_id, receiver_id, text }) => {
      try {
        if (!text || !text.trim()) return;

        // pehla DB ma SAVE karo, jethi refresh pachhi pan message rahe
        const [result] = await db.query(
          'INSERT INTO messages (sender_id, receiver_id, text) VALUES (?, ?, ?)',
          [sender_id, receiver_id, text.trim()]
        );
        const [rows] = await db.query('SELECT * FROM messages WHERE id = ?', [result.insertId]);
        const msg = rows[0];

        // pachhi FAKT sender ane receiver na room ma mokalo (badha ne nahi!)
        io.to(`user_${receiver_id}`).to(`user_${sender_id}`).emit('receive_message', msg);
      } catch (err) {
        console.error('❌ Message save error:', err.message);
      }
    });

    // Jyare user tab bandh kare / internet jaay
    socket.on('disconnect', () => {
      console.log('🔴 User disconnected:', socket.id);
    });
  });

  return io;
}

module.exports = initSocket;
