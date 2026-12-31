'use strict';
// Escena, texturas procedurales, modelos y efectos (Three.js r128)
const lienzo = document.getElementById('lienzo');
const render = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: 'high-performance' });
render.outputEncoding = THREE.sRGBEncoding; render.autoClear = false;
render.shadowMap.enabled = true; render.shadowMap.type = THREE.PCFSoftShadowMap;
const escena = new THREE.Scene(); escena.fog = new THREE.Fog(0xf6d3c4, 45, 190);
const camara = new THREE.PerspectiveCamera(74, 1, .05, 400); camara.rotation.order = 'YXZ';
const escArma = new THREE.Scene(), camArma = new THREE.PerspectiveCamera(56, 1, .01, 10);
escena.add(new THREE.HemisphereLight(0xdcefF5, 0xc98f86, .66));
const sol = new THREE.DirectionalLight(0xffe2b8, .8); sol.position.set(20, 46, 70); sol.target.position.set(44, 0, 34);
sol.castShadow = true; sol.shadow.mapSize.set(4096, 4096); sol.shadow.bias = -.0006; sol.shadow.normalBias = .05;
Object.assign(sol.shadow.camera, { left: -56, right: 56, top: 48, bottom: -48, near: 1, far: 150 });
escena.add(sol, sol.target);
escArma.add(new THREE.HemisphereLight(0xe8f5f7, 0xb98a82, .85));
{ const l = new THREE.DirectionalLight(0xffe6c4, .8); l.position.set(-1, 2, 1.5); escArma.add(l); }

