'use strict';
const $ = (id) => document.getElementById(id);
const Input = { keys: {}, mx: 0, my: 0, down: false, fired: false, sw: -1, r: false, act: null, hold: 0, lock: false, pitch: 0, locked: false, tm: null };
let running = false, acc = 0, last = performance.now(), stepN = 0, inited = false;

// ---------- events (host calls emit => applies locally + broadcasts) ----------
function emit(e) { applyEvent(e); if (Net.mode === 'host') Net.broadcast(e); }
function myPlayer() { return Game.players.get(Net.id); }
function volAt(x, y) { const m = myPlayer(); if (!m) return 1; return clamp(1 - Math.hypot(m.x - x, m.y - y) / 1200, 0.07, 1); }
function applyEvent(e) {
  const me = myPlayer();
  switch (e.t) {
    case 'F': {
      const mine = e.s === Net.id;
      if (!mine) {
        const sh = Game.players.get(e.s);
        FX.muzzle(e.x, e.y, e.a, e.w === 2 ? 1.4 : 1); FX.casing(e.x, e.y, e.a); Snd.shot(WEAPONS[e.w].snd, volAt(e.x, e.y));
        for (const r of e.r) {
          const ex = e.x + Math.cos(r[0]) * r[1], ey = e.y + Math.sin(r[0]) * r[1];
          FX.tracer(e.x + Math.cos(r[0]) * 18, e.y + Math.sin(r[0]) * 18, ex, ey, 36, r[3] == null ? 34 : r[3]);
          if (r[2]) { rayWall(e.x, e.y, Math.cos(r[0]), Math.sin(r[0]), r[1] + 2); FX.sparks(ex, ey, rayNx, rayNy, 4, clamp(r[3] == null ? 30 : r[3], 2, 90)); }
        }
      }
      for (const h of e.h) {
        FX.bloodHit(h[2], h[3], h[4], h[5], h[1], h[6], h[8], !!h[7], h[9]); Snd.hit(h[1] === 0, volAt(h[2], h[3]));
        if (mine) FX.hitMark = 1;
      }
      break;
    }
    case 'B': FX.muzzle(e.x - Math.cos(e.a) * 16, e.y - Math.sin(e.a) * 16, e.a, 0.8); Snd.shot(3, volAt(e.x, e.y)); if (Net.mode === 'client') FX.bullets.push({ x: e.x, y: e.y, vx: Math.cos(e.a) * e.sp, vy: Math.sin(e.a) * e.sp, dmg: 0, life: 1.4, real: false }); break;
    case 'D': {
      Net.dead.add(e.id); Net.proxies.delete(e.id);
      FX.addRag(e.x, e.y, e.a, e.vx, e.vy, makeStyle(e.k, e.id), e.ix, e.iy, e.z, e.sd, e.sde);
      Snd.thud(volAt(e.x, e.y)); if (me && Math.hypot(me.x - e.x, me.y - e.y) < 400) FX.shake = Math.max(FX.shake, 0.3);
      break;
    }
    case 'P': {
      const p = Game.players.get(e.id); if (!p) break;
      if (e.id !== Net.id) FX.bloodHit(p.x, p.y, e.dx, e.dy, 1, e.d * 1.2, 1, false, 30); Snd.hit(false, volAt(p.x, p.y));
      if (e.id === Net.id) { FX.hurt = 1; FX.shake = Math.max(FX.shake, 0.6); me.hp = e.hp; }
      break;
    }
    case 'DN': { const p = Game.players.get(e.id); if (p) { Render.toast(p.name + ' is down! Revive them (hold E)', '#ff6b6b'); for (let i = 0; i < 8; i++) FX.blob(p.x + rr(-12, 12), p.y + rr(-12, 12), rr(5, 10), 0.4); } break; }
    case 'RV': { const p = Game.players.get(e.id); if (p) Render.toast(p.name + ' was revived', '#6dff7a'); break; }
    case 'DEAD': { const p = Game.players.get(e.id); if (p) Render.toast(p.name + ' bled out', '#ff6b6b'); break; }
    case 'M': Render.toast(e.m, e.c ? '#6dff7a' : '#fff'); if (e.c) Snd.kaching(); break;
    case 'AL': Render.toast('SILENT ALARM! Police inbound — hurry!', '#ff5a4d'); Snd.sirenOn(true); break;
    case 'WV': Render.toast('Police wave ' + e.w + ' arriving', '#4d9cff'); break;
    case 'DR': Snd.burst(0.6, 600, 1, 0.3, 'bandpass'); break;
    case 'VO': openVault(); Render.buildMap(); Render.toast('Vault is open! Grab the bags (E)', '#ffd24d'); break;
    case 'PL': for (const m of e.meta) { const p = Game.players.get(m.id); if (p) { p.name = m.name; p.col = m.col; } } break;
    case 'END': showEnd(e); break;
    case 'RS': {
      FX.clear(); Net.dead.clear(); Net.proxies.clear(); closeVault(); Render.buildMap(); Snd.sirenOn(false); $('end').classList.add('hidden');
      if (Net.mode === 'client' && me) { const i = Math.max(0, Net.meta.findIndex((m) => m.id === Net.id)); me.x = POI.spawns[i % 4].x; me.y = POI.spawns[i % 4].y; me.ammo = [12, 32, 6]; me.reloadT = 0; me.w = 0; Game.over = null; }
      break;
    }
  }
}
function showEnd(e) {
  Snd.sirenOn(false); const win = e.r === 'win'; Game.over = e.r;
  $('endTitle').textContent = win ? 'HEIST COMPLETE' : 'BUSTED'; $('endTitle').style.color = win ? '#6dff7a' : '#ff5a4d';
  const t = Math.round(e.s.time); $('endStats').innerHTML = `Loot in van: <b>$${e.s.delivered.toLocaleString()}</b> / $${e.s.target.toLocaleString()}<br>Time: <b>${Math.floor(t / 60)}m ${t % 60}s</b> &nbsp; Kills: <b>${e.s.kills}</b> &nbsp; Civilians killed: <b>${e.s.civ}</b>`;
  $('again').style.display = Net.mode === 'client' ? 'none' : ''; $('endWait').style.display = Net.mode === 'client' ? '' : 'none';
  setTimeout(() => $('end').classList.remove('hidden'), 700);
}

