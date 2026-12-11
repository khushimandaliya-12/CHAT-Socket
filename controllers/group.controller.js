const db = require('../config/db').promise();
const { loadMessages } = require('../utils/messages');

// Socket.io bin/www ma app.set('io', io) thi male. Group bane/badlay tyare live khabar aapva.
const getIo = (req) => req.app.get('io');

// Aa user aa group no member che? (na hoy to null)
async function getMembership(groupId, userId) {
  const [rows] = await db.query('SELECT role FROM group_members WHERE group_id = ? AND user_id = ?', [
    groupId,
    userId,
  ]);
  return rows[0] || null;
}

// GET /groups  -> hu je group ma chhu e badha, dar group sathe:
//   last_message (+ sender_name), unread_count, member_count,
//   others_min_read = bija members ma sauthi ochhu "chhellu joyelu" message id (badha e joyu? -> blue tick)
async function listGroups(req, res) {
  try {
    const me = req.user.id;
    const [rows] = await db.query(
      `SELECT g.id, g.name, g.created_by, gm.role,
              (SELECT COUNT(*) FROM group_members WHERE group_id = g.id) AS member_count,
              (SELECT MIN(COALESCE(last_read_message_id, 0)) FROM group_members
                WHERE group_id = g.id AND user_id <> ?) AS others_min_read,
              (SELECT COUNT(*) FROM messages
                WHERE group_id = g.id AND sender_id <> ? AND id > COALESCE(gm.last_read_message_id, 0)) AS unread_count,
              m.id AS m_id, m.sender_id AS m_sender_id, su.name AS m_sender_name, m.text AS m_text,
              m.file_name AS m_file_name, m.file_type AS m_file_type, m.created_at AS m_created_at,
              m.deleted_at AS m_deleted_at
       FROM group_members gm
       JOIN chat_groups g ON g.id = gm.group_id
       LEFT JOIN messages m ON m.id = (SELECT MAX(id) FROM messages WHERE group_id = g.id)
       LEFT JOIN users su ON su.id = m.sender_id
       WHERE gm.user_id = ?
       ORDER BY COALESCE(m.created_at, g.created_at) DESC`,
      [me, me, me]
    );

    res.json(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        created_by: r.created_by,
        role: r.role,
        member_count: Number(r.member_count),
        others_min_read: r.others_min_read === null ? null : Number(r.others_min_read),
        unread_count: Number(r.unread_count) || 0,
        last_message: r.m_id
          ? {
              id: r.m_id,
              group_id: r.id,
              sender_id: r.m_sender_id,
              sender_name: r.m_sender_name,
              text: r.m_text,
              file_name: r.m_file_name,
              file_type: r.m_file_type,
              deleted_at: r.m_deleted_at,
              created_at: r.m_created_at,
            }
          : null,
      }))
    );
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// POST /groups  { name, member_ids: [2, 5] }  -> navo group. Banavnar admin bane.
async function createGroup(req, res) {
  const me = req.user.id;
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const ids = Array.isArray(req.body?.member_ids) ? req.body.member_ids.map(Number) : [];
  const memberIds = [...new Set(ids.filter((id) => Number.isInteger(id) && id !== me))];

  if (!name || name.length > 100) return res.status(400).json({ error: 'Group nu naam lakho (100 akshar sudhi)' });
  if (!memberIds.length) return res.status(400).json({ error: 'Ochha ma ochho ek member pasand karo' });

  const conn = await db.getConnection();
  try {
    // Fakt sacha users j umeray
    const [found] = await conn.query('SELECT id FROM users WHERE id IN (?)', [memberIds]);
    if (found.length !== memberIds.length) return res.status(400).json({ error: 'Koi user malyo nahi' });

    // Group + members ek sathe (transaction): vachche bhool thay to kai j save na thay
    await conn.beginTransaction();
    const [result] = await conn.query('INSERT INTO chat_groups (name, created_by) VALUES (?, ?)', [name, me]);
    const groupId = result.insertId;
    const values = [[groupId, me, 'admin'], ...memberIds.map((id) => [groupId, id, 'member'])];
    await conn.query('INSERT INTO group_members (group_id, user_id, role) VALUES ?', [values]);
    await conn.commit();

    // Online members na socket ne group room ma mukko ane emne kaho ke group list fari lave
    const io = getIo(req);
    for (const userId of [me, ...memberIds]) {
      io.in(`user_${userId}`).socketsJoin(`group_${groupId}`);
      io.to(`user_${userId}`).emit('groups_changed');
    }
    res.status(201).json({ id: groupId, name });
  } catch (err) {
    await conn.rollback().catch(() => {});
    res.status(500).json({ error: err.message });
  } finally {
    conn.release();
  }
}

// GET /groups/:id/messages  -> group na message (+ sender_name) ane members (+ kone kyan sudhi joyu)
async function getGroupMessages(req, res) {
  try {
    const me = req.user.id;
    const groupId = Number(req.params.id);
    if (!(await getMembership(groupId, me))) return res.status(403).json({ error: 'Tame aa group ma nathi' });

    const messages = await loadMessages('m.group_id = ?', [groupId], me);
    const [members] = await db.query(
      `SELECT u.id, u.name, gm.role, gm.last_read_message_id
       FROM group_members gm JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = ?
       ORDER BY gm.role = 'admin' DESC, u.name`,
      [groupId]
    );
    res.json({ messages, members });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// POST /groups/:id/leave  -> group chhodo. Chhello admin jaay to sauthi juno member admin bane.
// Koi j na rahe to group delete (ena message pan).
async function leaveGroup(req, res) {
  try {
    const me = req.user.id;
    const groupId = Number(req.params.id);
    const membership = await getMembership(groupId, me);
    if (!membership) return res.status(403).json({ error: 'Tame aa group ma nathi' });

    await db.query('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', [groupId, me]);
    const [left] = await db.query('SELECT user_id, role FROM group_members WHERE group_id = ? ORDER BY joined_at, id', [
      groupId,
    ]);

    if (!left.length) {
      await db.query('DELETE FROM chat_groups WHERE id = ?', [groupId]);
    } else if (!left.some((m) => m.role === 'admin')) {
      await db.query("UPDATE group_members SET role = 'admin' WHERE group_id = ? AND user_id = ?", [
        groupId,
        left[0].user_id,
      ]);
    }

    const io = getIo(req);
    io.in(`user_${me}`).socketsLeave(`group_${groupId}`);
    io.to(`user_${me}`).emit('groups_changed');
    // Baki members ne kaho: members ni list badlai
    for (const m of left) io.to(`user_${m.user_id}`).emit('groups_changed');
    io.to(`group_${groupId}`).emit('group_members_changed', { group_id: groupId });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = { listGroups, createGroup, getGroupMessages, leaveGroup, getMembership };
