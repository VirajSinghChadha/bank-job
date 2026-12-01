'use strict';
// First-person 3D view (three.js). The game logic stays 2D on the grid; here px -> metres (1px = 4cm), y-up.
const M = 0.04, WALLH = 3.4;
const View = {
  ready: false, hum: new Map(), ragv: new Map(), itemv: new Map(), tags: new Map(), mats: new Map(), flashT: 0, kz: 0, swapT: 0, lastW: 0, bobT: 0, shakeT: 0,
  mat(hex, o) { const k = hex + (o ? JSON.stringify(o) : ''); let m = this.mats.get(k); if (!m) { m = new THREE.MeshLambertMaterial(Object.assign({ color: hex }, o || {})); this.mats.set(k, m); } return m; },
  box(w, h, d, col, x, y, z, parent) { const m = new THREE.Mesh(this.G.box, typeof col === 'string' ? this.mat(col) : col); m.scale.set(w, h, d); m.position.set(x, y, z); if (parent) parent.add(m); return m; },
  sph(r, col, x, y, z, parent, sy) { const m = new THREE.Mesh(this.G.sph, typeof col === 'string' ? this.mat(col) : col); m.scale.set(r, r * (sy || 1), r); m.position.set(x, y, z); if (parent) parent.add(m); return m; },
  cyl(r, h, col, x, y, z, parent) { const m = new THREE.Mesh(this.G.cyl, typeof col === 'string' ? this.mat(col) : col); m.scale.set(r, h, r); m.position.set(x, y, z); if (parent) parent.add(m); return m; },
  cv(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t; },
  init(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.autoClear = false; r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.G = { box: new THREE.BoxGeometry(1, 1, 1), sph: new THREE.SphereGeometry(1, 14, 10), cyl: new THREE.CylinderGeometry(1, 1, 1, 18), cap: new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), circ: new THREE.CircleGeometry(1, 20) };
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog(0xf0a070, 60, 260);
    this.cam = new THREE.PerspectiveCamera(78, 1, 0.05, 500); this.cam.rotation.order = 'YXZ'; this.scene.add(this.cam);
    this.scene.add(new THREE.HemisphereLight(0xfff0e0, 0x6a5a50, 0.82));
    const sun = new THREE.DirectionalLight(0xffe0b0, 0.6); sun.position.set(-30, 60, 20); this.scene.add(sun);
    this.vmScene = new THREE.Scene(); this.vmCam = new THREE.PerspectiveCamera(55, 1, 0.01, 10);
    this.vmScene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 1.0)); const vd = new THREE.DirectionalLight(0xffffff, 0.5); vd.position.set(1, 2, 1); this.vmScene.add(vd);
    this.buildWorld(); this.buildViewmodel(); this.buildParticles();
    this.ready = true; this.resize();
  },
  resize() { const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false); this.cam.aspect = this.vmCam.aspect = w / h; this.cam.updateProjectionMatrix(); this.vmCam.updateProjectionMatrix(); },
  // ---------------- world ----------------
  buildWorld() {
    const sc = this.scene, T = (w, h, fn) => this.cv(w, h, fn);
    // sky
    const sky = T(8, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#1d2b55'); g.addColorStop(0.45, '#7a5a8a'); g.addColorStop(0.7, '#ff8f5a'); g.addColorStop(1, '#ffd08a'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
    const sm = new THREE.Mesh(new THREE.SphereGeometry(420, 16, 12), new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false })); sc.add(sm); this.sky = sm;
    // ground far
    const gnd = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), this.mat(0x34363c)); gnd.rotation.x = -Math.PI / 2; gnd.position.set(WW * M / 2, -0.05, WH * M / 2); sc.add(gnd);
    // floor texture (2x)
    const floor = this.cv(WW * 2, WH * 2, (c) => {
      c.scale(2, 2); const R = (x0, y0, x1, y1, f) => { c.fillStyle = f; c.fillRect(x0 * CELL, y0 * CELL, (x1 - x0 + 1) * CELL, (y1 - y0 + 1) * CELL); };
      R(0, 0, 59, 39, '#4b6b3c'); for (let i = 0; i < 700; i++) { c.fillStyle = `rgba(${30 + Math.random() * 30},${70 + Math.random() * 40},40,.3)`; c.fillRect(Math.random() * WW, Math.random() * WH, 3, 3); }
      R(1, 28, 58, 29, '#9a9a98'); for (let x = 0; x < WW; x += 60) { c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(x, 28 * CELL, 2, 60); }
      R(1, 30, 58, 38, '#2e3036'); for (let i = 0; i < 2500; i++) { c.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`; c.fillRect(Math.random() * WW, 30 * CELL + Math.random() * 270, 2, 2); }
      c.fillStyle = '#d9c64a'; c.fillRect(0, 34 * CELL - 3, WW, 2); c.fillRect(0, 34 * CELL + 2, WW, 2);
      c.fillStyle = '#ddd'; for (let x = 0; x < WW; x += 120) c.fillRect(x + 30, 31 * CELL + 10, 60, 3), c.fillRect(x + 30, 37 * CELL - 10, 60, 3);
      R(1, 1, 5, 27, '#8e8e8a'); R(54, 1, 58, 27, '#8e8e8a'); R(1, 1, 58, 2, '#8e8e8a');
      for (let r = 4; r <= 26; r++) for (let q = 7; q <= 37; q++) { c.fillStyle = (q + r) % 2 ? '#ece6d6' : '#cfc7b2'; c.fillRect(q * CELL, r * CELL, CELL, CELL); }
      R(7, 4, 37, 10, '#6e4f3a');
      for (let r = 15; r <= 26; r++) for (let q = 39; q <= 52; q++) { c.fillStyle = (q + r) % 2 ? '#5d2f33' : '#552a2e'; c.fillRect(q * CELL, r * CELL, CELL, CELL); }
      for (let r = 4; r <= 13; r++) for (let q = 39; q <= 52; q++) { c.fillStyle = (q + r) % 2 ? '#80858c' : '#767b83'; c.fillRect(q * CELL, r * CELL, CELL, CELL); }
      c.fillStyle = '#e8c33a'; for (let i = 0; i < 8; i++) { c.save(); c.translate(35.3 * CELL + i * 14, 7 * CELL); c.rotate(-0.8); c.fillRect(0, 0, 7, 120); c.restore(); }
      c.strokeStyle = 'rgba(60,255,110,.8)'; c.lineWidth = 4; c.setLineDash([10, 8]); c.beginPath(); c.arc(POI.van.x, POI.van.y, POI.van.r - 10, 0, 7); c.stroke(); c.setLineDash([]);
      c.fillStyle = 'rgba(255,255,255,.6)'; c.font = 'bold 14px sans-serif'; c.textAlign = 'center'; c.fillText('GETAWAY', POI.van.x, POI.van.y + 70);
    });
    const fp = new THREE.Mesh(new THREE.PlaneGeometry(WW * M, WH * M), new THREE.MeshLambertMaterial({ map: floor })); fp.rotation.x = -Math.PI / 2; fp.position.set(WW * M / 2, 0, WH * M / 2); sc.add(fp);
    // blood decal overlay
    this.decalTex = new THREE.CanvasTexture(FX.decal); this.decalTex.anisotropy = 4;
    const dp = new THREE.Mesh(new THREE.PlaneGeometry(WW * M, WH * M), new THREE.MeshBasicMaterial({ map: this.decalTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, fog: false }));
    dp.rotation.x = -Math.PI / 2; dp.position.set(WW * M / 2, 0.012, WH * M / 2); dp.renderOrder = 1; sc.add(dp);
    // walls
    const wallTex = (a, b, brick) => T(128, 256, (c, w, h) => {
      c.fillStyle = a; c.fillRect(0, 0, w, h);
      if (brick) { c.fillStyle = b; for (let y = 0; y < h; y += 16) { c.fillRect(0, y, w, 2); for (let x = (y / 16 % 2) * 16; x < w; x += 32) c.fillRect(x, y, 2, 16); } }
      else { c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, h * 0.72, w, h * 0.28); c.fillStyle = b; c.fillRect(0, h * 0.72 - 3, w, 4); for (let i = 0; i < 300; i++) { c.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }
    });
    const cellsBank = [], cellsOut = [];
    for (let r = 0; r < ROWS; r++) for (let q = 0; q < COLS; q++) if (grid[r * COLS + q] === 1) { (q >= 6 && q <= 53 && r >= 3 && r <= 27 ? cellsBank : cellsOut).push([q, r]); }
    const mkWalls = (cells, tex, h) => { const im = new THREE.InstancedMesh(this.G.box, new THREE.MeshLambertMaterial({ map: tex }), cells.length), mm = new THREE.Matrix4(); cells.forEach(([q, r], i) => { mm.makeScale(CELL * M, h, CELL * M); mm.setPosition((q + 0.5) * CELL * M, h / 2, (r + 0.5) * CELL * M); im.setMatrixAt(i, mm); }); sc.add(im); };
    mkWalls(cellsBank, wallTex('#c9bda4', '#6b5a44', false), WALLH); mkWalls(cellsOut, wallTex('#7a7f86', '#555', true), 4.2);
    // ceiling with light panels
    const ceil = T(128, 128, (c, w, h) => { c.fillStyle = '#d9d3c4'; c.fillRect(0, 0, w, h); c.strokeStyle = '#a9a394'; c.lineWidth = 3; c.strokeRect(0, 0, w, h); });
    ceil.wrapS = ceil.wrapT = THREE.RepeatWrapping; ceil.repeat.set(48 * CELL * M / 1.2 / 1, 25 * CELL * M / 1.2);
    const cp = new THREE.Mesh(new THREE.PlaneGeometry(48 * CELL * M, 25 * CELL * M), new THREE.MeshLambertMaterial({ map: ceil })); cp.rotation.x = Math.PI / 2; cp.position.set(30 * CELL * M, WALLH, 15.5 * CELL * M); sc.add(cp);
    const lamp = new THREE.MeshBasicMaterial({ color: 0xfff4d0 });
    for (let q = 9; q < 53; q += 5) for (let r = 5; r < 27; r += 5) { if (q > 37 && q < 40) continue; this.box(1.6, 0.05, 0.5, lamp, (q + 0.5) * CELL * M, WALLH - 0.03, (r + 0.5) * CELL * M, sc); }
    // props
    for (const p of PROPS) this.buildProp(p);
    // vault door
    const vd = this.vaultDoor = new THREE.Group(); vd.position.set(38.5 * CELL * M, 0, 9.5 * CELL * M);
    this.cyl(1.7, 0.7, '#5d646d', 0, 1.7, 0, vd).rotation.z = Math.PI / 2; this.cyl(1.5, 0.74, '#8b939d', 0, 1.7, 0, vd).rotation.z = Math.PI / 2;
    const wheel = this.cyl(0.5, 0.1, '#c7b25a', -0.45, 1.7, 0, vd); wheel.rotation.z = Math.PI / 2; for (let i = 0; i < 3; i++) { const s = this.box(0.06, 1.0, 0.06, '#c7b25a', -0.5, 1.7, 0, vd); s.rotation.x = i * Math.PI / 3; }
    this.box(1.2, 3.4, 4.0, '#434950', 0, 1.7, 0, vd).scale.x = 0.3; sc.add(vd);
    // drill
    const dr = this.drillM = new THREE.Group(); dr.position.set(POI.drill.x * M + 1.0, 0, POI.drill.y * M);
    this.box(0.6, 0.5, 0.7, '#e08a1e', 0, 1.3, 0, dr); this.box(0.5, 1.4, 0.5, '#777', 0, 0.7, 0, dr); this.bit = this.cyl(0.08, 0.9, '#bbb', 0.5, 1.3, 0, dr); this.bit.rotation.z = Math.PI / 2; dr.visible = false; sc.add(dr);
    // markers
    const mk = (col) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 8, 24, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, fog: false })); m.visible = false; sc.add(m); return m; };
    this.mkDep = mk(0x3cff6a); this.mkDrill = mk(0xffd24d);
    // skyline & lamps & signs
    const wintex = [];
    for (let i = 0; i < 4; i++) wintex.push(T(64, 128, (c, w, h) => { c.fillStyle = ['#3a3f52', '#4a3f3a', '#2f3b4a', '#474b57'][i]; c.fillRect(0, 0, w, h); for (let y = 6; y < h; y += 12) for (let x = 6; x < w; x += 12) { c.fillStyle = Math.random() < 0.35 ? '#ffd88a' : '#1b2030'; c.fillRect(x, y, 6, 7); } }));
    let sd = 7; const rn = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    const placeB = (x, z) => { const w = 10 + rn() * 8, d = 10 + rn() * 8, h = [22, 34, 50, 70][(rn() * 4) | 0], t = wintex[(rn() * 4) | 0].clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w / 6, h / 8); const m = new THREE.Mesh(this.G.box, new THREE.MeshLambertMaterial({ map: t })); m.scale.set(w, h, d); m.position.set(x, h / 2, z); sc.add(m); };
    const W_ = WW * M, H_ = WH * M;
    for (let x = -50; x < W_ + 50; x += 16) { placeB(x, -14 - rn() * 25); placeB(x, H_ + 14 + rn() * 25); }
    for (let z = 0; z < H_; z += 16) { placeB(-14 - rn() * 25, z); placeB(W_ + 14 + rn() * 25, z); }
    for (const q of [4, 14, 24, 35, 45, 55]) { const x = (q + 0.5) * CELL * M, z = 28.4 * CELL * M; this.cyl(0.07, 5.2, '#2a2c30', x, 2.6, z, sc); this.box(0.9, 0.12, 0.3, '#2a2c30', x, 5.2, z + 0.4, sc); this.box(0.6, 0.06, 0.22, new THREE.MeshBasicMaterial({ color: 0xffe2a0 }), x, 5.12, z + 0.4, sc); }
    const sign = T(512, 96, (c, w, h) => { c.fillStyle = '#16301f'; c.fillRect(0, 0, w, h); c.strokeStyle = '#d8b54a'; c.lineWidth = 5; c.strokeRect(6, 6, w - 12, h - 12); c.fillStyle = '#e8d8a0'; c.font = '900 40px Georgia, serif'; c.textAlign = 'center'; c.fillText('FIRST NATIONAL BANK', w / 2, 62); });
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.7), new THREE.MeshBasicMaterial({ map: sign })); sp.position.set(19.5 * CELL * M, 2.3, 28 * CELL * M + 0.02); sc.add(sp);
    const sp2 = sp.clone(); sp2.position.x = 40 * CELL * M; sc.add(sp2);
    // cash on drawers + deposit box lights
    this.cashM = POI.drawers.map((d) => { const m = this.box(0.7, 0.14, 0.4, '#3f9a4d', d.x * M, 1.18, (d.y + 14) * M, sc); return m; });
    this.lightM = POI.boxes.map((b) => this.box(0.18, 0.12, 0.05, new THREE.MeshBasicMaterial({ color: 0xff3030 }), b.x * M, 1.7, (b.y - 14) * M, sc));
    this.buildDecor();
    const pl = (x, z, col, i) => { const l = new THREE.PointLight(col, i, 22); l.position.set(x, 2.6, z); sc.add(l); };
    pl(22 * CELL * M, 15 * CELL * M, 0xfff0d0, 0.55); pl(30 * CELL * M, 22 * CELL * M, 0xfff0d0, 0.4); pl(45 * CELL * M, 9 * CELL * M, 0xc8e0ff, 0.6); pl(45 * CELL * M, 21 * CELL * M, 0xffd8c0, 0.45);
  },

  buildDecor() {
    const sc = this.scene, X = (c) => (c + 0.5) * CELL * M, T = (w, h, fn) => this.cv(w, h, fn);
    const plant = (x, z) => { this.cyl(0.32, 0.55, '#6b3b2a', x, 0.27, z, sc); this.sph(0.5, '#2f7a3a', x, 1.0, z, sc, 1.1); this.sph(0.34, '#3a9448', x + 0.2, 1.4, z + 0.1, sc); };
    for (const [c, r] of [[7, 26], [37, 26], [7, 12], [37, 13], [39, 25], [52, 15], [7, 5]]) plant(X(c), X(r));
    // wall art + clock on the north wall of the lobby/staff area
    const art = [0, 1, 2].map((i) => T(128, 96, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, ['#2a5a8a', '#8a4a2a', '#3a6a4a'][i]); g.addColorStop(1, ['#e8c88a', '#d8a84a', '#c8d8a0'][i]); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#0003'; c.beginPath(); c.arc(w * (0.3 + i * 0.2), h * 0.6, 26, 0, 7); c.fill(); c.strokeStyle = '#6b4a2a'; c.lineWidth = 8; c.strokeRect(0, 0, w, h); }));
    [10, 17, 30].forEach((q, i) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.6), new THREE.MeshBasicMaterial({ map: art[i] })); p.position.set(X(q), 2.0, 4 * CELL * M + 0.03); sc.add(p); });
    const clock = new THREE.Mesh(new THREE.CircleGeometry(0.45, 24), new THREE.MeshBasicMaterial({ map: T(64, 64, (c) => { c.fillStyle = '#f4efe2'; c.beginPath(); c.arc(32, 32, 30, 0, 7); c.fill(); c.strokeStyle = '#222'; c.lineWidth = 4; c.stroke(); c.lineWidth = 3; c.beginPath(); c.moveTo(32, 32); c.lineTo(32, 12); c.moveTo(32, 32); c.lineTo(46, 38); c.stroke(); }) }));
    clock.position.set(X(24), 2.8, 4 * CELL * M + 0.03); sc.add(clock);
    // vault: gold + cash stacks along the walls
    const gold = this.mat('#d9b030'), cash = this.mat('#3a8a48');
    for (let q = 40; q < 52; q += 2) { for (let k = 0; k < 3; k++) for (let j = 0; j < 3 - k; j++) this.box(0.5, 0.18, 0.28, gold, X(q) + j * 0.55 - k * 0.27, 0.1 + k * 0.19, 4 * CELL * M + 0.4, sc); }
    for (const [c, r] of [[40, 12], [41, 12], [51, 12], [50, 12]]) { this.box(0.9, 0.9, 0.9, '#6b5a3a', X(c), 0.45, X(r), sc); this.box(0.8, 0.12, 0.8, cash, X(c), 0.96, X(r), sc); }
    // security cameras
    this.cams = []; for (const [x, z, ry] of [[7.2, 4.2, 0.7], [37.2, 4.2, 2.4], [52.6, 15.2, 3.9], [7.2, 26.8, -0.7], [37.2, 26.8, -2.4]]) { const g = new THREE.Group(); g.position.set(X(x), 3.0, X(z)); g.rotation.y = ry; this.box(0.3, 0.16, 0.16, '#dcdcdc', 0, 0, 0, g); this.sph(0.07, '#111', 0.16, 0, 0, g); const led = this.box(0.04, 0.04, 0.04, new THREE.MeshBasicMaterial({ color: 0xff2020 }), 0.1, 0.1, 0, g); this.cams.push(led); sc.add(g); }
    // outside: trees, hydrants, bins
    for (const [c, r] of [[3, 6], [3, 14], [3, 22], [56, 6], [56, 14], [56, 22], [20, 1], [40, 1]]) { this.cyl(0.18, 2.6, '#5a3f28', X(c), 1.3, X(r), sc); this.sph(1.5, '#2d6f35', X(c), 3.5, X(r), sc, 1.15); this.sph(1.1, '#38833f', X(c) + 0.7, 3.0, X(r) + 0.4, sc); }
    for (const q of [8, 34, 50]) { this.cyl(0.14, 0.7, '#c92a2a', X(q), 0.35, 28.3 * CELL * M, sc); this.sph(0.17, '#c92a2a', X(q), 0.75, 28.3 * CELL * M, sc); }
    for (const q of [12, 26, 46]) this.cyl(0.28, 0.9, '#3f4a44', X(q), 0.45, 28.9 * CELL * M, sc);
    // entrance awning + door frame
    this.box(5.0, 0.2, 1.6, '#7a1f1f', X(29.5) - 0.6, 3.05, 28 * CELL * M + 0.2, sc);
    // flashing police lights timing
  },
  buildProp(p) {
    const sc = this.scene, x0 = p.c0 * CELL * M, z0 = p.r0 * CELL * M, w = (p.c1 - p.c0 + 1) * CELL * M, d = (p.r1 - p.r0 + 1) * CELL * M, cx = x0 + w / 2, cz = z0 + d / 2;
    if (p.t === TT.BENCH) { this.box(w, 0.1, d * 0.6, '#6b4a2c', cx, 0.45, cz, sc); this.box(w, 0.5, 0.08, '#6b4a2c', cx, 0.7, cz - d * 0.3, sc); for (const dx of [-w / 2 + 0.2, w / 2 - 0.2]) this.box(0.1, 0.42, d * 0.5, '#222', cx + dx, 0.21, cz, sc); }
    else if (p.t === TT.PILLAR) { this.cyl(0.55, WALLH, '#d7d2c6', cx, WALLH / 2, cz, sc); this.cyl(0.65, 0.3, '#b9b3a4', cx, 0.15, cz, sc); }
    else if (p.t === TT.COUNTER) { this.box(w, 1.05, d * 0.85, '#4a301c', cx, 0.52, cz, sc); this.box(w, 0.07, d * 0.95, '#bdb7a8', cx, 1.08, cz, sc); const g = this.box(w, 0.7, 0.04, new THREE.MeshLambertMaterial({ color: 0x9fd3e6, transparent: true, opacity: 0.25 }), cx, 1.5, cz + d * 0.2, sc); }
    else if (p.t === TT.DESK) { this.box(w, 0.08, d * 0.75, '#6b4a2c', cx, 0.76, cz, sc); this.box(w, 0.7, 0.06, '#4a301c', cx, 0.4, cz + d * 0.3, sc); this.box(0.5, 0.35, 0.05, '#111', cx, 1.05, cz - 0.1, sc); this.box(0.5, 0.3, 0.02, new THREE.MeshBasicMaterial({ color: 0x6fb5e8 }), cx, 1.05, cz - 0.07, sc); }
    else if (p.t === TT.SAFE) { this.box(w, 2.1, d * 0.8, '#454b52', cx, 1.05, cz, sc); for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) this.box(w / 3 - 0.12, 0.35, 0.04, '#6b727b', x0 + w / 6 + i * w / 3, 0.35 + j * 0.45, cz - d * 0.4 - 0.02, sc); }
    else if (p.t === TT.CAR || p.t === TT.VAN) {
      const cols = [0xb83a3a, 0x3a6ab8, 0xd6d6d6, 0x3ab87a, 0xc0762a], col = p.t === TT.VAN ? 0xeaeaee : cols[p.col % 5], lg = w > d;
      const L = lg ? w - 0.2 : d - 0.2, Wd = lg ? d - 0.3 : w - 0.3, g = new THREE.Group(); g.position.set(cx, 0, cz); if (!lg) g.rotation.y = Math.PI / 2;
      const police = p.t === TT.CAR && p.col === 4, body = new THREE.MeshLambertMaterial({ color: police ? 0x14161a : col }), glass = new THREE.MeshLambertMaterial({ color: 0x24394a }), chrome = this.mat('#9aa0a8'), dark = this.mat('#111');
      if (p.t === TT.VAN) { this.box(L, 1.5, Wd, body, 0, 1.05, 0, g); this.box(L * 0.2, 0.6, Wd * 0.98, glass, L * 0.34, 1.5, 0, g); this.box(L * 0.5, 0.18, 0.05, '#2b9f4a', -L * 0.1, 1.0, Wd / 2 + 0.01, g); this.box(L * 0.5, 0.18, 0.05, '#2b9f4a', -L * 0.1, 1.0, -Wd / 2 - 0.01, g); this.box(0.04, 1.2, 0.05, '#bbb', -L / 2 - 0.01, 1.1, 0, g); }
      else { this.box(L, 0.6, Wd, body, 0, 0.6, 0, g); this.box(L * 0.52, 0.55, Wd * 0.9, glass, -L * 0.05, 1.15, 0, g); this.box(L * 0.5, 0.05, Wd * 0.88, body, -L * 0.05, 1.45, 0, g); this.box(L * 0.2, 0.04, Wd * 0.96, body, L * 0.38, 0.92, 0, g); this.box(L * 0.18, 0.04, Wd * 0.96, body, -L * 0.42, 0.92, 0, g);
        for (const sz of [-Wd / 2 - 0.08, Wd / 2 + 0.08]) this.box(0.1, 0.1, 0.12, body, L * 0.12, 0.98, sz, g); this.box(0.04, 0.12, 0.3, '#e8e8e8', -L / 2 - 0.02, 0.45, 0, g); }
      this.box(0.14, 0.18, Wd * 1.02, dark, L / 2, 0.3, 0, g); this.box(0.14, 0.18, Wd * 1.02, dark, -L / 2, 0.3, 0, g);
      for (const sx of [-L * 0.32, L * 0.32]) for (const sz of [-Wd / 2, Wd / 2]) { const wh = this.cyl(0.33, 0.24, '#0d0d0d', sx, 0.33, sz, g); wh.rotation.x = Math.PI / 2; const rim = this.cyl(0.19, 0.26, chrome, sx, 0.33, sz, g); rim.rotation.x = Math.PI / 2; }
      for (const sz of [-Wd * 0.35, Wd * 0.35]) { this.box(0.06, 0.16, 0.3, new THREE.MeshBasicMaterial({ color: 0xfff2b0 }), L / 2, 0.68, sz, g); this.box(0.06, 0.12, 0.3, new THREE.MeshBasicMaterial({ color: 0xc01818 }), -L / 2, 0.68, sz, g); }
      if (police) { for (const sz of [-Wd / 2 - 0.005, Wd / 2 + 0.005]) this.box(L * 0.36, 0.3, 0.02, '#e8e8ee', 0, 0.62, sz, g); const lb = this.box(0.3, 0.1, Wd * 0.6, dark, -L * 0.05, 1.54, 0, g); const r = this.box(0.28, 0.1, Wd * 0.28, new THREE.MeshBasicMaterial({ color: 0x551111 }), -L * 0.05, 1.62, -Wd * 0.16, g), b = this.box(0.28, 0.1, Wd * 0.28, new THREE.MeshBasicMaterial({ color: 0x111155 }), -L * 0.05, 1.62, Wd * 0.16, g); (this.pl = this.pl || []).push({ r, b }); }
      sc.add(g);
    }
  },
  // ---------------- characters ----------------
  makeHuman(S, kind, id) {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const rnd = mulberry32(id * 31 + 5), sh = new THREE.Mesh(this.G.circ, new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.03; sh.scale.setScalar(0.55); root.add(sh);
    const shorts = kind === 'civ' && rnd() < 0.3, hood = kind === 'civ' && rnd() < 0.3;
    const mkLeg = (z) => { const p = new THREE.Group(); p.position.set(0, 0.93, z); this.box(0.22, 0.48, 0.24, S.pants, 0, -0.24, 0, p); this.box(0.2, 0.44, 0.22, shorts ? S.skin : S.pants, 0, -0.7, 0, p); this.box(0.36, 0.13, 0.25, kind === 'ply' ? '#111' : '#2a2320', 0.07, -0.9, 0, p); body.add(p); return p; };
    const legL = mkLeg(-0.13), legR = mkLeg(0.13);
    const torso = this.box(0.32, 0.64, 0.54, S.shirt, 0, 1.25, 0, body); this.box(0.33, 0.08, 0.55, '#1a1a1a', 0, 0.95, 0, body);
    if (S.vest) { this.box(0.37, 0.5, 0.58, '#2c3138', 0, 1.27, 0, body); this.box(0.1, 0.12, 0.2, '#555', 0.2, 1.3, 0.1, body); }
    if (kind === 'grd') { this.box(0.03, 0.4, 0.07, '#1d2433', 0.17, 1.28, 0, body); this.box(0.05, 0.08, 0.08, '#d8b54a', 0.17, 1.45, 0.17, body); }
    if (kind === 'cop') { this.box(0.05, 0.1, 0.1, '#d8b54a', 0.17, 1.45, 0.17, body); this.box(0.34, 0.07, 0.56, '#222', 0, 0.99, 0, body); }
    if (hood) this.box(0.3, 0.2, 0.46, S.shirt, -0.12, 1.55, 0, body);
    const mkArm = (z) => { const p = new THREE.Group(); p.position.set(0, 1.5, z); this.box(0.16, 0.6, 0.16, S.shirt, 0, -0.3, 0, p); this.sph(0.075, S.skin, 0, -0.64, 0, p); if (kind === 'ply') this.box(0.17, 0.08, 0.17, S.accent || '#f55', 0, -0.12, 0, p); body.add(p); return p; };
    const armL = mkArm(-0.34), armR = mkArm(0.34);
    this.box(0.1, 0.12, 0.12, S.skin, 0, 1.58, 0, body);
    const head = this.sph(0.2, S.skin, 0.01, 1.74, 0, body, 1.1);
    if (kind !== 'ply' && kind !== 'swt') { for (const z of [-0.07, 0.07]) { this.box(0.02, 0.045, 0.05, '#fff', 0.195, 1.76, z, body); this.box(0.02, 0.03, 0.03, '#1a1410', 0.205, 1.76, z, body); this.box(0.02, 0.015, 0.07, '#2a1c12', 0.2, 1.805, z, body); } this.box(0.04, 0.05, 0.04, S.skin, 0.21, 1.72, 0, body); this.box(0.02, 0.012, 0.09, '#8a4a3a', 0.2, 1.67, 0, body); if (kind === 'civ' && rnd() < 0.35) this.box(0.03, 0.05, 0.22, '#0c0c0c', 0.215, 1.77, 0, body); }
    if (kind === 'ply') for (const z of [-0.06, 0.06]) this.box(0.02, 0.03, 0.04, '#111', 0.205, 1.765, z, body);
    if (kind === 'grd') { this.box(0.2, 0.05, 0.38, '#f0f0f0', 0.02, 1.52, 0, body); this.box(0.34, 0.04, 0.06, '#d8b54a', 0.0, 0.99, 0.2, body); }
    if (kind === 'civ' && rnd() < 0.5) { this.box(0.1, 0.16, 0.08, S.hat, -0.2, 1.7, 0, body); }
    if (kind === 'ply') { this.sph(0.225, '#111114', -0.005, 1.74, 0, body, 1.12); this.box(0.05, 0.08, 0.2, '#e9d0b0', 0.2, 1.76, 0, body); this.box(0.06, 0.03, 0.22, S.accent || '#f55', 0.19, 1.9, 0, body); }
    else if (kind === 'grd' || kind === 'cop') { const cap = new THREE.Mesh(this.G.cap, this.mat(S.hat)); cap.scale.set(0.23, 0.23, 0.23); cap.position.set(0, 1.78, 0); body.add(cap); this.box(0.14, 0.03, 0.26, S.hat, 0.22, 1.8, 0, body); this.box(0.04, 0.05, 0.05, '#d8b54a', 0.23, 1.86, 0, body); }
    else if (kind === 'swt') { this.sph(0.26, '#15171a', 0, 1.78, 0, body, 1.0); this.box(0.06, 0.1, 0.3, '#0a0a0c', 0.22, 1.76, 0, body); }
    else { const cap = new THREE.Mesh(this.G.cap, this.mat(S.hat)); cap.scale.set(0.215, 0.215, 0.215); cap.position.set(0, 1.76, 0); cap.rotation.x = -0.15; body.add(cap); if (rnd() < 0.4) this.box(0.04, 0.05, 0.3, '#111', 0.2, 1.76, 0, body); }
    const guns = [0, 1, 2].map((i) => { const g = new THREE.Group(); g.position.set(0.5, 1.28, 0.16); if (i === 0) { this.box(0.22, 0.07, 0.05, '#222', 0, 0, 0, g); this.box(0.05, 0.12, 0.05, '#333', -0.07, -0.08, 0, g); } else if (i === 1) { this.box(0.42, 0.1, 0.06, '#222', 0.04, 0, 0, g); this.box(0.05, 0.16, 0.05, '#333', 0, -0.12, 0, g); } else { this.box(0.7, 0.07, 0.07, '#2a2a2a', 0.1, 0, 0, g); this.box(0.22, 0.09, 0.09, '#6b4a2a', -0.1, -0.01, 0, g); } g.visible = false; body.add(g); return g; });
    return { root, body, legL, legR, armL, armR, guns, torso, head };
  },
  pose(h, o) {
    const sw = o.moving ? Math.sin(o.ph) * 0.8 : 0;
    h.legL.rotation.z = sw; h.legR.rotation.z = -sw;
    if (o.up) { h.armL.rotation.z = 2.9; h.armR.rotation.z = 2.9; h.armL.rotation.x = 0.35; h.armR.rotation.x = -0.35; h.armL.position.z = -0.34; h.armR.position.z = 0.34; }
    else if (o.aim) { h.armR.rotation.z = 1.5; h.armL.rotation.z = 1.45; h.armR.rotation.x = 0; h.armL.rotation.x = 0; h.armR.position.z = 0.2; h.armL.position.z = -0.05; }
    else { h.armL.rotation.z = -sw * 0.8; h.armR.rotation.z = sw * 0.8; h.armL.rotation.x = h.armR.rotation.x = 0; h.armL.position.z = -0.34; h.armR.position.z = 0.34; }
    h.body.rotation.z = o.lie ? -1.5 : o.stag ? 0.3 : 0; h.body.position.y = o.lie ? 0.22 : 0; h.body.scale.y = o.kneel ? 0.72 : 1;
    for (let i = 0; i < 3; i++) h.guns[i].visible = !!o.aim && i === o.w;
  },
  tag(p) {
    let t = this.tags.get(p.id); const key = p.name + p.col;
    if (!t || t.key !== key) { if (t) this.scene.remove(t.s); const tex = this.cv(256, 64, (c, w, h) => { c.font = '900 30px Impact, Arial Black, sans-serif'; c.textAlign = 'center'; c.lineWidth = 6; c.strokeStyle = '#000'; c.fillStyle = PCOLS[p.col % 4]; c.strokeText(p.name, w / 2, 42); c.fillText(p.name, w / 2, 42); }); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false })); s.scale.set(1.6, 0.4, 1); s.renderOrder = 10; this.scene.add(s); t = { s, key }; this.tags.set(p.id, t); }
    return t.s;
  },
  // ---------------- ragdoll meshes ----------------
  makeRagView(r) {
    const g = new THREE.Group(), S = r.style, up = new THREE.Vector3(0, 1, 0);
    const mk = (col, geo) => { const m = new THREE.Mesh(geo || this.G.box, this.mat(col)); g.add(m); return m; };
    const v = { g, head: mk(S.skin, this.G.sph), hat: new THREE.Mesh(this.G.cap, this.mat(S.hat)), torso: mk(S.shirt), uaL: mk(S.shirt), faL: mk(S.shirt), uaR: mk(S.shirt), faR: mk(S.shirt), thL: mk(S.pants), shL: mk(S.pants), thR: mk(S.pants), shR: mk(S.pants), hdL: mk(S.skin, this.G.sph), hdR: mk(S.skin, this.G.sph), ftL: mk('#1d1a18'), ftR: mk('#1d1a18'), wound: mk('#7a0a0c', this.G.sph) };
    g.add(v.hat); v.hat.scale.setScalar(0.215); if (S.vest) v.vest = mk('#2c3138');
    this.scene.add(g); return v;
  },
  limb(m, A, B, w) { const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, L = Math.hypot(dx, dy, dz) || 0.001; m.position.set((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); m.scale.set(w, L, w); m.quaternion.setFromUnitVectors(this._up, new THREE.Vector3(dx / L, dy / L, dz / L)); },
  updateRag(r, v) {
    const f = Math.min(1, r.t / 0.5), e = f * f * (3 - 2 * f), H0 = [41, 36, 36, 23, 28, 26, 28, 26, 12, 2, 12, 2], G0 = [5, 4.5, 4.5, 4, 3, 3, 3, 3, 3, 2, 3, 2];
    const P = r.p.map((p, i) => ({ x: p[0] * M, y: (H0[i] + (G0[i] - H0[i]) * e) * M, z: p[1] * M }));
    this.limb(v.torso, { x: (P[1].x + P[2].x) / 2, y: (P[1].y + P[2].y) / 2, z: (P[1].z + P[2].z) / 2 }, P[3], 0.28); v.torso.scale.x = Math.max(0.3, Math.hypot(P[1].x - P[2].x, P[1].z - P[2].z) * 1.1);
    this.limb(v.uaL, P[1], P[4], 0.15); this.limb(v.faL, P[4], P[5], 0.14); this.limb(v.uaR, P[2], P[6], 0.15); this.limb(v.faR, P[6], P[7], 0.14);
    this.limb(v.thL, P[3], P[8], 0.21); this.limb(v.shL, P[8], P[9], 0.19); this.limb(v.thR, P[3], P[10], 0.21); this.limb(v.shR, P[10], P[11], 0.19);
    v.head.position.set(P[0].x, P[0].y + 0.05, P[0].z); v.head.scale.set(0.2, 0.22, 0.2); v.hat.position.set(P[0].x, P[0].y + 0.08, P[0].z);
    v.hdL.position.set(P[5].x, P[5].y, P[5].z); v.hdL.scale.setScalar(0.07); v.hdR.position.set(P[7].x, P[7].y, P[7].z); v.hdR.scale.setScalar(0.07);
    v.ftL.position.set(P[9].x, P[9].y, P[9].z); v.ftL.scale.set(0.3, 0.12, 0.2); v.ftR.position.set(P[11].x, P[11].y, P[11].z); v.ftR.scale.set(0.3, 0.12, 0.2);
    const w = P[r.wound]; v.wound.position.set(w.x, w.y + 0.1, w.z); v.wound.scale.set(0.12, 0.05, 0.12);
    if (v.vest) { v.vest.position.copy(v.torso.position); v.vest.quaternion.copy(v.torso.quaternion); v.vest.scale.set(v.torso.scale.x + 0.05, v.torso.scale.y * 0.8, 0.32); }
  },
  // ---------------- viewmodel ----------------
  buildViewmodel() {
    const vm = this.vm = new THREE.Group(); this.vmScene.add(vm); this.vmCam.rotation.order = 'YXZ';
    const dark = this.mat('#1d1f24'), steel = this.mat('#4a4f58'), wood = this.mat('#6b4a2a'), skin = this.mat('#d9a67c'), sleeve = this.mat('#17171b');
    this.vguns = [0, 1, 2].map((i) => {
      const g = new THREE.Group(); vm.add(g);
      if (i === 0) { this.box(0.038, 0.055, 0.22, steel, 0, 0, -0.12, g); this.box(0.036, 0.04, 0.1, dark, 0, -0.03, 0.0, g); this.box(0.04, 0.13, 0.05, dark, 0, -0.1, 0.02, g).rotation.x = 0.2; this.box(0.01, 0.02, 0.01, '#fff', 0, 0.04, -0.22, g); }
      else if (i === 1) { this.box(0.06, 0.09, 0.36, dark, 0, 0, -0.16, g); this.box(0.04, 0.17, 0.07, steel, 0, -0.12, -0.12, g); this.box(0.05, 0.12, 0.06, dark, 0, -0.08, 0.04, g); this.box(0.03, 0.04, 0.14, steel, 0, 0.065, -0.1, g); this.box(0.035, 0.035, 0.12, dark, 0, 0, -0.4, g); }
      else { this.cyl(0.018, 0.7, steel, 0, 0.02, -0.3, g).rotation.x = Math.PI / 2; this.cyl(0.022, 0.4, steel, 0, -0.02, -0.25, g).rotation.x = Math.PI / 2; this.box(0.06, 0.07, 0.22, dark, 0, 0, 0.02, g); this.box(0.05, 0.06, 0.2, wood, 0, -0.02, -0.2, g); this.box(0.05, 0.1, 0.2, wood, 0, -0.06, 0.22, g).rotation.x = -0.3; }
      // hands/forearms
      this.sph(0.04, skin, 0.0, -0.06, 0.02, g); this.box(0.07, 0.07, 0.1, sleeve, 0.0, -0.1, 0.1, g);
      if (i > 0) { this.sph(0.04, skin, -0.01, -0.05, -0.28, g); this.box(0.06, 0.06, 0.1, sleeve, -0.01, -0.09, -0.2, g); }
      g.visible = false; return g;
    });
    this.fl = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ map: this.cv(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.3, '#ffd070'); g.addColorStop(1, 'rgba(255,100,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.fl.visible = false; vm.add(this.fl);
    this.flLight = new THREE.PointLight(0xffb060, 0, 6); this.cam.add(this.flLight);
  },
  kick(w) { this.kz = [0.07, 0.04, 0.16][w] || 0.05; this.flashT = 0.05; },
  // ---------------- particles ----------------
  buildParticles() {
    const N = 900; this.PN = N; this.pPos = new Float32Array(N * 3); this.pCol = new Float32Array(N * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3)); this.pGeo = g;
    this.pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.07, vertexColors: true, sizeAttenuation: true, transparent: true, depthWrite: false, alphaTest: 0.4, map: this.cv(32, 32, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.arc(16, 16, 15, 0, 7); c.fill(); }) })); this.pts.frustumCulled = false; this.scene.add(this.pts);
    const LN = 160; this.lPos = new Float32Array(LN * 6); this.lGeo = new THREE.BufferGeometry(); this.lGeo.setAttribute('position', new THREE.BufferAttribute(this.lPos, 3));
    this.lines = new THREE.LineSegments(this.lGeo, new THREE.LineBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.9, fog: false })); this.lines.frustumCulled = false; this.scene.add(this.lines); this.LN = LN;
    this.fsp = []; for (let i = 0; i < 8; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.fl.material.map, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); s.visible = false; this.scene.add(s); this.fsp.push(s); }
  },
  // ---------------- frame ----------------
  frame(alpha) {
    const G = Game, me = G.players.get(Net.id), now = performance.now(); this._up = this._up || new THREE.Vector3(0, 1, 0);
    // camera
    let tgt = me, spec = false; if (me && me.dead) { tgt = [...G.players.values()].find((p) => !p.dead && !p.down) || me; spec = tgt !== me; }
    if (tgt) {
      const px = tgt === me ? lerp(me.px != null ? me.px : me.x, me.x, alpha) : tgt.x, py = tgt === me ? lerp(me.py != null ? me.py : me.y, me.y, alpha) : tgt.y;
      const mv = tgt.moving ? 1 : 0; this.bobT += (mv ? 1 : 0) * 0.16;
      const sh = FX.shake * 0.04; let eye = EYE * M + (mv ? Math.abs(Math.sin(this.bobT * 0.9)) * 0.04 : 0) + (Math.random() - 0.5) * sh;
      let roll = 0; if (me && me.down) { eye = 0.45; roll = 0.45; }
      const a = tgt.a, pitch = tgt === me ? (Input.pitch || 0) : 0;
      if (spec) { this.cam.position.set(px * M - Math.cos(a) * 2.6, 2.1, py * M - Math.sin(a) * 2.6); this.cam.rotation.set(-0.25, -a - Math.PI / 2, 0); }
      else { this.cam.position.set(px * M + (Math.random() - 0.5) * sh, eye, py * M + (Math.random() - 0.5) * sh); this.cam.rotation.set(pitch + (Math.random() - 0.5) * sh * 0.5, -a - Math.PI / 2, roll); }
      this.cam.updateMatrixWorld(true);
    }
    this.sky.position.copy(this.cam.position);
    // world sync
    this.vaultDoor.visible = solidAt(38, 9);
    this.drillM.visible = Game.drillOn && !Game.vaultOpen; if (this.drillM.visible) this.bit.rotation.x += 0.6;
    POI.drawers.forEach((d, i) => (this.cashM[i].visible = !Game.drawers[i])); POI.boxes.forEach((b, i) => this.lightM[i].material.color.setHex(Game.boxes[i] ? 0x30ff60 : 0xff3030));
    // markers
    const t = now / 1000;
    this.mkDep.visible = !!(me && me.carry > 0); this.mkDep.position.set(POI.van.x * M, 4, POI.van.y * M); this.mkDep.scale.set(POI.van.r * M * 0.8, 1, POI.van.r * M * 0.8);
    this.mkDrill.visible = !Game.vaultOpen && !Game.drillOn; this.mkDrill.position.set(POI.drill.x * M, 4, POI.drill.y * M); this.mkDrill.scale.set(1.3, 1, 1.3);
    // humans
    const seen = new Set();
    const ent = (id, kind, S, x, y, a, o, lie) => {
      let h = this.hum.get(id); if (!h) { h = this.makeHuman(S, kind, typeof id === 'number' ? id : 7); this.hum.set(id, h); this.scene.add(h.root); }
      seen.add(id); h.root.visible = true; h.root.position.set(x * M, 0, y * M); h.root.rotation.y = -a; this.pose(h, o); return h;
    };
    for (const n of G.npcs) {
      const st = n.st | 0; if (n.ph === undefined) n.ph = 0;
      if (n.px === undefined) n.ph += Math.hypot(n.vx || 0, n.vy || 0) * 0.0022;
      const mv = n.px !== undefined ? Math.hypot(n.x - n.px, n.y - n.py) > 0.15 : Math.hypot(n.vx || 0, n.vy || 0) > 8;
      ent(n.id, n.k, n.style || (n.style = makeStyle(n.k, n.id)), n.x, n.y, n.a, { ph: n.ph, moving: mv, aim: !!(st & ST.AIM), w: n.k === 'swt' ? 1 : n.k === 'cop' ? 1 : 0, up: !!(st & (ST.PANIC | ST.COWER)), kneel: !!(st & ST.COWER), stag: !!(st & ST.STAG) });
    }
    for (const p of G.players.values()) {
      const key = 'P' + p.id; if (p === me) { const h = this.hum.get(key); if (h) h.root.visible = false; continue; }
      if (!p.style) p.style = makeStyle('ply', 1); p.style.accent = PCOLS[p.col % 4];
      const lie = p.down || p.dead, h = ent(key, 'ply', p.style, p.x, p.y, p.a, { ph: p.ph || 0, moving: p.moving && !lie, aim: !lie, w: p.w || 0, lie }, lie);
      const tg = this.tag(p); tg.visible = !p.dead; tg.position.set(p.x * M, 2.35, p.y * M);
    }
    for (const [k, h] of this.hum) if (!seen.has(k)) { this.scene.remove(h.root); this.hum.delete(k); }
    for (const [k, t] of this.tags) if (!G.players.has(k)) { this.scene.remove(t.s); this.tags.delete(k); }
    // items
    const iseen = new Set();
    for (const it of G.items) {
      iseen.add(it.id); let m = this.itemv.get(it.id);
      if (!m) {
        m = new THREE.Group();
        if (it.k === 'bag') { this.box(0.55, 0.38, 0.34, '#2c6e38', 0, 0.19, 0, m); this.box(0.5, 0.06, 0.3, '#1c4a26', 0, 0.4, 0, m); const tx = this.cv(64, 64, (c) => { c.fillStyle = '#2c6e38'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#fff'; c.font = 'bold 44px Impact'; c.textAlign = 'center'; c.fillText('$', 32, 48); }); const f = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ map: tx })); f.position.set(0, 0.2, 0.175); m.add(f); }
        else { this.box(0.4, 0.28, 0.3, '#f2f2f2', 0, 0.14, 0, m); this.box(0.08, 0.2, 0.31, '#d22', 0, 0.14, 0, m); this.box(0.2, 0.08, 0.31, '#d22', 0, 0.14, 0, m); }
        this.scene.add(m); this.itemv.set(it.id, m);
      }
      m.position.set(it.x * M, 0.05 + Math.sin(t * 2 + it.id) * 0.03, it.y * M); m.rotation.y = t * 0.8 + it.id;
    }
    for (const [k, m] of this.itemv) if (!iseen.has(k)) { this.scene.remove(m); this.itemv.delete(k); }
    // ragdolls
    const rs = new Set();
    for (const r of FX.rags) { rs.add(r); let v = this.ragv.get(r); if (!v) { v = this.makeRagView(r); this.ragv.set(r, v); } this.updateRag(r, v); }
    for (const r of FX.corpses) { rs.add(r); let v = this.ragv.get(r); if (!v) { v = this.makeRagView(r); this.ragv.set(r, v); r._drawn = false; } if (!r._drawn) { this.updateRag(r, v); r._drawn = true; } }
    for (const [r, v] of this.ragv) if (!rs.has(r)) { this.scene.remove(v.g); this.ragv.delete(r); }
    // decal texture refresh (throttled)
    if (FX.dirty && now - (this._dt || 0) > 90) { this.decalTex.needsUpdate = true; FX.dirty = false; this._dt = now; }
    // particles
    let n = 0; const P = this.pPos, C = this.pCol;
    for (const p of FX.parts) { if (n >= this.PN) break; P[n * 3] = p.x * M; P[n * 3 + 1] = Math.max(0.02, (p.z || 0) * M); P[n * 3 + 2] = p.y * M; if (p.k === 0) { C[n * 3] = 0.5; C[n * 3 + 1] = 0.02; C[n * 3 + 2] = 0.03; } else if (p.k === 1) { C[n * 3] = 1; C[n * 3 + 1] = 0.85; C[n * 3 + 2] = 0.4; } else if (p.k === 2) { C[n * 3] = 0.85; C[n * 3 + 1] = 0.65; C[n * 3 + 2] = 0.2; } else { C[n * 3] = C[n * 3 + 1] = C[n * 3 + 2] = 0.7; } n++; }
    this.pGeo.setDrawRange(0, n); this.pGeo.attributes.position.needsUpdate = true; this.pGeo.attributes.color.needsUpdate = true;
    let li = 0; const L = this.lPos;
    for (const b of FX.tracers) { if (li >= this.LN) break; L.set([b.x1 * M, b.z1 * M, b.y1 * M, b.x2 * M, b.z2 * M, b.y2 * M], li * 6); li++; }
    for (const b of FX.bullets) { if (li >= this.LN) break; const s = Math.hypot(b.vx, b.vy); L.set([b.x * M, 1.3, b.y * M, (b.x - b.vx / s * 22) * M, 1.3, (b.y - b.vy / s * 22) * M], li * 6); li++; }
    this.lGeo.setDrawRange(0, li * 2); this.lGeo.attributes.position.needsUpdate = true;
    this.fsp.forEach((s, i) => { const f = FX.flashes[i]; if (f) { s.visible = true; s.position.set(f.x * M, 1.3, f.y * M); s.scale.setScalar(1.1 * f.big); } else s.visible = false; });
    if (this.pl) { const f = Math.floor(now / 180) % 2 === 0, al = Game.alarm; for (const q of this.pl) { q.r.material.color.setHex(al && f ? 0xff2020 : 0x551111); q.b.material.color.setHex(al && !f ? 0x2a50ff : 0x111155); } }
    if (this.cams) for (const l of this.cams) l.visible = Math.floor(now / 700) % 2 === 0;
    // viewmodel
    this.updateVM(me, 1 / 60);
    const r = this.renderer; r.clear(); r.render(this.scene, this.cam); r.clearDepth(); if (me && !me.down && !me.dead) r.render(this.vmScene, this.vmCam);
    Render.hud(me);
  },
  updateVM(me, dt) {
    if (!me) return; const w = me.w | 0;
    if (w !== this.lastW) { this.swapT = 1; this.lastW = w; }
    this.vguns.forEach((g, i) => (g.visible = i === w));
    this.swapT = Math.max(0, this.swapT - dt * 5); this.kz *= Math.pow(0.0005, dt); this.flashT = Math.max(0, this.flashT - dt);
    const mv = me.moving ? 1 : 0, bt = this.bobT, sprint = Input.keys.shift && mv;
    let dip = 0; if (me.reloadT > 0) { const t = 1 - me.reloadT / WEAPONS[w].reload; dip = Math.sin(t * Math.PI); }
    this.vm.position.set(0.17 + Math.sin(bt * 0.5) * 0.012 * mv - (sprint ? 0.05 : 0), -0.19 - Math.abs(Math.sin(bt * 0.5)) * 0.012 * mv - this.swapT * 0.3 - dip * 0.22, -0.52 + this.kz * 1.6);
    this.vm.rotation.set(this.kz * 2.2 - dip * 0.7, (sprint ? 0.35 : 0) + Math.sin(bt * 0.5) * 0.01 * mv, dip * 0.4);
    this.fl.visible = this.flashT > 0; this.fl.position.set(0, 0.02, [-0.3, -0.5, -0.78][w]); this.fl.rotation.z = Math.random() * 6; this.flLight.intensity = this.flashT > 0 ? 2.2 : 0;
  },
};