// ---------- interaction ----------
function findInteract(m) {
  const G = Game, d = (o) => Math.hypot(o.x - m.x, o.y - m.y);
  for (const p of G.players.values()) if (p !== m && p.down && !p.dead && d(p) < 55) return { k: 'rev', i: p.id, label: 'Revive ' + p.name + ' (hold)', time: 3 };
  for (const it of G.items) {
    if (it.k === 'bag' && d(it) < 48 && m.bags < 2) return { k: 'bag', i: it.id, label: 'Pick up bag $' + it.v.toLocaleString(), time: 0 };
    if (it.k === 'bag' && d(it) < 48) return { k: 'x', label: 'Hands full (max 2 bags)', time: 99 };
    if (it.k === 'med' && d(it) < 40 && m.hp < 100) return { k: 'med', i: it.id, label: 'Use medkit', time: 0 };
  }
  for (let i = 0; i < 3; i++) { if (!G.drawers[i] && d(POI.drawers[i]) < 58) return { k: 'drawer', i, label: 'Grab teller cash (hold)', time: 1.4 }; }
  for (let i = 0; i < 3; i++) { if (!G.boxes[i] && d(POI.boxes[i]) < 62) return { k: 'box', i, label: 'Crack deposit box (hold)', time: 2.2 }; }
  if (!G.vaultOpen && !G.drillOn && d(POI.drill) < 70) return { k: 'drill', label: 'Place drill — starts the alarm (hold)', time: 1.2 };
  if (m.carry > 0 && d(POI.van) < POI.van.r) return { k: 'dep', label: 'Load $' + m.carry.toLocaleString() + ' into van (hold)', time: 0.7 };
  return null;
}
function doUse(k, i) { if (k === 'x') return; if (Net.mode === 'client') Net.sendHost({ t: 'use', k, i }, true); else Sim.use(myPlayer(), k, i); }