function textura(px, dibuja, rep = true) {
  const c = document.createElement('canvas'); c.width = c.height = px; dibuja(c.getContext('2d'), px);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const motas = (g, n, px, cols, a, r) => { for (let i = 0; i < px; i++) { g.globalAlpha = Math.random() * a; g.fillStyle = cols[i % cols.length]; const s = Math.random() * r + 1; g.fillRect(Math.random() * n, Math.random() * n, s, s); } g.globalAlpha = 1; };
const yeso = (base, franja) => textura(512, (g, n) => {
  g.fillStyle = base; g.fillRect(0, 0, n, n); motas(g, n, 2600, ['#fff', '#b79c94', '#dcc8bf'], .22, 7);
  g.fillStyle = franja; g.fillRect(0, n * .75, n, n * .25); motas(g, n, 900, [base, '#fff'], .35, 6);
  g.strokeStyle = 'rgba(120,80,75,.25)'; g.lineWidth = 1.5;
  for (let i = 0; i < 5; i++) { let x = Math.random() * n, y = Math.random() * n * .7; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) g.lineTo(x += Math.random() * 30 - 15, y += Math.random() * 26); g.stroke(); }
});
const TEX = {
  [MURO]: yeso('#f4ebe2', '#2f8f94'), [MURO_ROSA]: yeso('#eda99c', '#f6eadf'),
  [MURO_VERDE]: textura(512, (g, n) => {
    for (let x = 0; x < n; x += 32) { const l = g.createLinearGradient(x, 0, x + 32, 0); l.addColorStop(0, '#236f76'); l.addColorStop(.5, '#4ba7a8'); l.addColorStop(1, '#1f656c'); g.fillStyle = l; g.fillRect(x, 0, 32, n); }
    motas(g, n, 500, ['#b5583f', '#d98a63'], .5, 9); g.fillStyle = 'rgba(15,50,55,.5)'; g.fillRect(0, n / 2, n, 4); g.fillRect(0, 0, n, 4);
  }),
  [CAJA]: textura(256, (g, n) => {
    g.fillStyle = '#c98b52'; g.fillRect(0, 0, n, n); for (let y = 0; y < n; y += 43) { g.fillStyle = `rgba(90,45,20,${.08 + Math.random() * .16})`; g.fillRect(0, y, n, 40); g.fillStyle = '#6d4024'; g.fillRect(0, y + 40, n, 3); }
    motas(g, n, 700, ['#7b4a28', '#e9b67d'], .3, 5); g.strokeStyle = '#8d5730'; g.lineWidth = 26; g.strokeRect(13, 13, n - 26, n - 26); g.beginPath(); g.moveTo(20, n - 20); g.lineTo(n - 20, 20); g.stroke();
    g.strokeStyle = '#5c3319'; g.lineWidth = 2; g.strokeRect(27, 27, n - 54, n - 54);
  }),
  [CONTENEDOR]: textura(256, (g, n) => { for (let x = 0; x < n; x += 32) { g.fillStyle = '#e2694f'; g.fillRect(x, 0, 32, n); g.fillStyle = '#b84a38'; g.fillRect(x, 0, 9, n); g.fillStyle = '#f0896c'; g.fillRect(x + 11, 0, 4, n); } motas(g, n, 200, ['#7a2f25', '#f4ebe2'], .4, 7); }),
  [COSTRA]: textura(512, (g, n) => {
    g.fillStyle = '#efe3da'; g.fillRect(0, 0, n, n); motas(g, n, 5000, ['#fff', '#d9beb4', '#e8c4bb'], .4, 5);
    g.strokeStyle = 'rgba(196,150,140,.5)'; g.lineWidth = 3; const p = []; for (let y = 0; y <= 4; y++) for (let x = 0; x <= 4; x++) p[y * 5 + x] = [(x + (x % 4 ? Math.random() * .5 - .25 : 0)) * n / 4, (y + (y % 4 ? Math.random() * .5 - .25 : 0)) * n / 4];
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) { g.beginPath(); if (x < 4) { g.moveTo(...p[y * 5 + x]); g.lineTo(...p[y * 5 + x + 1]); } if (y < 4) { g.moveTo(...p[y * 5 + x]); g.lineTo(...p[y * 5 + x + 5]); } g.stroke(); }
  }),
  [CEMENTO]: textura(512, (g, n) => { g.fillStyle = '#c4b8b0'; g.fillRect(0, 0, n, n); motas(g, n, 5000, ['#e2d8d0', '#9d908a', '#f7efe8'], .3, 5); g.strokeStyle = 'rgba(110,95,90,.6)'; g.lineWidth = 4; g.strokeRect(0, 0, n, n); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(3, 3, n - 6, 3); }),
  [TABLON]: textura(512, (g, n) => { for (let y = 0; y < n; y += 64) { g.fillStyle = ['#a8764f', '#b58259', '#9a6a46', '#bd8d66'][y / 64 % 4]; g.fillRect(0, y, n, 64); g.fillStyle = '#573722'; g.fillRect(0, y, n, 5); g.fillStyle = '#4a2f1e'; g.fillRect(14, y + 30, 6, 6); g.fillRect(n - 20, y + 30, 6, 6); } motas(g, n, 1500, ['#f1e4da', '#6d472d'], .3, 9); })
};
TEX[SALMUERA] = TEX[COSTRA]; TEX[OCULTA] = TEX[COSTRA];
const ESCALA = { [MURO]: 4, [MURO_ROSA]: 4, [MURO_VERDE]: 4, [CAJA]: 1, [CONTENEDOR]: 2.4, [COSTRA]: 5, [CEMENTO]: 3, [TABLON]: 3, [SALMUERA]: 5, [OCULTA]: 5 };

