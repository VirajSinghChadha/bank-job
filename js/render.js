'use strict';
const Cam = { x: 900, y: 900, px: 900, py: 900, zoom: 1 };
const Render = {
  cv: null, c: null, mapC: null, W: 0, H: 0, dpr: 1, S: 1, toasts: [], bag: null,
  init(cv, hud) { this.cv = cv; this.hudCv = hud; this.c = hud.getContext('2d'); this.mapC = document.createElement('canvas'); this.mapC.width = WW; this.mapC.height = WH; this.buildMap(); this.resize(); addEventListener('resize', () => this.resize()); },
  resize() { this.dpr = Math.min(2, window.devicePixelRatio || 1); this.W = innerWidth; this.H = innerHeight; this.hudCv.width = this.W * this.dpr; this.hudCv.height = this.H * this.dpr; if (window.View && View.ready) View.resize(); },
  toast(m, col) { this.toasts.push({ m, t: 5, col: col || '#fff' }); if (this.toasts.length > 6) this.toasts.shift(); },
  buildMap() {
    const c = this.mapC.getContext('2d'); c.clearRect(0, 0, WW, WH);
    const R = (x0, y0, x1, y1, f) => { c.fillStyle = f; c.fillRect(x0 * CELL, y0 * CELL, (x1 - x0 + 1) * CELL, (y1 - y0 + 1) * CELL); };
    R(0, 0, 59, 39, '#31502f');
    for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(${20 + Math.random() * 30},${60 + Math.random() * 30},30,.25)`; c.fillRect(Math.random() * WW, Math.random() * WH, 3, 3); }
    R(1, 28, 58, 29, '#8c8c90'); R(1, 30, 58, 38, '#34373d');          // sidewalk, road
    c.fillStyle = '#cfc34a'; for (let x = 0; x < WW; x += 90) c.fillRect(x + 20, 34 * CELL - 2, 50, 4);
    R(1, 1, 5, 27, '#8c8c90'); R(54, 1, 58, 27, '#8c8c90'); R(1, 1, 58, 2, '#8c8c90');
    // lobby marble
    for (let r = 4; r <= 26; r++) for (let q = 7; q <= 37; q++) { c.fillStyle = (q + r) % 2 ? '#e4dfd2' : '#d3cdbd'; c.fillRect(q * CELL, r * CELL, CELL, CELL); }
    R(7, 4, 37, 10, '#8a6b52');                                          // staff area carpet
    for (let r = 15; r <= 26; r++) for (let q = 39; q <= 52; q++) { c.fillStyle = (q + r) % 2 ? '#6b3a3a' : '#643535'; c.fillRect(q * CELL, r * CELL, CELL, CELL); }
    for (let r = 4; r <= 13; r++) for (let q = 39; q <= 52; q++) { c.fillStyle = (q + r) % 2 ? '#7d838c' : '#737982'; c.fillRect(q * CELL, r * CELL, CELL, CELL); }
    c.fillStyle = '#e8c33a'; for (let i = 0; i < 6; i++) { c.save(); c.translate(36 * CELL + i * 18, 7 * CELL); c.rotate(-0.8); c.fillRect(0, 0, 8, 120); c.restore(); }
    // shadows
    c.fillStyle = 'rgba(0,0,0,.35)';
    for (let r = 0; r < ROWS; r++) for (let q = 0; q < COLS; q++) if (grid[r * COLS + q] === 1) c.fillRect(q * CELL + 4, r * CELL + 6, CELL, CELL);
    // walls
    for (let r = 0; r < ROWS; r++) for (let q = 0; q < COLS; q++) {
      if (grid[r * COLS + q] !== 1) continue; const x = q * CELL, y = r * CELL;
      c.fillStyle = '#2b2d34'; c.fillRect(x, y, CELL, CELL); c.fillStyle = '#4a4d58'; c.fillRect(x, y, CELL, 3); c.fillStyle = '#3a3c46'; c.fillRect(x + 2, y + 5, CELL - 4, CELL - 8);
    }
    // props
    for (const p of PROPS) {
      const x = p.c0 * CELL, y = p.r0 * CELL, w = (p.c1 - p.c0 + 1) * CELL, h = (p.r1 - p.r0 + 1) * CELL;
      c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(x + 4, y + 6, w, h);
      if (p.t === TT.BENCH) { c.fillStyle = '#5a3a22'; c.fillRect(x + 1, y + 4, w - 2, h - 8); c.fillStyle = '#7a5232'; c.fillRect(x + 1, y + 4, w - 2, 5); }
      else if (p.t === TT.PILLAR) { c.fillStyle = '#b9b6ad'; c.beginPath(); c.arc(x + 15, y + 15, 14, 0, 7); c.fill(); c.strokeStyle = '#85827a'; c.lineWidth = 2; c.stroke(); }
      else if (p.t === TT.COUNTER) { c.fillStyle = '#3d2a1c'; c.fillRect(x, y + 2, w, h - 2); c.fillStyle = '#9b7a52'; c.fillRect(x, y + 2, w, 9); c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(x, y + 11, w, 2); }
      else if (p.t === TT.DESK) { c.fillStyle = '#4b3220'; c.fillRect(x, y + 2, w, h - 4); c.fillStyle = '#6d4b30'; c.fillRect(x + 2, y + 4, w - 4, h - 9); c.fillStyle = '#9fd0e8'; c.fillRect(x + w / 2 - 8, y + 7, 16, 8); }
      else if (p.t === TT.SAFE) { c.fillStyle = '#4b5057'; c.fillRect(x, y + 2, w, h - 2); for (let i = 0; i < 3; i++) { c.fillStyle = '#6a7078'; c.fillRect(x + 3 + i * 29, y + 5, 25, 19); c.fillStyle = '#e8c33a'; c.fillRect(x + 12 + i * 29, y + 13, 6, 3); } }
      else if (p.t === TT.CAR || p.t === TT.VAN) {
        const cols = ['#b83a3a', '#3a6ab8', '#d6d6d6', '#3ab87a', '#c0762a'];
        c.fillStyle = p.t === TT.VAN ? '#e9e9ee' : cols[p.col % 5]; c.beginPath(); c.roundRect(x + 2, y + 2, w - 4, h - 4, 10); c.fill();
        c.fillStyle = 'rgba(20,30,40,.8)'; c.fillRect(x + w * 0.62, y + 6, w * 0.2, h - 12); c.fillRect(x + w * 0.14, y + 8, w * 0.1, h - 16);
        c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(x + 6, y + 5, w - 12, 4);
        if (p.t === TT.VAN) { c.fillStyle = '#2b9f4a'; c.fillRect(x + 20, y + 20, w * 0.4, 6); }
      }
    }
    // door
    if (grid[9 * COLS + 38] === TT.DOOR) {
      const x = 38 * CELL, y = 8 * CELL; c.fillStyle = '#555b63'; c.fillRect(x - 2, y, CELL + 4, CELL * 3);
      c.fillStyle = '#8a929c'; c.beginPath(); c.arc(x + 15, y + 45, 24, 0, 7); c.fill(); c.strokeStyle = '#2a2d33'; c.lineWidth = 3; c.stroke();
      c.fillStyle = '#e8c33a'; c.fillRect(x + 8, y + 42, 14, 6);
    }
    // labels
    c.font = 'bold 20px sans-serif'; c.textAlign = 'center'; c.fillStyle = 'rgba(255,255,255,.7)'; c.fillText('FIRST NATIONAL BANK', 29.5 * CELL, 26.1 * CELL);
    c.font = 'bold 14px sans-serif'; c.fillStyle = 'rgba(255,255,255,.45)'; c.fillText('VAULT', 45 * CELL, 5.5 * CELL); c.fillText('OFFICE', 45 * CELL, 15.9 * CELL); c.fillText('TELLERS', 17 * CELL, 5 * CELL);
    c.fillStyle = 'rgba(255,255,255,.35)'; c.font = 'bold 13px sans-serif'; c.fillText('GETAWAY', 29.5 * CELL, 32.2 * CELL + 36);
    c.strokeStyle = 'rgba(80,255,120,.55)'; c.lineWidth = 3; c.setLineDash([8, 6]); c.beginPath(); c.arc(POI.van.x, POI.van.y, POI.van.r - 10, 0, 7); c.stroke(); c.setLineDash([]);
  },
};
