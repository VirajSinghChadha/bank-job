'use strict';
// ---------- constants & map ----------
const CELL = 30, COLS = 60, ROWS = 40, WW = COLS * CELL, WH = ROWS * CELL, STEP = 1 / 60;
const TT = { E: 0, WALL: 1, BENCH: 2, PILLAR: 3, CAR: 4, VAN: 5, DOOR: 6, COUNTER: 7, DESK: 8, SAFE: 9 };
const grid = new Uint8Array(COLS * ROWS);
const PROPS = [];
function fill(c0, r0, c1, r1, t, prop, col) {
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) grid[r * COLS + c] = t;
  if (prop) PROPS.push({ t, c0, r0, c1, r1, col: col || 0 });
}
(function buildMap() {
  fill(0, 0, 59, 0, 1); fill(0, 39, 59, 39, 1); fill(0, 0, 0, 39, 1); fill(59, 0, 59, 39, 1);
  // bank shell
  fill(6, 3, 53, 3, 1); fill(6, 27, 53, 27, 1); fill(6, 3, 6, 27, 1); fill(53, 3, 53, 27, 1);
  fill(28, 27, 31, 27, 0); // front entrance
  fill(6, 18, 6, 20, 0);   // west door
  fill(53, 20, 53, 22, 0); // east door
  // divider between lobby and vault/office
  fill(38, 4, 38, 26, 1); fill(38, 8, 38, 10, TT.DOOR); fill(38, 19, 38, 21, 0);
  fill(38, 14, 53, 14, 1); // floor of the vault room
  // teller counter
  fill(10, 11, 24, 11, TT.COUNTER, true); fill(28, 11, 36, 11, TT.COUNTER, true);
  // pillars
  for (const [c, r] of [[12, 17], [22, 17], [32, 17], [12, 23], [22, 23], [33, 23]]) fill(c, r, c, r, TT.PILLAR, true);
  // benches
  fill(15, 20, 17, 20, TT.BENCH, true); fill(24, 20, 26, 20, TT.BENCH, true); fill(33, 20, 35, 20, TT.BENCH, true);
  // office desks, safe deposit cabinets
  fill(41, 17, 44, 17, TT.DESK, true); fill(47, 17, 50, 17, TT.DESK, true);
  fill(40, 26, 42, 26, TT.SAFE, true); fill(44, 26, 46, 26, TT.SAFE, true); fill(48, 26, 50, 26, TT.SAFE, true);
  // street: cars + getaway van
  fill(10, 31, 14, 32, TT.CAR, true, 0); fill(44, 34, 48, 35, TT.CAR, true, 1); fill(3, 35, 7, 36, TT.CAR, true, 2);
  fill(18, 36, 22, 37, TT.CAR, true, 3); fill(50, 31, 54, 32, TT.CAR, true, 4);
  fill(27, 33, 31, 34, TT.VAN, true);
})();
function openVault() { fill(38, 8, 38, 10, 0); }
function closeVault() { fill(38, 8, 38, 10, TT.DOOR); }

const cc = (c) => (c + 0.5) * CELL;
const POI = {
  van: { x: 885, y: 975, r: 90 },
  drill: { x: 1115, y: 285, r: 80 },
  drawers: [[13, 10], [19, 10], [33, 10]].map(([c, r]) => ({ x: cc(c), y: cc(r) })),
  boxes: [[41, 26], [45, 26], [49, 26]].map(([c, r]) => ({ x: cc(c), y: cc(r) })),
  bags: [[41, 6], [44, 6], [47, 6], [50, 6], [42, 11], [49, 11]].map(([c, r]) => ({ x: cc(c), y: cc(r) })),
  meds: [[8, 5], [51, 24], [8, 25], [46, 12]].map(([c, r]) => ({ x: cc(c), y: cc(r) })),
  spawns: [[27, 30], [29, 30], [31, 30], [33, 30]].map(([c, r]) => ({ x: cc(c), y: cc(r) })),
  copSpawns: [[2, 33], [2, 37], [57, 33], [57, 37], [57, 28], [2, 28]].map(([c, r]) => ({ x: cc(c), y: cc(r) })),
};
const DRAWER_VAL = 2500, BOX_VAL = 2000, BAG_VAL = 8000;

// ---------- weapons ----------
const WEAPONS = [
  { name: 'PISTOL', dmg: 30, rate: 0.26, mag: 12, reload: 1.15, spread: 0.014, pellets: 1, range: 1100, knock: 230, auto: false, snd: 0 },
  { name: 'SMG', dmg: 16, rate: 0.072, mag: 32, reload: 1.7, spread: 0.04, pellets: 1, range: 950, knock: 120, auto: true, snd: 1 },
  { name: 'SHOTGUN', dmg: 14, rate: 0.78, mag: 6, reload: 2.1, spread: 0.13, pellets: 8, range: 560, knock: 105, auto: false, snd: 2 },
];

