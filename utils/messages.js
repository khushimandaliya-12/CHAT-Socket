const db = require('../config/db').promise();
const { pollsFor } = require('./polls');
const { checklistsFor } = require('./checklists');
const { eventsFor } = require('./events');

// Message ne browser ma mokalva layak banavo. Badhe (history, navo message, edit...) aa j vaparvanu,
// jethi dar jagya e message no "aakar" ek sarkho rahe:
//   sender_name, reply_to { id, sender_id, sender_name, text, file_name, file_type, deleted },
//   media { kind: 'gif' | 'sticker', url, w, h } | null, reply_to.media_kind,
//   reactions [{ user_id, emoji }], forwarded (true/false), pinned_at/pinned_by,
//   link_preview { url, title, description, image, site }, starred (fakt history ma, "mane" mate)
// "Badha mate delete" thayelo hoy to text/file/reactions kadhi nakho.

// forUser = true hoy to "mara mate" na column umeray: starred ane remind_at (banne mate "?" = user id)
const selectSql = (forUser) => `
  SELECT ${forUser ? `EXISTS(SELECT 1 FROM message_stars s WHERE s.message_id = m.id AND s.user_id = ?) AS starred,
         (SELECT mr.remind_at FROM message_reminders mr WHERE mr.message_id = m.id AND mr.user_id = ?) AS remind_at,` : ''}
         m.id, m.sender_id, u.name AS sender_name, m.receiver_id, m.group_id, m.text,
         m.file_url, m.file_name, m.file_type, m.file_size, m.forwarded,
         m.delivered_at, m.seen_at, m.edited_at, m.deleted_at, m.created_at, m.expires_at,
         m.pinned_at, m.pinned_by, m.link_preview, m.view_once, m.viewed_at, m.silent, m.effect, m.is_auto_reply,
         m.media_kind, m.media_url, m.media_w, m.media_h,
         r.id AS r_id, r.sender_id AS r_sender_id, ru.name AS r_sender_name, r.text AS r_text,
         r.file_name AS r_file_name, r.file_type AS r_file_type, r.media_kind AS r_media_kind,
         r.deleted_at AS r_deleted_at
  FROM messages m
  JOIN users u ON u.id = m.sender_id
  LEFT JOIN messages r ON r.id = m.reply_to_id
  LEFT JOIN users ru ON ru.id = r.sender_id`;

