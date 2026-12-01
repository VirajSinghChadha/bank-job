'use strict';
// GTA-style HUD drawn on a 2D overlay canvas
const HUDF = '900 italic 30px Impact, "Arial Black", sans-serif';
function outText(c, t, x, y, fill, lw) { c.lineJoin = 'round'; c.lineWidth = lw || 5; c.strokeStyle = '#000'; c.strokeText(t, x, y); c.fillStyle = fill; c.fillText(t, x, y); }
function star(c, x, y, r, fill) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr_ = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr_, y + Math.sin(a) * rr_); } c.closePath(); c.lineWidth = 3; c.strokeStyle = '#000'; c.stroke(); c.fillStyle = fill; c.fill(); }
Render.hud = function (me) {
  const c = this.c, G = Game, k = this.dpr, W = this.W, H = this.H, now = performance.now();
  c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, W, H);
  // damage / low health
  if (FX.hurt > 0 || me && me.hp < 30 && !me.down) { const a = Math.max(FX.hurt * 0.55, me && me.hp < 30 && !me.down ? 0.25 + 0.12 * Math.sin(now / 160) : 0); const g = c.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.85); g.addColorStop(0, 'rgba(150,0,0,0)'); g.addColorStop(1, `rgba(150,0,0,${a * 1.5})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  // money (top right)
  c.textAlign = 'right'; c.font = '900 italic 44px Impact, "Arial Black", sans-serif'; outText(c, '$' + String(G.delivered).padStart(6, '0'), W - 26, 56, '#8fd35a', 7);
  c.font = '900 italic 18px Impact, sans-serif'; outText(c, 'TARGET $' + G.target.toLocaleString(), W - 26, 80, '#e7e7e7', 4);
  if (me && me.carry) { c.font = '900 italic 22px Impact, sans-serif'; outText(c, 'CARRYING $' + me.carry.toLocaleString(), W - 26, 106, '#ffd24d', 5); }
  // wanted stars
  const lvl = G.alarm ? Math.min(6, 1 + G.wave) : 0, flash = G.alarm && (Math.floor(now / 400) % 2 === 0);
  for (let i = 0; i < 6; i++) star(c, W - 36 - i * 34, 136, 14, i < lvl ? (flash && i === lvl - 1 ? '#fff' : '#f5c518') : 'rgba(0,0,0,.45)');
  if (G.alarm) { c.font = '900 italic 15px Impact, sans-serif'; outText(c, 'REINFORCEMENTS IN ' + Math.max(0, Math.round(G.waveT)) + 's', W - 26, 168, '#7fb2ff', 4); }
  // weapon
  if (me && !me.dead) { const W0 = WEAPONS[me.w]; c.font = '900 italic 24px Impact, sans-serif'; outText(c, W0.name, W - 26, G.alarm ? 198 : 176, '#fff', 5); c.font = '900 italic 34px Impact, sans-serif'; outText(c, me.reloadT > 0 ? 'RELOADING' : me.ammo[me.w] + ' / ' + W0.mag, W - 26, G.alarm ? 234 : 212, me.ammo[me.w] === 0 ? '#ff5a4d' : '#fff', 6); }
  // radar (bottom left, rotates with heading)
  const R = Math.min(78, H * 0.13), cx = 28 + R + 6, cy = H - 28 - R - 40;
  if (me) {
    c.save(); c.beginPath(); c.arc(cx, cy, R, 0, 7); c.clip(); c.fillStyle = '#1a1c20'; c.fillRect(cx - R, cy - R, R * 2, R * 2);
    c.translate(cx, cy); c.rotate(-Math.PI / 2 - me.a); const ks = 0.34; c.scale(ks, ks); c.translate(-me.x, -me.y); c.globalAlpha = 0.9; c.drawImage(this.mapC, 0, 0); c.globalAlpha = 1;
    const dot = (x, y, col, r_) => { c.beginPath(); c.arc(x, y, r_ / ks, 0, 7); c.fillStyle = col; c.fill(); c.lineWidth = 1.5 / ks; c.strokeStyle = '#000'; c.stroke(); };
    for (const n of G.npcs) { if (n.k === 'civ') continue; if (n.k === 'grd' && !(G.alarm)) { dot(n.x, n.y, '#6aa6ff', 3.5); continue; } dot(n.x, n.y, '#3b6bff', 4); }
    dot(POI.van.x, POI.van.y, '#3cff6a', 5); if (!G.vaultOpen) dot(POI.drill.x, POI.drill.y, '#ffd24d', 5);
    for (const p of G.players.values()) if (p !== me) dot(p.x, p.y, PCOLS[p.col % 4], 4);
    c.restore(); c.beginPath(); c.arc(cx, cy, R, 0, 7); c.lineWidth = 5; c.strokeStyle = '#000'; c.stroke();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(cx, cy - 7); c.lineTo(cx + 6, cy + 6); c.lineTo(cx, cy + 3); c.lineTo(cx - 6, cy + 6); c.closePath(); c.fill(); c.lineWidth = 2; c.strokeStyle = '#000'; c.stroke();
    // health bar under radar
    const bw = R * 2, by = cy + R + 12; c.fillStyle = '#000'; c.fillRect(cx - R - 2, by - 2, bw + 4, 14); c.fillStyle = '#3a1210'; c.fillRect(cx - R, by, bw, 10);
    c.fillStyle = me.hp > 30 ? '#d94b3a' : (Math.floor(now / 150) % 2 ? '#ff2a1a' : '#a01010'); c.fillRect(cx - R, by, bw * clamp(me.hp / 100, 0, 1), 10);
  }
  // teammates
  let ty = 18; c.textAlign = 'left'; c.font = '900 italic 17px Impact, sans-serif';
  for (const p of G.players.values()) { if (p === me) continue; outText(c, p.name + (p.dead ? ' (DEAD)' : p.down ? ' (DOWN)' : ' ' + Math.round(p.hp) + '%'), 20, ty + 14, PCOLS[p.col % 4], 4); ty += 24; }
  // objective / subtitles
  c.textAlign = 'center';
  const obj = !G.vaultOpen ? (G.drillOn ? 'Defend the drill!' : 'Drill the vault door') : (me && me.carry ? 'Take the cash to the getaway van' : 'Grab the money bags from the vault');
  c.font = '900 italic 20px Impact, sans-serif'; outText(c, obj.toUpperCase(), W / 2, 34, '#ffd24d', 5);
  if (G.drillOn && !G.vaultOpen) { c.fillStyle = '#000'; c.fillRect(W / 2 - 122, 44, 244, 16); c.fillStyle = '#f0a020'; c.fillRect(W / 2 - 120, 46, 240 * G.drillProg, 12); }
  // crosshair
  if (me && !me.down && !me.dead) {
    const sp = 6 + (me.bloom || 0) * 160 + (me.moving ? 3 : 0), hx = FX.hitMark > 0; c.strokeStyle = hx ? '#ff3b3b' : 'rgba(255,255,255,.92)'; c.lineWidth = 2.5; const x = W / 2, y = H / 2;
    c.beginPath(); c.moveTo(x - sp - 7, y); c.lineTo(x - sp, y); c.moveTo(x + sp, y); c.lineTo(x + sp + 7, y); c.moveTo(x, y - sp - 7); c.lineTo(x, y - sp); c.moveTo(x, y + sp); c.lineTo(x, y + sp + 7); c.stroke();
    c.fillStyle = hx ? '#ff3b3b' : '#fff'; c.beginPath(); c.arc(x, y, 1.6, 0, 7); c.fill();
    if (hx) { c.beginPath(); c.moveTo(x - 12, y - 12); c.lineTo(x - 6, y - 6); c.moveTo(x + 12, y - 12); c.lineTo(x + 6, y - 6); c.moveTo(x - 12, y + 12); c.lineTo(x - 6, y + 6); c.moveTo(x + 12, y + 12); c.lineTo(x + 6, y + 6); c.stroke(); }
  }
  // interact prompt
  const it = Input.act;
  if (it && me && !me.down) {
    c.font = '900 italic 22px Impact, sans-serif'; const label = it.label.toUpperCase(); const tw = c.measureText(label).width;
    c.fillStyle = '#fff'; c.beginPath(); c.roundRect(W / 2 - tw / 2 - 44, H / 2 + 60, 34, 34, 5); c.fill(); c.lineWidth = 3; c.strokeStyle = '#000'; c.stroke(); c.fillStyle = '#000'; c.textAlign = 'center'; c.fillText('E', W / 2 - tw / 2 - 27, H / 2 + 86);
    c.textAlign = 'left'; outText(c, label, W / 2 - tw / 2 - 2, H / 2 + 86, '#fff', 5);
    if (Input.hold > 0 && it.time > 0.3) { c.fillStyle = '#000'; c.fillRect(W / 2 - 82, H / 2 + 102, 164, 14); c.fillStyle = '#8fd35a'; c.fillRect(W / 2 - 80, H / 2 + 104, 160 * clamp(Input.hold / it.time, 0, 1), 10); }
  }
  // subtitles (toasts)
  c.textAlign = 'center'; c.font = '700 20px Arial, sans-serif'; let sy = H - 30;
  for (let i = this.toasts.length - 1; i >= 0; i--) { const t = this.toasts[i]; t.t -= 1 / 60; if (t.t <= 0) { this.toasts.splice(i, 1); continue; } c.globalAlpha = Math.min(1, t.t); outText(c, t.m, W / 2, sy, t.col, 5); sy -= 28; c.globalAlpha = 1; }
  // wasted
  if (me && (me.down || me.dead)) {
    c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.font = '900 italic 110px Impact, "Arial Black", sans-serif'; outText(c, me.dead ? 'WASTED' : 'DOWN', W / 2, H / 2 + 20, '#d6362b', 14);
    c.font = '900 italic 24px Impact, sans-serif'; outText(c, me.dead ? 'SPECTATING' : 'BLEEDING OUT IN ' + Math.max(0, Math.round(me.bleed)) + 's — WAIT FOR A REVIVE', W / 2, H / 2 + 64, '#fff', 5);
  }
  if (Net.mode === 'client') { c.textAlign = 'left'; c.font = '700 12px Arial'; outText(c, 'PING ' + Math.round(Net.rtt) + 'ms', 20, H - 14, Net.rtt > 150 ? '#ff5a4d' : '#8fd35a', 3); }
  if (running && !document.body.classList.contains('touch') && !Game.over) { c.textAlign = 'center'; c.font = '700 13px Arial'; outText(c, Input.locked ? 'MOUSE-LOCK LOOK · Q = back to cursor turning' : 'MOVE CURSOR TO LEFT/RIGHT TO TURN · UP/DOWN TO LOOK · Q = MOUSE-LOCK MODE', W / 2, H - 8, '#ddd', 3); }
};
