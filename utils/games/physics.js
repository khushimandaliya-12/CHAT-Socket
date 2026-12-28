// ======================================================================
//  Gol vastu (kukri, ball, pin) nu athdavvu: Carrom, 8 Ball Pool ane Bowling aa j vapre.
//  Aakho shot server ek saathe gani nakhe, ane browser ne "frames" mokle: banne ne bilkul sarkhu dekhay.
//
//  discs = [{ x, y, vx, vy, r, m }]. simulate enaa x / y badle ane pachhu aape:
//    frames = dar 1/30 second [kai disc, x, y, kai disc, x, y ...] (fakt je hali)
//    events = [frame, 'hit' | 'wall' | 'pot', kai disc, jor 0..9] (awaaj mate)
//    potted = khada ma gayela disc na number, kram thi
//    contacts = [a, b] pehli vaar kon kone adyu, kram thi
// ======================================================================
const STEPS_PER_SECOND = 240;
const STEPS_PER_FRAME = 8;
const STEP = 1 / STEPS_PER_SECOND;
const LOUD = 1200; // aatli zadap = sauthi motu athdavvu

function collide(a, b, bounce) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const distance = Math.hypot(dx, dy) || 0.001;
  const overlap = a.r + b.r - distance;
  if (overlap <= 0) return 0;
  const [nx, ny] = [dx / distance, dy / distance];
  const mass = a.m + b.m;
  a.x -= (nx * overlap * b.m) / mass;
  a.y -= (ny * overlap * b.m) / mass;
  b.x += (nx * overlap * a.m) / mass;
  b.y += (ny * overlap * a.m) / mass;
  const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (closing <= 0) return 0;
  const push = ((1 + bounce) * closing) / mass;
  a.vx -= push * b.m * nx;
  a.vy -= push * b.m * ny;
  b.vx += push * a.m * nx;
  b.vy += push * a.m * ny;
  return closing;
}

// Bharelu table: width x height, charey baju diwal. walls: false = diwal nathi.
//   pockets = [{ x, y, r, side }], side = vachla khada: diwal ne ghasai ne jati ball na pade
//   onStep(discs, step) = game nu potanu (jem ke bowling ball no valank)
function simulate(discs, { width, height, friction, bounce, wallBounce = 0, walls = true, pockets = [], maxSeconds = 12, onStep }) {
  const frames = [];
  const events = [];
  const potted = [];
  const contacts = [];
  const seen = discs.map(({ x, y }) => [Math.round(x), Math.round(y)]);
  const gone = new Set();
  const note = (kind, i, speed) => events.push([frames.length, kind, i, Math.min(9, Math.round((speed / LOUD) * 9))]);

  const bounceOffWalls = (d, i) => {
    for (const [axis, speed, size] of [['x', 'vx', width], ['y', 'vy', height]]) {
      const low = d[axis] < d.r;
      if (!low && d[axis] <= size - d.r) continue;
      d[axis] = low ? d.r : size - d.r;
      if (low ? d[speed] < 0 : d[speed] > 0) {
        note('wall', i, Math.abs(d[speed]));
        d[speed] *= -wallBounce;
      }
    }
  };
  const inPocket = (d) =>
    pockets.some((p) => Math.hypot(d.x - p.x, d.y - p.y) < p.r && (!p.side || Math.abs(d.vy) > 0.35 * Math.abs(d.vx)));

  for (let step = 0; step < maxSeconds * STEPS_PER_SECOND; step += 1) {
    let moving = false;
    discs.forEach((d, i) => {
      if (gone.has(i)) return;
      const speed = Math.hypot(d.vx, d.vy);
      if (!speed) return;
      const slower = Math.max(0, speed - (d.friction ?? friction) * STEP) / speed;
      d.vx *= slower;
      d.vy *= slower;
      if (slower) moving = true;
      d.x += d.vx * STEP;
      d.y += d.vy * STEP;
    });
    onStep?.(discs, step);

    for (let a = 0; a < discs.length; a += 1) {
      if (gone.has(a)) continue;
      for (let b = a + 1; b < discs.length; b += 1) {
        if (gone.has(b) || (!discs[a].vx && !discs[a].vy && !discs[b].vx && !discs[b].vy)) continue;
        const force = collide(discs[a], discs[b], bounce);
        if (!force) continue;
        contacts.push([a, b]);
        if (force > 40) note('hit', b, force);
      }
    }
    discs.forEach((d, i) => {
      if (gone.has(i) || (!d.vx && !d.vy)) return;
      if (inPocket(d)) {
        gone.add(i);
        potted.push(i);
        note('pot', i, LOUD);
        return;
      }
      if (walls) bounceOffWalls(d, i);
    });

    if (step % STEPS_PER_FRAME === STEPS_PER_FRAME - 1 || !moving) {
      const frame = [];
      discs.forEach((d, i) => {
        const [x, y] = [Math.round(d.x), Math.round(d.y)];
        if (x === seen[i][0] && y === seen[i][1]) return;
        seen[i] = [x, y];
        frame.push(i, x, y);
      });
      frames.push(frame);
    }
    if (!moving) break;
  }
  return { frames, events, potted, contacts };
}

const isFree = (discs, spot, gap = 0) => discs.every((d) => Math.hypot(d.x - spot.x, d.y - spot.y) >= d.r + spot.r + gap);

// (x, y) ni sauthi najik ni khali jagya
function freeSpot(discs, { x, y, r }) {
  for (let ring = 0; ; ring += 1) {
    for (let i = 0; i < Math.max(1, ring * 6); i += 1) {
      const angle = (i / Math.max(1, ring * 6)) * Math.PI * 2;
      const spot = { x: x + Math.cos(angle) * ring * r, y: y + Math.sin(angle) * ring * r, r };
      if (isFree(discs, spot)) return { x: spot.x, y: spot.y };
    }
  }
}

module.exports = { simulate, isFree, freeSpot };