// ---------- local player ----------
function startReload(m) { if (m.reloadT > 0 || m.ammo[m.w] >= WEAPONS[m.w].mag) return; m.reloadT = WEAPONS[m.w].reload; Snd.reload(); }
function updateMe(m, dt) {
  if (m.down || m.dead) { m.vx = m.vy = 0; m.moving = false; Input.act = null; Input.hold = 0; return; }
  const K = Input.keys; let ix = (K.d ? 1 : 0) - (K.a ? 1 : 0), iy = (K.s ? 1 : 0) - (K.w ? 1 : 0); const il = Math.hypot(ix, iy) || 1; ix /= il; iy /= il;
  if (Input.tm) { ix = Input.tm.x; iy = Input.tm.y; }
  const slow = 1 - 0.13 * m.bags - (m.carry > 0 && !m.bags ? 0.04 : 0), spd = (K.shift ? 215 : 150) * slow, k = 1 - Math.exp(-dt * 16);
  const fw = -iy, st = ix, ca = Math.cos(m.a), sa = Math.sin(m.a), tvx = (ca * fw - sa * st) * spd, tvy = (sa * fw + ca * st) * spd;
  m.vx = (m.vx || 0) + (tvx - (m.vx || 0)) * k; m.vy = (m.vy || 0) + (tvy - (m.vy || 0)) * k;
  const ox = m.x, oy = m.y; m.x += m.vx * dt; m.y += m.vy * dt; collide(m, 13);
  const mv = Math.hypot(m.x - ox, m.y - oy); m.moving = mv > 0.3; m.ph = (m.ph || 0) + mv * 0.16;
  m.bloom = Math.max(0, (m.bloom || 0) - dt * 0.1); m.fireT -= dt;
  if (Input.sw >= 0) { if (Input.sw !== m.w) { m.w = Input.sw; m.reloadT = 0; } Input.sw = -1; }
  if (m.reloadT > 0) { m.reloadT -= dt; if (m.reloadT <= 0) { m.reloadT = 0; m.ammo[m.w] = WEAPONS[m.w].mag; } }
  m.reload = m.reloadT > 0;
  if (Input.r) { Input.r = false; startReload(m); }
  const W = WEAPONS[m.w];
  if (Input.down && (W.auto || !Input.fired) && m.reloadT <= 0 && m.fireT <= 0 && !Game.over) {
    if (m.ammo[m.w] > 0) { Input.fired = true; fire(m, W); } else { Input.fired = true; Snd.click(); startReload(m); m.fireT = 0.2; }
  }
  // interact
  Input.act = findInteract(m);
  if (Input.act && K.e && !Input.lock) {
    Input.hold += dt;
    if (Input.hold >= Input.act.time) { const a = Input.act; Input.hold = 0; if (a.time < 0.5) Input.lock = true; doUse(a.k, a.i); if (a.k === 'drawer' || a.k === 'box') Snd.beep(); }
  } else if (!K.e) { Input.hold = 0; Input.lock = false; } else if (!Input.act) Input.hold = 0;
}
function fire(m, W) {
  m.ammo[m.w]--; m.fireT = W.rate;
  const spread = W.spread + (m.bloom || 0) + (Math.hypot(m.vx, m.vy) > 40 ? 0.02 : 0);
  const ang = W.pellets > 1 ? m.a : m.a + (Math.random() - 0.5) * 2 * spread;
  const slope = Math.tan(Input.pitch) + (W.pellets > 1 ? 0 : (Math.random() - 0.5) * 2 * spread);
  const seed = (Math.random() * 1e9) | 0;
  m.bloom = Math.min(0.1, (m.bloom || 0) + W.rate * 0.12 + 0.006);
  Input.pitch = clamp(Input.pitch + (W.pellets > 1 ? 0.05 : 0.012 + Math.random() * 0.006), -1.3, 1.3); // recoil climb
  View.kick(m.w); FX.casing(m.x, m.y, m.a); Snd.shot(W.snd, 1); FX.shake = Math.max(FX.shake, W.pellets > 1 ? 0.7 : 0.25);
  const res = traceShot(m.x, m.y, ang, m.w, seed, Game.npcs.map((n) => ({ id: n.id, x: n.x, y: n.y })), slope);
  for (const r of res.rays) {
    const ex = m.x + Math.cos(r[0]) * r[1], ey = m.y + Math.sin(r[0]) * r[1];
    FX.tracer(m.x + Math.cos(r[0]) * 16, m.y + Math.sin(r[0]) * r[0] * 0 + Math.sin(r[0]) * 16, ex, ey, 34, clamp(r[3], 1, 120));
    if (r[2]) { rayWall(m.x, m.y, Math.cos(r[0]), Math.sin(r[0]), r[1] + 2); FX.sparks(ex, ey, rayNx, rayNy, 4, clamp(r[3], 2, 90)); Snd.ric(0.6); }
  }
  if (Net.mode === 'client') Net.sendHost({ t: 'sh', x: m.x, y: m.y, a: ang, w: m.w, seed, rt: Net.renderTs, pt: slope }, true);
  else Sim.shoot(m, m.x, m.y, ang, m.w, seed, Sim.clock(), slope);
  if (m.ammo[m.w] === 0) startReload(m);
}

