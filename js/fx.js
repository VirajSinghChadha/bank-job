'use strict';
// ---------- audio (procedural) ----------
const Snd = {
  ctx: null, master: null, noise: null, siren: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination);
      const n = this.ctx.sampleRate; this.noise = this.ctx.createBuffer(1, n, n);
      const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { this.ctx = null; }
  },
  burst(dur, freq, q, vol, type, t0) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + (t0 || 0);
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.value = freq; f.Q.value = q || 0.7;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  },
  tone(f0, f1, dur, vol, type, t0) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + (t0 || 0);
    const o = c.createOscillator(); o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  },
  shot(w, v) {
    if (!this.ctx || v <= 0.02) return;
    if (w === 0) { this.burst(0.16, 3200, 0.8, 0.9 * v); this.tone(170, 45, 0.12, 0.7 * v); }
    else if (w === 1) { this.burst(0.1, 4200, 0.8, 0.7 * v); this.tone(210, 60, 0.08, 0.5 * v); }
    else if (w === 2) { this.burst(0.42, 1900, 0.6, 1.1 * v); this.tone(120, 30, 0.3, 0.9 * v); }
    else { this.burst(0.09, 5000, 0.8, 0.45 * v); this.tone(260, 80, 0.07, 0.3 * v); }
  },
  hit(head, v) { if (!this.ctx) return; this.burst(0.09, 500, 1, 0.8 * v); this.tone(110, 50, 0.1, 0.6 * v); if (head) this.burst(0.05, 2500, 2, 0.5 * v, 'bandpass'); },
  thud(v) { this.burst(0.18, 260, 1, 0.9 * v); this.tone(70, 35, 0.2, 0.7 * v); },
  ric(v) { if (!this.ctx) return; this.tone(rr(1800, 3200), rr(700, 1200), 0.12, 0.12 * v, 'triangle'); },
  click() { this.burst(0.02, 3000, 3, 0.4, 'highpass'); },
  reload() { this.click(); this.burst(0.03, 2000, 3, 0.5, 'highpass', 0.18); this.burst(0.04, 1500, 2, 0.5, 'highpass', 0.5); },
  beep() { this.tone(900, 900, 0.07, 0.15, 'square'); },
  kaching() { this.tone(1300, 1300, 0.1, 0.18, 'triangle'); this.tone(1950, 1950, 0.2, 0.18, 'triangle', 0.08); },
  sirenOn(on) {
    if (!this.ctx) return;
    if (on && !this.siren) {
      const o = this.ctx.createOscillator(); o.type = 'sawtooth'; const g = this.ctx.createGain(); g.gain.value = 0.035;
      const l = this.ctx.createOscillator(); l.frequency.value = 0.6; const lg = this.ctx.createGain(); lg.gain.value = 180;
      l.connect(lg); lg.connect(o.frequency); o.frequency.value = 780; o.connect(g); g.connect(this.master); o.start(); l.start();
      this.siren = { o, l, g };
    } else if (!on && this.siren) { this.siren.o.stop(); this.siren.l.stop(); this.siren = null; }
  },
};

