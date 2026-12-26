// SURAKSHA: socket par spam sathe bachav. Dar tab (socket) ane dar event mate "ketla vaar / ketla second".
// Vadhu thay to e event chupchap phenki devay (server par load nahi, bija ne spam nahi).
const LIMITS = {
  private_message: [20, 10], // 10 second ma 20 message
  group_message: [20, 10],
  edit_message: [20, 10],
  forward_message: [20, 10],
  create_poll: [5, 30], // 30 second ma 5 poll
  vote_poll: [30, 10],
  create_checklist: [5, 30],
  toggle_checklist_item: [40, 10],
  add_checklist_item: [20, 10],
  create_event: [5, 30],
  rsvp_event: [30, 10],
  typing: [40, 10],
  group_typing: [40, 10],
  'call:invite': [5, 30], // 30 second ma 5 call
  'call:group-join': [15, 30],
  'call:signal': [400, 10], // ICE ghana nana sandesh hoy
  'together:invite': [5, 30],
  'together:draw': [400, 10], // line doraati hoy tyare second ma ~20 tukda
  'together:pointer': [400, 10],
  default: [60, 10],
};

function socketRateLimit(socket) {
  const hits = new Map(); // event -> [samay...]
  return ([event], next) => {
    const [max, seconds] = LIMITS[event] || LIMITS.default;
    const now = Date.now();
    const recent = (hits.get(event) || []).filter((t) => now - t < seconds * 1000);
    if (recent.length >= max) {
      if (recent.length === max) console.warn(`⚠️ Rate limit: ${socket.user?.name} -> ${event}`);
      recent.push(now);
      hits.set(event, recent);
      return; // next() nahi = event phenki didho
    }
    recent.push(now);
    hits.set(event, recent);
    next();
  };
}

module.exports = { socketRateLimit };
