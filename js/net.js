'use strict';
// Peer-to-peer netcode (PeerJS/WebRTC). Host is authoritative for NPCs/damage; clients predict their own movement + shots.
// Two channels per client: 'r' reliable (events/commands), 's' unreliable (snapshots/inputs) so lost packets never stall the game.
const INTERP = 100; // ms render delay for remote entities
const Net = {
  mode: 'solo', peer: null, id: 'p0', code: '', conns: new Map(), cr: null, cs: null, pc: 0,
  snaps: [], off: null, rtt: 0, renderTs: 0, proxies: new Map(), dead: new Set(), lastU: 0, meta: [], hostLost: false, lastSnap: 0,
  genCode() { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += a[(Math.random() * a.length) | 0]; return s; },
  startHost(name, ok, fail, tries) {
    if (typeof Peer === 'undefined') return fail('Multiplayer library failed to load.');
    this.code = this.genCode(); const peer = this.peer = new Peer('bhst-' + this.code);
    peer.on('open', () => { this.mode = 'host'; this.id = 'p0'; ok(this.code); });
    peer.on('error', (e) => { if (e.type === 'unavailable-id' && (tries || 0) < 4) { this.startHost(name, ok, fail, (tries || 0) + 1); } else fail('Network error: ' + e.type); });
    peer.on('connection', (c) => this.onConn(c));
    setInterval(() => { if (this.mode === 'host') for (const [id, e] of this.conns) { if (!e.r.open) this.drop(id); } }, 3000);
  },
  onConn(c) {
    if (c.label === 'r') {
      let pid = null;
      c.on('open', () => {
        if (Game.players.size >= 4) { c.send({ t: 'full' }); setTimeout(() => c.close(), 400); return; }
        pid = 'p' + (++this.pc); const used = [...Game.players.values()].map((p) => p.col);
        let col = 0; while (used.includes(col)) col++;
        const p = Sim.addPlayer(pid, String((c.metadata && c.metadata.name) || 'Robber').slice(0, 12), col);
        this.conns.set(pid, { r: c, s: null });
        c.send({ t: 'W', id: pid, meta: this.metaList() });
        emit({ t: 'PL', meta: this.metaList() });
        emit({ t: 'M', m: p.name + ' joined the heist' });
      });
      c.on('data', (d) => this.onHostData(pid, d));
      c.on('close', () => pid && this.drop(pid));
      c.on('error', () => pid && this.drop(pid));
    } else {
      const pid = c.metadata && c.metadata.pid;
      c.on('data', (d) => this.onHostData(pid, d));
      c.on('open', () => { const e = this.conns.get(pid); if (e) e.s = c; });
    }
  },
  drop(pid) {
    if (!this.conns.has(pid)) return;
    const p = Game.players.get(pid); this.conns.delete(pid); Sim.removePlayer(pid);
    emit({ t: 'PL', meta: this.metaList() }); if (p) emit({ t: 'M', m: p.name + ' left' });
  },
  metaList() { return [...Game.players.values()].map((p) => ({ id: p.id, name: p.name, col: p.col })); },
  onHostData(pid, d) {
    const p = Game.players.get(pid); if (!p || !d) return;
    switch (d.t) {
      case 'u': { const m = Math.hypot(d.x - p.x, d.y - p.y); p.ph = (p.ph || 0) + m * 0.16; p.moving = m > 0.3; p.x = d.x; p.y = d.y; p.a = d.a; p.w = d.w; p.reload = !!d.rl; break; }
      case 'sh': Sim.shoot(p, d.x, d.y, d.a, d.w, d.seed, d.rt, d.pt); break;
      case 'use': Sim.use(p, d.k, d.i); break;
      case 'pi': this.sendTo(pid, { t: 'po', c: d.c }, true); break;
    }
  },
  sendTo(pid, msg, fast) { const e = this.conns.get(pid); if (!e) return; const c = fast && e.s && e.s.open ? e.s : e.r; if (c.open) c.send(msg); },
  broadcast(msg) { for (const e of this.conns.values()) if (e.r.open) e.r.send(msg); },
  sendSnap(s) {
    for (const e of this.conns.values()) {
      const c = e.s && e.s.open ? e.s : e.r; if (!c.open) continue;
      if (c.dataChannel && c.dataChannel.bufferedAmount > 40000) continue; // never let a slow link build a queue (= lag)
      c.send(s);
    }
  },
  // ----- client -----
  join(code, name, ok, fail) {
    if (typeof Peer === 'undefined') return fail('Multiplayer library failed to load.');
    code = code.trim().toUpperCase(); const hostId = 'bhst-' + code;
    const peer = this.peer = new Peer(); let done = false;
    const to = setTimeout(() => { if (!done) fail('Could not reach that room (timeout). Check the code.'); }, 12000);
    peer.on('error', (e) => { if (!done) { clearTimeout(to); fail(e.type === 'peer-unavailable' ? 'Room not found.' : 'Network error: ' + e.type); } });
    peer.on('open', () => {
      const cr = this.cr = peer.connect(hostId, { label: 'r', reliable: true, serialization: 'json', metadata: { name } });
      cr.on('data', (d) => {
        if (d.t === 'full') { done = true; clearTimeout(to); fail('Room is full (max 4).'); return; }
        if (d.t === 'W') {
          done = true; clearTimeout(to); this.mode = 'client'; this.id = d.id; this.code = code;
          const cs = this.cs = peer.connect(hostId, { label: 's', reliable: false, serialization: 'json', metadata: { pid: d.id } });
          this.meta = d.meta; ok(d); return;
        }
        this.onClientData(d);
      });
      cr.on('close', () => { if (this.mode === 'client') { this.hostLost = true; } });
    });
  },
  startPing() { setInterval(() => { if (this.mode === 'client' && this.cs && this.cs.open) this.cs.send({ t: 'pi', c: performance.now() }); }, 1500); },
  sendHost(msg, reliable) { const c = reliable || !this.cs || !this.cs.open ? this.cr : this.cs; if (c && c.open) c.send(msg); },
  onClientData(d) {
    if (d.t === 'S') {
      d.rt = performance.now(); d.em = new Map(d.e.map((a) => [a[0], a])); d.pm = new Map(d.p.map((a) => [a[0], a]));
      const last = this.snaps[this.snaps.length - 1]; if (last && d.n <= last.n) return;
      const o = d.rt - d.ts; this.off = this.off === null ? o : (o < this.off ? o : this.off + (o - this.off) * 0.02);
      this.snaps.push(d); if (this.snaps.length > 30) this.snaps.shift(); this.lastSnap = d.rt;
      this.applyState(d);
    } else if (d.t === 'po') this.rtt = this.rtt ? this.rtt * 0.7 + (performance.now() - d.c) * 0.3 : performance.now() - d.c;
    else if (d.t === 'PL') { this.meta = d.meta; applyEvent(d); }
    else applyEvent(d);
  },
  applyState(s) {
    const g = s.g, G = Game; G.alarm = !!g[0]; G.wave = g[1]; G.waveT = g[2]; G.delivered = g[3]; G.target = g[4]; G.drillProg = g[5];
    G.vaultOpen = !!g[6]; G.drawers = g[7].split('').map(Number); G.boxes = g[8].split('').map(Number); G.drillOn = !!g[9];
    G.items = s.i.map((a) => ({ id: a[0], k: a[1], x: a[2], y: a[3], v: a[4] }));
    if (G.vaultOpen && solidAt(38, 9)) { openVault(); Render.buildMap(); }
    const me = G.players.get(this.id);
    const pm = s.pm.get(this.id);
    if (me && pm) { me.hp = pm[4]; me.down = !!(pm[5] & 1); me.dead = !!(pm[5] & 2); me.bags = pm[7]; me.carry = pm[8]; me.bleed = pm[10]; }
    const ids = new Set();
    for (const a of s.p) ids.add(a[0]);
    for (const id of [...G.players.keys()]) if (!ids.has(id)) G.players.delete(id);
  },
  // called each sim step on clients: build interpolated world for rendering
  interp() {
    const S = this.snaps; if (!S.length || this.off === null) return;
    const now = performance.now(), G = Game; const rts = this.renderTs = now - this.off - INTERP;
    let i = -1; for (let k = S.length - 1; k >= 0; k--) if (S[k].ts <= rts) { i = k; break; }
    let a, b, t;
    if (i < 0) { a = b = S[0]; t = 0; }
    else if (i === S.length - 1) { a = S[i - 1] || S[i]; b = S[i]; t = a === b ? 1 : Math.min(1.5, (rts - a.ts) / Math.max(1, b.ts - a.ts)); }
    else { a = S[i]; b = S[i + 1]; t = (rts - a.ts) / Math.max(1, b.ts - a.ts); }
    const L = S[S.length - 1];
    const npcs = [], seen = new Set();
    for (const eb of L.e) {
      const id = eb[0]; if (this.dead.has(id)) continue;
      const ea = a.em.get(id), eB = b.em.get(id) || eb; let pr = this.proxies.get(id);
      if (!pr) { pr = { id, k: eb[1], x: eB[2], y: eB[3], a: eB[4], ph: 0, st: 0, style: makeStyle(eb[1], id), px: eB[2], py: eB[3] }; this.proxies.set(id, pr); }
      const src = ea && b.em.get(id) ? ea : eB; const tt = ea && b.em.get(id) ? t : 0;
      pr.px = pr.x; pr.py = pr.y;
      pr.x = lerp(src[2], eB[2], tt); pr.y = lerp(src[3], eB[3], tt); pr.a = lerpAng(src[4], eB[4], clamp(tt, 0, 1)); pr.st = eb[5];
      pr.ph += Math.hypot(pr.x - pr.px, pr.y - pr.py) * 0.16; npcs.push(pr); seen.add(id);
    }
    for (const id of [...this.proxies.keys()]) if (!seen.has(id)) this.proxies.delete(id);
    G.npcs = npcs;
    const meta = new Map(this.meta.map((m) => [m.id, m]));
    for (const pa of L.p) {
      const id = pa[0]; if (id === this.id) continue;
      let p = G.players.get(id);
      if (!p) { const m = meta.get(id) || { name: 'Robber', col: 0 }; p = { id, name: m.name, col: m.col, x: pa[1], y: pa[2], a: pa[3], ph: 0, ammo: [0, 0, 0], style: makeStyle('ply', 1) }; G.players.set(id, p); }
      const m = meta.get(id); if (m) { p.name = m.name; p.col = m.col; }
      const qa = a.pm.get(id) || pa, qb = b.pm.get(id) || pa; const ox = p.x, oy = p.y;
      p.x = lerp(qa[1], qb[1], clamp(t, 0, 1.4)); p.y = lerp(qa[2], qb[2], clamp(t, 0, 1.4)); p.a = lerpAng(qa[3], qb[3], clamp(t, 0, 1));
      p.ph += Math.hypot(p.x - ox, p.y - oy) * 0.16;
      p.hp = pa[4]; p.down = !!(pa[5] & 1); p.dead = !!(pa[5] & 2); p.w = pa[6]; p.bags = pa[7]; p.carry = pa[8]; p.reload = !!pa[9]; p.bleed = pa[10];
    }
  },
};