// ---------- effects ----------
const FX = {
  parts: [], tracers: [], bullets: [], flashes: [], pools: [], rags: [], corpses: [], marks: [], dirty: true, _hz: 24,
  decal: null, dctx: null, shake: 0, hurt: 0, hitMark: 0,
  init() { this.decal = document.createElement('canvas'); this.decal.width = WW; this.decal.height = WH; this.dctx = this.decal.getContext('2d'); },
  clear() { this.parts.length = 0; this.tracers.length = 0; this.bullets.length = 0; this.flashes.length = 0; this.pools.length = 0; this.rags.length = 0; this.corpses.length = 0; this.dirty = true; this.dctx.clearRect(0, 0, WW, WH); },
  stamp(x, y, vx, vy, s, a) {
    this.dirty = true; const c = this.dctx; c.save(); c.translate(x, y); c.rotate(Math.atan2(vy, vx));
    const sp = Math.min(3, 1 + Math.hypot(vx, vy) / 260);
    c.globalAlpha = a; c.fillStyle = `rgb(${95 + (Math.random() * 40) | 0},${6 + (Math.random() * 8) | 0},${8})`;
    c.beginPath(); c.ellipse(0, 0, s * sp, s * 0.8, 0, 0, 7); c.fill(); c.restore();
  },
  blob(x, y, r, a) {
    this.dirty = true; const c = this.dctx; c.globalAlpha = a; c.fillStyle = '#6a0a0c';
    for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(x + rr(-r, r) * 0.5, y + rr(-r, r) * 0.5, r * rr(0.45, 0.8), 0, 7); c.fill(); }
    c.globalAlpha = 1;
  },
  drop(x, y, vx, vy, s, life) { this.parts.push({ k: 0, x, y, vx, vy, s, l: 2, z: this._hz + rr(-4, 4), vz: rr(-30, 110) }); },
  // zone: 0 head,1 torso,2 arm,3 leg
  bloodHit(x, y, dx, dy, zone, dmg, n, killed, hz) {
    this._hz = hz == null ? 24 : hz;
    const head = zone === 0, big = killed ? 1.6 : 1;
    const nb = Math.min(40, Math.round((4 + dmg * 0.25) * (head ? 1.8 : 1) * big * Math.min(2, 0.6 + n * 0.2)));
    const px = -dy, py = dx;
    for (let i = 0; i < nb; i++) {                       // exit spray (forward cone)
      const sp = rr(120, head ? 620 : 460) * (killed ? 1.2 : 1), sd = rr(-0.45, 0.45);
      this.drop(x + dx * 10, y + dy * 10, dx * sp + px * sp * sd, dy * sp + py * sp * sd, rr(1.3, head ? 3.4 : 2.8));
    }
    for (let i = 0; i < 3 + nb * 0.25; i++) {            // entry back-splatter
      const sp = rr(40, 160), sd = rr(-0.9, 0.9);
      this.drop(x, y, -dx * sp + px * sp * sd, -dy * sp + py * sp * sd, rr(0.9, 1.9), rr(0.15, 0.35));
    }
    // long floor streaks along bullet path (exit wound pattern)
    const ns = Math.min(14, 2 + Math.round(nb * 0.35));
    for (let i = 0; i < ns; i++) {
      const d = rr(18, head ? 150 : 100), sd = rr(-10, 10);
      this.stamp(x + dx * d + px * sd, y + dy * d + py * sd, dx, dy, rr(1.2, 3.2), rr(0.35, 0.8));
    }
    if (head) { for (let i = 0; i < 14; i++) { const sp = rr(60, 380), a = Math.atan2(dy, dx) + rr(-0.9, 0.9); this.drop(x, y, Math.cos(a) * sp, Math.sin(a) * sp, rr(0.8, 1.6), rr(0.2, 0.5)); } }
    this.marks.push({ x, y, l: 0.12 });
  },
  sparks(x, y, nx, ny, n, z) {
    for (let i = 0; i < n; i++) { const a = Math.atan2(ny, nx) + rr(-1.1, 1.1), sp = rr(80, 320); this.parts.push({ k: 1, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, s: rr(0.8, 1.6), l: rr(0.08, 0.22), z: z == null ? 30 : z, vz: rr(0, 70) }); }
    for (let i = 0; i < 2; i++) this.parts.push({ k: 3, x, y, vx: nx * rr(10, 40), vy: ny * rr(10, 40), s: rr(3, 7), l: rr(0.3, 0.6), z: z == null ? 30 : z, vz: 10 });
    const c = this.dctx; c.globalAlpha = 0.55; c.fillStyle = '#16161a'; c.beginPath(); c.arc(x + nx * 1.5, y + ny * 1.5, 2, 0, 7); c.fill(); c.globalAlpha = 1;
  },
  casing(x, y, a) { const s = a + Math.PI / 2 + rr(-0.5, 0.5), sp = rr(60, 130); this.parts.push({ k: 2, x, y, vx: Math.cos(s) * sp, vy: Math.sin(s) * sp, s: 1.5, l: 2, rot: rr(0, 6), z: 30, vz: rr(20, 60) }); },
  muzzle(x, y, a, big) { this.flashes.push({ x: x + Math.cos(a) * 20, y: y + Math.sin(a) * 20, a, l: 0.05, big: big || 1 }); },
  tracer(x1, y1, x2, y2, z1, z2) { this.tracers.push({ x1, y1, x2, y2, z1: z1 == null ? 34 : z1, z2: z2 == null ? 34 : z2, l: 0.07 }); },
  update(dt) {
    const dr = Math.pow(0.04, dt);
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]; p.l -= dt;
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
      if (p.k === 0 && solidPx(nx, ny)) { this.stamp(p.x, p.y, p.vx, p.vy, p.s * 0.9, 0.7); this.parts.splice(i, 1); continue; }
      p.x = nx; p.y = ny; p.vx *= p.k === 3 ? 0.96 : dr; p.vy *= p.k === 3 ? 0.96 : dr;
      if (p.k !== 3) { p.z += p.vz * dt; p.vz -= 260 * dt; }
      if (p.k === 1 && p.z <= 0) p.l = 0;
      if (p.k !== 3 && p.k !== 1 && p.z <= 0 || p.l <= 0) {
        if (p.k === 0) this.stamp(p.x, p.y, p.vx, p.vy, p.s, rr(0.5, 0.9));
        else if (p.k === 2) { const c = this.dctx; c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillStyle = '#c9a23a'; c.fillRect(-1.5, -0.6, 3, 1.2); c.restore(); }
        this.parts.splice(i, 1);
      }
    }
    for (let i = this.tracers.length - 1; i >= 0; i--) if ((this.tracers[i].l -= dt) <= 0) this.tracers.splice(i, 1);
    for (let i = this.flashes.length - 1; i >= 0; i--) if ((this.flashes[i].l -= dt) <= 0) this.flashes.splice(i, 1);
    for (let i = this.marks.length - 1; i >= 0; i--) if ((this.marks[i].l -= dt) <= 0) this.marks.splice(i, 1);
    // bullets
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i]; b.life -= dt;
      const sp = Math.hypot(b.vx, b.vy), step = sp * dt, ux = b.vx / sp, uy = b.vy / sp;
      const t = rayWall(b.x, b.y, ux, uy, step);
      let dead = b.life <= 0;
      if (t < step) { this.sparks(b.x + ux * t, b.y + uy * t, rayNx, rayNy, 4); Snd.ric(0.5); dead = true; }
      else if (b.real && typeof Sim !== 'undefined') {
        for (const p of Game.players.values()) {
          if (p.down || p.dead) continue;
          const tt = rayCircle(b.x, b.y, ux, uy, p.x, p.y, 12);
          if (tt >= 0 && tt <= step) { Sim.hurtPlayer(p, b.dmg, ux, uy); dead = true; break; }
        }
      }
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (dead) this.bullets.splice(i, 1);
    }
    // pools
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i]; p.t += dt;
      const src = p.rag.p[3];
      if (p.r < p.max) p.r += dt * 4.5;
      p.acc = (p.acc || 0) + dt;
      if (p.acc > 0.1 && p.t < 9) { p.acc = 0; this.blob(src[0], src[1], p.r, 0.16); }
      if (p.t > 9 || p.r >= p.max && p.t > 6) this.pools.splice(i, 1);
    }
    // ragdolls
    for (let i = this.rags.length - 1; i >= 0; i--) {
      const r = this.rags[i]; r.update(dt);
      if (r.frozen) { this.corpses.push(r); this.rags.splice(i, 1); if (this.corpses.length > 24) this.corpses.shift().gone = true; }
    }
    this.shake *= Math.pow(0.001, dt); this.hurt = Math.max(0, this.hurt - dt * 1.6); this.hitMark = Math.max(0, this.hitMark - dt * 5);
  },
  addRag(x, y, a, vx, vy, style, ix, iy, zone, seed, side) {
    const r = new Ragdoll(x, y, a, vx, vy, style, ix, iy, zone, seed, side);
    this.rags.push(r); this.pools.push({ rag: r, r: 3, max: 20 + (seed % 13), t: 0 });
    if (this.rags.length > 14) { const o = this.rags.shift(); o.frozen = true; this.corpses.push(o); }
    return r;
  },
};

