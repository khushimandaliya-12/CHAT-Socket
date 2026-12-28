const { serverError } = require('../utils/http');
const { pickSounds } = require('../utils/sounds');
const storage = require('../utils/storage');
const db = require('../config/db').promise();
const { loadMessages } = require('../utils/messages');
const { historyRange } = require('../utils/historyRange');
const { allContacts } = require('../utils/contacts');

const CONTACTS_ONLY = 'You can only add your contacts. Send them a chat request first';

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
// "latest" alag table tarike: TiDB (live) JOIN ... ON ni andar SELECT nathi leto.
async function listGroups(req, res) {
  try {
    const me = req.user.id;
    const [rows] = await db.query(
      `SELECT g.id, g.name, g.avatar_url, g.created_by, gm.role,
              COALESCE(cs.muted, 0) AS muted, COALESCE(cs.archived, 0) AS archived, COALESCE(cs.locked, 0) AS locked, cs.message_sound, cs.voice_sound, cs.video_sound,
              COALESCE(dt.seconds, 0) AS disappear_seconds,
              (SELECT COUNT(*) FROM group_members WHERE group_id = g.id) AS member_count,
              (SELECT MIN(COALESCE(last_read_message_id, 0)) FROM group_members
                WHERE group_id = g.id AND user_id <> ?) AS others_min_read,
              (SELECT COUNT(*) FROM messages
                WHERE group_id = g.id AND sender_id <> ? AND id > COALESCE(gm.last_read_message_id, 0) AND id NOT IN (SELECT message_id FROM message_hidden WHERE user_id = ?)) AS unread_count,
              m.id AS m_id, m.sender_id AS m_sender_id, su.name AS m_sender_name, m.text AS m_text,
              m.file_name AS m_file_name, m.file_type AS m_file_type, m.media_kind AS m_media_kind, m.created_at AS m_created_at,
              m.deleted_at AS m_deleted_at
       FROM group_members gm
       JOIN chat_groups g ON g.id = gm.group_id
       LEFT JOIN chat_settings cs ON cs.user_id = gm.user_id AND cs.chat_type = 'group' AND cs.chat_id = g.id
       LEFT JOIN disappearing_timers dt ON dt.group_id = g.id
       LEFT JOIN (
         SELECT group_id, MAX(id) AS id FROM messages
         WHERE group_id IN (SELECT group_id FROM group_members WHERE user_id = ?) AND id NOT IN (SELECT message_id FROM message_hidden WHERE user_id = ?)
         GROUP BY group_id
       ) latest ON latest.group_id = g.id
       LEFT JOIN messages m ON m.id = latest.id
       LEFT JOIN users su ON su.id = m.sender_id
       WHERE gm.user_id = ?
       ORDER BY COALESCE(m.created_at, g.created_at) DESC`,
      [me, me, me, me, me, me]
    );

    res.json(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        avatar_url: r.avatar_url,
        muted: Boolean(r.muted),
        archived: Boolean(r.archived),
        locked: Boolean(r.locked),
        ...pickSounds(r), // aa chat nu alag sound (null = default)
        disappear_seconds: Number(r.disappear_seconds) || 0,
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
              media_kind: r.m_media_kind || null,
              deleted_at: r.m_deleted_at,
              created_at: r.m_created_at,
            }
          : null,
      }))
    );
  } catch (err) {
    serverError(res, err);
  }
}

// POST /groups  { name, member_ids: [2, 5] }  -> navo group. Banavnar admin bane.
async function createGroup(req, res) {
  const me = req.user.id;
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const ids = Array.isArray(req.body?.member_ids) ? req.body.member_ids.map(Number) : [];
  const memberIds = [...new Set(ids.filter((id) => Number.isInteger(id) && id !== me))];

  if (!name || name.length > 100) return res.status(400).json({ error: 'Enter a group name (up to 100 characters)' });
  if (!memberIds.length) return res.status(400).json({ error: 'Select at least one member' });

  const conn = await db.getConnection();
  try {
    if (!(await allContacts(me, memberIds))) return res.status(403).json({ error: CONTACTS_ONLY });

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
    serverError(res, err);
  } finally {
    conn.release();
  }
}

// GET /groups/:id/messages?limit=&before=&from=  -> group na message (+ sender_name) ane members (+ kone kyan sudhi joyu)
async function getGroupMessages(req, res) {
  try {
    const me = req.user.id;
    const groupId = Number(req.params.id);
    if (!(await getMembership(groupId, me))) return res.status(403).json({ error: 'You are not in this group' });

    const messages = await loadMessages({ type: 'group', id: groupId }, me, historyRange(req.query));
    const [members] = await db.query(
      `SELECT u.id, u.username, u.name, u.avatar_url, gm.role, gm.last_read_message_id
       FROM group_members gm JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = ?
       ORDER BY gm.role = 'admin' DESC, u.name`,
      [groupId]
    );
    res.json({ messages, members });
  } catch (err) {
    serverError(res, err);
  }
}