(function malla() {
  const g = {}, hv = (x, z) => { const i = celda(x, z); return i < 0 ? 5 : T[i] === MAR ? -1.4 : BASE[i]; };
  const cara = (t, pts, uvs, cols, n) => {
    const m = g[t] || (g[t] = { p: [], u: [], c: [], n: [], i: [] }), b = m.p.length / 3;
    pts.forEach((p, k) => { m.p.push(...p); m.u.push(...uvs[k]); m.c.push(cols[k], cols[k], cols[k]); m.n.push(...n); });
    m.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const i = z * W + x, t = T[i]; if (t === MAR) continue;
    const h = BASE[i], e = ESCALA[t], alto = (a, b) => hv(a, b) > h + .5 ? 1 : 0;
    const ao = (a, b) => 1 - .13 * (alto(x + a, z) + alto(x, z + b) + alto(x + a, z + b));
    cara(t, [[x, h, z], [x, h, z + 1], [x + 1, h, z + 1], [x + 1, h, z]], [[x / e, -z / e], [x / e, -(z + 1) / e], [(x + 1) / e, -(z + 1) / e], [(x + 1) / e, -z / e]], [ao(-1, -1), ao(-1, 1), ao(1, 1), ao(1, -1)], [0, 1, 0]);
    for (const [dx, dz, a, b] of [[1, 0, [1, 1], [1, 0]], [-1, 0, [0, 0], [0, 1]], [0, 1, [0, 1], [1, 1]], [0, -1, [1, 0], [0, 0]]]) {
      const v = hv(x + dx, z + dz); if (v >= h) continue;
      const cortes = h - v > 1.5 ? [v, v + 1.1, h] : [v, h];
      for (let k = 0; k + 1 < cortes.length; k++) {
        const y0 = cortes[k], y1 = cortes[k + 1], c0 = k ? 1 : .68, u = q => (dx ? -dx * (z + q[1]) : dz * (x + q[0])) / e;
        cara(t, [[x + a[0], y0, z + a[1]], [x + b[0], y0, z + b[1]], [x + b[0], y1, z + b[1]], [x + a[0], y1, z + a[1]]], [[u(a), y0 / e], [u(b), y0 / e], [u(b), y1 / e], [u(a), y1 / e]], [c0, c0, 1, 1], [dx, 0, dz]);
      }
    }
  }
  for (const t in g) {
    const m = g[t], b = new THREE.BufferGeometry(); if (t == OCULTA || t == SALMUERA) { /* misma costra */ }
    b.setAttribute('position', new THREE.Float32BufferAttribute(m.p, 3)); b.setAttribute('uv', new THREE.Float32BufferAttribute(m.u, 2));
    b.setAttribute('color', new THREE.Float32BufferAttribute(m.c, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(m.n, 3)); b.setIndex(m.i);
    const o = new THREE.Mesh(b, new THREE.MeshLambertMaterial({ map: TEX[t], vertexColors: true })); o.castShadow = o.receiveShadow = true; escena.add(o);
  }
})();

const mat = (c, x) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, x));
const M = { sal: mat(0xfff6ef), teal: mat(0x2f8f94), tealO: mat(0x1b5359), coral: mat(0xe2694f), hierro: mat(0x3b4246), claro: mat(0xb9c4c6), madera: mat(0x8a5a38), negro: mat(0x1c2225), oro: mat(0xf0b64a), piel: [mat(0xb97a56), mat(0x8c5a3c), mat(0xd9a27c)], crema: mat(0xf2e6d5), vino: mat(0x7c2f3e) };
const caja = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
const cil = (r0, r1, h, m, x = 0, y = 0, z = 0, n = 16) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, n), m); o.position.set(x, y, z); return o; };
const pon = (o, s = true) => { o.traverse(k => { if (k.isMesh) { k.castShadow = s; k.receiveShadow = true; } }); escena.add(o); return o; };

