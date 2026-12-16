const { pushEnabled, publicKey } = require('../config/push');
const { saveSubscription, removeSubscription } = require('../utils/push');
const path = require('path');
const { UPLOAD_DIR, storedName } = require('../middleware/upload');
const db = require('../config/db').promise();
const { MAX_TEXT } = require('../utils/limits');
const { isPhotoLink, readReplyTicket } = require('../utils/pushTickets');
const { markSeen, markGroupRead } = require('../utils/readState');
const { sendText } = require('../utils/sendText');
const { serverError } = require('../utils/http');

// GET /push/key -> { key } (null = server par push bandh che)
function getKey(req, res) {
  res.json({ key: pushEnabled ? publicKey : null });
}

// POST /push/subscribe { endpoint, keys: { p256dh, auth } } -> aa browser ne mara naam par notification
async function subscribe(req, res) {
  try {
    if (!(await saveSubscription(req.user, req.body))) return res.status(400).json({ error: 'Invalid push subscription' });
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

// POST /push/unsubscribe { endpoint } -> logout vakhte
async function unsubscribe(req, res) {
  try {
    await removeSubscription(req.user.id, req.body.endpoint);
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

// GET /push/photo/:name?until=&sign= -> notification ma mokalnar no photo (token vagar, server ni sahi thi)
function photo(req, res) {
  const name = storedName(`/uploads/${req.params.name}`);
  if (!name || !isPhotoLink(name, req.query.until, req.query.sign)) return res.status(403).json({ error: 'Link expired' });
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cache-Control', 'private, max-age=86400');
  res.sendFile(path.join(UPLOAD_DIR, name), (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'File not found' });
  });
}

// Notification ni chitthi barabar che? -> { userId, chat }, nahi to javab aapi ne null
async function readTicket(req, res) {
  const ticket = readReplyTicket(req.body.ticket);
  if (!ticket) {
    res.status(403).json({ error: 'This notification is too old. Open the app' });
    return null;
  }
  const [[user]] = await db.query('SELECT token_version, banned_at FROM users WHERE id = ?', [ticket.userId]);
  if (!user || user.banned_at || user.token_version !== ticket.version) {
    res.status(401).json({ error: 'Please log in again' });
    return null;
  }
  return ticket;
}

// Chat vanchai gai: samne vala ne blue ✓✓, ane mara khula tab ma unread 0
async function markChatRead(io, { userId, chat }) {
  await (chat.type === 'group' ? markGroupRead : markSeen)(io, userId, chat.id);
  io.to(`user_${userId}`).emit('chat_read', chat);
}

// POST /push/read { ticket } -> notification nu "Mark as read"
async function markRead(req, res) {
  try {
    const ticket = await readTicket(req, res);
    if (!ticket) return;
    await markChatRead(req.app.get('io'), ticket);
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

// POST /push/reply { ticket, text } -> notification mathi j javab (app kholya vagar). Chat "vanchelu" pan thay.
async function reply(req, res) {
  try {
    const ticket = await readTicket(req, res);
    if (!ticket) return;
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
    if (!text) return res.status(400).json({ error: 'Message is empty' });
    if (text.length > MAX_TEXT) return res.status(400).json({ error: `Message is too long (max ${MAX_TEXT} characters)` });

    const io = req.app.get('io');
    try {
      await sendText(io, { senderId: ticket.userId, chat: ticket.chat, text });
    } catch (err) {
      if (!err.publicMessage) throw err;
      return res.status(403).json({ error: err.publicMessage }); // block / group chhodyu
    }
    await markChatRead(io, ticket);
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = { getKey, subscribe, unsubscribe, photo, reply, markRead };
