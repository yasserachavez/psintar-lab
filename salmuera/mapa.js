'use strict';
// Mapa "La Salinera": rejilla de 1 m. Cada celda es una columna maciza de altura H.
const W = 88, D = 68;
const H = new Float32Array(W * D), T = new Uint8Array(W * D), BASE = new Float32Array(W * D);
const MURO = 0, MURO_VERDE = 1, CAJA = 2, CONTENEDOR = 3, MURO_ROSA = 4, COSTRA = 5, CEMENTO = 6, TABLON = 7, SALMUERA = 8, OCULTA = 9, MAR = 10;

const ZONAS = {
  A: { nombre: 'Tanque Norte', x0: 48, z0: 6, x1: 60, z1: 12 },
  B: { nombre: 'Tanque Sur', x0: 50, z0: 50, x1: 60, z1: 60 }
};
// Conos de sal y tanques: [x, z, radio, altura]
const MONTONES = [[12, 17, 2.4, 2.4], [61.5, 61.5, 3, 3.4], [82, 26, 2.2, 2.4], [31, 40, 2.4, 2.2]];
const TANQUES = [[58, 8, 2, 5], [58, 58, 2, 5]];
const NACE = [
  [[8, 28], [8, 31], [8, 34], [8, 37], [8, 40]],
  [[79, 29], [79, 32], [79, 35], [79, 38], [79, 41]]
];
const RUTAS = {
  A: [[[14, 20], [15, 10], [34, 9], [46, 9]], [[23, 34], [36, 28], [48, 25], [50, 15]], [[23, 34], [28, 24], [28, 13], [42, 12]]],
  B: [[[14, 50], [15, 58], [34, 57], [48, 58]], [[23, 34], [37, 39], [45, 44], [52, 52]], [[23, 34], [34, 44], [34, 54], [47, 60]]]
};
// Puestos: [x, z, hacia dónde mirar x, z]
const PUESTOS = {
  A: [[62, 15, 44, 10], [50, 8, 42, 10], [57, 16, 49, 24], [47, 17, 49, 25], [61, 7, 48, 9]],
  B: [[62, 53, 44, 56], [54, 55, 42, 58], [60, 47, 45, 47], [57, 62, 42, 58], [51, 57, 46, 48]],
  C: [[58, 29, 46, 28], [52, 34, 44, 40], [63, 34, 57, 29]]
};
const LUGARES = [
  ['Tanque Norte', 40, 4, 64, 22], ['Tanque Sur', 40, 46, 64, 64], ['El Molino', 28, 26, 56, 42], ['Muelle', 0, 24, 18, 44],
  ['Secadero', 10, 4, 40, 24], ['Las Cintas', 10, 42, 40, 64], ['Oficinas', 74, 24, 86, 44], ['Paso Norte', 62, 8, 86, 24],
  ['Paso Sur', 62, 44, 86, 60], ['Esclusa', 56, 26, 74, 44], ['Conexión', 40, 20, 56, 48]
];
const lugar = (x, z) => (LUGARES.find(l => x >= l[1] && x < l[3] && z >= l[2] && z < l[4]) || ['La Salinera'])[0];

