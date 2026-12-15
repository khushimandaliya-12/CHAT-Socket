const db = require('../config/db').promise();

const secondsSince = (t) => (t ? Math.max(0, Math.round((Date.now() - t) / 1000)) : 0);

// Call history lakho: rows = [{ user_id, peer_id, group_id, direction, type, status, duration_sec }]
// pachhi e user ne kaho "history ma navi line" (khuli history list taji thay)
async function writeLogs(io, rows) {
  if (!rows.length) return;
  try {
    await db.query(
      'INSERT INTO call_logs (user_id, peer_id, group_id, direction, type, status, duration_sec) VALUES ?',
      [rows.map((r) => [r.user_id, r.peer_id ?? null, r.group_id ?? null, r.direction, r.type, r.status, r.duration_sec || 0])]
    );
    for (const id of new Set(rows.map((r) => r.user_id))) io.to(`user_${id}`).emit('call:log-added');
  } catch (err) {
    console.error('❌ Call log error:', err.message);
  }
}

module.exports = { secondsSince, writeLogs };
