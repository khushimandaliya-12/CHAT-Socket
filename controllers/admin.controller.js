const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { serverError } = require('../utils/http');
const db = require('../config/db').promise();
const { UPLOAD_DIR } = require('../middleware/upload');
const { loadMessage } = require('../utils/messages');
const { deleteForEveryone } = require('../utils/deleteMessage');
const { hashPassword } = require('../utils/password');
const { clearAttempts } = require('../utils/loginLock');
const { logActivity, ipOf } = require('../utils/activity');
const { getSettings, updateSettings, MAX_UPLOAD_MB } = require('../utils/settings');

// Admin panel na badha kaam. routes/admin.routes.js ma requireAuth + requireAdmin pachhi j aave.
// Dhyan: admin lokona private message NATHI vanchi shakto; fakt report thayelo message j dekhay.

const io = (req) => req.app.get('io');
const log = (req, action, detail) => logActivity({ userId: req.user.id, action, detail, ip: ipOf(req) });
const idParam = (req) => {
  const id = Number(req.params.id);
  return Number.isInteger(id) ? id : null;
};
// Atyare online users na id (socket room "user_5")
const onlineIds = (req) =>
  new Set(
    [...io(req).sockets.adapter.rooms.keys()].map((r) => r.match(/^user_(\d+)$/)?.[1]).filter(Boolean).map(Number)
  );
// Uploads folder ni files: [{ name, size, mtime }]
const uploadFiles = () =>
  fs.existsSync(UPLOAD_DIR)
    ? fs
        .readdirSync(UPLOAD_DIR)
        .map((name) => ({ name, stat: fs.statSync(path.join(UPLOAD_DIR, name)) }))
        .filter((f) => f.stat.isFile())
        .map((f) => ({ name: f.name, size: f.stat.size, mtime: f.stat.mtime }))
    : [];

