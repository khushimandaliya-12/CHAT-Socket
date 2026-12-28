const { serverError } = require('../utils/http');
const db = require('../config/db').promise();
const { chatRefusal } = require('../utils/contacts');
const { TIMER_OPTIONS, setTimer } = require('../utils/disappearing');
const { MAX_PENDING, MAX_AHEAD_DAYS } = require('../utils/scheduler');
const { MAX_TEXT } = require('../utils/limits');
const { cleanText } = require('../utils/username');
const { chatFilter, loadMessages, searchMessages } = require('../utils/messages');
const { readSounds, pickSounds } = require('../utils/sounds');
const { pinHashOf } = require('./chatLock.controller');

// URL na :type / :id thi chat oolkho ane adhikar tapaso.
//   type = 'user' (samne vala user nu id) athva 'group' (group id, member hova joie)
// Barabar na hoy to javab mokli ne null aape.
async function resolveChat(req, res) {
  const me = req.user.id;
  const type = req.params.type;
  const id = Number(req.params.id);
  if (!['user', 'group'].includes(type) || !Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid chat' });
    return null;
  }
  if (type === 'group') {
    const [rows] = await db.query('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [id, me]);
    if (!rows.length) {
      res.status(403).json({ error: 'You are not in this group' });
      return null;
    }
  }
  return { me, type, id };
}

// PUT /chats/:type/:id/settings { muted?, archived?, locked?, message_sound?, voice_sound?, video_sound?, nickname?, hidden? } -> mari chat setting badlo
//   locked = chat lock (PIN pachhal). Lock karva pehla PIN banavelo joie.
//   nickname = contact nu me rakhelu naam (fakt private chat, fakt mane dekhay). Khali = asal naam.
//   hidden = private chat list mathi kadhi. Contact rahe; search thi khole ke navo message thay to pachhi aave (message: utils/contacts.js showChat).
async function updateSettings(req, res) {
  try {
    const chat = await resolveChat(req, res);
    if (!chat) return;
    const { me, type, id } = chat;

    const [[current]] = await db.query(
      'SELECT muted, archived, locked, message_sound, voice_sound, video_sound, nickname, hidden FROM chat_settings WHERE user_id = ? AND chat_type = ? AND chat_id = ?',
      [me, type, id]
    );
    const muted = typeof req.body?.muted === 'boolean' ? req.body.muted : Boolean(current?.muted);
    const archived = typeof req.body?.archived === 'boolean' ? req.body.archived : Boolean(current?.archived);
    const locked = typeof req.body?.locked === 'boolean' ? req.body.locked : Boolean(current?.locked);
    const hidden = typeof req.body?.hidden === 'boolean' ? req.body.hidden : Boolean(current?.hidden);
    if (hidden && type !== 'user') return res.status(400).json({ error: 'Only private chats can be deleted from the list' });
    if (locked && !current?.locked && !(await pinHashOf(me))) {
      return res.status(400).json({ error: 'Set a chat lock PIN first' });
    }

    const { changes, error } = readSounds(req.body);
    if (error) return res.status(400).json({ error });
    let nickname = current?.nickname ?? null;
    if ('nickname' in (req.body || {})) {
      if (type !== 'user') return res.status(400).json({ error: 'Only contacts can have a saved name' });
      nickname = cleanText(req.body.nickname) || null;
      if (nickname?.length > 100) return res.status(400).json({ error: 'Name must be 100 characters or less' });
    }
    const settings = { muted, archived, locked, hidden, nickname, ...pickSounds(current), ...changes };

    const columns = Object.keys(settings);
    await db.query(
      `INSERT INTO chat_settings (user_id, chat_type, chat_id, ${columns.join(', ')}) VALUES (?)
       ON DUPLICATE KEY UPDATE ${columns.map((c) => `${c} = VALUES(${c})`).join(', ')}`,
      [[me, type, id, ...Object.values(settings)]]
    );
    if (nickname !== (current?.nickname ?? null) || hidden !== Boolean(current?.hidden)) {
      req.app.get('io').to(`user_${me}`).emit('users_changed'); // mara bija phone ma pan navu naam / list
    }
    res.json(settings);
  } catch (err) {
    serverError(res, err);
  }
}

// ---------- Aakhi chat mathi (browser pase fakt chhella thoda message hoy che) ----------
const PINNED = { sql: 'm.pinned_at IS NOT NULL AND m.deleted_at IS NULL' };
const WITH_FILE = { sql: 'm.file_url IS NOT NULL AND m.view_once = 0 AND m.deleted_at IS NULL' };

// GET /chats/:type/:id/pinned ane /media -> e message, juna thi nava
const listOnly = (filter) => async (req, res) => {
  try {
    const chat = await resolveChat(req, res);
    if (!chat) return;
    res.json(await loadMessages(chat, chat.me, { filter }));
  } catch (err) {
    serverError(res, err);
  }
};
const listPinned = listOnly(PINNED);
const listMedia = listOnly(WITH_FILE);

// GET /chats/:type/:id/search?q= -> jema aa lakhan hoy e message na id, juna thi nava
async function searchChat(req, res) {
  try {
    const chat = await resolveChat(req, res);
    if (!chat) return;
    const text = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    res.json(text ? await searchMessages(chat, chat.me, text) : []);
  } catch (err) {
    serverError(res, err);
  }
}

// DELETE /chats/:type/:id/messages -> "Clear chat": aa chat na badha message FAKT MARA mate chhupavo.
// Samne vala / bija members pase message rahe. ("Mara mate delete" jevu j, message_hidden ma.)
async function clearChat(req, res) {
  try {
    const chat = await resolveChat(req, res);
    if (!chat) return;
    const { me, type, id } = chat;

    const { sql, params } = chatFilter({ type, id }, me);
    const [result] = await db.query(
      `INSERT IGNORE INTO message_hidden (message_id, user_id)
       SELECT m.id, ? FROM messages m WHERE ${sql}`,
      [me, ...params]
    );

    // Mara bija tab pan saaf thay
    req.app.get('io').to(`user_${me}`).emit('chat_cleared', { type, id });
    res.json({ cleared: result.affectedRows });
  } catch (err) {
    serverError(res, err);
  }
}

// PUT /chats/:type/:id/disappearing { seconds } -> chat no disappearing timer (0 = bandh).
// Aakhi chat mate ek j: private ma banne user, group ma koi pan member badli shake.
// Have pachhi mokalela message j bhunsay (juna message jem che em rahe).
async function setDisappearing(req, res) {
  try {
    const chat = await resolveChat(req, res);
    if (!chat) return;
    const { me, type, id } = chat;

    const seconds = Number(req.body?.seconds);
    if (!TIMER_OPTIONS.includes(seconds)) return res.status(400).json({ error: 'Invalid timer' });

    if (type === 'user') {
      const refusal = await chatRefusal(me, id);
      if (refusal) return res.status(403).json({ error: refusal });
    }

    await setTimer(type, me, id, seconds);

    // Live: dar user ne potani najar thi chat (private ma "samne valo" alag che)
    const io = req.app.get('io');
    const change = { seconds, set_by: me };
    if (type === 'group') {
      io.to(`group_${id}`).emit('disappearing_changed', { type, id, ...change });
    } else {
      io.to(`user_${me}`).emit('disappearing_changed', { type, id, ...change });
      io.to(`user_${id}`).emit('disappearing_changed', { type, id: me, ...change });
    }
    res.json({ disappear_seconds: seconds });
  } catch (err) {
    serverError(res, err);
  }
}

// ---------- Scheduled messages ----------
const scheduledShape = (r) => ({ id: r.id, text: r.text, send_at: r.send_at, created_at: r.created_at });

// Aa chat na MARA baki scheduled message (jaldi vala pehla)
async function listScheduledRows(me, type, id) {
  const [where, params] = type === 'group' ? ['group_id = ?', [id]] : ['receiver_id = ?', [id]];
  const [rows] = await db.query(
    `SELECT id, text, send_at, created_at FROM scheduled_messages WHERE sender_id = ? AND ${where} ORDER BY send_at, id`,
    [me, ...params]
  );
  return rows.map(scheduledShape);
}

// GET /chats/:type/:id/scheduled
async function listScheduled(req, res) {
  try {
    const chat = await resolveChat(req, res);
    if (!chat) return;
    res.json(await listScheduledRows(chat.me, chat.type, chat.id));
  } catch (err) {
    serverError(res, err);
  }
}

// POST /chats/:type/:id/scheduled { text, send_at (ISO samay) } -> pachhi mokalva save karo
async function createScheduled(req, res) {
  try {
    const chat = await resolveChat(req, res);
    if (!chat) return;
    const { me, type, id } = chat;

    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text) return res.status(400).json({ error: 'Message is empty' });
    if (text.length > MAX_TEXT) return res.status(400).json({ error: `Message is too long (max ${MAX_TEXT} characters)` });

    // Ketla second pachhi? (samay SQL ma NOW() thi gannay, timezone no farak na nade)
    const delay = Math.round((Date.parse(req.body?.send_at) - Date.now()) / 1000);
    if (!Number.isFinite(delay) || delay < 60) return res.status(400).json({ error: 'Pick a time at least 1 minute from now' });
    if (delay > MAX_AHEAD_DAYS * 24 * 3600) return res.status(400).json({ error: `Pick a time within ${MAX_AHEAD_DAYS} days` });

    if (type === 'user') {
      const refusal = await chatRefusal(me, id);
      if (refusal) return res.status(403).json({ error: refusal });
    }

    const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM scheduled_messages WHERE sender_id = ?', [me]);
    if (n >= MAX_PENDING) return res.status(400).json({ error: `You can have at most ${MAX_PENDING} scheduled messages` });

    await db.query(
      `INSERT INTO scheduled_messages (sender_id, receiver_id, group_id, text, send_at)
       VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))`,
      [me, type === 'user' ? id : null, type === 'group' ? id : null, text, delay]
    );
    req.app.get('io').to(`user_${me}`).emit('scheduled_changed', { type, id }); // mara bija tab
    res.status(201).json(await listScheduledRows(me, type, id));
  } catch (err) {
    serverError(res, err);
  }
}

// DELETE /chats/scheduled/:id -> maro scheduled message radd karo
async function cancelScheduled(req, res) {
  try {
    const me = req.user.id;
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid id' });
    const [[row]] = await db.query('SELECT receiver_id, group_id FROM scheduled_messages WHERE id = ? AND sender_id = ?', [
      id,
      me,
    ]);
    if (!row) return res.status(404).json({ error: 'Already sent or cancelled' });

    await db.query('DELETE FROM scheduled_messages WHERE id = ?', [id]);
    const chat = row.group_id ? { type: 'group', id: row.group_id } : { type: 'user', id: row.receiver_id };
    req.app.get('io').to(`user_${me}`).emit('scheduled_changed', chat);
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = {
  updateSettings,
  listPinned,
  listMedia,
  searchChat,
  clearChat,
  setDisappearing,
  listScheduled,
  createScheduled,
  cancelScheduled,
};