(function construir() {
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const n = Math.abs(Math.sin(Math.floor(x / 11) * 12.98 + Math.floor(z / 9) * 78.2) * 43758.5) % 1;
    const i = z * W + x;
    H[i] = 4.4 + Math.floor(n * 4) * .8;
    T[i] = n < .5 ? MURO : n < .78 ? MURO_VERDE : MURO_ROSA;
  }
  const f = (x0, z0, x1, z1, h, t) => {
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { H[z * W + x] = h; T[z * W + x] = t; }
  };
  // Muelle y mar
  f(0, 22, 4, 46, -2, MAR); f(4, 24, 18, 44, 0, COSTRA); f(4, 24, 11, 44, 0, TABLON);
  // Secadero (norte)
  f(10, 6, 18, 24, 0, COSTRA); f(10, 6, 42, 14, 0, COSTRA);
  // Centro
  f(18, 30, 28, 38, 0, CEMENTO); f(28, 26, 56, 42, 0, COSTRA);
  // Las cintas (sur)
  f(10, 44, 18, 62, 0, CEMENTO); f(10, 54, 42, 62, 0, CEMENTO);
  // Zonas de los tanques
  f(40, 4, 64, 24, 0, COSTRA); f(40, 46, 64, 64, 0, COSTRA);
  // Oficinas y pasos
  f(74, 24, 84, 44, 0, CEMENTO); f(74, 10, 82, 24, 0, CEMENTO); f(62, 10, 82, 18, 0, CEMENTO);
  f(74, 44, 82, 58, 0, CEMENTO); f(62, 50, 82, 58, 0, CEMENTO);
  f(56, 27, 66, 32, 0, CEMENTO); f(61, 27, 66, 41, 0, CEMENTO); f(61, 36, 74, 41, 0, CEMENTO);
  // Conexiones
  f(46, 22, 52, 28, 0, TABLON); f(42, 40, 48, 48, 0, TABLON); f(26, 12, 30, 30, 0, TABLON); f(32, 40, 36, 56, 0, TABLON);
  // Molino central y balsas
  f(40, 31, 46, 37, 5.6, MURO_VERDE);
  f(48, 35, 55, 41, -.5, SALMUERA); f(41, 50, 48, 56, -.5, SALMUERA); f(22, 9, 30, 12, -.5, SALMUERA);
  // Tanque Norte: plataforma con dos escaleras
  f(48, 6, 60, 12, 1.2, CEMENTO);
  [.3, .6, .9].forEach((h, i) => { f(45 + i, 7, 46 + i, 11, h, CEMENTO); f(53, 14 - i, 57, 15 - i, h, CEMENTO); });
  // Tanque Sur: suelo de cemento y pasarela
  f(50, 50, 60, 60, 0, CEMENTO); f(57, 46, 64, 49, 1.2, TABLON);
  [.3, .6, .9].forEach((h, i) => f(54 + i, 46, 55 + i, 49, h, TABLON));
  // Coberturas
  const c = (x, z, w, d, h) => f(x, z, x + w, z + d, h, CAJA);
  c(20, 6, 2, 2, 1); c(21, 6, 1, 1, 2); c(33, 12, 2, 2, 1); f(36, 6, 39, 8, 2.4, CONTENEDOR);
  c(43, 16, 2, 2, 1); c(44, 17, 1, 1, 2); f(60, 19, 63, 22, 2.4, CONTENEDOR); c(49, 11, 1, 1, 2.2); c(52, 17, 3, 1, 1); c(53, 7, 1, 2, 2.2);
  c(22, 30, 2, 2, 1); c(33, 33, 2, 2, 1); c(34, 33, 1, 1, 2); c(50, 28, 2, 2, 1); c(51, 28, 1, 1, 2); c(58, 30, 1, 2, 1);
  c(10, 50, 2, 2, 1); f(22, 60, 26, 62, 2.4, CONTENEDOR); c(28, 54, 2, 2, 1); c(37, 60, 2, 2, 1); c(38, 61, 1, 1, 2);
  f(49, 46, 52, 48, 2.4, CONTENEDOR); c(51, 59, 2, 1, 1); c(54, 52, 2, 1, 1); c(50, 53, 1, 2, 2);
  c(70, 10, 2, 2, 1); c(78, 20, 2, 1, 1); c(70, 56, 2, 2, 1); c(68, 39, 2, 2, 1); c(80, 48, 2, 2, 1); c(26, 20, 1, 1, 1); c(35, 47, 1, 2, 1);
  c(12, 24, 2, 1, 1); c(12, 42, 2, 2, 1);
  BASE.set(H);
  const redondo = (cx, cz, r, alto) => {
    for (let z = Math.floor(cz - r); z < cz + r; z++) for (let x = Math.floor(cx - r); x < cx + r; x++) {
      const d = Math.hypot(x + .5 - cx, z + .5 - cz), i = z * W + x;
      if (d < r && H[i] < 3) { H[i] = Math.max(H[i], alto(d) + BASE[i]); T[i] = OCULTA; }
    }
  };
  MONTONES.forEach(([x, z, r, h]) => redondo(x, z, r, d => h * (1 - d / r)));
  TANQUES.forEach(([x, z, r, h]) => redondo(x, z, r, () => h));
})();

const celda = (x, z) => x < 0 || z < 0 || x >= W || z >= D ? -1 : Math.floor(z) * W + Math.floor(x);
const altoMov = (x, z) => { const i = celda(x, z); return i < 0 || T[i] === MAR ? 99 : H[i]; };
const enAgua = a => { const i = celda(a.x, a.z); return i >= 0 && T[i] === SALMUERA && a.y < -.3; };
const RADIO = .34;
function suelo(x, z, y, paso) {
  let g = -9;
  for (const [dx, dz] of [[-RADIO, -RADIO], [RADIO, -RADIO], [-RADIO, RADIO], [RADIO, RADIO]]) {
    const h = altoMov(x + dx, z + dz); if (h <= y + paso && h > g) g = h;
  }
  return g;
}
function choca(x, z, y, paso) {
  return altoMov(x - RADIO, z - RADIO) > y + paso || altoMov(x + RADIO, z - RADIO) > y + paso ||
    altoMov(x - RADIO, z + RADIO) > y + paso || altoMov(x + RADIO, z + RADIO) > y + paso;
}

