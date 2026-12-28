const crypto = require('crypto');
const db = require('../config/db').promise();
const { webpush, pushEnabled } = require('../config/push');
const { photoLink, replyTicket } = require('./pushTickets');

// ======================================================================
//  Page bandh hoy tyare pan notification (Web Push).
//  Server -> browser company (Google / Mozilla / Apple) -> phone -> sw.js popup batave.
//  Lakhan lock (encrypt) thai ne jay che, vachche company vanchi shakti nathi.
//  Page khuli ne same hoy to sw.js popup nathi batavtu (page pote batave che).
// ======================================================================
const MAX_DEVICES = 10; // ek user na ketla browser / phone
const MAX_BODY = 140;

// SURAKSHA: fakt sacha push server par j mokalo, nahi to koi aapna server pase game e address par request karavi shake
const PUSH_HOSTS = ['googleapis.com', 'google.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];
function isPushEndpoint(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && PUSH_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith('.' + h));
  } catch {
    return false;
  }
}
const hashOf = (endpoint) => crypto.createHash('sha256').update(endpoint).digest('hex');

// Aa browser ne aa user sathe jodo. Pehla bija user no hoy (logout vagar badlyo) to have aa user no.
async function saveSubscription(user, { endpoint, keys } = {}) {
  const valid =
    typeof endpoint === 'string' && endpoint.length < 2000 && isPushEndpoint(endpoint) &&
    typeof keys?.p256dh === 'string' && keys.p256dh.length <= 150 &&
    typeof keys?.auth === 'string' && keys.auth.length <= 50;
  if (!valid) return false;
  await db.query(
    `INSERT INTO push_subscriptions (user_id, token_version, endpoint_hash, endpoint, p256dh, auth) VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), token_version = VALUES(token_version),
       p256dh = VALUES(p256dh), auth = VALUES(auth), created_at = CURRENT_TIMESTAMP`,
    [user.id, user.v || 0, hashOf(endpoint), endpoint, keys.p256dh, keys.auth]
  );
  // Ghana juna browser bhega na thay
  await db.query(
    `DELETE FROM push_subscriptions WHERE user_id = ? AND id NOT IN
       (SELECT id FROM (SELECT id FROM push_subscriptions WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?) keep_rows)`,
    [user.id, user.id, MAX_DEVICES]
  );
  return true;
}

async function removeSubscription(userId, endpoint) {
  await db.query('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint_hash = ?', [userId, hashOf(String(endpoint))]);
}

// Aa user na chalu browser (ban thayelo ke badhe thi logout karelo hoy to nahi)
async function devicesOf(userId) {
  if (!pushEnabled) return [];
  const [rows] = await db.query(
    `SELECT p.id, p.endpoint, p.p256dh, p.auth, u.token_version FROM push_subscriptions p JOIN users u ON u.id = p.user_id
     WHERE p.user_id = ? AND p.token_version = u.token_version AND u.banned_at IS NULL`,
    [userId]
  );
  return rows;
}
const canReach = async (userId) => (await devicesOf(userId)).length > 0;

// Popup ma jenu naam / photo batavvo e: { name, photo } (photo na hoy to sw.js naam no akshar dore)
// viewerId = popup jone jay che: ene contact nu potanu naam (nickname) rakhyu hoy to e j
async function personOf({ type, id }, viewerId) {
  const [[row]] =
    type === 'group'
      ? await db.query('SELECT name, avatar_url FROM chat_groups WHERE id = ?', [id])
      : await db.query(
          `SELECT COALESCE(cs.nickname, u.name) AS name, u.avatar_url FROM users u
           LEFT JOIN chat_settings cs ON cs.user_id = ? AND cs.chat_type = 'user' AND cs.chat_id = u.id
           WHERE u.id = ?`,
          [viewerId, id]
        );
  return row && { name: row.name, photo: photoLink(row.avatar_url) };
}

// note = { title, body, tag, chat?: { type, id }, page?: 'requests' (tap thi shu khule), person?, call?, canReply? }. ttl = phone bandh hoy to ketli second sachvo
async function pushTo(userId, { canReply, ...note }, { ttl = 24 * 60 * 60 } = {}) {
  const devices = await devicesOf(userId);
  if (!devices.length) return;
  const reply = canReply ? replyTicket({ userId, version: devices[0].token_version, chat: note.chat }) : undefined;
  const payload = JSON.stringify({ ...note, account: userId, reply, body: String(note.body || '').slice(0, MAX_BODY) });
  for (const d of devices) {
    webpush
      .sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, payload, { TTL: ttl, urgency: 'high' })
      .catch((err) => {
        // 404 / 410 = browser e notification bandh kari -> line kadho
        if (err.statusCode === 404 || err.statusCode === 410) return db.query('DELETE FROM push_subscriptions WHERE id = ?', [d.id]);
        console.error('❌ Push error:', err.statusCode || err.message);
      })
      .catch((err) => console.error('❌ Push cleanup error:', err.message));
  }
}

