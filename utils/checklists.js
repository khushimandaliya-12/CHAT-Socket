const db = require('../config/db').promise();

// ---------- Group checklist ----------
// Checklist ek message sathe jodayelu che (checklists.message_id). Browser ne aa aakar ma jaay:
//   { id, title, items: [{ id, text, added_by, done_by, done_at }] }
const MAX_ITEMS = 50;
const MAX_TITLE = 200;
const MAX_ITEM_TEXT = 200;

// Message ids na checklist: { messageId: checklist }
async function checklistsFor(messageIds) {
  if (!messageIds.length) return {};
  const [lists] = await db.query('SELECT id, message_id, title FROM checklists WHERE message_id IN (?)', [messageIds]);
  if (!lists.length) return {};

  const [items] = await db.query(
    `SELECT id, checklist_id, text, added_by, done_by, done_at FROM checklist_items
     WHERE checklist_id IN (?) ORDER BY position, id`,
    [lists.map((l) => l.id)]
  );
  const map = {};
  for (const l of lists) {
    map[l.message_id] = {
      id: l.id,
      title: l.title,
      items: items
        .filter((i) => i.checklist_id === l.id)
        .map(({ id, text, added_by, done_by, done_at }) => ({ id, text, added_by, done_by, done_at })),
    };
  }
  return map;
}

const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// Browser e mokalelu checklist saaf karo. Khotu hoy to { error }.
function cleanChecklist({ title, items }) {
  const t = cleanText(title, MAX_TITLE);
  if (!t) return { error: 'Checklist title is required' };
  const list = (Array.isArray(items) ? items : []).map((i) => cleanText(i, MAX_ITEM_TEXT)).filter(Boolean);
  if (!list.length) return { error: 'Add at least 1 item' };
  if (list.length > MAX_ITEMS) return { error: `Max ${MAX_ITEMS} items` };
  return { title: t, items: list };
}

module.exports = { checklistsFor, cleanChecklist, cleanText, MAX_ITEMS, MAX_ITEM_TEXT };