// ---------- main step ----------
function step(dt) {
  if (!running) return;
  const me = myPlayer(); stepN++;
  if (me) updateMe(me, dt);
  if (Net.mode === 'client') Net.interp(); else Sim.step(dt);
  FX.update(dt);
  if (Net.mode === 'client') {
    if (stepN % 2 === 0 && me) Net.sendHost({ t: 'u', x: Math.round(me.x * 10) / 10, y: Math.round(me.y * 10) / 10, a: Math.round(me.a * 100) / 100, w: me.w, rl: me.reload ? 1 : 0 }, false);
    if (Net.hostLost) { running = false; $('lost').classList.remove('hidden'); }
  } else if (Net.mode === 'host' && stepN % 3 === 0 && Net.conns.size) Net.sendSnap(Sim.snapshot());
  if (Net.mode === 'host') { $('ping').textContent = (Net.conns.size + 1) + '/4 players'; }
  else if (Net.mode === 'client') $('ping').textContent = Math.round(Net.rtt) + ' ms';
}
function advance() {
  const now = performance.now(); let dt = (now - last) / 1000; last = now; dt = Math.min(dt, 0.25); acc += dt;
  let n = 0; while (acc >= STEP && n < 12) { step(STEP); acc -= STEP; n++; } if (n === 12) acc = 0;
}
function frame() { requestAnimationFrame(frame); if (running) { if (!Net.worker) advance(); View.frame(acc / STEP); } }

// ---------- boot / menu ----------
function begin(name) {
  if (!inited) {
    inited = true; FX.init(); Render.init($('c'), $('hud')); View.init($('c'));
    try { Net.worker = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),8)'], { type: 'text/javascript' }))); Net.worker.onmessage = () => { if (running) advance(); }; } catch (e) { Net.worker = null; }
    requestAnimationFrame(frame);
  }
  Snd.init(); $('menu').classList.add('hidden'); running = true; last = performance.now();
  
  Render.toast('WASD move · mouse look · click shoot · E interact · R reload', '#fff');
  Render.toast('Tip: sneak past guards. Shooting or drilling triggers the alarm.', '#ffd24d');
}
function getName() { const n = $('name').value.trim() || 'Robber' + ((Math.random() * 90 + 10) | 0); localStorage.setItem('bh_name', n); return n; }
function setErr(m) { $('err').textContent = m; $('menu').querySelectorAll('button').forEach((b) => (b.disabled = false)); }
function lockBtns() { $('menu').querySelectorAll('button').forEach((b) => (b.disabled = true)); $('err').textContent = 'Connecting…'; }
$('solo').onclick = () => { const n = getName(); Net.mode = 'solo'; Net.id = 'p0'; Game.players.clear(); Sim.addPlayer('p0', n, 0); Sim.reset(); begin(); };
$('host').onclick = () => {
  const n = getName(); lockBtns(); Game.players.clear();
  Net.startHost(n, (code) => { Net.id = 'p0'; Sim.addPlayer('p0', n, 0); Sim.reset(); $('invite').classList.remove('hidden'); $('code').textContent = code; begin(); }, setErr);
};
$('join').onclick = () => {
  const code = $('room').value.trim(); if (code.length < 4) return setErr('Enter the room code.');
  const n = getName(); lockBtns();
  Net.join(code, n, (w) => {
    Game.players.clear(); const m = w.meta.find((q) => q.id === w.id) || { col: 1 };
    const p = Sim.addPlayer(w.id, n, m.col); Game.over = null; begin(); Net.startPing(); $('invite').classList.remove('hidden'); $('code').textContent = Net.code; $('copy').style.display = 'none';
  }, setErr);
};
$('copy').onclick = () => { const u = location.origin + location.pathname + '?room=' + Net.code; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => ($('copy').textContent = 'Copied!'), () => prompt('Invite link', u)); setTimeout(() => ($('copy').textContent = 'Copy invite link'), 1500); };
$('again').onclick = () => { emit({ t: 'RS' }); Sim.reset(); };
$('toMenu').onclick = () => location.reload();
$('lostBtn').onclick = () => location.reload();
$('name').value = localStorage.getItem('bh_name') || '';
const qr = new URLSearchParams(location.search).get('room'); if (qr) $('room').value = qr.toUpperCase();
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return; const k = e.key.toLowerCase(); Input.keys[k] = true; if (k === 'shift') Input.keys.shift = true;
  if (k === 'r') Input.r = true; if (k >= '1' && k <= '3') Input.sw = +k - 1; if (['w', 'a', 's', 'd', ' '].includes(k)) e.preventDefault();
});
addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); Input.keys[k] = false; if (k === 'shift') Input.keys.shift = false; });
Input.cx = 0; Input.cy = 0; Input.lockMode = false;
addEventListener('mousemove', (e) => {
  Input.cx = (e.clientX / innerWidth - 0.5) * 2; Input.cy = (e.clientY / innerHeight - 0.5) * 2;
  if (!Input.locked) return; const m = myPlayer(); if (!m || m.down || m.dead || !running) return;
  m.a += e.movementX * 0.0022; Input.pitch = clamp(Input.pitch - e.movementY * 0.0022, -1.3, 1.3);
});
// cursor steering (default): move the cursor toward a screen edge to turn, up/down to look; centre = hold still
(function cursorTurn() {
  let last = performance.now();
  (function loop(t) {
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    const m = typeof myPlayer === 'function' ? myPlayer() : null;
    if (m && running && !Input.locked && !m.down && !m.dead && !document.body.classList.contains('touch')) {
      const dz = 0.12, f = (v) => Math.abs(v) < dz ? 0 : Math.sign(v) * Math.pow((Math.abs(v) - dz) / (1 - dz), 1.6);
      m.a += f(Input.cx) * 3.2 * dt; Input.pitch = clamp(Input.pitch - f(Input.cy) * 1.6 * dt, -1.3, 1.3);
    }
    requestAnimationFrame(loop);
  })(last);
})();
document.addEventListener('pointerlockchange', () => { Input.locked = document.pointerLockElement === $('c'); if (!Input.locked) { Input.down = false; Input.fired = false; } });
addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'q' && running && e.target.tagName !== 'INPUT') { if (Input.locked) document.exitPointerLock(); else $('c').requestPointerLock && $('c').requestPointerLock(); } });
addEventListener('mousedown', (e) => {
  if (e.target.tagName !== 'CANVAS' || e.button !== 0 || !running || document.body.classList.contains('touch')) return;
  Input.down = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) { Input.down = false; Input.fired = false; } });