// Aa chat mate e user ni setting (mute / lock)
async function chatPrefs(userId, { type, id }) {
  const [[row]] = await db.query('SELECT muted, locked FROM chat_settings WHERE user_id = ? AND chat_type = ? AND chat_id = ?', [userId, type, id]);
  return { muted: Boolean(row?.muted), locked: Boolean(row?.locked) };
}

// Locked chat: kon / shu e popup ma nahi. chat fakt tap mate che (dekhatu nathi): app PIN puchhi ne e chat khole
const lockedNote = (chat) => ({ title: '🔒 New message', body: 'Tap to open', tag: 'locked_chats', chat });

function textOf(msg) {
  if (msg.view_once) return '📷 View once photo';
  if (msg.text) return msg.text;
  if (msg.media) return msg.media.kind === 'gif' ? '🎞️ GIF' : '✨ Sticker';
  return msg.file_name ? `📎 ${msg.file_name}` : 'New message';
}

const mentions = (text, name) =>
  new RegExp(`@${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'iu').test(text || '');

async function sendMessageNotes(msg) {
  if (!pushEnabled || msg.silent) return;
  const sender = { type: 'user', id: msg.sender_id };
  if (!msg.group_id) {
    if (msg.receiver_id === msg.sender_id) return;
    const chat = { type: 'user', id: msg.sender_id };
    const { muted, locked } = await chatPrefs(msg.receiver_id, chat);
    if (muted) return;
    const person = await personOf(sender, msg.receiver_id);
    const note = { title: person.name, body: textOf(msg), tag: `chat_user_${msg.sender_id}`, chat, person, canReply: true };
    await pushTo(msg.receiver_id, locked ? lockedNote(chat) : note);
    return;
  }
  const chat = { type: 'group', id: msg.group_id };
  const [members] = await db.query(
    `SELECT u.id, u.name, g.name AS group_name FROM group_members gm
     JOIN users u ON u.id = gm.user_id JOIN chat_groups g ON g.id = gm.group_id
     WHERE gm.group_id = ? AND gm.user_id <> ?`,
    [msg.group_id, msg.sender_id]
  );
  for (const m of members) {
    const { muted, locked } = await chatPrefs(m.id, chat);
    const mentioned = mentions(msg.text, m.name);
    if (muted && !mentioned) continue; // @mention mute ma pan aave
    const person = await personOf(sender, m.id);
    const note = {
      title: `${person.name}${mentioned ? ' mentioned you' : ''} @ ${m.group_name}`,
      body: textOf(msg),
      tag: `chat_group_${msg.group_id}`,
      chat,
      person,
      canReply: true,
    };
    await pushTo(m.id, locked ? lockedNote(chat) : note);
  }
}

async function sendReactionNote(msg, { userId, emoji }) {
  const chat = msg.group_id ? { type: 'group', id: msg.group_id } : { type: 'user', id: userId };
  const { muted, locked } = await chatPrefs(msg.sender_id, chat);
  if (muted || locked) return;
  const person = await personOf({ type: 'user', id: userId }, msg.sender_id);
  await pushTo(msg.sender_id, { title: person.name, body: `${emoji} reacted to: "${textOf(msg)}"`, tag: `react_${msg.id}`, chat, person });
}

// chat = jenu call che (samne valo user / group), callerId = group ma kone sharu karyo. missed = ring puri thai, e j popup ni jagya e "Missed call"
async function sendCallNote(userId, { chat, callerId, type, missed = false }) {
  const { locked } = await chatPrefs(userId, chat);
  const target = await personOf(chat, userId);
  const caller = callerId ? await personOf({ type: 'user', id: callerId }, userId) : null;
  const title = caller ? `${caller.name} @ ${target.name}` : target.name;
  const kind = type === 'video' ? 'video call' : 'voice call';
  const icon = type === 'video' ? '📹' : '📞';
  const note = {
    title: locked ? '🔒 Locked chat' : title,
    body: missed ? `${icon} Missed ${kind}` : `${icon} Incoming ${kind}. Tap to answer`,
    tag: `call_${chat.type}_${chat.id}`,
    call: !missed,
    chat: locked ? undefined : chat,
    person: locked ? undefined : caller || target,
  };
  await pushTo(userId, note, missed ? undefined : { ttl: 30 });
}

// Chat request aavi / mari request sweekarai
async function sendContactNote(userId, { fromId, accepted }) {
  const chat = { type: 'user', id: fromId };
  const person = await personOf(chat, userId);
  await pushTo(userId, {
    title: person.name,
    body: accepted ? '✅ Accepted your chat request' : '👋 Sent you a chat request',
    tag: `request_${fromId}`,
    ...(accepted ? { chat } : { page: 'requests' }),
    person,
  });
}

// Notification mokalva ma bhool thay to pan message / call atakvo na joie
const safely = (fn) => (...args) => fn(...args).catch((err) => console.error('❌ Push error:', err.message));

module.exports = {
  saveSubscription,
  removeSubscription,
  canReach,
  notifyMessage: safely(sendMessageNotes),
  notifyReaction: safely(sendReactionNote),
  notifyCall: safely(sendCallNote),
  notifyContact: safely(sendContactNote),
};
