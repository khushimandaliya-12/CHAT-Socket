// ======================================================================
//  "Saathe" (Together) session: be jan ek saathe dore ('draw'), YouTube juve ('watch') ke rame ('game').
//  Badhu fakt server ni memory ma (DB nahi): session puru etle bhunsai jay.
//
//  Ahi fakt data ane tapas. Socket na event: socket/togetherHandlers.js
//  Browser thi aavelu kashu sidhu nathi manatu, etle dar "clean..." function khotu hoy to null aape.
// ======================================================================
const { createGame, gameView } = require('./games');

const KINDS = ['draw', 'watch', 'game'];
const BOARD_SIZE = 1000; // board = 1000 x 1000 (frontend: utils/board.js). Phone / laptop banne ma sarkhu
const MAX_BATCH = 400; // ek sandesh ma vadhu ma vadhu ketla ank (x, y, x, y ...)
const MAX_BOARD = 200000; // aakha board ma ketla ank (server ni memory na bharai jay)
const STROKE_COST = 20; // khali tapka-tapka thi pan board anant na thay
const MAX_VIDEO_SECONDS = 24 * 60 * 60;

const isNumberIn = (n, min, max) => typeof n === 'number' && n >= min && n <= max; // NaN / Infinity pan bandh

// ---------- Board ----------
// strokes = Map(id -> { id, by, color, size, points }). epoch = board ketli vaar saaf thayu.
const createBoard = () => ({ epoch: 0, used: 0, strokes: new Map() });

function cleanPoint(point) {
  if (!isNumberIn(point?.x, 0, BOARD_SIZE) || !isNumberIn(point?.y, 0, BOARD_SIZE)) return null;
  return { x: Math.round(point.x), y: Math.round(point.y) };
}

function cleanStroke({ id, color, size, points }, by) {
  if (typeof id !== 'string' || !/^[\w-]{1,40}$/.test(id)) return null;
  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color) || !isNumberIn(size, 1, 60)) return null;
  if (!Array.isArray(points) || !points.length || points.length % 2 || points.length > MAX_BATCH) return null;
  if (!points.every((n) => isNumberIn(n, 0, BOARD_SIZE))) return null;
  return { id, by, color, size, points: points.map(Math.round) };
}

// Line no navo tukdo umero (line doraati hoy tem tukda aave). 'ok' | 'full' | 'ignored'
function addStroke(board, part) {
  const existing = board.strokes.get(part.id);
  if (existing && existing.by !== part.by) return 'ignored'; // bija ni line ma umeri na shakay
  const cost = part.points.length + (existing ? 0 : STROKE_COST);
  if (board.used + cost > MAX_BOARD) return 'full';
  board.used += cost;
  if (existing) existing.points.push(...part.points);
  else board.strokes.set(part.id, { ...part, points: [...part.points] });
  return 'ok';
}

// Fakt potani line pachhi khechi shakay
function removeStroke(board, id, by) {
  const stroke = board.strokes.get(id);
  if (stroke?.by !== by) return false;
  board.used -= stroke.points.length + STROKE_COST;
  return board.strokes.delete(id);
}

function clearBoard(board) {
  board.epoch += 1;
  board.used = 0;
  board.strokes.clear();
}

// ---------- Video ----------
// position = "at" samaye video kai second par hati. Chalu hoy to haal ni second = position + vitelo samay.
const createVideo = (videoId = null) => ({ videoId, playing: Boolean(videoId), position: 0, at: Date.now() });

const cleanVideoId = (id) => (typeof id === 'string' && /^[\w-]{11}$/.test(id) ? id : null);

function cleanPlayback({ playing, position }) {
  if (typeof playing !== 'boolean' || !isNumberIn(position, 0, MAX_VIDEO_SECONDS)) return null;
  return { playing, position };
}

// Browser ne mokalva: position = ATYARE ni second (browser ni ghadiyal khoti hoy to pan chale)
function videoNow({ videoId, playing, position, at }) {
  return { videoId, playing, position: playing ? position + (Date.now() - at) / 1000 : position };
}

// ---------- Session ----------
let lastId = 0;

// host = jene bolavya, guest = jene aamantran malyu. sockets = kayo tab session ma che { userId: socketId }
function createSession(kind, host, guest) {
  lastId += 1;
  return {
    id: `${Date.now().toString(36)}-${lastId}`,
    kind,
    host, // { id, name }
    guest,
    joined: false, // guest aavyo?
    sockets: new Map(),
    timers: new Map(), // { userId: "pachho aave eni raah" }, 'invite' = javab ni raah
    board: createBoard(),
    video: createVideo(),
    game: createGame([host.id, guest.id]),
  };
}

const otherOf = (session, userId) => (session.host.id === userId ? session.guest : session.host);

const CONTENT = {
  draw: ({ board }) => ({ board: { epoch: board.epoch, strokes: [...board.strokes.values()] } }),
  watch: ({ video }) => ({ video: videoNow(video) }),
  game: ({ game }, me) => ({ game: gameView(game, me) }),
};

// Session nu haal nu puru chitra (jodaav tyare ke refresh pachhi)
function snapshot(session, me) {
  const peer = otherOf(session, me);
  return {
    id: session.id,
    kind: session.kind,
    peer,
    joined: session.joined,
    peerAway: session.joined && !session.sockets.has(peer.id),
    ...CONTENT[session.kind](session, me),
  };
}

module.exports = {
  KINDS,
  cleanPoint,
  cleanStroke,
  addStroke,
  removeStroke,
  clearBoard,
  createVideo,
  cleanVideoId,
  cleanPlayback,
  videoNow,
  createSession,
  otherOf,
  snapshot,
};