// ---------- math ----------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
function angDiff(a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
const lerpAng = (a, b, t) => a + angDiff(a, b) * t;
function mulberry32(s) { return function () { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rr = (a, b) => a + Math.random() * (b - a);

// ---------- grid collision / raycast ----------
function solidAt(c, r) { return c < 0 || r < 0 || c >= COLS || r >= ROWS || grid[r * COLS + c] !== 0; }
function solidPx(x, y) { return solidAt(Math.floor(x / CELL), Math.floor(y / CELL)); }
let rayNx = 0, rayNy = 0;
function rayWall(ox, oy, dx, dy, maxD) {
  let c = Math.floor(ox / CELL), r = Math.floor(oy / CELL);
  if (solidAt(c, r)) { rayNx = -dx; rayNy = -dy; return 0; }
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
  const tdx = dx !== 0 ? CELL / Math.abs(dx) : 1e9, tdy = dy !== 0 ? CELL / Math.abs(dy) : 1e9;
  let tmx = dx !== 0 ? ((dx > 0 ? (c + 1) * CELL - ox : ox - c * CELL) / Math.abs(dx)) : 1e9;
  let tmy = dy !== 0 ? ((dy > 0 ? (r + 1) * CELL - oy : oy - r * CELL) / Math.abs(dy)) : 1e9;
  for (;;) {
    if (tmx < tmy) { const t = tmx; tmx += tdx; c += sx; if (t >= maxD) return maxD; if (solidAt(c, r)) { rayNx = -sx; rayNy = 0; return t; } }
    else { const t = tmy; tmy += tdy; r += sy; if (t >= maxD) return maxD; if (solidAt(c, r)) { rayNx = 0; rayNy = -sy; return t; } }
  }
}
function los(x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy);
  if (d < 1) return true;
  return rayWall(x1, y1, dx / d, dy / d, d) >= d - 1;
}
function clearLine(x1, y1, x2, y2, r) {
  const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy);
  if (d < 1) return true;
  const ux = dx / d, uy = dy / d;
  for (const o of [0, -r, r]) { if (rayWall(x1 - uy * o, y1 + ux * o, ux, uy, d) < d - 1) return false; }
  return true;
}
function rayCircle(ox, oy, dx, dy, cx, cy, r) {
  const fx = cx - ox, fy = cy - oy, b = fx * dx + fy * dy, c = fx * fx + fy * fy - r * r;
  if (b < 0 && c > 0) return -1;
  const d = b * b - c; if (d < 0) return -1;
  const t = b - Math.sqrt(d); return t < 0 ? 0 : t;
}
function collide(e, r) {
  const c0 = Math.floor((e.x - r) / CELL), c1 = Math.floor((e.x + r) / CELL), r0 = Math.floor((e.y - r) / CELL), r1 = Math.floor((e.y + r) / CELL);
  let hit = false;
  for (let rw = r0; rw <= r1; rw++) for (let c = c0; c <= c1; c++) {
    if (!solidAt(c, rw)) continue;
    const mx = c * CELL, my = rw * CELL, px = clamp(e.x, mx, mx + CELL), py = clamp(e.y, my, my + CELL);
    const dx = e.x - px, dy = e.y - py, d2 = dx * dx + dy * dy;
    if (d2 < r * r) {
      hit = true;
      if (d2 > 1e-6) { const d = Math.sqrt(d2), push = r - d; e.x += dx / d * push; e.y += dy / d * push; }
      else { e.y -= r; }
    }
  }
  return hit;
}

// ---------- A* on the 30px grid ----------
const NN = COLS * ROWS, gS = new Float32Array(NN), came = new Int32Array(NN), openS = new Uint32Array(NN), closeS = new Uint32Array(NN);
let nst = 0;
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
function nearestFree(c, r) {
  if (!solidAt(c, r)) return [c, r];
  for (let d = 1; d < 6; d++) for (let dr = -d; dr <= d; dr++) for (let dc = -d; dc <= d; dc++) {
    if (Math.max(Math.abs(dc), Math.abs(dr)) !== d) continue;
    if (!solidAt(c + dc, r + dr)) return [c + dc, r + dr];
  }
  return [c, r];
}
function findPath(sx, sy, tx, ty) {
  const [sc, sr] = nearestFree(Math.floor(sx / CELL), Math.floor(sy / CELL));
  const [gc, gr] = nearestFree(Math.floor(tx / CELL), Math.floor(ty / CELL));
  const s = sr * COLS + sc, g = gr * COLS + gc; nst++;
  const hf = [0], hi = [s]; gS[s] = 0; openS[s] = nst; came[s] = -1;
  const H = (i) => { const dx = Math.abs((i % COLS) - gc), dy = Math.abs(((i / COLS) | 0) - gr); return dx + dy - 0.586 * Math.min(dx, dy); };
  let found = false, it = 0;
  while (hi.length && it++ < 3000) {
    // pop min
    const cur = hi[0], last = hi.length - 1; const lf = hf[last], li = hi[last]; hf.pop(); hi.pop();
    if (last > 0) { let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; let mf = lf; if (l < last && hf[l] < mf) { m = l; mf = hf[l]; } if (r < last && hf[r] < mf) { m = r; } if (m === i) break; hf[i] = hf[m]; hi[i] = hi[m]; i = m; } hf[i] = lf; hi[i] = li; }
    if (closeS[cur] === nst) continue; closeS[cur] = nst;
    if (cur === g) { found = true; break; }
    const c = cur % COLS, r = (cur / COLS) | 0;
    for (const [dc, dr, cost] of DIRS) {
      const nc = c + dc, nr = r + dr; if (solidAt(nc, nr)) continue;
      if (dc !== 0 && dr !== 0 && (solidAt(c + dc, r) || solidAt(c, r + dr))) continue;
      const ni = nr * COLS + nc; if (closeS[ni] === nst) continue;
      const ng = gS[cur] + cost;
      if (openS[ni] !== nst || ng < gS[ni]) {
        gS[ni] = ng; openS[ni] = nst; came[ni] = cur;
        const f = ng + H(ni); let i = hi.length; hf.push(f); hi.push(ni);
        while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; hf[i] = hf[p]; hi[i] = hi[p]; i = p; } hf[i] = f; hi[i] = ni;
      }
    }
  }
  if (!found) return [];
  const out = []; for (let i = g; i !== -1 && i !== s; i = came[i]) out.push({ x: cc(i % COLS), y: cc((i / COLS) | 0) });
  out.reverse();
  if (out.length && !solidPx(tx, ty)) out[out.length - 1] = { x: tx, y: ty };
  return out;
}