// POST /groups/:id/leave  -> group chhodo. Chhello admin jaay to sauthi juno member admin bane.
// Koi j na rahe to group delete (ena message pan).
async function leaveGroup(req, res) {
  try {
    const me = req.user.id;
    const groupId = Number(req.params.id);
    const membership = await getMembership(groupId, me);
    if (!membership) return res.status(403).json({ error: 'You are not in this group' });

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
    serverError(res, err);
  }
}

// ---------- Admin na kaam ----------
// Admin che? nahi to 403
async function requireAdmin(req, res) {
  const groupId = Number(req.params.id);
  const membership = await getMembership(groupId, req.user.id);
  if (!membership) {
    res.status(403).json({ error: 'You are not in this group' });
    return null;
  }
  if (membership.role !== 'admin') {
    res.status(403).json({ error: 'Only admins can do this' });
    return null;
  }
  return groupId;
}

// Group na badha members ne kaho: list / members fari lavo
async function notifyGroup(req, groupId, extraUserIds = []) {
  const io = getIo(req);
  const [rows] = await db.query('SELECT user_id FROM group_members WHERE group_id = ?', [groupId]);
  for (const id of new Set([...rows.map((r) => r.user_id), ...extraUserIds])) io.to(`user_${id}`).emit('groups_changed');
  io.to(`group_${groupId}`).emit('group_members_changed', { group_id: groupId });
}

// PATCH /groups/:id { name } -> naam badlo (admin)
async function renameGroup(req, res) {
  try {
    const groupId = await requireAdmin(req, res);
    if (!groupId) return;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name || name.length > 100) return res.status(400).json({ error: 'Enter a group name (up to 100 characters)' });
    await db.query('UPDATE chat_groups SET name = ? WHERE id = ?', [name, groupId]);
    await notifyGroup(req, groupId);
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

// POST /groups/:id/avatar (form-data "file") -> group photo (admin). DELETE -> kadho
async function setGroupAvatar(req, res) {
  try {
    const groupId = await requireAdmin(req, res);
    if (!groupId) {
      if (req.file) await storage.remove(req.file.filename); // admin nathi -> upload thayeli photo kadhi nakho
      return;
    }
    const url = req.file ? `/uploads/${req.file.filename}` : null;
    if (req.method === 'POST' && !url) return res.status(400).json({ error: 'Select a photo' });
    await db.query('UPDATE chat_groups SET avatar_url = ? WHERE id = ?', [url, groupId]);
    await notifyGroup(req, groupId);
    res.json({ avatar_url: url });
  } catch (err) {
    serverError(res, err);
  }
}

// POST /groups/:id/members { member_ids: [..] } -> member umero (admin)
async function addMembers(req, res) {
  try {
    const groupId = await requireAdmin(req, res);
    if (!groupId) return;
    const ids = Array.isArray(req.body?.member_ids) ? [...new Set(req.body.member_ids.map(Number))] : [];
    const valid = ids.filter((id) => Number.isInteger(id));
    if (!valid.length) return res.status(400).json({ error: 'Select members' });
    if (!(await allContacts(req.user.id, valid))) return res.status(403).json({ error: CONTACTS_ONLY });

    await db.query('INSERT IGNORE INTO group_members (group_id, user_id, role) VALUES ?', [
      valid.map((id) => [groupId, id, 'member']),
    ]);
    const io = getIo(req);
    for (const id of valid) io.in(`user_${id}`).socketsJoin(`group_${groupId}`);
    await notifyGroup(req, groupId);
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

// DELETE /groups/:id/members/:userId -> member kadho (admin, potane nahi - e mate "leave")
async function removeMember(req, res) {
  try {
    const groupId = await requireAdmin(req, res);
    if (!groupId) return;
    const userId = Number(req.params.userId);
    if (userId === req.user.id) return res.status(400).json({ error: 'Use "Exit group" to remove yourself' });
    const [result] = await db.query('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', [groupId, userId]);
    if (!result.affectedRows) return res.status(404).json({ error: 'This user is not in the group' });

    getIo(req).in(`user_${userId}`).socketsLeave(`group_${groupId}`);
    await notifyGroup(req, groupId, [userId]);
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

// PATCH /groups/:id/members/:userId { role: 'admin' | 'member' } -> admin banavo / hatavo (admin)
async function setMemberRole(req, res) {
  try {
    const groupId = await requireAdmin(req, res);
    if (!groupId) return;
    const userId = Number(req.params.userId);
    const role = req.body?.role === 'admin' ? 'admin' : 'member';
    if (userId === req.user.id && role === 'member') {
      const [[admins]] = await db.query("SELECT COUNT(*) AS c FROM group_members WHERE group_id = ? AND role = 'admin'", [groupId]);
      if (admins.c <= 1) return res.status(400).json({ error: 'A group needs at least one admin' });
    }
    const [result] = await db.query('UPDATE group_members SET role = ? WHERE group_id = ? AND user_id = ?', [role, groupId, userId]);
    if (!result.affectedRows) return res.status(404).json({ error: 'This user is not in the group' });
    await notifyGroup(req, groupId);
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = {
  listGroups,
  createGroup,
  getGroupMessages,
  leaveGroup,
  getMembership,
  renameGroup,
  setGroupAvatar,
  addMembers,
  removeMember,
  setMemberRole,
};
