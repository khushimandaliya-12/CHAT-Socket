const fs = require('fs');
const path = require('path');
const db = require('../config/db').promise();
const { UPLOAD_DIR, storedName } = require('../middleware/upload');
const { roomsOf } = require('./messages');

// ---------- Disappearing messages ----------
// Chat no timer (seconds). 0 = bandh. Fakt aa j kimat chale (24 kalak / 7 divas / 90 divas).
const TIMER_OPTIONS = [0, 24 * 3600, 7 * 24 * 3600, 90 * 24 * 3600];

// Sweeper ketli vaare chale ane ek vaar ma ketla message bhunse
const SWEEP_EVERY_MS = Number(process.env.DISAPPEAR_SWEEP_MS) || 30 * 1000;
const SWEEP_BATCH = 500;

// Chat ni "WHERE" sharat ane kimat: group -> group_id, private -> (nano id, moto id)
function timerWhere(type, me, id) {
  return type === 'group'
    ? ['group_id = ?', [id]]
    : ['user_low = ? AND user_high = ?', [Math.min(me, id), Math.max(me, id)]];
}

// Aa chat no timer (seconds), na hoy to 0
async function getTimer(type, me, id) {
  const [where, params] = timerWhere(type, me, id);
  const [[row]] = await db.query(`SELECT seconds FROM disappearing_timers WHERE ${where}`, params);
  return row ? row.seconds : 0;
}

// Timer badlo (0 = bandh, row kadhi nakho). Check (member / block) bolavnar kare.
async function setTimer(type, me, id, seconds) {
  const [where, params] = timerWhere(type, me, id);
  await db.query(`DELETE FROM disappearing_timers WHERE ${where}`, params);
  if (!seconds) return;
  const [low, high] = type === 'group' ? [null, null] : [Math.min(me, id), Math.max(me, id)];
  await db.query(
    'INSERT INTO disappearing_timers (group_id, user_low, user_high, seconds, set_by) VALUES (?, ?, ?, ?, ?)',
    [type === 'group' ? id : null, low, high, seconds, me]
  );
}

// Navo message mokalta INSERT ma aa vaparo: expires_at = EXPIRES_SQL, kimat = getTimer(...).
// Samay SQL ma j gannay (NOW()), etle Node ane MySQL na timezone no farak na nade. 0 -> NULL.
const EXPIRES_SQL = 'IF(? > 0, DATE_ADD(NOW(), INTERVAL ? SECOND), NULL)';

// Samay puro thayela message DB mathi kadho, bija koi message ma na vaparati file disk parthi kadho,
// ane jemne e message dekhata hata emne "messages_expired" mokalo (browser list mathi kadhe).
async function sweepExpired(io) {
  const [rows] = await db.query(
    'SELECT id, sender_id, receiver_id, group_id, file_url FROM messages WHERE expires_at <= NOW() ORDER BY expires_at LIMIT ?',
    [SWEEP_BATCH]
  );
  if (!rows.length) return;

  // reactions / stars / hidden / reads CASCADE thi jaay, reply_to SET NULL thay (migration ma)
  await db.query('DELETE FROM messages WHERE id IN (?)', [rows.map((r) => r.id)]);

  const files = [...new Set(rows.map((r) => r.file_url).filter(Boolean))];
  for (const url of files) {
    const [[used]] = await db.query(
      `SELECT (SELECT COUNT(*) FROM messages WHERE file_url = ? OR media_url = ?)
            + (SELECT COUNT(*) FROM user_stickers WHERE file_url = ?) AS c`,
      [url, url, url]
    );
    const name = storedName(url);
    if (!used.c && name) fs.unlink(path.join(UPLOAD_DIR, name), () => {});
  }

  // Room pramane bhega kari ne ek j event
  const byRoom = new Map();
  for (const r of rows) {
    for (const room of roomsOf(r)) {
      if (!byRoom.has(room)) byRoom.set(room, []);
      byRoom.get(room).push(r.id);
    }
  }
  for (const [room, ids] of byRoom) io.to(room).emit('messages_expired', { ids });
}

// Server chalu thay tyare ek vaar bolavo
function startExpirySweeper(io) {
  const run = () => sweepExpired(io).catch((err) => console.error('❌ Disappearing sweep error:', err.message));
  run();
  return setInterval(run, SWEEP_EVERY_MS);
}

module.exports = { TIMER_OPTIONS, EXPIRES_SQL, getTimer, setTimer, startExpirySweeper };