addEventListener('blur', () => { Input.keys = {}; Input.down = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('wheel', (e) => { const m = myPlayer(); if (m && running) Input.sw = (m.w + (e.deltaY > 0 ? 1 : 2)) % 3; });

// ---------- touch: left stick = move, right-half drag = look, FIRE button, action buttons ----------
(function touchInit() {
  if (!(navigator.maxTouchPoints > 0) || !matchMedia('(pointer:coarse)').matches) return;
  document.body.classList.add('touch'); $('touchUI').classList.remove('hidden');
  const R = 55, st = {}, stickEl = $('stickM');
  addEventListener('touchstart', (e) => {
    if (!running || (e.target.closest && e.target.closest('#end,#lost'))) return;
    for (const t of e.changedTouches) {
      if (t.target.closest && t.target.closest('.tbtn')) continue;
      const kind = t.clientX < innerWidth / 2 ? 'm' : 'l'; if (Object.values(st).some((s) => s.kind === kind)) continue;
      st[t.identifier] = { kind, ox: t.clientX, oy: t.clientY, lx: t.clientX, ly: t.clientY };
      if (kind === 'm') { stickEl.style.display = 'block'; stickEl.style.left = t.clientX - 60 + 'px'; stickEl.style.top = t.clientY - 60 + 'px'; stickEl.firstElementChild.style.transform = ''; }
    }
    e.preventDefault();
  }, { passive: false });
  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      const s = st[t.identifier]; if (!s) continue;
      if (s.kind === 'm') { let dx = t.clientX - s.ox, dy = t.clientY - s.oy; const d = Math.hypot(dx, dy), k = d > R ? R / d : 1; dx *= k; dy *= k; stickEl.firstElementChild.style.transform = `translate(${dx}px,${dy}px)`; Input.tm = d > 8 ? { x: dx / R, y: dy / R } : { x: 0, y: 0 }; }
      else { const m = myPlayer(); if (m && !m.down && !m.dead) { m.a += (t.clientX - s.lx) * 0.006; Input.pitch = clamp(Input.pitch - (t.clientY - s.ly) * 0.006, -1.3, 1.3); } s.lx = t.clientX; s.ly = t.clientY; }
    }
    e.preventDefault();
  }, { passive: false });
  const end = (e) => { for (const t of e.changedTouches) { const s = st[t.identifier]; if (!s) continue; if (s.kind === 'm') { stickEl.style.display = 'none'; Input.tm = null; } delete st[t.identifier]; } };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
  const btn = (id, down, up) => { const b = $(id); b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); down(); }, { passive: false }); b.addEventListener('touchend', (e) => { e.preventDefault(); up && up(); }); };
  btn('bF', () => { Input.down = true; Input.fired = false; }, () => { Input.down = false; Input.fired = false; });
  btn('bE', () => (Input.keys.e = true), () => (Input.keys.e = false));
  btn('bR', () => (Input.r = true));
  btn('bW', () => { const m = myPlayer(); if (m) Input.sw = (m.w + 1) % 3; });
  btn('bS', () => (Input.keys.shift = !Input.keys.shift));
})();
