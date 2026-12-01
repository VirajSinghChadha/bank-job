'use strict';
// Host-authoritative simulation (also used for solo). Clients keep a mirror of Game for rendering only.
const Game = {
  players: new Map(), npcs: [], items: [], nid: 0, iid: 0, seq: 0, t0: performance.now(),
  alarm: false, wave: 0, waveT: 0, delivered: 0, target: 40000, vaultOpen: false, drillOn: false, drillProg: 0,
  drawers: [0, 0, 0], boxes: [0, 0, 0], over: null, loseT: 0, stats: { kills: 0, civ: 0, time: 0 }, hist: [], tick: 0,
};
const CFG = {
  civ: { hp: 50, spd: 105 },
  grd: { hp: 100, spd: 70, run: 150, sight: 420, fov: 0.35, spot: 0.7, dmg: 11, acc: 0.05, cd: 1.0, burst: 1, bi: 0.2, react: 0.45, keep: 280 },
  cop: { hp: 100, spd: 165, run: 165, sight: 520, fov: -1, spot: 0, dmg: 8, acc: 0.05, cd: 1.5, burst: 3, bi: 0.11, react: 0.5, keep: 300 },
  swt: { hp: 170, spd: 155, run: 155, sight: 560, fov: -1, spot: 0, dmg: 9, acc: 0.035, cd: 1.2, burst: 4, bi: 0.09, react: 0.35, keep: 230 },
};
const ST = { STAG: 1, LIMP: 2, AIM: 4, PANIC: 8, COWER: 16, SPOT: 32 };
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
const hurtNPCSounds = true;

