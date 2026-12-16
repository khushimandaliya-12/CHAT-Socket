const { Server } = require('socket.io');
const db = require('../config/db').promise();
const { verifyToken } = require('../utils/token');
const fs = require('fs');
const path = require('path');
const { UPLOAD_DIR, storedName } = require('../middleware/upload');
const { allowedOrigins } = require('../config/cors');
const registerGroupHandlers = require('./groupHandlers');
const { registerMessageActions, cleanReplyId, attachLinkPreview } = require('./messageActions');
const registerCallHandlers = require('./callHandlers');
const registerGroupCallHandlers = require('./groupCallHandlers');
const { socketRateLimit } = require('./rateLimit');
const { MAX_TEXT } = require('../utils/limits');
const { loadMessage, isBlocked } = require('../utils/messages');
const { checkMedia } = require('../utils/media');
const { EXPIRES_SQL, getTimer, startExpirySweeper } = require('../utils/disappearing');
const { startScheduler } = require('../utils/scheduler');
const { cleanEffect } = require('../utils/effects');
const { maybeAutoReply } = require('../utils/status');
const { notifyMessage } = require('../utils/push');
const registerPollHandlers = require('./pollHandlers');
const registerChecklistHandlers = require('./checklistHandlers');
const registerEventHandlers = require('./eventHandlers');

// ---------- ONLINE TRACKING ----------
// Online kon che e server na sacha socket "room" mathi ganiye (user_5 room ma ketla tab khula che).
// Alag counter nathi rakhta, etle ganatri kyarey khoti na pade.
//
// Tab REFRESH thay tyare socket 1-2 second mate tute ane fari jodaay. E vakhte "offline" na batavva
// thodi raah joiye (OFFLINE_DELAY_MS). Logout par raah nahi, turant offline.
const OFFLINE_DELAY_MS = Number(process.env.PRESENCE_OFFLINE_DELAY_MS) || 4000;
const offlineTimers = new Map(); // { userId: timer } - offline jaher karva raah jovay che

// Browser e mokleli file ni details check karo:
//  - file kharekhar uploads folder ma hovi joie (koi bahar no link na muki shake)
//  - file AA j user e upload kareli hovi joie (naam "<userId>-..." thi sharu thay)
function checkFile(file, me) {
  const name = storedName(file?.file_url);
  if (!name || !name.startsWith(`${me}-`)) return null;
  const fullPath = path.join(UPLOAD_DIR, name);
  if (!fs.existsSync(fullPath)) return null;
  const type = String(file.file_type || '');
  return {
    file_url: `/uploads/${name}`,
    file_name: String(file.file_name || name).slice(0, 255),
    file_type: /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type.slice(0, 100) : 'application/octet-stream',
    file_size: fs.statSync(fullPath).size, // size browser par bharoso rakhya vagar, disk mathi
  };
}

