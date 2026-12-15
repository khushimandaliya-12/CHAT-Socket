const db = require('../config/db').promise();

// ---------- Group plan / event ----------
// Event ek message sathe jodayelu che (events.message_id). Browser ne aa aakar ma jaay:
//   { id, title, location, starts_at, rsvps: [{ user_id, status: 'going' | 'maybe' | 'no' }] }
const RSVP = ['going', 'maybe', 'no'];
const MAX_TITLE = 150;
const MAX_LOCATION = 200;
const MAX_AHEAD_DAYS = 365;

// Message ids na event: { messageId: event }
async function eventsFor(messageIds) {
  if (!messageIds.length) return {};
  const [events] = await db.query('SELECT id, message_id, title, location, starts_at FROM events WHERE message_id IN (?)', [
    messageIds,
  ]);
  if (!events.length) return {};
  const [rsvps] = await db.query('SELECT event_id, user_id, status FROM event_rsvps WHERE event_id IN (?) ORDER BY updated_at, id', [
    events.map((e) => e.id),
  ]);
  const map = {};
  for (const e of events) {
    map[e.message_id] = {
      id: e.id,
      title: e.title,
      location: e.location,
      starts_at: e.starts_at,
      rsvps: rsvps.filter((r) => r.event_id === e.id).map(({ user_id, status }) => ({ user_id, status })),
    };
  }
  return map;
}

// Browser e mokalelo plan saaf karo. delay = ketla second pachhi (SQL ma NOW() thi gannay). Khoto hoy to { error }.
function cleanEvent({ title, location, starts_at }) {
  const t = typeof title === 'string' ? title.trim().slice(0, MAX_TITLE) : '';
  if (!t) return { error: 'Plan title is required' };
  const loc = typeof location === 'string' ? location.trim().slice(0, MAX_LOCATION) : '';
  const delay = Math.round((Date.parse(starts_at) - Date.now()) / 1000);
  if (!Number.isFinite(delay) || delay < 60) return { error: 'Pick a time at least 1 minute from now' };
  if (delay > MAX_AHEAD_DAYS * 24 * 3600) return { error: `Pick a time within ${MAX_AHEAD_DAYS} days` };
  return { title: t, location: loc || null, delay };
}

module.exports = { eventsFor, cleanEvent, RSVP };