let aguas = [], aspas;
(function decorado() {
  // Cielo de última hora de la tarde
  const cielo = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.MeshBasicMaterial({
    side: THREE.BackSide, fog: false, map: textura(1024, (g, n) => {
      const l = g.createLinearGradient(0, 0, 0, n); l.addColorStop(0, '#2d8a9c'); l.addColorStop(.3, '#8fcfd0'); l.addColorStop(.43, '#f7dcc0'); l.addColorStop(.5, '#f6b9a6'); l.addColorStop(1, '#e79c98'); g.fillStyle = l; g.fillRect(0, 0, n, n);
      for (let i = 0; i < 26; i++) { const x = Math.random() * n, y = n * (.24 + Math.random() * .2), w = 40 + Math.random() * 130; g.fillStyle = `rgba(255,246,236,${.12 + Math.random() * .2})`; for (let k = 0; k < 7; k++) { g.beginPath(); g.ellipse(x + (Math.random() - .5) * w, y + Math.random() * 8, w * .3, 4 + Math.random() * 7, 0, 0, 7); g.fill(); } }
    }, false)
  })); cielo.position.set(44, 0, 34); escena.add(cielo);
  const tAgua = textura(256, (g, n) => { g.fillStyle = '#ee8f9f'; g.fillRect(0, 0, n, n); for (let i = 0; i < 90; i++) { g.strokeStyle = i % 3 ? 'rgba(255,220,215,.35)' : 'rgba(200,80,110,.3)'; g.lineWidth = 2; const x = Math.random() * n, y = Math.random() * n; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 18, y + 7, x + 40, y); g.stroke(); } });
  const agua = (x0, z0, x1, z1, y, op) => {
    const t = tAgua.clone(); t.needsUpdate = true; t.repeat.set((x1 - x0) / 5, (z1 - z0) / 5); aguas.push(t);
    const o = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshPhongMaterial({ map: t, transparent: op < 1, opacity: op, shininess: 90, specular: 0xffd9c0 }));
    o.rotation.x = -Math.PI / 2; o.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); o.receiveShadow = true; escena.add(o);
  };
  agua(-240, -200, 4, 260, -.9, 1); agua(48, 35, 55, 41, -.13, .82); agua(41, 50, 48, 56, -.13, .82); agua(22, 9, 30, 12, -.13, .82);
  const tierra = new THREE.Mesh(new THREE.PlaneGeometry(260, 460), mat(0xeedbd0)); tierra.rotation.x = -Math.PI / 2; tierra.position.set(134, -.6, 30); escena.add(tierra);
  // Montañas de sal en el horizonte
  for (let i = 0; i < 22; i++) { const a = i / 22 * 6.28, r = 120 + (i * 37 % 50), h = 12 + (i * 53 % 26); const o = cil(0, h * 1.9, h, i % 3 ? M.sal : mat(0xf3c4b8), 44 + Math.cos(a) * r, h / 2 - 1, 34 + Math.sin(a) * r, 9); escena.add(o); }
  MONTONES.forEach(([x, z, r, h]) => pon(cil(.12, r, h, M.sal, x, h / 2, z, 14)));
  TANQUES.forEach(([x, z, r, h], i) => {
    const b = i ? 0 : 1.2, g = new THREE.Group(); g.position.set(x, b, z);
    g.add(cil(r, r, h, i ? M.coral : M.teal, 0, h / 2, 0, 28), cil(.2, r + .1, .9, M.crema, 0, h + .45, 0, 28));
    [.3, 1.8, 3.4, h - .1].forEach(y => g.add(cil(r + .06, r + .06, .16, M.crema, 0, y, 0, 28))); pon(g);
  });
  // Molino de viento sobre el edificio central
  const mol = new THREE.Group(); mol.position.set(43, 5.6, 34); mol.add(cil(1.5, 2.3, 5, M.crema, 0, 2.5, 0, 12), cil(.1, 1.8, 1.7, M.coral, 0, 5.8, 0, 12));
  aspas = new THREE.Group(); aspas.position.set(0, 4.8, 1.9); aspas.add(cil(.2, .2, .7, M.hierro));
  for (let i = 0; i < 4; i++) { const p = new THREE.Group(); p.rotation.z = i * Math.PI / 2; p.add(caja(.12, 4.4, .1, M.madera, 0, 2.2, .3), caja(.85, 3.3, .04, M.sal, .45, 2.6, .3)); aspas.add(p); }
  mol.add(aspas); pon(mol); aspas.traverse(o => o.castShadow = false);
  // Vigas y toldos en los pasos
  const viga = (x0, z0, x1, z1, y, m = M.madera) => { const lx = Math.abs(x1 - x0), lz = Math.abs(z1 - z0); pon(caja(lx || .28, .28, lz || .28, m, (x0 + x1) / 2, y, (z0 + z1) / 2)); };
  for (let z = 14; z < 29; z += 3) viga(26, z, 30, z, 3.7); for (let z = 41; z < 55; z += 3) viga(32, z, 36, z, 3.7);
  for (let x = 20; x < 28; x += 4) viga(x, 30, x, 38, 4, M.tealO); for (let x = 63; x < 74; x += 4) viga(x, 10, x, 18, 4, M.tealO);
  const toldo = (x, z, w, d, m, y = 3.9) => { const o = caja(w, .06, d, m, x, y, z); o.rotation.z = .07; pon(o); };
  toldo(12.5, 57.5, 5, 3, M.coral); toldo(14, 13, 6, 3, M.crema); toldo(78, 22, 7.6, 2.6, M.teal); toldo(78, 47, 7.6, 2.6, M.coral); toldo(68, 38.5, 3, 5, M.crema);
  // Cinta transportadora elevada
  const cinta = new THREE.Group(); cinta.add(caja(24, .2, 1, M.hierro, 26, 3.9, 60.6), caja(24, .5, .08, M.oro, 26, 4.1, 60.1), caja(24, .5, .08, M.oro, 26, 4.1, 61.1));
  for (let x = 15; x < 38; x += 2.6) { const s = cil(0, .55, .5, M.sal, x, 4.25, 60.6, 8); cinta.add(s); } pon(cinta);
  // Puertas, ventanas y tuberías sobre los muros largos
  const pega = (x, z, nx, nz, w, h, y, m) => { const o = caja(nx ? .1 : w, h, nx ? w : .1, m, x + nx * .05, y, z + nz * .05); pon(o, false); };
  for (const [x, z, nx, nz] of [[24, 6, 0, 1], [30, 6, 0, 1], [44, 4, 0, 1], [62, 4, 0, 1], [70, 18, 0, -1], [20, 54, 0, 1], [38, 54, 0, 1], [44, 64, 0, -1], [54, 64, 0, -1], [70, 58, 0, -1], [84, 28, -1, 0], [84, 40, -1, 0], [10, 10, 1, 0], [10, 58, 1, 0], [32, 26, 0, 1], [54, 26, 0, 1], [40, 42, 0, -1], [54, 42, 0, -1]]) {
    pega(x, z, nx, nz, 1.5, 1.1, 2.6, M.crema); pega(x + nx * .03, z + nz * .03, nx, nz, 1.25, .85, 2.6, M.tealO); pega(x + nx * .06, z + nz * .06, nx, nz, .07, .85, 2.6, M.crema);
  }
  for (const [x, z, l, h] of [[10.15, 15, 17, 1], [83.85, 34, 18, 1], [52, 4.15, 22, 0], [52, 63.85, 22, 0]]) { const o = cil(.12, .12, l, M.oro, x, 3.5, z, 8); if (h) o.rotation.x = Math.PI / 2; else o.rotation.z = Math.PI / 2; pon(o); }
  // Letreros
  const letrero = (txt, sub, x, y, z, ry, col) => {
    const t = textura(256, (g, n) => { g.fillStyle = col; g.fillRect(0, 0, n, n); g.fillStyle = '#fff6ef'; g.textAlign = 'center'; g.font = '900 170px "Arial Black",Arial'; g.fillText(txt, n / 2, 172); g.font = '700 34px Arial'; g.fillText(sub, n / 2, 226); }, false);
    const o = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.7, .08), new THREE.MeshLambertMaterial({ map: t })); o.position.set(x, y, z); o.rotation.y = ry; pon(o, false);
  };
  const TE = '#1f747a', CO = '#cf5640', P = Math.PI;
  letrero('A', 'Norte', 41.5, 2.8, 4.08, 0, TE); letrero('A', 'Norte', 18.05, 2.9, 22, -P / 2, TE); letrero('A', 'Norte', 45.92, 2.8, 25, P / 2, TE); letrero('A', 'Norte', 82, 2.8, 20, -P / 2, TE);
  letrero('B', 'Sur', 42, 2.8, 63.92, P, CO); letrero('B', 'Sur', 17.95, 2.9, 46, -P / 2, CO); letrero('B', 'Sur', 48, 2.8, 43.5, -P / 2, CO); letrero('B', 'Sur', 81.95, 2.8, 52, -P / 2, CO);
  // Suelo marcado en las zonas
  for (const k in ZONAS) { const q = ZONAS[k], y = k === 'A' ? 1.215 : .015, m = new THREE.MeshBasicMaterial({ color: k === 'A' ? 0x2f8f94 : 0xe2694f, transparent: true, opacity: .75 }), a = q.x1 - q.x0, b = q.z1 - q.z0, cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2; escena.add(caja(a, .01, .18, m, cx, y, q.z0 + .2), caja(a, .01, .18, m, cx, y, q.z1 - .2), caja(.18, .01, b, m, q.x0 + .2, y, cz), caja(.18, .01, b, m, q.x1 - .2, y, cz)); }
  // Barcas junto al muelle
  for (const [x, z, m] of [[1, 28, M.coral], [.6, 39, M.teal]]) { const b = new THREE.Group(); b.position.set(x, -.7, z); b.add(caja(1.5, .5, 4.4, m), caja(1.1, .1, 3.8, M.madera, 0, .22, 0), cil(.05, .05, 3.4, M.madera, 0, 1.8, 0, 6)); pon(b); }
})();
render.shadowMap.autoUpdate = false; render.shadowMap.needsUpdate = true;