// ---------- ragdoll (verlet) ----------
// 0 head,1 shL,2 shR,3 pelvis,4 elL,5 haL,6 elR,7 haR,8 knL,9 ftL,10 knR,11 ftR
const RAG_C = [[1, 2, 17], [0, 1, 11], [0, 2, 11], [1, 3, 19], [2, 3, 19], [0, 3, 27], [1, 4, 11], [4, 5, 11], [2, 6, 11], [6, 7, 11], [3, 8, 13], [8, 9, 13], [3, 10, 13], [10, 11, 13]];
const RAG_W = [
  [1.7, .5, .5, .35, .2, .2, .2, .2, .15, .15, .15, .15],
  [.5, 1, 1, .85, .4, .4, .4, .4, .3, .3, .3, .3],
  [.5, 1, .7, .6, .5, .6, .3, .3, .3, .3, .3, .3],
  [.3, .5, .5, .8, .2, .2, .2, .2, .8, 1.4, .8, 1.4],
];
class Ragdoll {
  constructor(x, y, a, vx, vy, style, ix, iy, zone, seed, side) {
    this.style = style; this.t = 0; this.rest = 0; this.frozen = false; this.rnd = mulberry32(seed | 0); this.zone = zone; this.side = side || 1;
    const f = [Math.cos(a), Math.sin(a)], s = [-Math.sin(a), Math.cos(a)];
    const P = (fw, sd) => [x + f[0] * fw + s[0] * sd, y + f[1] * fw + s[1] * sd];
    this.p = [P(1, 0), P(5, -8.5), P(5, 8.5), P(-6, 0), P(12, -8), P(19, -4), P(12, 8), P(19, 4), P(-9, -4), P(-17, -5), P(-9, 4), P(-17, 5)];
    this.q = this.p.map((pt, i) => {
      const w = RAG_W[zone][i] * 0.35 + 0.65 * (zone === 0 ? 0.3 : 0.4) * 0 + 0;
      const vxx = vx + ix * RAG_W[zone][i] + (i > 3 ? (this.rnd() - 0.5) * 140 : 0);
      const vyy = vy + iy * RAG_W[zone][i] + (i > 3 ? (this.rnd() - 0.5) * 140 : 0);
      return [pt[0] - vxx * STEP, pt[1] - vyy * STEP];
    });
    this.wound = zone === 0 ? 0 : zone === 1 ? 3 : zone === 2 ? (side > 0 ? 5 : 7) : (side > 0 ? 9 : 11);
    this.dripT = 0;
  }
  update(dt) {
    if (this.frozen) return; this.t += dt;
    const damp = Math.pow(0.93, dt * 60), P = this.p, Q = this.q;
    let mv = 0;
    for (let i = 0; i < 12; i++) {
      const vx = (P[i][0] - Q[i][0]) * damp, vy = (P[i][1] - Q[i][1]) * damp;
      Q[i][0] = P[i][0]; Q[i][1] = P[i][1]; P[i][0] += vx; P[i][1] += vy; mv += Math.abs(vx) + Math.abs(vy);
    }
    if (this.t < 1.8 && this.rnd() < 0.09) { // death twitch
      const k = (1.8 - this.t) / 1.8, i = 4 + ((this.rnd() * 8) | 0);
      P[i][0] += (this.rnd() - 0.5) * 2.4 * k; P[i][1] += (this.rnd() - 0.5) * 2.4 * k;
    }
    for (let it = 0; it < 6; it++) {
      for (const [a, b, len] of RAG_C) {
        const A = P[a], B = P[b], dx = B[0] - A[0], dy = B[1] - A[1], d = Math.hypot(dx, dy) || 0.001, df = (d - len) / d * 0.5;
        A[0] += dx * df; A[1] += dy * df; B[0] -= dx * df; B[1] -= dy * df;
      }
      for (let i = 0; i < 12; i++) { const e = { x: P[i][0], y: P[i][1] }; if (collide(e, 3)) { P[i][0] = e.x; P[i][1] = e.y; } }
    }
    if (this.t < 5) { this.dripT -= dt; if (this.dripT <= 0) { this.dripT = rr(0.08, 0.2); const w = P[this.wound]; FX.stamp(w[0] + rr(-3, 3), w[1] + rr(-3, 3), 0, 1, rr(1, 2.2), 0.7); } }
    if (mv / 12 < 0.05) this.rest++; else this.rest = 0;
    if ((this.rest > 40 && this.t > 1.2) || this.t > 7) this.frozen = true;
  }
}
function drawLimb(c, a, b, w, col) {
  c.lineCap = 'round'; c.strokeStyle = '#0b0b0d'; c.lineWidth = w + 2; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
  c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
}
function drawRag(c, r) {
  const P = r.p, S = r.style;
  c.save(); c.globalAlpha = 0.28; c.fillStyle = '#000'; c.beginPath(); c.ellipse((P[1][0] + P[2][0] + P[3][0]) / 3 + 3, (P[1][1] + P[2][1] + P[3][1]) / 3 + 4, 17, 11, 0, 0, 7); c.fill(); c.restore();
  drawLimb(c, P[3], P[8], 6, S.pants); drawLimb(c, P[8], P[9], 6, S.pants); drawLimb(c, P[3], P[10], 6, S.pants); drawLimb(c, P[10], P[11], 6, S.pants);
  c.fillStyle = '#111'; for (const i of [9, 11]) { c.beginPath(); c.arc(P[i][0], P[i][1], 3.4, 0, 7); c.fill(); }
  drawLimb(c, P[1], P[4], 5, S.shirt); drawLimb(c, P[4], P[5], 4.5, S.shirt); drawLimb(c, P[2], P[6], 5, S.shirt); drawLimb(c, P[6], P[7], 4.5, S.shirt);
  c.fillStyle = S.skin; for (const i of [5, 7]) { c.beginPath(); c.arc(P[i][0], P[i][1], 2.6, 0, 7); c.fill(); }
  c.lineJoin = 'round'; c.fillStyle = S.shirt; c.strokeStyle = '#0b0b0d'; c.lineWidth = 8;
  c.beginPath(); c.moveTo(P[1][0], P[1][1]); c.lineTo(P[2][0], P[2][1]); c.lineTo(P[3][0], P[3][1]); c.closePath(); c.stroke(); c.fill();
  c.strokeStyle = S.shirt; c.lineWidth = 6; c.stroke();
  if (S.vest) { c.fillStyle = '#3b4148'; c.beginPath(); c.moveTo(P[1][0], P[1][1]); c.lineTo(P[2][0], P[2][1]); c.lineTo((P[3][0] + P[2][0]) / 2, (P[3][1] + P[2][1]) / 2); c.lineTo((P[3][0] + P[1][0]) / 2, (P[3][1] + P[1][1]) / 2); c.fill(); }
  const w = P[r.wound]; c.fillStyle = 'rgba(120,6,8,.85)'; c.beginPath(); c.arc(w[0], w[1], r.zone === 0 ? 5 : 4, 0, 7); c.fill();
  c.fillStyle = S.skin; c.strokeStyle = '#0b0b0d'; c.lineWidth = 1.5; c.beginPath(); c.arc(P[0][0], P[0][1], 7.5, 0, 7); c.fill(); c.stroke();
  c.fillStyle = S.hat; c.beginPath(); c.arc(P[0][0], P[0][1], 7, 0, 7); c.fill();
  if (r.zone === 0) { c.fillStyle = 'rgba(130,6,8,.9)'; c.beginPath(); c.arc(P[0][0] + 1, P[0][1], 4.5, 0, 7); c.fill(); }
}