// link_preview DB ma JSON lakhan tarike che
function parsePreview(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// extra = { reactions, poll, checklist, event } (alag table mathi, extrasFor)
function shape(row, { reactions = [], poll = null, checklist = null, event = null } = {}) {
  const deleted = Boolean(row.deleted_at);
  // View once: file no link KYAREY browser ne nahi (khali POST /messages/:id/view-once thi ek vaar)
  const viewOnce = Boolean(row.view_once);
  return {
    id: row.id,
    sender_id: row.sender_id,
    sender_name: row.sender_name,
    receiver_id: row.receiver_id,
    group_id: row.group_id,
    text: deleted ? '' : row.text,
    file_url: deleted || viewOnce ? null : row.file_url,
    file_name: deleted ? null : row.file_name,
    file_type: deleted ? null : row.file_type,
    file_size: deleted ? null : row.file_size,
    // GIF / sticker: delete thayo hoy ke media j na hoy to null
    media:
      deleted || !row.media_kind
        ? null
        : { kind: row.media_kind, url: row.media_url, w: row.media_w ?? null, h: row.media_h ?? null },
    forwarded: Boolean(row.forwarded),
    delivered_at: row.delivered_at,
    seen_at: row.seen_at,
    edited_at: row.edited_at,
    deleted_at: row.deleted_at,
    created_at: row.created_at,
    expires_at: row.expires_at, // disappearing: aa samay pachhi message bhunsase (null = kayam)
    pinned_at: deleted ? null : row.pinned_at,
    pinned_by: deleted ? null : row.pinned_by,
    link_preview: deleted ? null : parsePreview(row.link_preview),
    starred: Boolean(row.starred),
    reply_to:
      row.r_id && !deleted
        ? {
            id: row.r_id,
            sender_id: row.r_sender_id,
            sender_name: row.r_sender_name,
            text: row.r_deleted_at ? '' : row.r_text,
            file_name: row.r_deleted_at ? null : row.r_file_name,
            file_type: row.r_deleted_at ? null : row.r_file_type,
            media_kind: row.r_deleted_at ? null : row.r_media_kind || null,
            deleted: Boolean(row.r_deleted_at),
          }
        : null,
    reactions: deleted ? [] : reactions,
    poll: deleted ? null : poll, // group poll (utils/polls.js no aakar)
    checklist: deleted ? null : checklist, // group checklist (utils/checklists.js no aakar)
    event: deleted ? null : event, // group plan (utils/events.js no aakar)
    view_once: viewOnce,
    viewed_at: row.viewed_at || null, // view once photo kholayo e samay
    silent: Boolean(row.silent), // samne vala ne notification nahi
    effect: deleted ? null : row.effect || null, // 🎉 aakhi screen animation (utils/effects.js)
    auto_reply: Boolean(row.is_auto_reply), // 🤖 status mathi jate gayelo javab
    remind_at: row.remind_at || null, // mane yaad apavvanu (fakt history ma, "mane" mate)
  };
}

// Message ids na reactions: { messageId: [{ user_id, emoji }] }
async function reactionsFor(ids) {
  if (!ids.length) return {};
  const [rows] = await db.query(
    'SELECT message_id, user_id, emoji FROM message_reactions WHERE message_id IN (?) ORDER BY created_at, id',
    [ids]
  );
  const map = {};
  for (const r of rows) (map[r.message_id] ||= []).push({ user_id: r.user_id, emoji: r.emoji });
  return map;
}

// Message ids na reactions + poll + checklist + event ek sathe -> (id) => { reactions, poll, checklist, event }
async function extrasFor(ids) {
  const [reactions, polls, checklists, events] = await Promise.all([
    reactionsFor(ids),
    pollsFor(ids),
    checklistsFor(ids),
    eventsFor(ids),
  ]);
  return (id) => ({
    reactions: reactions[id] || [],
    poll: polls[id] || null,
    checklist: checklists[id] || null,
    event: events[id] || null,
  });
}

// where = "m.group_id = ?" jevu, me = je user mate (eno "mara mate delete" vala na aave)
async function loadMessages(where, params, me) {
  const [rows] = await db.query(
    `${selectSql(true)}
     WHERE (${where})
       AND m.id NOT IN (SELECT message_id FROM message_hidden WHERE user_id = ?)
       AND (m.expires_at IS NULL OR m.expires_at > NOW()) -- samay puro: sweeper kadhe te pehla pan na batavo
     ORDER BY m.created_at, m.id`,
    [me, me, ...params, me]
  );
  const extras = await extrasFor(rows.map((r) => r.id));
  return rows.map((r) => shape(r, extras(r.id)));
}

// Ek message (badha mate same, etle hidden check nathi)
async function loadMessage(id) {
  const [rows] = await db.query(`${selectSql(false)} WHERE m.id = ?`, [id]);
  if (!rows.length) return null;
  const extras = await extrasFor([id]);
  return shape(rows[0], extras(id));
}

// Aa user aa message jovano adhikar dharave che? (private: sender/receiver, group: member)
async function canAccess(message, userId) {
  if (!message) return false;
  if (message.group_id) {
    const [rows] = await db.query('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [
      message.group_id,
      userId,
    ]);
    return rows.length > 0;
  }
  return message.sender_id === userId || message.receiver_id === userId;
}

// Aa message jemne dekhay e badha na socket room (group room, athva banne user na room)
function roomsOf(message) {
  return message.group_id
    ? [`group_${message.group_id}`]
    : [`user_${message.sender_id}`, `user_${message.receiver_id}`];
}

// Banne mathi koi e bija ne block karyo che? (private message / typing / forward rokva)
async function isBlocked(userA, userB) {
  const [rows] = await db.query(
    'SELECT 1 FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1',
    [userA, userB, userB, userA]
  );
  return rows.length > 0;
}

module.exports = { loadMessages, loadMessage, canAccess, roomsOf, isBlocked };