// ---- Armas ----
function modeloArma(id) {
  const g = new THREE.Group(), c = (...a) => g.add(caja(...a)), h = M.hierro, n = M.negro;
  const canon = (r, l, z, y = .03, m = n) => { const o = cil(r, r, l, m, 0, y, z, 10); o.rotation.x = Math.PI / 2; g.add(o); };
  g.userData.boca = -.5;
  if (id === 'espatula') { c(.035, .035, .16, M.madera, 0, 0, .02); c(.09, .012, .2, M.claro, 0, .01, -.15); c(.13, .012, .05, M.claro, 0, .01, -.27); }
  else if (id === 'gaviota') { c(.045, .06, .24, M.claro, 0, .04, -.08); c(.04, .13, .06, M.teal, 0, -.05, .01); canon(.013, .06, -.22, .045); g.userData.boca = -.26; }
  else if (id === 'mazo') { canon(.02, .22, -.2, .05, h); const t = cil(.045, .045, .09, M.claro, 0, .035, -.05, 8); t.rotation.x = Math.PI / 2; g.add(t); c(.04, .15, .06, M.madera, 0, -.05, .05); c(.035, .06, .12, h, 0, .04, 0); g.userData.boca = -.32; }
  else if (id === 'avispa') { c(.065, .09, .32, M.oro, 0, .03, -.08); c(.045, .2, .05, n, 0, -.1, -.12); c(.045, .11, .05, n, 0, -.06, .05); canon(.018, .14, -.3); c(.03, .06, .16, h, 0, .02, .15); g.userData.boca = -.38; }
  else if (id === 'cuna') { canon(.024, .55, -.32, .055, h); canon(.02, .46, -.28, .01, n); c(.06, .06, .16, M.coral, 0, .01, -.3); c(.06, .09, .22, h, 0, .03, 0); c(.05, .1, .26, M.coral, 0, -.02, .2); g.userData.boca = -.6; }
  else if (id === 'faro') { c(.06, .09, .4, M.teal, 0, .03, -.06); c(.05, .06, .22, M.crema, 0, .03, -.32); canon(.015, .2, -.5); c(.045, .17, .07, n, 0, -.09, -.12); c(.04, .11, .05, n, 0, -.06, .06); c(.045, .1, .2, M.tealO, 0, .01, .22); c(.03, .035, .2, n, 0, .1, -.08); g.userData.boca = -.62; }
  else if (id === 'brava') { c(.06, .085, .34, h, 0, .03, -.04); c(.062, .07, .24, M.madera, 0, .02, -.31); canon(.016, .22, -.52); const q = caja(.045, .2, .075, M.coral, 0, -.11, -.12); q.rotation.x = .25; g.add(q); c(.04, .11, .05, M.madera, 0, -.06, .07); c(.045, .1, .24, M.madera, 0, -.005, .24); c(.02, .05, .02, n, 0, .09, -.58); g.userData.boca = -.64; }
  else if (id === 'albatros') { c(.06, .09, .42, M.crema, 0, .02, -.06); canon(.018, .6, -.55); const m = cil(.032, .032, .24, n, 0, .125, -.06, 12); m.rotation.x = Math.PI / 2; g.add(m); c(.02, .05, .1, h, 0, .08, -.06); c(.045, .12, .28, M.teal, 0, -.02, .26); c(.04, .1, .06, n, 0, -.07, .06); g.userData.boca = -.86; }
  else { const col = { petardo: M.coral, niebla: M.claro, destello: M.oro }[id] || M.oro; g.add(cil(.045, .045, .13, col, 0, 0, 0, 10), cil(.025, .025, .04, n, 0, .085, 0, 8)); }
  return g;
}
function modeloSifon() {
  const g = new THREE.Group(); g.add(cil(.24, .28, .22, M.hierro, 0, .11, 0, 12), cil(.13, .13, .34, M.oro, 0, .36, 0, 12), cil(.17, .17, .05, M.negro, 0, .55, 0, 12));
  const t = new THREE.Mesh(new THREE.TorusGeometry(.2, .035, 6, 16), M.coral); t.position.set(0, .3, 0); t.rotation.x = 1.2; g.add(t);
  const luz = new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3355 })); luz.position.y = .61; g.add(luz); g.userData.luz = luz; return g;
}