const Sim = {
  clock() { return performance.now() - Game.t0; },
  reset() {
    closeVault();
    Object.assign(Game, { npcs: [], items: [], alarm: false, wave: 0, waveT: 0, delivered: 0, target: 40000, vaultOpen: false, drillOn: false, drillProg: 0, drawers: [0, 0, 0], boxes: [0, 0, 0], over: null, loseT: 0, stats: { kills: 0, civ: 0, time: 0 }, hist: [] });
    FX.bullets.length = 0;
    // civilians
    const civCells = [[10, 6], [15, 7], [22, 6], [30, 6], [34, 8], [12, 14], [18, 15], [25, 13], [30, 15], [14, 22], [20, 24], [30, 24], [35, 16], [42, 20], [48, 22]];
    civCells.sort(() => Math.random() - 0.5);
    for (let i = 0; i < 10; i++) this.spawnNPC('civ', cc(civCells[i][0]), cc(civCells[i][1]));
    const pats = [[[12, 14], [34, 14], [34, 24], [12, 24]], [[36, 13], [36, 18], [30, 18], [30, 13]], [[41, 19], [51, 19], [51, 24], [41, 22]], [[9, 5], [36, 5], [36, 9], [9, 9]]];
    for (const p of pats) { const g = this.spawnNPC('grd', cc(p[0][0]), cc(p[0][1])); g.wps = p.map(([c, r]) => ({ x: cc(c), y: cc(r) })); }
    POI.bags.forEach((b) => this.addItem('bag', b.x, b.y, BAG_VAL));
    POI.meds.forEach((b) => this.addItem('med', b.x, b.y, 50));
    let i = 0;
    for (const p of Game.players.values()) { Object.assign(p, { hp: 100, down: false, dead: false, bags: 0, carry: 0, ammo: [12, 32, 6], reloadT: 0, w: 0 }); p.x = POI.spawns[i % 4].x; p.y = POI.spawns[i % 4].y; i++; }
  },
  addItem(k, x, y, v) { Game.items.push({ id: ++Game.iid, k, x, y, v }); },
  spawnNPC(k, x, y) {
    const c = CFG[k], n = { id: ++Game.nid, k, x, y, a: rr(0, 6.28), vx: 0, vy: 0, hp: c.hp, mhp: c.hp, st: 0, t: 0, state: k === 'civ' ? 'idle' : k === 'grd' ? 'patrol' : 'hunt', path: [], pathT: 0, wps: [], wi: 0, wt: 0, spot: 0, react: 0, fireT: rr(0.3, 1), burst: 0, bT: 0, eyeT: rr(0, 0.15), seen: null, last: null, lostT: 0, stag: 0, limp: 0, armHit: 0, scare: 0, sd: Math.random(), sdir: 1, sT: 0 };
    Game.npcs.push(n); return n;
  },
  addPlayer(id, name, col) {
    const p = { id, name, col, x: 0, y: 0, a: 0, vx: 0, vy: 0, hp: 100, down: false, dead: false, bleed: 0, w: 0, bags: 0, carry: 0, reload: false, ammo: [12, 32, 6], reloadT: 0, fireT: 0, lastShotTs: 0, ph: 0, style: makeStyle('ply', 1) };
    const i = Game.players.size; p.x = POI.spawns[i % 4].x; p.y = POI.spawns[i % 4].y; Game.players.set(id, p); return p;
  },
  removePlayer(id) {
    const p = Game.players.get(id); if (!p) return;
    if (p.carry > 0) this.addItem('bag', p.x, p.y, p.carry);
    Game.players.delete(id);
  },
  setAlarm() { if (Game.alarm) return; Game.alarm = true; Game.waveT = 20; emit({ t: 'AL' }); },
  noise(x, y, fromPlayer) {
    if (fromPlayer) this.setAlarm();
    for (const n of Game.npcs) {
      const d = Math.hypot(n.x - x, n.y - y);
      if (n.k === 'civ') { if (d < 650) n.scare = 1; }
      else if (n.state === 'patrol' && d < 900) { n.state = 'combat'; n.last = { x, y }; n.lostT = 1; }
    }
  },
  // ----- main step -----
  step(dt) {
    const G = Game; if (G.over && G.over !== 'x') { /* keep world alive */ }
    G.stats.time += dt; G.tick++;
    for (const n of G.npcs) this.updateNPC(n, dt);
    // separation
    const N = G.npcs;
    for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) {
      const a = N[i], b = N[j], dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
      if (d2 < 600 && d2 > 0.01) { const d = Math.sqrt(d2), p = (24 - d) * 0.5 / d; if (p > 0) { a.x -= dx * p; a.y -= dy * p; b.x += dx * p; b.y += dy * p; } }
    }
    for (const n of N) collide(n, 13);
    // players: bleed, drill, loss
    let alive = 0;
    for (const p of G.players.values()) {
      if (p.down && !p.dead) { p.bleed -= dt; if (p.bleed <= 0) { p.dead = true; emit({ t: 'DEAD', id: p.id }); } }
      if (!p.down && !p.dead) alive++;
    }
    if (G.drillOn && !G.vaultOpen) {
      let c = 0; for (const p of G.players.values()) if (!p.down && !p.dead && Math.hypot(p.x - POI.drill.x, p.y - POI.drill.y) < POI.drill.r) c++;
      if (c > 0) G.drillProg += dt * (1 + 0.6 * (c - 1)) / 26;
      if (G.drillProg >= 1) { G.drillProg = 1; G.vaultOpen = true; openVault(); emit({ t: 'VO' }); }
    }
    if (G.alarm) { G.waveT -= dt; if (G.waveT <= 0) this.spawnWave(); }
    if (!G.over && G.players.size && alive === 0) { G.loseT += dt; if (G.loseT > 1.5) this.end('lose'); } else G.loseT = 0;
    if (G.tick % 3 === 0) { G.hist.push({ ts: this.clock(), m: G.npcs.map((n) => [n.id, n.x, n.y]) }); if (G.hist.length > 24) G.hist.shift(); }
  },
  end(r) { Game.over = r; emit({ t: 'END', r, s: { ...Game.stats, delivered: Game.delivered, target: Game.target } }); },
  spawnWave() {
    const G = Game; G.wave++; G.waveT = Math.max(16, 30 - G.wave * 2);
    const cops = G.npcs.filter((n) => n.k === 'cop' || n.k === 'swt').length;
    const n = Math.min(2 + G.wave, 6, 12 - cops); const sw = G.wave >= 3 ? (G.wave >= 6 ? 2 : 1) : 0;
    for (let i = 0; i < Math.max(n, 0); i++) { const s = POI.copSpawns[(i + G.wave) % POI.copSpawns.length]; this.spawnNPC(i < sw ? 'swt' : 'cop', s.x + rr(-12, 12), s.y + rr(-12, 12)); }
    emit({ t: 'WV', w: G.wave });
  },
  // ----- AI -----
  updateNPC(n, dt) {
    n.t += dt; n.fireT -= dt; n.react -= dt; n.stag = Math.max(0, n.stag - dt); n.limp = Math.max(0, n.limp - dt); n.scare = Math.max(0, n.scare - dt * 0.05);
    let st = 0;
    if (n.k === 'civ') this.aiCiv(n, dt); else this.aiSoldier(n, dt);
    if (n.stag > 0) st |= ST.STAG; if (n.limp > 0) st |= ST.LIMP;
    if (n.k !== 'civ' && n.state !== 'patrol') st |= ST.AIM;
    if (n.k === 'civ' && n.state === 'flee') st |= ST.PANIC;
    if (n.k === 'civ' && n.state === 'cower') st |= ST.COWER;
    if (n.k === 'grd' && n.spot > 0.1 && n.state === 'patrol') st |= ST.SPOT;
    n.st = st;
  },
  walk(n, dt, gx, gy, spd, face) {
    n.pathT -= dt;
    if (n.pathT <= 0 || !n.path.length && Math.hypot(gx - n.x, gy - n.y) > 25) { n.path = findPath(n.x, n.y, gx, gy); n.pathT = 0.45 + Math.random() * 0.2; }
    while (n.path.length > 1 && clearLine(n.x, n.y, n.path[1].x, n.path[1].y, 12)) n.path.shift();
    let wp = n.path[0], dx = 0, dy = 0, d = 0;
    if (wp) { dx = wp.x - n.x; dy = wp.y - n.y; d = Math.hypot(dx, dy); if (d < 9) { n.path.shift(); wp = n.path[0]; if (wp) { dx = wp.x - n.x; dy = wp.y - n.y; d = Math.hypot(dx, dy); } else d = 0; } }
    const sp = (n.limp > 0 ? 0.55 : 1) * (n.stag > 0 ? 0.3 : 1) * spd;
    const tx = d > 0 ? dx / d * sp : 0, ty = d > 0 ? dy / d * sp : 0, k = Math.min(1, dt * 9);
    n.vx += (tx - n.vx) * k; n.vy += (ty - n.vy) * k;
    n.x += n.vx * dt; n.y += n.vy * dt;
    if (!face && d > 0) n.a = lerpAng(n.a, Math.atan2(dy, dx), Math.min(1, dt * 10));
    return d === 0 && !n.path.length;
  },
  coast(n, dt) { n.vx *= Math.pow(0.001, dt); n.vy *= Math.pow(0.001, dt); n.x += n.vx * dt; n.y += n.vy * dt; },
  aiCiv(n, dt) {
    const near = this.nearest(n.x, n.y, true);
    const danger = Game.alarm || n.scare > 0.05 || (near && near.d < 200);
    if (n.state === 'idle') {
      if (danger) { n.state = 'flee'; n.goal = null; }
      else { n.wt -= dt; if (n.wt <= 0) { n.wt = 2 + Math.random() * 4; n.wander = { x: n.x + rr(-70, 70), y: n.y + rr(-70, 70) }; } if (n.wander && !solidPx(n.wander.x, n.wander.y)) this.walk(n, dt, n.wander.x, n.wander.y, 40); else this.coast(n, dt); }
    }
    if (n.state === 'flee') {
      if (!n.goal) {
        let best = null, bs = -1;
        for (let i = 0; i < 6; i++) { const c = [[8, 5], [36, 5], [8, 25], [36, 25], [47, 22], [44, 6]][(Math.random() * 6) | 0]; const gx = cc(c[0]) + rr(-30, 30), gy = cc(c[1]); let s = near ? Math.hypot(gx - near.p.x, gy - near.p.y) : Math.random() * 500; s -= Math.hypot(gx - n.x, gy - n.y) * 0.3; if (s > bs && !solidPx(gx, gy)) { bs = s; best = { x: gx, y: gy }; } }
        n.goal = best || { x: n.x, y: n.y };
      }
      if (this.walk(n, dt, n.goal.x, n.goal.y, 175)) { n.state = 'cower'; n.t = 0; }
    } else if (n.state === 'cower') { this.coast(n, dt); if (!Game.alarm && n.scare < 0.05 && n.t > 25) n.state = 'idle'; }
    else if (n.state !== 'idle') this.coast(n, dt);
    if (n.stag > 0) this.coast(n, dt);
  },
  nearest(x, y, vis) {
    let best = null, bd = 1e9;
    for (const p of Game.players.values()) { if (p.down || p.dead) continue; const d = Math.hypot(p.x - x, p.y - y); if (d < bd && (!vis || d < 260 && los(x, y, p.x, p.y))) { bd = d; best = p; } }
    return best ? { p: best, d: bd } : null;
  },
  aiSoldier(n, dt) {
    const c = CFG[n.k];
    n.eyeT -= dt;
    if (n.eyeT <= 0) {
      n.eyeT = 0.14; n.seen = null; let bd = 1e9;
      for (const p of Game.players.values()) {
        if (p.down || p.dead) continue; const dx = p.x - n.x, dy = p.y - n.y, d = Math.hypot(dx, dy); if (d > c.sight || d > bd) continue;
        const inFov = n.state !== 'patrol' || d < 110 || (Math.cos(n.a) * dx + Math.sin(n.a) * dy) / d > c.fov;
        if (inFov && los(n.x, n.y, p.x, p.y)) { bd = d; n.seen = p; }
      }
      if (n.seen) { n.last = { x: n.seen.x, y: n.seen.y }; n.lostT = 0; }
    }
    if (n.state === 'patrol') {
      if (n.seen) { n.spot += dt; if (n.spot > c.spot) { n.state = 'combat'; n.react = c.react; this.setAlarm(); } }
      else n.spot = Math.max(0, n.spot - dt * 0.5);
      if (n.state === 'patrol') {
        if (Game.alarm) { n.state = 'hunt'; return; }
        const w = n.wps[n.wi]; if (w) { if (this.walk(n, dt, w.x, w.y, c.spd)) n.wi = (n.wi + 1) % n.wps.length; } else this.coast(n, dt);
        return;
      }
    }
    if (n.stag > 0) { this.coast(n, dt); }
    if (n.seen) {
      if (n.state !== 'combat') { n.state = 'combat'; n.react = c.react; }
      const p = n.seen, dx = p.x - n.x, dy = p.y - n.y, d = Math.hypot(dx, dy), ba = Math.atan2(dy, dx);
      n.a = lerpAng(n.a, ba, Math.min(1, dt * 9));
      n.sT -= dt; if (n.sT <= 0) { n.sT = rr(0.7, 1.8); n.sdir = Math.random() < 0.5 ? -1 : 1; }
      if (n.stag <= 0) {
        if (d > c.keep + 60) this.walk(n, dt, p.x, p.y, c.run, true);
        else if (d < 140) { const bx = n.x - dx / d * 80, by = n.y - dy / d * 80; this.walk(n, dt, solidPx(bx, by) ? n.x : bx, solidPx(bx, by) ? n.y : by, c.run * 0.7, true); }
        else { const sx = n.x - dy / d * n.sdir * 40, sy = n.y + dx / d * n.sdir * 40; if (!solidPx(sx, sy)) this.walk(n, dt, sx, sy, c.run * 0.5, true); else this.coast(n, dt); }
      }
      if (n.react <= 0 && Math.abs(angDiff(n.a, ba)) < 0.2 && d < 700) this.shootAt(n, p, c, d, dt);
    } else if (n.stag <= 0) {
      n.lostT += dt;
      if (n.last && n.lostT < 3.5 && Math.hypot(n.last.x - n.x, n.last.y - n.y) > 30) this.walk(n, dt, n.last.x, n.last.y, c.run);
      else {
        const np = this.nearest(n.x, n.y, false);
        if (np && (Game.alarm || n.k !== 'grd')) { n.state = 'hunt'; this.walk(n, dt, np.p.x, np.p.y, c.run); }
        else if (n.k === 'grd' && !Game.alarm && n.lostT > 6) { n.state = 'patrol'; n.spot = 0; }
        else this.coast(n, dt);
      }
    }
  },
  shootAt(n, p, c, d, dt) {
    if (n.burst > 0) { n.bT -= dt; if (n.bT > 0) return; n.burst--; n.bT = c.bi; }
    else if (n.fireT > 0) return;
    else { n.burst = c.burst - 1; n.bT = c.bi; n.fireT = c.cd * (0.8 + Math.random() * 0.6); }
    const err = (c.acc + d * 0.00013 + (n.armHit > 0 ? 0.07 : 0)) * (Math.random() * 2 - 1) * 1.6;
    const ang = Math.atan2(p.y - n.y, p.x - n.x) + err, sp = 720;
    const mx = n.x + Math.cos(ang) * 16, my = n.y + Math.sin(ang) * 16;
    FX.bullets.push({ x: mx, y: my, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, dmg: c.dmg, life: 1.4, real: true });
    emit({ t: 'B', x: r1(mx), y: r1(my), a: r2(ang), sp, k: n.k });
    for (const o of Game.npcs) if (o.k === 'civ' && Math.hypot(o.x - n.x, o.y - n.y) < 600) o.scare = 1;
  },
  // ----- damage -----
  hurtPlayer(p, dmg, dx, dy) {
    if (p.down || p.dead) return;
    p.hp -= dmg;
    emit({ t: 'P', id: p.id, hp: Math.max(0, Math.round(p.hp)), dx: r2(dx), dy: r2(dy), d: dmg });
    if (p.hp <= 0) {
      p.hp = 0; p.down = true; p.bleed = 35;
      if (p.carry > 0) { this.addItem('bag', p.x, p.y, p.carry); p.carry = 0; p.bags = 0; }
      emit({ t: 'DN', id: p.id });
    }
  },
  rewind(ts) {
    const h = Game.hist, out = new Map();
    for (const n of Game.npcs) out.set(n.id, { id: n.id, x: n.x, y: n.y, n });
    if (!h.length) return out;
    let a = null, b = null;
    for (let i = h.length - 1; i >= 0; i--) { if (h[i].ts <= ts) { a = h[i]; b = h[i + 1] || null; break; } }
    if (!a) a = h[0];
    if (!b) return out;
    const ma = new Map(a.m.map((e) => [e[0], e])), mb = b ? new Map(b.m.map((e) => [e[0], e])) : null;
    const t = b ? clamp((ts - a.ts) / Math.max(1, b.ts - a.ts), 0, 1) : 0;
    for (const [id, o] of out) { const ea = ma.get(id); if (!ea) continue; const eb = mb && mb.get(id); o.x = eb ? lerp(ea[1], eb[1], t) : ea[1]; o.y = eb ? lerp(ea[2], eb[2], t) : ea[2]; }
    return out;
  },
  shoot(p, ox, oy, a, w, seed, rt, slope) {
    const W = WEAPONS[w]; if (!W || p.down || p.dead) return;
    const now = this.clock(); if (now - p.lastShotTs < W.rate * 1000 * 0.75) return; p.lastShotTs = now;
    if (Math.hypot(ox - p.x, oy - p.y) > 80) { ox = p.x; oy = p.y; }
    const pos = this.rewind(clamp(rt || now, now - 300, now));
    const res = traceShot(ox, oy, a, w, seed, [...pos.values()], slope);
    const agg = new Map();
    for (const h of res.hits) {
      const n = h.c.n, z = this.zoneAt(h.hz, h.lat), side = h.lat > 0 ? 1 : -1;
      let m = z === 0 ? 3 : z === 1 ? 1 : 0.6;
      if (n.k === 'swt') { if (z === 1) m = 0.55; if (z === 0) m = 1.6; }
      const fall = W.pellets > 1 ? Math.max(0.25, 1 - h.t / W.range) : 1;
      let e = agg.get(n.id); if (!e) { e = { n, dmg: 0, cnt: 0, z, side, x: h.x, y: h.y, dx: 0, dy: 0, hz: h.hz }; agg.set(n.id, e); }
      e.dmg += W.dmg * m * fall; e.cnt++; e.dx += h.dx; e.dy += h.dy; if (z < e.z) { e.z = z; e.side = side; }
    }
    const hits = [];
    for (const e of agg.values()) {
      const l = Math.hypot(e.dx, e.dy) || 1, dx = e.dx / l, dy = e.dy / l, n = e.n;
      n.hp -= e.dmg; const killed = n.hp <= 0;
      hits.push([n.id, e.z, r1(e.x), r1(e.y), r2(dx), r2(dy), Math.round(e.dmg), killed ? 1 : 0, e.cnt, Math.round(e.hz)]);
      const kn = W.knock * Math.min(e.cnt, 4) * (e.z === 0 ? 1.2 : 1);
      if (killed) this.killNPC(n, dx, dy, kn, e, p);
      else {
        n.vx += dx * kn * 0.5; n.vy += dy * kn * 0.5; n.stag = 0.3; n.path = [];
        if (e.z === 3) n.limp = 8; if (e.z === 2) n.armHit = 10;
        if (n.k === 'civ') { n.scare = 1; n.state = 'flee'; n.goal = null; }
        else { n.state = 'combat'; n.react = 0.3; n.last = { x: p.x, y: p.y }; n.lostT = 0; }
      }
    }
    this.noise(ox, oy, true);
    emit({ t: 'F', s: p.id, x: r1(ox), y: r1(oy), a: r2(a), w, r: res.rays.map((r) => [r2(r[0]), Math.round(r[1]), r[2], Math.round(r[3])]), h: hits });
  },
  zoneAt(hz, lat) { return hz >= 35.5 ? 0 : hz >= 19 ? (Math.abs(lat) > 0.78 ? 2 : 1) : 3; },
  pickZone(lat) {
    const a = Math.abs(lat), r = Math.random();
    if (a < 0.35) return r < 0.28 ? 0 : 1;
    if (a < 0.8) return r < 0.12 ? 3 : r < 0.26 ? 2 : 1;
    return r < 0.7 ? 2 : 1;
  },
  killNPC(n, dx, dy, kn, e, p) {
    const i = Game.npcs.indexOf(n); if (i >= 0) Game.npcs.splice(i, 1);
    Game.stats.kills++;
    if (n.k === 'civ') { Game.stats.civ++; Game.target += 2500; emit({ t: 'M', m: 'Civilian killed! Target +$2,500' }); }
    emit({ t: 'D', id: n.id, k: n.k, x: r1(n.x), y: r1(n.y), a: r2(n.a), vx: Math.round(n.vx), vy: Math.round(n.vy), ix: Math.round(dx * kn), iy: Math.round(dy * kn), z: e.z, sd: (Math.random() * 1e9) | 0, sde: e.side });
  },
  // ----- interaction -----
  use(p, k, i) {
    if (p.down || p.dead || Game.over) return;
    const near = (o, r) => Math.hypot(o.x - p.x, o.y - p.y) < r;
    if (k === 'drawer') { const o = POI.drawers[i]; if (o && !Game.drawers[i] && near(o, 90)) { Game.drawers[i] = 1; p.carry += DRAWER_VAL; emit({ t: 'M', m: p.name + ' grabbed $' + DRAWER_VAL, c: 1 }); } }
    else if (k === 'box') { const o = POI.boxes[i]; if (o && !Game.boxes[i] && near(o, 90)) { Game.boxes[i] = 1; p.carry += BOX_VAL; emit({ t: 'M', m: p.name + ' cracked a deposit box +$' + BOX_VAL, c: 1 }); } }
    else if (k === 'drill') { if (!Game.drillOn && !Game.vaultOpen && near(POI.drill, 120)) { Game.drillOn = true; this.setAlarm(); emit({ t: 'M', m: 'Drill started! Defend it.' }); emit({ t: 'DR' }); } }
    else if (k === 'bag') { const it = Game.items.find((q) => q.id === i && q.k === 'bag'); if (it && near(it, 60) && p.bags < 2) { Game.items.splice(Game.items.indexOf(it), 1); p.bags++; p.carry += it.v; emit({ t: 'M', m: p.name + ' picked up a bag ($' + it.v + ')', c: 1 }); } }
    else if (k === 'med') { const it = Game.items.find((q) => q.id === i && q.k === 'med'); if (it && near(it, 60) && p.hp < 100) { Game.items.splice(Game.items.indexOf(it), 1); p.hp = Math.min(100, p.hp + 50); } }
    else if (k === 'dep') { if (p.carry > 0 && near(POI.van, POI.van.r)) { Game.delivered += p.carry; emit({ t: 'M', m: '$' + p.carry + ' loaded into the van', c: 1 }); p.carry = 0; p.bags = 0; if (Game.delivered >= Game.target) this.end('win'); } }
    else if (k === 'rev') { const q = Game.players.get(i); if (q && q.down && !q.dead && near(q, 70)) { q.down = false; q.hp = 45; emit({ t: 'RV', id: q.id }); } }
  },
  // ----- snapshot -----
  snapshot() {
    const G = Game;
    return {
      t: 'S', n: ++G.seq, ts: Math.round(this.clock()),
      p: [...G.players.values()].map((p) => [p.id, r1(p.x), r1(p.y), r2(p.a), Math.round(p.hp), (p.down ? 1 : 0) | (p.dead ? 2 : 0), p.w, p.bags, p.carry, p.reload ? 1 : 0, Math.round(p.bleed)]),
      e: G.npcs.map((n) => [n.id, n.k, r1(n.x), r1(n.y), r2(n.a), n.st]),
      i: G.items.map((i) => [i.id, i.k, Math.round(i.x), Math.round(i.y), i.v]),
      g: [G.alarm ? 1 : 0, G.wave, Math.round(G.waveT), G.delivered, G.target, r2(G.drillProg), G.vaultOpen ? 1 : 0, G.drawers.join(''), G.boxes.join(''), G.drillOn ? 1 : 0],
    };
  },
};