// ---------- 1) Dashboard ----------
// GET /admin/stats
async function stats(req, res) {
  try {
    const [[counts]] = await db.query(
      `SELECT (SELECT COUNT(*) FROM users) AS users,
              (SELECT COUNT(*) FROM users WHERE DATE(created_at) = CURDATE()) AS new_users_today,
              (SELECT COUNT(*) FROM chat_groups) AS groups_count,
              (SELECT COUNT(*) FROM messages WHERE DATE(created_at) = CURDATE()) AS messages_today,
              (SELECT COUNT(*) FROM message_reports WHERE status = 'open') AS open_reports`
    );
    // Chhella 7 divas (aaj sahit) na message, khali divas 0
    const [rows] = await db.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, COUNT(*) AS count FROM messages
       WHERE created_at >= CURDATE() - INTERVAL 6 DAY GROUP BY day`
    );
    const byDay = Object.fromEntries(rows.map((r) => [r.day, Number(r.count)]));
    const [[{ today }]] = await db.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today");
    const last7 = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(`${today}T00:00:00`);
      d.setDate(d.getDate() - (6 - i));
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return { day, count: byDay[day] || 0 };
    });

    const files = uploadFiles();
    res.json({
      users: Number(counts.users),
      online: onlineIds(req).size,
      new_users_today: Number(counts.new_users_today),
      groups: Number(counts.groups_count),
      messages_today: Number(counts.messages_today),
      open_reports: Number(counts.open_reports),
      storage_bytes: files.reduce((sum, f) => sum + f.size, 0),
      file_count: files.length,
      messages_last_7_days: last7,
    });
  } catch (err) {
    serverError(res, err);
  }
}

// ---------- 2) Users ----------
// GET /admin/users?q=naam / username / email
async function listUsers(req, res) {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const [rows] = await db.query(
      `SELECT u.id, u.username, u.name, u.email, u.role, u.avatar_url, u.created_at, u.last_seen, u.banned_at,
              COALESCE(u.locked_until > NOW(), 0) AS locked,
              (SELECT COUNT(*) FROM messages m WHERE m.sender_id = u.id) AS message_count
       FROM users u ${q ? 'WHERE u.name LIKE ? OR u.username LIKE ? OR u.email LIKE ?' : ''}
       ORDER BY u.created_at DESC LIMIT 500`,
      q ? Array(3).fill(`%${q.replace(/[%_\\]/g, '\\$&')}%`) : []
    );
    const online = onlineIds(req);
    res.json(rows.map((r) => ({ ...r, locked: Boolean(r.locked), message_count: Number(r.message_count), online: online.has(r.id) })));
  } catch (err) {
    serverError(res, err);
  }
}

// Potane ban / admin mathi kadhvu nahi (panel mathi bahar thai jaay)
const notSelf = (req, res, id) => {
  if (id !== req.user.id) return true;
  res.status(400).json({ error: "You can't do this to your own account" });
  return false;
};

// User na badha device bandh: token_version vadharo ane chalu socket todi nakho
async function kickUser(req, id) {
  await db.query('UPDATE users SET token_version = token_version + 1 WHERE id = ?', [id]);
  io(req).in(`user_${id}`).disconnectSockets(true);
}

const userName = async (id) => (await db.query('SELECT name FROM users WHERE id = ?', [id]))[0][0]?.name;

// POST /admin/users/:id/ban  ane  /unban
async function setBan(req, res) {
  try {
    const id = idParam(req);
    const banned = req.path.endsWith('/ban');
    if (!id || !notSelf(req, res, id)) return;
    const name = await userName(id);
    if (!name) return res.status(404).json({ error: 'User not found' });
    await db.query('UPDATE users SET banned_at = ? WHERE id = ?', [banned ? new Date() : null, id]);
    if (banned) await kickUser(req, id);
    log(req, banned ? 'ban' : 'unban', name);
    res.json({ ok: true, banned });
  } catch (err) {
    serverError(res, err);
  }
}

// POST /admin/users/:id/logout-all
async function logoutUser(req, res) {
  try {
    const id = idParam(req);
    const name = id && (await userName(id));
    if (!name) return res.status(404).json({ error: 'User not found' });
    await kickUser(req, id);
    log(req, 'force_logout', name);
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

// POST /admin/users/:id/reset-password -> navo kamchalau password (EK J VAAR batavay), badha device logout
async function resetPassword(req, res) {
  try {
    const id = idParam(req);
    const name = id && (await userName(id));
    if (!name) return res.status(404).json({ error: 'User not found' });
    const temp = crypto.randomBytes(9).toString('base64url').slice(0, 12); // 12 akshar, andaj na aave
    await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [await hashPassword(temp), id]);
    await clearAttempts(id); // account lock hoy to khuli jaay
    await kickUser(req, id);
    log(req, 'reset_password', name);
    res.json({ temp_password: temp });
  } catch (err) {
    serverError(res, err);
  }
}

// PATCH /admin/users/:id/role { role: 'admin' | 'user' }
async function setRole(req, res) {
  try {
    const id = idParam(req);
    const role = req.body?.role;
    if (!id || !['admin', 'user'].includes(role)) return res.status(400).json({ error: 'Invalid role' });
    if (!notSelf(req, res, id)) return;
    const name = await userName(id);
    if (!name) return res.status(404).json({ error: 'User not found' });
    await db.query('UPDATE users SET role = ? WHERE id = ?', [role, id]);
    log(req, role === 'admin' ? 'make_admin' : 'remove_admin', name);
    res.json({ ok: true, role });
  } catch (err) {
    serverError(res, err);
  }
}

// ---------- 3) Groups ----------
// GET /admin/groups
async function listGroups(req, res) {
  try {
    const [rows] = await db.query(
      `SELECT g.id, g.name, g.avatar_url, g.created_at, u.name AS created_by_name,
              (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
              (SELECT COUNT(*) FROM messages m WHERE m.group_id = g.id) AS message_count,
              (SELECT MAX(created_at) FROM messages m WHERE m.group_id = g.id) AS last_message_at
       FROM chat_groups g LEFT JOIN users u ON u.id = g.created_by
       ORDER BY last_message_at IS NULL, last_message_at DESC, g.created_at DESC`
    );
    res.json(rows.map((r) => ({ ...r, member_count: Number(r.member_count), message_count: Number(r.message_count) })));
  } catch (err) {
    serverError(res, err);
  }
}

// DELETE /admin/groups/:id -> group, members, message (CASCADE). Members ne list taji karva kaho.
async function deleteGroup(req, res) {
  try {
    const id = idParam(req);
    const [[group]] = await db.query('SELECT name FROM chat_groups WHERE id = ?', [id]);
    if (!group) return res.status(404).json({ error: 'Group not found' });
    const [members] = await db.query('SELECT user_id FROM group_members WHERE group_id = ?', [id]);
    await db.query('DELETE FROM chat_groups WHERE id = ?', [id]);
    members.forEach((m) => io(req).to(`user_${m.user_id}`).emit('groups_changed'));
    log(req, 'delete_group', group.name);
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

// ---------- 4) Reports ----------
// GET /admin/reports?status=open|resolved|dismissed
async function listReports(req, res) {
  try {
    const status = ['open', 'resolved', 'dismissed'].includes(req.query.status) ? req.query.status : 'open';
    const [rows] = await db.query(
      `SELECT r.id, r.reason, r.status, r.created_at, r.resolved_at,
              r.message_id, m.text, m.file_name, m.file_type, m.media_kind, m.deleted_at, m.group_id, m.created_at AS message_at,
              s.id AS sender_id, s.name AS sender_name, s.banned_at AS sender_banned,
              rp.name AS reporter_name, g.name AS group_name, rb.name AS resolved_by_name
       FROM message_reports r
       JOIN messages m ON m.id = r.message_id
       JOIN users s ON s.id = m.sender_id
       JOIN users rp ON rp.id = r.reporter_id
       LEFT JOIN chat_groups g ON g.id = m.group_id
       LEFT JOIN users rb ON rb.id = r.resolved_by
       WHERE r.status = ? ORDER BY r.created_at DESC LIMIT 300`,
      [status]
    );
    res.json(rows);
  } catch (err) {
    serverError(res, err);
  }
}

// POST /admin/reports/:id/resolve { action: 'delete_message' | 'ban_sender' | 'delete_and_ban' | 'dismiss' }
async function resolveReport(req, res) {
  try {
    const id = idParam(req);
    const action = req.body?.action;
    if (!['delete_message', 'ban_sender', 'delete_and_ban', 'dismiss'].includes(action)) {
      return res.status(400).json({ error: 'Invalid action' });
    }
    const [[report]] = await db.query("SELECT message_id FROM message_reports WHERE id = ? AND status = 'open'", [id]);
    if (!report) return res.status(404).json({ error: 'Report not found or already handled' });
    const message = await loadMessage(report.message_id);

    if (action === 'delete_message' || action === 'delete_and_ban') {
      await deleteForEveryone(io(req), message);
      log(req, 'delete_reported_message', `#${message.id} by ${message.sender_name}`);
    }
    if ((action === 'ban_sender' || action === 'delete_and_ban') && message.sender_id !== req.user.id) {
      await db.query('UPDATE users SET banned_at = NOW() WHERE id = ?', [message.sender_id]);
      await kickUser(req, message.sender_id);
      log(req, 'ban', `${message.sender_name} (report)`);
    }
    // Aa message na badha khula report ek sathe bandh
    const status = action === 'dismiss' ? 'dismissed' : 'resolved';
    await db.query(
      "UPDATE message_reports SET status = ?, resolved_by = ?, resolved_at = NOW() WHERE message_id = ? AND status = 'open'",
      [status, req.user.id, report.message_id]
    );
    if (action === 'dismiss') log(req, 'dismiss_report', `#${report.message_id}`);
    res.json({ ok: true, status });
  } catch (err) {
    serverError(res, err);
  }
}