// ---- Personajes: cuadrilla con poncho y sombrero / guardia con abrigo y casco ----
function modeloPersona(eq, n) {
  const g = new THREE.Group(), cuerpo = new THREE.Group(), piel = M.piel[n % 3]; g.add(cuerpo);
  const pierna = x => { const p = new THREE.Group(); p.position.set(x, .82, 0); p.add(caja(.17, .55, .2, eq ? M.tealO : M.madera, 0, -.28, 0), caja(.18, .28, .28, M.negro, 0, -.68, -.03)); g.add(p); return p; };
  const pi = pierna(-.12), pd = pierna(.12);
  if (eq) { cuerpo.add(caja(.48, .62, .28, M.teal, 0, 1.12, 0), caja(.5, .2, .3, M.teal, 0, .78, 0), caja(.36, .34, .06, M.crema, 0, 1.18, -.16), caja(.5, .07, .31, M.oro, 0, .9, 0)); }
  else { const p = new THREE.Mesh(new THREE.CylinderGeometry(.2, .44, .66, 4), M.coral); p.position.y = 1.12; p.rotation.y = Math.PI / 4; cuerpo.add(p, caja(.4, .14, .26, M.madera, 0, .8, 0)); const f = new THREE.Mesh(new THREE.CylinderGeometry(.36, .39, .09, 4), M.crema); f.position.y = .98; f.rotation.y = Math.PI / 4; cuerpo.add(f); }
  const cab = new THREE.Group(); cab.position.y = 1.62; cab.add(caja(.25, .28, .26, piel));
  if (eq) cab.add(cil(.13, .2, .15, M.crema, 0, .17, 0, 12), cil(.23, .23, .03, M.crema, 0, .1, -.02, 12), caja(.27, .08, .04, M.negro, 0, .03, -.13));
  else cab.add(cil(.13, .16, .15, M.crema, 0, .2, 0, 12), cil(.36, .36, .03, M.crema, 0, .13, 0, 14), caja(.27, .12, .28, M.vino, 0, -.09, 0));
  const br = new THREE.Group(); br.position.set(0, 1.32, 0);
  const b = (x, ry, l) => { const o = caja(.12, .12, l, eq ? M.teal : M.coral, 0, 0, -l / 2); const p = new THREE.Group(); p.position.x = x; p.rotation.y = ry; p.rotation.x = -.25; p.add(o, caja(.1, .1, .1, piel, 0, 0, -l)); br.add(p); };
  b(.26, .3, .4); b(-.26, -.55, .52);
  const mano = new THREE.Group(); mano.position.set(.12, -.08, -.42); mano.scale.setScalar(1.15); br.add(mano); cuerpo.add(cab, br);
  const s = new THREE.Mesh(new THREE.CircleGeometry(.42, 16), new THREE.MeshBasicMaterial({ color: 0x5a2f35, transparent: true, opacity: .3, depthWrite: false })); s.rotation.x = -Math.PI / 2; s.position.y = .03; g.add(s);
  g.userData = { cuerpo, cab, br, mano, pi, pd, sombra: s, arma: '' }; escena.add(g); return g;
}

