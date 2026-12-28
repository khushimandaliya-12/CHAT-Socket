// ======================================================================
//  Saheli drawing board (fakt server ni memory ma): "Draw together" ane "Draw and guess" ramat.
//  Browser thi aavelu kashu sidhu nathi manatu, etle "clean..." khotu hoy to null aape.
// ======================================================================
const BOARD_SIZE = 1000; // board = 1000 x 1000 (frontend: utils/board.js). Phone / laptop banne ma sarkhu
const MAX_BATCH = 400; // ek sandesh ma vadhu ma vadhu ketla ank (x, y, x, y ...)
const MAX_BOARD = 200000; // aakha board ma ketla ank (server ni memory na bharai jay)
const STROKE_COST = 20; // khali tapka-tapka thi pan board anant na thay

const isNumberIn = (n, min, max) => typeof n === 'number' && n >= min && n <= max; // NaN / Infinity pan bandh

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

const boardView = ({ epoch, strokes }) => ({ epoch, strokes: [...strokes.values()] });

module.exports = { isNumberIn, createBoard, boardView, cleanPoint, cleanStroke, addStroke, removeStroke, clearBoard };