// Rayo contra el mapa. Devuelve {t, nx, ny, nz, tipo} o null.
function rayo(ox, oy, oz, dx, dy, dz, max) {
  let cx = Math.floor(ox), cz = Math.floor(oz), t = 0, nx = 0, nz = 0;
  const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const ex = dx ? Math.abs(1 / dx) : 1e9, ez = dz ? Math.abs(1 / dz) : 1e9;
  let tx = dx ? ((dx > 0 ? cx + 1 - ox : ox - cx) * ex) : 1e9, tz = dz ? ((dz > 0 ? cz + 1 - oz : oz - cz) * ez) : 1e9;
  while (t < max) {
    if (cx < 0 || cz < 0 || cx >= W || cz >= D) return null;
    const i = cz * W + cx, h = H[i], sig = Math.min(tx, tz, max);
    if (oy + dy * t < h) return { t, nx, ny: 0, nz, tipo: T[i] };
    if (oy + dy * sig < h) return { t: (h - oy) / dy, nx: 0, ny: 1, nz: 0, tipo: T[i] };
    t = sig;
    if (tx < tz) { cx += sx; tx += ex; nx = -sx; nz = 0; } else { cz += sz; tz += ez; nx = 0; nz = -sz; }
  }
  return null;
}
function libre(ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz) || 1e-6;
  return !rayo(ax, ay, az, dx / l, dy / l, dz / l, l);
}

// ---- Navegación: A* sobre celdas ----
const pisable = i => T[i] !== MAR && H[i] <= 1.3 && (T[i] !== CAJA) && (T[i] !== OCULTA);
const COSTE = new Float32Array(W * D);
for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
  let c = T[z * W + x] === SALMUERA ? 1.5 : 1;
  for (let k = 0; k < 4; k++) {
    const i = celda(x + [1, -1, 0, 0][k], z + [0, 0, 1, -1][k]);
    if (i < 0 || !pisable(i)) c += .35;
  }
  COSTE[z * W + x] = c;
}
const pasa = (a, b) => pisable(b) && H[b] - H[a] <= .5 && H[a] - H[b] <= 1.6;
function cercana(x, z) {
  let m = -1, md = 1e9; const cx = Math.floor(x), cz = Math.floor(z);
  for (let r = 0; r < 5 && m < 0; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    const c = celda(cx + i, cz + j); if (c < 0 || !pisable(c)) continue;
    const d = Math.hypot(cx + i + .5 - x, cz + j + .5 - z); if (d < md) { md = d; m = c; }
  }
  return m;
}
const gS = new Float32Array(W * D), pre = new Int32Array(W * D);
function camino(x0, z0, x1, z1) {
  const a = cercana(x0, z0), b = cercana(x1, z1); if (a < 0 || b < 0) return null;
  gS.fill(1e9); pre.fill(-1); gS[a] = 0;
  const bx = b % W, bz = Math.floor(b / W), q = [[0, a]], hecho = new Uint8Array(W * D);
  const sube = e => { let i = q.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (q[p][0] <= e[0]) break; q[i] = q[p]; i = p; } q[i] = e; };
  const saca = () => {
    const r = q[0], e = q.pop(); if (!q.length) return r;
    let i = 0;
    for (;;) { let k = 2 * i + 1; if (k >= q.length) break; if (k + 1 < q.length && q[k + 1][0] < q[k][0]) k++; if (q[k][0] >= e[0]) break; q[i] = q[k]; i = k; }
    q[i] = e; return r;
  };
  while (q.length) {
    const c = saca()[1]; if (hecho[c]) continue; hecho[c] = 1; if (c === b) break;
    const x = c % W, z = (c - x) / W;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      if (!i && !j) continue;
      const n = celda(x + i, z + j); if (n < 0 || hecho[n] || !pasa(c, n)) continue;
      if (i && j) { const u = z * W + x + i, v = (z + j) * W + x; if (!pasa(c, u) || !pasa(c, v) || !pasa(u, n) || !pasa(v, n)) continue; }
      const g = gS[c] + (i && j ? 1.414 : 1) * COSTE[n];
      if (g < gS[n]) { gS[n] = g; pre[n] = c; sube([g + Math.hypot(x + i - bx, z + j - bz), n]); }
    }
  }
  if (b !== a && pre[b] < 0) return null;
  const r = []; for (let c = b; c >= 0; c = pre[c]) r.push([c % W + .5, Math.floor(c / W) + .5]);
  return r.reverse();
}