// ---- Efectos ----
const FX = (() => {
  const N = 260, im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), N), P = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), e = new THREE.Vector3(), col = new THREE.Color();
  im.frustumCulled = false; let k = 0;
  for (let i = 0; i < N; i++) { P.push({ v: 0 }); im.setMatrixAt(i, m4.makeScale(0, 0, 0)); im.setColorAt(i, col); } escena.add(im);
  function part(x, y, z, n, c, vel, tam, vida, sube = 0) {
    for (let i = 0; i < n; i++) { const p = P[k]; Object.assign(p, { x, y, z, vx: (Math.random() - .5) * vel, vy: Math.random() * vel * .6 + sube * Math.random(), vz: (Math.random() - .5) * vel, t: tam * (.5 + Math.random()), v: vida * (.5 + Math.random() * .5), v0: vida }); im.setColorAt(k, col.set(c)); k = (k + 1) % N; }
    im.instanceColor.needsUpdate = true;
  }
  const NT = 24, tr = []; let kt = 0;
  for (let i = 0; i < NT; i++) { const o = new THREE.Mesh(new THREE.BoxGeometry(.018, .018, 1), new THREE.MeshBasicMaterial({ color: 0xfff1c4, transparent: true, opacity: .7 })); o.visible = false; escena.add(o); tr.push(o); }
  function traza(a, b) { const o = tr[kt = (kt + 1) % NT]; o.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); o.lookAt(b.x, b.y, b.z); o.scale.z = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); o.visible = true; o.userData.v = .05; }
  const NH = 90, hue = new THREE.InstancedMesh(new THREE.CircleGeometry(.045, 8), new THREE.MeshBasicMaterial({ color: 0x4b3a38, polygonOffset: true, polygonOffsetFactor: -2 }), NH); let kh = 0; hue.frustumCulled = false;
  for (let i = 0; i < NH; i++) hue.setMatrixAt(i, m4.makeScale(0, 0, 0)); escena.add(hue);
  function agujero(x, y, z, r) { v.set(x + r.nx * .01, y + r.ny * .01, z + r.nz * .01); q.setFromUnitVectors(e.set(0, 0, 1), new THREE.Vector3(r.nx, r.ny, r.nz)); m4.compose(v, q, e.set(1, 1, 1)); hue.setMatrixAt(kh = (kh + 1) % NH, m4); hue.instanceMatrix.needsUpdate = true; }
  const tHumo = textura(128, (g, n) => { const l = g.createRadialGradient(n / 2, n / 2, 4, n / 2, n / 2, n / 2); l.addColorStop(0, 'rgba(255,248,242,1)'); l.addColorStop(.55, 'rgba(246,232,226,.85)'); l.addColorStop(1, 'rgba(240,220,214,0)'); g.fillStyle = l; g.fillRect(0, 0, n, n); }, false);
  function nube(x, y, z) { const g = new THREE.Group(); for (let i = 0; i < 26; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tHumo, transparent: true, depthWrite: false, opacity: .9 })); const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 2.5; s.position.set(Math.cos(a) * r, .5 + Math.random() * 2.2, Math.sin(a) * r); s.scale.setScalar(2.4 + Math.random() * 1.6); s.material.rotation = a; g.add(s); } g.position.set(x, y, z); escena.add(g); return g; }
  const luz = new THREE.PointLight(0xffc27a, 0, 9); escena.add(luz);
  return {
    part, traza, agujero, nube, fogonazo(p) { luz.position.set(p.x, p.y, p.z); luz.intensity = 1.6; },
    limpia() { for (let i = 0; i < NH; i++) hue.setMatrixAt(i, m4.makeScale(0, 0, 0)); hue.instanceMatrix.needsUpdate = true; },
    paso(dt) {
      luz.intensity *= Math.max(0, 1 - dt * 22);
      for (let i = 0; i < N; i++) { const p = P[i]; if (p.v <= 0) continue; p.v -= dt; p.vy -= 9 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const g = altoMov(p.x, p.z); if (p.y < g && g < 9) { p.y = g; p.vx = p.vy = p.vz = 0; } const s = p.v > 0 ? p.t * Math.min(1, p.v / p.v0 * 2) : 0; im.setMatrixAt(i, m4.compose(v.set(p.x, p.y, p.z), q.identity(), e.set(s, s, s))); }
      im.instanceMatrix.needsUpdate = true;
      for (const o of tr) if (o.visible && (o.userData.v -= dt) < 0) o.visible = false;
      aspas.rotation.z += dt * .5; aguas.forEach((t, i) => { t.offset.x += dt * .012; t.offset.y += dt * (i % 2 ? .008 : -.008); });
    }
  };
})();