// ---------- 5) Announcement ----------
// POST /admin/announcement { text, level: 'info' | 'warning' } -> juni bandh, navi badha ne turant
async function createAnnouncement(req, res) {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 300) : '';
    if (!text) return res.status(400).json({ error: 'Write the announcement' });
    const level = req.body?.level === 'warning' ? 'warning' : 'info';
    await db.query('UPDATE announcements SET active = 0 WHERE active = 1');
    const [r] = await db.query('INSERT INTO announcements (text, level, created_by) VALUES (?, ?, ?)', [text, level, req.user.id]);
    const announcement = { id: r.insertId, text, level };
    io(req).emit('announcement', announcement);
    log(req, 'announcement', text);
    res.status(201).json(announcement);
  } catch (err) {
    serverError(res, err);
  }
}

// DELETE /admin/announcement -> patti badha mathi kadho
async function clearAnnouncement(req, res) {
  try {
    await db.query('UPDATE announcements SET active = 0 WHERE active = 1');
    io(req).emit('announcement', null);
    log(req, 'clear_announcement');
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

// ---------- 6) Files ----------
// Koi jagya e vaparati files (message, sticker, profile / group photo)
async function usedFileNames() {
  const [rows] = await db.query(
    `SELECT file_url AS url FROM messages WHERE file_url IS NOT NULL
     UNION SELECT media_url FROM messages WHERE media_url LIKE '/uploads/%'
     UNION SELECT file_url FROM user_stickers
     UNION SELECT avatar_url FROM users WHERE avatar_url IS NOT NULL
     UNION SELECT avatar_url FROM chat_groups WHERE avatar_url IS NOT NULL`
  );
  return new Set(rows.map((r) => String(r.url).replace('/uploads/', '')));
}

const CLEANUP_MIN_AGE_MS = 24 * 3600 * 1000; // haju mokali na hoy evi navi file (1 divas thi navi) nahi

// GET /admin/files -> moti file pehla, vaparay che ke nahi sathe
async function listFiles(req, res) {
  try {
    const used = await usedFileNames();
    const files = uploadFiles()
      .map((f) => ({ ...f, used: used.has(f.name) }))
      .sort((a, b) => b.size - a.size);
    const unused = files.filter((f) => !f.used && Date.now() - new Date(f.mtime).getTime() > CLEANUP_MIN_AGE_MS);
    res.json({
      total_bytes: files.reduce((s, f) => s + f.size, 0),
      unused_count: unused.length,
      unused_bytes: unused.reduce((s, f) => s + f.size, 0),
      files: files.slice(0, 300),
    });
  } catch (err) {
    serverError(res, err);
  }
}

// POST /admin/files/cleanup -> koi jagya e na vaparati ane 1 divas thi juni files bhunso
async function cleanupFiles(req, res) {
  try {
    const used = await usedFileNames();
    let count = 0;
    let bytes = 0;
    for (const f of uploadFiles()) {
      if (used.has(f.name) || Date.now() - new Date(f.mtime).getTime() <= CLEANUP_MIN_AGE_MS) continue;
      fs.unlinkSync(path.join(UPLOAD_DIR, f.name));
      count += 1;
      bytes += f.size;
    }
    log(req, 'file_cleanup', `${count} files, ${(bytes / 1048576).toFixed(1)} MB`);
    res.json({ deleted: count, freed_bytes: bytes });
  } catch (err) {
    serverError(res, err);
  }
}

// ---------- 7) Activity log ----------
// GET /admin/logs?action=login
async function listLogs(req, res) {
  try {
    const action = typeof req.query.action === 'string' ? req.query.action.slice(0, 40) : '';
    const [rows] = await db.query(
      `SELECT l.id, l.action, l.detail, l.ip, l.created_at, u.name AS user_name
       FROM activity_logs l LEFT JOIN users u ON u.id = l.user_id
       ${action ? 'WHERE l.action = ?' : ''}
       ORDER BY l.created_at DESC, l.id DESC LIMIT 300`,
      action ? [action] : []
    );
    res.json(rows);
  } catch (err) {
    serverError(res, err);
  }
}

// ---------- 8) Settings ----------
// GET /admin/settings
async function getAppSettings(req, res) {
  try {
    res.json({ ...(await getSettings()), max_upload_limit_mb: MAX_UPLOAD_MB });
  } catch (err) {
    serverError(res, err);
  }
}

// PUT /admin/settings { registration_open?, max_file_size_mb? }
async function saveAppSettings(req, res) {
  try {
    const result = await updateSettings(req.body || {});
    if (result.error) return res.status(400).json({ error: result.error });
    log(req, 'settings', JSON.stringify(req.body));
    res.json({ ...result.settings, max_upload_limit_mb: MAX_UPLOAD_MB });
  } catch (err) {
    serverError(res, err);
  }
}

module.exports = {
  stats,
  listUsers,
  setBan,
  logoutUser,
  resetPassword,
  setRole,
  listGroups,
  deleteGroup,
  listReports,
  resolveReport,
  createAnnouncement,
  clearAnnouncement,
  listFiles,
  cleanupFiles,
  listLogs,
  getAppSettings,
  saveAppSettings,
};