// ---------- shot tracing (shared by host + predicting clients) ----------
// cands: [{id,x,y}] circles (r=13). returns rays [[angle,len,hitWall]] and hits (one per pellet that hit a body)
const EYE = 40, BODYH = 44; // px-units: 1px = 4cm. Eye height 1.6m, body 1.75m
function traceShot(ox, oy, a, w, seed, cands, slope) {
  const W = WEAPONS[w], rnd = mulberry32(seed), rays = [], hits = []; slope = slope || 0;
  for (let i = 0; i < W.pellets; i++) {
    const ang = W.pellets > 1 ? a + (rnd() - 0.5) * 2 * W.spread : a;
    const sl = W.pellets > 1 ? slope + (rnd() - 0.5) * 2 * W.spread : slope;
    const dx = Math.cos(ang), dy = Math.sin(ang);
    let len = rayWall(ox, oy, dx, dy, W.range), wall = len < W.range ? 1 : 0;
    let hit = null, ht = len, hzz = 0;
    for (const c of cands) {
      const t = rayCircle(ox, oy, dx, dy, c.x, c.y, 11);
      if (t >= 0 && t < ht) { const hz = EYE + sl * t; if (hz < 0 || hz > BODYH + 1) continue; ht = t; hit = c; hzz = hz; }
    }
    if (hit) {
      len = ht; wall = 0;
      const lat = clamp(((hit.x - ox) * -dy + (hit.y - oy) * dx) / -11, -1, 1);
      hits.push({ c: hit, x: ox + dx * ht, y: oy + dy * ht, dx, dy, lat, t: ht, hz: hzz });
    }
    rays.push([ang, len, wall, EYE + sl * len]);
  }
  return { rays, hits };
}

// ---------- styles ----------
const PCOLS = ['#ff5a4d', '#4dc3ff', '#ffd24d', '#6dff7a'];
const CIV_SHIRTS = ['#c9a14a', '#b5654f', '#6a9a62', '#8e7bb8', '#d6d0c0', '#5d86a6', '#c47f9c', '#9a9a9a'];
function makeStyle(k, id) {
  const r = mulberry32(id * 977 + 13);
  const skin = ['#e0b08c', '#c68c64', '#8d5a3a', '#f0c8a0'][(r() * 4) | 0];
  if (k === 'grd') return { shirt: '#3a64a8', pants: '#1f2d4a', hat: '#223a66', skin, gun: '#222' };
  if (k === 'cop') return { shirt: '#1d2a48', pants: '#141c30', hat: '#0f1626', skin, gun: '#111', badge: true };
  if (k === 'swt') return { shirt: '#262a2e', pants: '#1a1d20', hat: '#14161a', skin, gun: '#111', vest: true };
  if (k === 'ply') return { shirt: '#17171b', pants: '#202026', hat: '#0c0c0f', skin, gun: '#111', mask: true };
  return { shirt: CIV_SHIRTS[(r() * CIV_SHIRTS.length) | 0], pants: ['#3b4252', '#4a3b32', '#2d3b3b', '#55524a'][(r() * 4) | 0], hat: ['#3a2a1a', '#d8c27a', '#222', '#7a3b2a', '#aaa'][(r() * 5) | 0], skin, gun: '#222' };
}