// Aa function ne http server aapvano. Express ane socket BANNE ek j server (.env na PORT) par chalse.
function initSocket(server) {
  // userId na ketla tab (socket) atyare jodayela che
  const tabCount = (userId) => io.sockets.adapter.rooms.get(`user_${userId}`)?.size || 0;

  // Online users na id: jena tab jodayela che + je haju "raah" ma che (refresh thai rahyo che)
  const onlineIds = () => {
    const ids = new Set(offlineTimers.keys());
    for (const room of io.sockets.adapter.rooms.keys()) {
      const m = room.match(/^user_(\d+)$/);
      if (m) ids.add(Number(m[1]));
    }
    return [...ids];
  };

  // ---------- MESSAGE STATUS (✓ / ✓✓ / blue ✓✓) ----------
  // rows = [{ id, sender_id }]. Dar sender ne potana message nu navu status mokalo.
  const notifyStatus = (rows, changes) => {
    const bySender = new Map();
    for (const r of rows) {
      if (!bySender.has(r.sender_id)) bySender.set(r.sender_id, []);
      bySender.get(r.sender_id).push(r.id);
    }
    for (const [senderId, ids] of bySender) {
      io.to(`user_${senderId}`).emit('messages_status', { ids, ...changes });
    }
  };

  // User online aavyo: ene aavela pan haju na pahonchela message have "delivered"
  const deliverPending = async (userId) => {
    const [rows] = await db.query(
      'SELECT id, sender_id FROM messages WHERE receiver_id = ? AND delivered_at IS NULL',
      [userId]
    );
    if (!rows.length) return;
    const deliveredAt = new Date();
    await db.query('UPDATE messages SET delivered_at = ? WHERE id IN (?)', [deliveredAt, rows.map((r) => r.id)]);
    notifyStatus(rows, { delivered_at: deliveredAt });
  };

  // Chhello tab pan gayo: last_seen DB ma save karo ane badha ne kaho ke offline thayo
  const goOffline = async (userId) => {
    offlineTimers.delete(userId);
    if (tabCount(userId) > 0) return; // vachche fari jodaai gayo
    const lastSeen = new Date();
    io.emit('presence', { user_id: userId, online: false, last_seen: lastSeen });
    try {
      await db.query('UPDATE users SET last_seen = ? WHERE id = ?', [lastSeen, userId]);
    } catch (err) {
      console.error('❌ last_seen save error:', err.message);
    }
  };

  const io = new Server(server, {
    // Net gayelu / phone bandh: 25 second ma khabar pade (mool 45), jethi "call ma che" khotu lambu na dekhay
    pingInterval: 10000,
    pingTimeout: 15000,
    cors: {
      origin: allowedOrigins, // koi pan URL thi connect thay (config/cors.js)
    },
  });

  // Connect thata PEHLA token check karo. Token khotu hoy to connection j nahi thay.
  // React aa rite mokle che: io(url, { auth: { token } })
  //    SURAKSHA: token saacho hoy pan user DELETE thai gayo hoy (jem ke nir) to pan na jodo.
  io.use(async (socket, next) => {
    try {
      socket.user = verifyToken(socket.handshake.auth?.token); // { id, name }
      const [rows] = await db.query('SELECT token_version, banned_at FROM users WHERE id = ?', [socket.user.id]);
      if (!rows.length || rows[0].banned_at) return next(new Error('unauthorized')); // delete / ban thayelo user
      if ((socket.user.v || 0) !== rows[0].token_version) return next(new Error('unauthorized')); // password badlayo
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  // Jyare pan koi browser (React) socket thi connect thay, tyare aa function chale
  io.on('connection', (socket) => {
    const me = socket.user.id; // TOKEN mathi aavyu, browser badli na shake
    socket.use(socketRateLimit(socket)); // SURAKSHA: spam (hajaro message/ring) sathe bachav
    console.log(`🟢 ${socket.user.name} connected:`, socket.id);

    // 1) Ene potana ROOM "user_5" ma mukko. Room = ek group.
    //    Ek j user na 2 tab khula hoy to banne aa room ma aavi jaay.
    socket.join(`user_${me}`);
    io.emit('users_changed'); // badha ne kaho: user list fari lavo (navo user aavyo hoy shake)

    // Online: refresh pachhi pacho aavyo hoy to "offline" ni raah radd karo.
    // Pehlo tab hoy to badha ne kaho ke e online thayo.
    const wasWaiting = offlineTimers.has(me);
    clearTimeout(offlineTimers.get(me));
    offlineTimers.delete(me);
    if (tabCount(me) === 1 && !wasWaiting) io.emit('presence', { user_id: me, online: true });

    // Navo aavelo user ne atyare kon kon online che e list aapo
    socket.emit('online_users', onlineIds());
    // React jyare mange tyare pan list aapo: socket.emit('get_online_users', (ids) => ...)
    socket.on('get_online_users', (reply) => {
      if (typeof reply === 'function') reply(onlineIds());
    });

    // Offline hato tyare aavela message have pahonchi gaya (✓ -> ✓✓)
    deliverPending(me).catch((err) => console.error('❌ Deliver error:', err.message));

    // Health check: React "tu jive che?" puchhe, javab aapo (mrut connection pakadva)
    socket.on('health', (reply) => typeof reply === 'function' && reply({ ok: true }));

    // 2) Private message: { receiver_id, text, file?, media?, reply_to_id?, client_id? }, reply(ack)
    //    media = GIF / sticker { kind: 'gif' | 'sticker', url, w, h } (utils/media.js checkMedia)
    //    client_id = browser e banavelu kamchalau id: e j message pacho aave tyare browser oolkhi shake
    //    reply = "malyu" no javab ({ ok, id } athva { error }); na aave to browser fari jode
    //    file = /users/upload no javab { file_url, file_name, file_type, file_size }
    //    sender_id browser thi nahi levano, nahi to koi bija na naam thi message mokli shake.
    //    silent = samne vala ne notification nahi. view_once = photo ek j vaar khule (fakt photo file sathe)
    socket.on('private_message', async ({ receiver_id, text, file, media, reply_to_id, client_id, silent, view_once, effect } = {}, reply) => {
      const done = (result) => typeof reply === 'function' && reply(result);
      try {
        const receiverId = Number(receiver_id);
        if (!Number.isInteger(receiverId)) return done({ error: 'Invalid user' });
        // Block hoy (koi pan baju thi) to message nahi jaay; mokalnar ne khabar aapo
        if (await isBlocked(me, receiverId)) {
          const error = 'You can\'t message this user (blocked)';
          socket.emit('message_error', { error });
          return done({ error });
        }
        const cleanText = typeof text === 'string' ? text.trim() : '';
        if (cleanText.length > MAX_TEXT) return done({ error: `Message is too long (max ${MAX_TEXT} characters)` });
        const cleanFile = checkFile(file, me);
        const cleanMedia = await checkMedia(media, me);
        // text, file ke media (GIF/sticker), ek to joie j
        if (!cleanText && !cleanFile && !cleanMedia) {
          return done({ error: media ? 'Invalid sticker or GIF' : 'Message is empty' });
        }
        const replyToId = await cleanReplyId(reply_to_id, { me, otherId: receiverId });
        if (view_once && !cleanFile?.file_type.startsWith('image/')) return done({ error: 'Only photos can be view once' });

        // Samne valo atyare online hoy to message turant pahonchi jaay (✓✓), nahi to fakt ✓
        const deliveredAt = tabCount(receiverId) > 0 ? new Date() : null;
        const timer = await getTimer('user', me, receiverId); // disappearing chalu hoy to expires_at

        // pehla DB ma SAVE karo, jethi refresh pachhi pan message rahe
        const [result] = await db.query(
          `INSERT INTO messages (sender_id, receiver_id, reply_to_id, text, file_url, file_name, file_type, file_size,
                                 media_kind, media_url, media_w, media_h, delivered_at, silent, view_once, effect, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${EXPIRES_SQL})`,
          [
            me,
            receiverId,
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
            deliveredAt,
            Boolean(silent),
            Boolean(view_once),
            cleanEffect(effect),
            timer,
            timer,
          ]
        );
        const msg = await loadMessage(result.insertId); // reply/reactions sathe, badhe ek sarkho aakar

        // pachhi FAKT sender ane receiver na room ma mokalo (badha ne nahi!)
        // mokalnar na badha tab ne client_id sathe (kamchalau message badlva), samne vala ne vagar
        io.to(`user_${receiverId}`).except(`user_${me}`).emit('receive_message', msg);
        io.to(`user_${me}`).emit('receive_message', { ...msg, client_id: client_id || null });
        notifyMessage(msg); // page bandh hoy to phone par notification
        attachLinkPreview(io, msg); // link hoy to preview pachhi aave
        done({ ok: true, id: msg.id });
        // Samne valo "busy" status ma hoy ane auto-reply lakhyo hoy to jate javab
        maybeAutoReply(io, me, receiverId).catch((err) => console.error('❌ Auto-reply error:', err.message));
      } catch (err) {
        console.error('❌ Message save error:', err.message);
        done({ error: 'Message could not be sent' });
      }
    });

    // 3) Seen: { other_id } - "me e other ni chat kholi ne enaa message joya" (✓✓ blue)
    //    Fakt other e MANE mokalela message j seen thay, bija na nahi.
    socket.on('mark_seen', async ({ other_id } = {}) => {
      try {
        const otherId = Number(other_id);
        if (!Number.isInteger(otherId)) return;
        const [rows] = await db.query(
          'SELECT id, sender_id FROM messages WHERE sender_id = ? AND receiver_id = ? AND seen_at IS NULL',
          [otherId, me]
        );
        if (!rows.length) return;
        const seenAt = new Date();
        await db.query(
          'UPDATE messages SET seen_at = ?, delivered_at = COALESCE(delivered_at, ?) WHERE id IN (?)',
          [seenAt, seenAt, rows.map((r) => r.id)]
        );
        notifyStatus(rows, { delivered_at: seenAt, seen_at: seenAt });
      } catch (err) {
        console.error('❌ Seen error:', err.message);
      }
    });

    // 4) Typing: { receiver_id, typing: true/false }
    //    Fakt samne vala na room ma mokalo. "Kon type kare che" token mathi (me), browser thi nahi.
    socket.on('typing', async ({ receiver_id, typing } = {}) => {
      const receiverId = Number(receiver_id);
      if (!Number.isInteger(receiverId) || (await isBlocked(me, receiverId))) return;
      io.to(`user_${receiverId}`).emit('typing', { user_id: me, typing: Boolean(typing) });
    });

    // 5) Group chat na event (group_message, mark_group_read, group_typing)
    registerGroupHandlers({ io, socket, me, checkFile });

    // 6) Message par kaam: react, edit, delete, forward
    registerMessageActions({ io, socket, me, tabCount });

    // 6b) Group poll: banavo / vote
    registerPollHandlers({ io, socket, me });
    registerChecklistHandlers({ io, socket, me });
    registerEventHandlers({ io, socket, me });

    // 7) Voice / video call (signaling)
    registerCallHandlers({ io, socket, me, tabCount });
    registerGroupCallHandlers({ io, socket, me });

    // Jyare user tab bandh kare / refresh kare / logout kare / internet jaay
    socket.on('disconnect', (reason) => {
      console.log(`🔴 ${socket.user.name} disconnected (${reason}):`, socket.id);
      if (tabCount(me) > 0) return; // haju bija tab khula che, etle online j

      // "client namespace disconnect" = React e jaate socket.disconnect() karyu (Logout) -> turant offline
      if (reason === 'client namespace disconnect') return goOffline(me);

      // Tab bandh / refresh / net gayu -> thodi raah, fari na jodaay to offline
      clearTimeout(offlineTimers.get(me));
      offlineTimers.set(me, setTimeout(() => goOffline(me), OFFLINE_DELAY_MS));
    });
  });

  // Disappearing messages: samay puro thayela message aapo aap bhunso
  startExpirySweeper(io);
  // Scheduled messages: samay aave tyare jate mokalo
  startScheduler(io);

  return io;
}

module.exports = initSocket;
