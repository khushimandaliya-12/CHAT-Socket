const db = require('../config/db').promise();

// GET /calls -> mari call history (navi pehla, chhelli 200)
//   [{ id, direction, type, status, duration_sec, created_at,
//      peer: { id, name, avatar_url } | null, group: { id, name, avatar_url } | null }]
async function listCalls(req, res) {
  try {
    const [rows] = await db.query(
      `SELECT c.id, c.direction, c.type, c.status, c.duration_sec, c.created_at,
              u.id AS u_id, u.name AS u_name, u.avatar_url AS u_avatar,
              g.id AS g_id, g.name AS g_name, g.avatar_url AS g_avatar
       FROM call_logs c
       LEFT JOIN users u ON u.id = c.peer_id
       LEFT JOIN chat_groups g ON g.id = c.group_id
       WHERE c.user_id = ?
       ORDER BY c.created_at DESC, c.id DESC
       LIMIT 200`,
      [req.user.id]
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        direction: r.direction,
        type: r.type,
        status: r.status,
        duration_sec: r.duration_sec,
        created_at: r.created_at,
        peer: r.u_id ? { id: r.u_id, name: r.u_name, avatar_url: r.u_avatar } : null,
        group: r.g_id ? { id: r.g_id, name: r.g_name, avatar_url: r.g_avatar } : null,
      }))
    );
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// DELETE /calls/:id -> mari history mathi ek line (samne vala ni history ma rahe)
async function deleteCall(req, res) {
  try {
    const [result] = await db.query('DELETE FROM call_logs WHERE id = ? AND user_id = ?', [Number(req.params.id), req.user.id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Call not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// DELETE /calls -> mari aakhi call history saaf
async function clearCalls(req, res) {
  try {
    const [result] = await db.query('DELETE FROM call_logs WHERE user_id = ?', [req.user.id]);
    res.json({ ok: true, deleted: result.affectedRows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = { listCalls, deleteCall, clearCalls };
