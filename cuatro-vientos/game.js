'use strict';
{
// ---------- Utilidades ----------
const $ = id => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angle = a => Math.atan2(Math.sin(a), Math.cos(a));
const pick = a => a[Math.floor(Math.random() * a.length)];
const dirFrom = (yaw, pitch) => V(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

const WEAPONS = {
  ak: { name: 'AK-47', dmg: 33, head: 3.6, rate: .1, mag: 30, res: 90, reload: 2.4, auto: true, spread: .004, move: .05, kick: .017, speed: 5.4, zoom: [52], hold: [.17, -.17, -.42], sight: .105 },
  sniper: { name: 'Francotirador', dmg: 112, head: 3, rate: 1.35, mag: 5, res: 20, reload: 3.1, spread: .075, move: .09, kick: .05, speed: 4.9, zoom: [28, 11], scope: true, hold: [.17, -.18, -.4], sight: .13 },
  pistol: { name: 'Pistola', dmg: 27, head: 3.8, rate: .15, mag: 15, res: 45, reload: 1.6, spread: .006, move: .03, kick: .016, speed: 5.8, zoom: [58], hold: [.15, -.16, -.48], sight: .068 },
};
const ORDER = ['ak', 'sniper', 'pistol'];
const LEVELS = [
  { react: .9, err: .12, turn: 4, dmg: .6 },
  { react: .55, err: .075, turn: 6.5, dmg: .85 },
  { react: .28, err: .04, turn: 10, dmg: 1 },
];
const TEAMS = ['Faro', 'Brasa'], WIN = 8, ROUND = 120;
const HX = 24, HZ = 28, STAND = 1.78, DUCK = 1.24, R = .36;
const isTouch = matchMedia('(pointer:coarse)').matches;

const cfg = { size: 3, diff: 1, sens: 1, vol: .7 };
try { Object.assign(cfg, JSON.parse(localStorage.getItem('cuatro-vientos') || '{}')); } catch {}
const save = () => { try { localStorage.setItem('cuatro-vientos', JSON.stringify(cfg)); } catch {} };

// ---------- Escena ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.autoClear = false;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe3a6a8, 45, 190);
const camera = new THREE.PerspectiveCamera(75, 1, .05, 600);
camera.rotation.order = 'YXZ';
const SUN = V(-.62, .42, .5).normalize();
scene.add(new THREE.HemisphereLight(0xb9b4ff, 0xe8b9b0, 1.5));
const sun = new THREE.DirectionalLight(0xffc49a, 3.2);
sun.position.copy(SUN).multiplyScalar(80);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(isTouch ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 36, bottom: -36, near: 10, far: 160 });
sun.shadow.bias = -.0006; sun.shadow.normalBias = .04;
scene.add(sun);

// Texturas dibujadas en canvas
function tex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const speckle = (g, s, n, cols, max) => { for (let i = 0; i < n; i++) { g.fillStyle = pick(cols); g.globalAlpha = rnd(.05, .3); const r = rnd(1, max); g.fillRect(rnd(s), rnd(s), r, r); } g.globalAlpha = 1; };
const T = {
  snow: tex(512, (g, s) => { g.fillStyle = '#eee8f2'; g.fillRect(0, 0, s, s); speckle(g, s, 2600, ['#fff', '#cfc8e2', '#ddd3e6'], 9); }),
  steel: tex(256, (g, s) => {
    for (let x = 0; x < s; x++) { const k = Math.sin(x / s * Math.PI * 16); const v = 205 + clamp(k * 3, -1, 1) * 38; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 1, s); }
    g.fillStyle = 'rgba(60,40,60,.4)'; g.fillRect(0, 0, s, 9); g.fillRect(0, s - 11, s, 11); g.fillRect(0, 0, 4, s); g.fillRect(s - 4, 0, 4, s);
    speckle(g, s, 260, ['#7a4a3a', '#5b4550'], 3);
  }),
  brick: tex(256, (g, s) => {
    g.fillStyle = '#8d6f80'; g.fillRect(0, 0, s, s);
    for (let y = 0; y < 16; y++) for (let x = -1; x < 8; x++) { g.fillStyle = `hsl(${rnd(345, 362)},${rnd(28, 42)}%,${rnd(36, 48)}%)`; g.fillRect(x * 32 + (y % 2) * 16 + 1, y * 16 + 1, 30, 14); }
  }),
  concrete: tex(256, (g, s) => { g.fillStyle = '#aaa1b6'; g.fillRect(0, 0, s, s); speckle(g, s, 1400, ['#7d7490', '#c9c2d2', '#8f86a0'], 3); g.fillStyle = 'rgba(70,55,90,.4)'; g.fillRect(0, 0, s, 3); g.fillRect(0, 0, 3, s); }),
  wood: tex(256, (g, s) => {
    g.fillStyle = '#c58b56'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 6; i++) { g.fillStyle = `hsl(28,45%,${rnd(48, 60)}%)`; g.fillRect(0, i * s / 6 + 2, s, s / 6 - 4); for (let k = 0; k < 7; k++) { g.fillStyle = 'rgba(80,45,25,.22)'; g.fillRect(0, i * s / 6 + rnd(4, 38), s, 1.5); } }
    g.strokeStyle = '#8d5a33'; g.lineWidth = 26; g.strokeRect(13, 13, s - 26, s - 26);
    g.lineWidth = 20; g.beginPath(); g.moveTo(24, 24); g.lineTo(s - 24, s - 24); g.stroke();
  }),
  stripes: tex(256, (g, s) => { g.fillStyle = '#f4ede8'; g.fillRect(0, 0, s, s); g.fillStyle = '#e8482c'; for (let i = -4; i < 8; i += 2) { g.beginPath(); g.moveTo(i * 43, s); g.lineTo((i + 1) * 43, s); g.lineTo((i + 4) * 43, 0); g.lineTo((i + 3) * 43, 0); g.fill(); } speckle(g, s, 300, ['#54405f'], 3); }),
};
const M = {};
for (const k in T) M[k] = new THREE.MeshStandardMaterial({ map: T[k], roughness: k === 'steel' ? .6 : .92 });
const flat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .7, ...o });
M.white = flat(0xf7f1f7, { roughness: 1 });
M.lamp = new THREE.MeshBasicMaterial({ color: 0xffe2a0 });
M.dark = flat(0x2d2838); M.metal = flat(0x4a4656, { metalness: .5, roughness: .45 });

// Cajas del mundo: lo visible y lo que choca
const solids = [];
const solid = (x, y, z, w, h, d, kind) => { const b = { x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + h, z0: z - d / 2, z1: z + d / 2, kind }; solids.push(b); return b; };
function mesh(geo, mat, x, y, z, parent = scene, shadow = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = shadow; parent.add(m); return m;
}
function tiled(w, h, d, tile) {
  const g = new THREE.BoxGeometry(w, h, d); if (!tile) return g;
  const uv = g.attributes.uv, s = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < 24; i++) { const [a, b] = s[i >> 2]; uv.setXY(i, uv.getX(i) * a / tile, uv.getY(i) * b / tile); }
  return g;
}
function block(x, y, z, w, h, d, mat, tile, kind = 'stone') { solid(x, y, z, w, h, d, kind); return mesh(tiled(w, h, d, tile), mat, x, y + h / 2, z); }
const snowCap = (x, y, z, w, d, t = .16) => mesh(new THREE.BoxGeometry(w + .12, t, d + .12), M.white, x, y + t / 2 - .02, z);

// --- Suelo, horizonte y cielo
{
  T.snow.repeat.set(60, 60);
  const g = mesh(new THREE.PlaneGeometry(500, 500), M.snow, 0, 0, 0); g.rotation.x = -Math.PI / 2; g.castShadow = false;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { s: { value: SUN } },
    vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 p;uniform vec3 s;void main(){vec3 d=normalize(p);float h=max(d.y,0.);
      vec3 c=mix(vec3(.92,.60,.58),vec3(.62,.42,.68),smoothstep(0.,.28,h));c=mix(c,vec3(.24,.23,.52),smoothstep(.2,.8,h));
      float a=max(dot(d,s),0.);c+=vec3(1.,.55,.25)*pow(a,6.)*.45+vec3(1.,.9,.7)*pow(a,900.)*3.;
      float b=sin(d.x*7.+d.y*30.+sin(d.z*9.)*1.5)*.5+.5;c+=vec3(.25,.12,.1)*b*smoothstep(.08,.2,h)*smoothstep(.5,.25,h)*.5;
      gl_FragColor=vec4(pow(c,vec3(1./1.6)),1.);}`,
  }));
  scene.add(sky);
  const peak = flat(0x8a74a8, { flatShading: true });
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * 6.283 + rnd(.1), r = rnd(120, 165), h = rnd(18, 46);
    const m = mesh(new THREE.ConeGeometry(rnd(20, 36), h, 5), peak, Math.cos(a) * r, h / 2 - 3, Math.sin(a) * r, scene, false); m.rotation.y = rnd(6);
    const c = mesh(new THREE.ConeGeometry(m.geometry.parameters.radius * .42, h * .42, 5), M.white, m.position.x, h - 3 - h * .2, m.position.z, scene, false); c.rotation.y = m.rotation.y;
  }
}

// --- Muros del puerto
for (const s of [-1, 1]) {
  block(s * (HX + .5), 0, 0, 1, 4.2, HZ * 2 + 2, M.concrete, 3); snowCap(s * (HX + .5), 4.2, 0, 1, HZ * 2 + 2);
  block(0, 0, s * (HZ + .5), HX * 2, 4.2, 1, M.concrete, 3); snowCap(0, 4.2, s * (HZ + .5), HX * 2, 1);
}

// --- Los cuatro bloques: dos de contenedores, un almacén y una cámara frigorífica
const BX = 10.75, BZ = 11.25, BW = 12.5, BD = 13.5;
{
  const palette = [0xd9442b, 0x1f9a95, 0xe5a52c, 0xd9442b, 0x3f5fa8, 0xe9dfe0].map(c => new THREE.Color(c));
  const stack = (bx, bz) => {
    solid(bx, 0, bz, BW, 5.3, BD, 'metal');
    const im = new THREE.InstancedMesh(tiled(6.2, 2.6, 2.66, 2.6), M.steel, 20), m = new THREE.Matrix4();
    let i = 0;
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) for (let z = 0; z < 5; z++) {
      m.setPosition(bx + (x - .5) * 6.26 - Math.sign(x - .5) * rnd(.12), 1.3 + y * 2.63, bz + (z - 2) * 2.7);
      im.setMatrixAt(i, m); im.setColorAt(i++, pick(palette));
    }
    im.castShadow = im.receiveShadow = true; scene.add(im);
    mesh(new THREE.BoxGeometry(BW - .5, 5.1, BD - .4), M.dark, bx, 2.55, bz);
    snowCap(bx, 5.25, bz, BW - .2, BD - .2, .2);
  };
  stack(-BX, -BZ); stack(BX, BZ);
  // Almacén de ladrillo
  block(BX, 0, -BZ, BW, 5, BD, M.brick, 2);
  const roof = mesh(new THREE.CylinderGeometry(BW * .6, BW * .6, BD + .8, 3, 1), M.white, BX, 5, -BZ); roof.rotation.set(Math.PI / 2, 0, 0); roof.rotation.order = 'YXZ'; roof.scale.set(1, 1, .5); roof.rotation.x = -Math.PI / 2; roof.position.y = 6.5;
  // Cámara frigorífica con depósitos
  block(-BX, 0, BZ, BW, 4.6, BD, M.concrete, 4.6); snowCap(-BX, 4.6, BZ, BW, BD);
  for (const o of [-3.6, 0, 3.6]) { mesh(new THREE.CylinderGeometry(1.5, 1.5, 3, 18), flat(0x1f9a95), -BX, 6.1, BZ + o); mesh(new THREE.SphereGeometry(1.5, 18, 8, 0, 7, 0, 1.57), M.white, -BX, 7.6, BZ + o); }
  // Ventanas, portones y franja de color
  const win = new THREE.MeshBasicMaterial({ color: 0xffc67a });
  for (const [bx, bz, frame] of [[BX, -BZ, M.white], [-BX, BZ, flat(0xe8482c)]]) for (const s of [-1, 1]) {
    for (const o of [-4.2, 0, 4.2]) {
      mesh(new THREE.BoxGeometry(.12, 1.15, 1.75), frame, bx + s * (BW / 2 + .02), 3.4, bz + o); mesh(new THREE.BoxGeometry(.14, .85, 1.4), win, bx + s * (BW / 2 + .04), 3.4, bz + o, scene, false);
    }
    mesh(new THREE.BoxGeometry(4.2, 3, .12), frame, bx, 1.5, bz + s * (BD / 2 + .02)); mesh(tiled(3.8, 2.8, .14, 1.4), M.steel, bx, 1.4, bz + s * (BD / 2 + .04));
  }
}

// --- Plataforma central con la rosa de los vientos
const mast = new THREE.Group();
{
  block(0, 0, 0, 4.4, 1.9, 4.4, M.concrete, 2.2);
  mesh(tiled(4.5, .3, 4.5, 1.4), M.stripes, 0, 1.76, 0);
  solid(0, 1.9, 0, .5, 5, .5, 'metal');
  mesh(new THREE.CylinderGeometry(.16, .24, 5.4, 10), M.metal, 0, 4.6, 0);
  mast.position.y = 7.2; scene.add(mast);
  const coral = flat(0xe8482c);
  for (let i = 0; i < 4; i++) { const a = new THREE.Group(); a.rotation.y = i * Math.PI / 2; mast.add(a); mesh(new THREE.BoxGeometry(.12, .12, 1.8), M.metal, 0, 0, .9, a); const c = mesh(new THREE.ConeGeometry(.32, .9, 4), i % 2 ? coral : M.white, 0, 0, 2, a); c.rotation.x = Math.PI / 2; }
  mesh(new THREE.SphereGeometry(.34, 16, 12), M.lamp, 0, .45, 0, mast, false);
  const l = new THREE.PointLight(0xffc27a, 30, 18, 1.8); l.position.set(0, 7.4, 0); scene.add(l);
}

// --- Coberturas, simétricas respecto al centro
const both = f => { f(1); f(-1); };
const crate = (x, z, s = 1.25, y = 0) => { block(x, y, z, s, s, s, M.wood, 0, 'wood'); if (!y) snowCap(x, s, z, s, s, .07); };
const wall = (x, z, w, d, h = 1.1) => { block(x, 0, z, w, h, d, M.stripes, 1.4); snowCap(x, h, z, w, d, .08); };
const drum = (x, z, c) => { solid(x, 0, z, .8, 1.15, .8, 'metal'); mesh(new THREE.CylinderGeometry(.42, .42, 1.15, 16), flat(c), x, .575, z); mesh(new THREE.CylinderGeometry(.44, .44, .08, 16), M.white, x, 1.17, z); };
both(s => {
  crate(s * 2.85, 0, 1); // escalón para subir a la plataforma
  crate(s * -2.9, s * 11.5, 1.35); drum(s * -1.7, s * 11.7, 0x1f9a95);
  wall(s * 2.6, s * 16.5, 3, .6);
  crate(s * 22, s * 7.5, 1.5); crate(s * 23.2, s * 6.2, 1.1); drum(s * 18, s * 2, 0xe5a52c);
  wall(s * 19.3, s * -11, 3.2, .6); crate(s * 23, s * -16, 1.35); crate(s * 23, s * -17.4, 1.35);
  crate(s * 11, s * -3.3, 1.35); wall(s * 9, s * 1.6, .6, 2.6);
  wall(s * -9, s * 21.5, 4, .7); wall(s * 10, s * 21.5, 4, .7);
  crate(s * 16.5, s * 24, 1.6); crate(s * -19, s * 22, 1.5); drum(s * -20.3, s * 22, 0xd9442b);
});
// Farolas en las esquinas de los bloques
for (const x of [-1, 1]) for (const z of [-1, 1]) {
  const px = x * 4.35, pz = z * 9;
  mesh(new THREE.BoxGeometry(.5, .1, .1), M.metal, px, 4.1, pz); mesh(new THREE.ConeGeometry(.3, .26, 12, 1, true), M.metal, px - x * .25, 4.05, pz); mesh(new THREE.SphereGeometry(.12, 10, 8), M.lamp, px - x * .25, 3.95, pz, scene, false);
  if (!isTouch) { const l = new THREE.PointLight(0xffb56a, 12, 9, 1.8); l.position.set(px - x * .6, 3.7, pz); scene.add(l); }
}
// Montículos de nieve al pie de los muros (solo decorado)
{
  const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), M.white, 90), o = new THREE.Object3D();
  for (let i = 0; i < 90; i++) {
    if (i < 60) { const side = i % 4; o.position.set(side < 2 ? (side ? 1 : -1) * HX : rnd(-HX, HX), 0, side < 2 ? rnd(-HZ, HZ) : (side === 2 ? 1 : -1) * HZ); }
    else o.position.set(pick([-1, 1]) * (BX + pick([-1, 1]) * BW / 2), 0, pick([-1, 1]) * (BZ + rnd(-6, 6)));
    o.scale.set(rnd(.4, .9), rnd(.12, .3), rnd(.5, 1.3)); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
  }
  im.receiveShadow = true; scene.add(im);
}
// Nevada
const flakes = (() => {
  const n = isTouch ? 700 : 1600, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { p[i * 3] = rnd(-26, 26); p[i * 3 + 1] = rnd(16); p[i * 3 + 2] = rnd(-30, 30); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: .06, transparent: true, opacity: .85, depthWrite: false })); m.frustumCulled = false; scene.add(m); return m;
})();

// ---------- Geometría: rayos y choques ----------
function rayBox(o, d, x0, y0, z0, x1, y1, z1) {
  let t0 = 0, t1 = 1e9, ax = -1;
  const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z], A = [x0, y0, z0], B = [x1, y1, z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(D[i]) < 1e-9) { if (O[i] < A[i] || O[i] > B[i]) return null; continue; }
    let a = (A[i] - O[i]) / D[i], b = (B[i] - O[i]) / D[i]; if (a > b) [a, b] = [b, a];
    if (a > t0) { t0 = a; ax = i; } t1 = Math.min(t1, b); if (t0 > t1) return null;
  }
  return { t: t0, ax };
}
function rayWorld(o, d, max = 200) {
  let best = { t: max, hit: false };
  if (d.y < 0) { const t = -o.y / d.y; if (t < best.t) best = { t, hit: true, n: V(0, 1, 0), kind: 'snow' }; }
  for (const b of solids) {
    const h = rayBox(o, d, b.x0, b.y0, b.z0, b.x1, b.y1, b.z1);
    if (h && h.ax >= 0 && h.t < best.t) { const n = V(); n.setComponent(h.ax, -Math.sign(d.getComponent(h.ax))); best = { t: h.t, hit: true, n, kind: b.kind }; }
  }
  return best;
}
const sees = (a, b) => { const d = b.clone().sub(a), l = d.length(); return rayWorld(a, d.divideScalar(l), l).t >= l - .01; };
const blocked = (x, y, z, h) => {
  for (const b of solids) if (x + R > b.x0 && x - R < b.x1 && z + R > b.z0 && z - R < b.z1 && y + h > b.y0 + .001 && y < b.y1 - .001) return b;
  return null;
};
function slide(e, ax, amt) {
  const p = e.pos, old = p[ax]; p[ax] += amt;
  const b = blocked(p.x, p.y, p.z, e.h); if (!b) return;
  if (e.ground && b.y1 - p.y <= .42 && !blocked(p.x, b.y1, p.z, e.h)) { p.y = b.y1; return; }
  p[ax] = old; e.vel[ax] = 0;
}
function physics(e, wx, wz, max, jump, duck, dt) {
  // Agacharse encoge desde los pies en el aire: así se llega a sitios más altos
  if (duck && !e.duck) { e.duck = true; e.h = DUCK; if (!e.ground && !blocked(e.pos.x, e.pos.y + STAND - DUCK, e.pos.z, DUCK)) e.pos.y += STAND - DUCK; }
  else if (!duck && e.duck) {
    const drop = e.ground ? 0 : Math.min(STAND - DUCK, e.pos.y);
    if (!blocked(e.pos.x, e.pos.y - drop, e.pos.z, STAND)) { e.duck = false; e.h = STAND; e.pos.y -= drop; }
    else if (!blocked(e.pos.x, e.pos.y, e.pos.z, STAND)) { e.duck = false; e.h = STAND; }
  }
  if (e.duck) max *= .45;
  const v = e.vel;
  if (e.ground && jump) { v.y = 6.9; e.ground = false; sound('jump', e); }
  if (e.ground) { const s = Math.hypot(v.x, v.z), k = s > 0 ? Math.max(0, s - Math.max(s, 2) * 9 * dt) / s : 0; v.x *= k; v.z *= k; }
  const add = Math.min((e.ground ? max : Math.min(max, 1.1)) - (v.x * wx + v.z * wz), (e.ground ? 13 : 9) * max * dt);
  if ((wx || wz) && add > 0) { v.x += wx * add; v.z += wz * add; }
  v.y -= 19 * dt;
  slide(e, 'x', v.x * dt); slide(e, 'z', v.z * dt);
  const was = e.ground, fall = v.y; e.ground = false; e.pos.y += v.y * dt;
  const b = blocked(e.pos.x, e.pos.y, e.pos.z, e.h);
  if (b) { if (v.y <= 0) { e.pos.y = b.y1; e.ground = true; } else e.pos.y = b.y0 - e.h - .001; v.y = 0; }
  if (e.pos.y <= 0) { e.pos.y = 0; v.y = 0; e.ground = true; }
  if (e.ground && !was && fall < -4) sound('step', e, 1.5);
  const sp = Math.hypot(v.x, v.z);
  if (e.ground) { e.stride += sp * dt; if (e.stride > 2.1) { e.stride = 0; if (!e.duck) sound('step', e); } }
  e.eye += ((e.duck ? 1.08 : 1.6) - e.eye) * Math.min(1, dt * 14);
}

// ---------- Rutas de los bots (rejilla de 1 m) ----------
const NX = HX * 2, NZ = HZ * 2;
const free = new Uint8Array(NX * NZ);
for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) free[z * NX + x] = blocked(x - HX + .5, .1, z - HZ + .5, STAND) ? 0 : 1;
const cell = (x, z) => clamp(Math.floor(z + HZ), 0, NZ - 1) * NX + clamp(Math.floor(x + HX), 0, NX - 1);
function nearFree(x, z) {
  let c = cell(x, z), best = c, bd = 1e9; if (free[c]) return c;
  for (let i = 0; i < free.length; i++) if (free[i]) { const d = Math.hypot(i % NX - HX + .5 - x, (i / NX | 0) - HZ + .5 - z); if (d < bd) { bd = d; best = i; } }
  return best;
}
function route(from, to) {
  const a = nearFree(from.x, from.z), g = nearFree(to.x, to.z), prev = new Int32Array(NX * NZ).fill(-1), q = [g]; prev[g] = g;
  for (let i = 0; i < q.length && prev[a] < 0; i++) {
    const c = q[i], x = c % NX, z = c / NX | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const X = x + dx, Z = z + dz, n = Z * NX + X;
      if (X < 0 || Z < 0 || X >= NX || Z >= NZ || !free[n] || prev[n] >= 0 || !free[z * NX + X] || !free[Z * NX + x]) continue;
      prev[n] = c; q.push(n);
    }
  }
  const out = []; if (prev[a] < 0) return out;
  for (let c = a; ; c = prev[c]) { out.push(V(c % NX - HX + .5, 0, (c / NX | 0) - HZ + .5)); if (c === g) break; }
  return out;
}
function clearWalk(a, b) {
  const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / .3);
  for (let i = 1; i <= n; i++) if (blocked(a.x + (b.x - a.x) * i / n, .1, a.z + (b.z - a.z) * i / n, 1)) return false;
  return true;
}

// ---------- Modelos ----------
function gunModel(id) {
  const g = new THREE.Group(), wood = flat(0xa4562a, { roughness: .5 }), steel = flat(0x35333f, { metalness: .6, roughness: .38 }), poly = flat(0x2b7f7c), edge = flat(0x6d6a7a, { metalness: .6, roughness: .35 });
  const b = (m, w, h, d, x, y, z, rx = 0, p = g) => { const q = mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, p); q.rotation.x = rx; return q; };
  const c = (m, r, l, x, y, z, r2 = r) => { const q = mesh(new THREE.CylinderGeometry(r2, r, l, 12), m, x, y, z, g); q.rotation.x = -Math.PI / 2; return q; };
  const mag = new THREE.Group(); g.add(mag); g.userData.mag = mag;
  if (id === 'ak') {
    b(steel, .046, .07, .27, 0, .03, -.06); b(edge, .04, .022, .25, 0, .072, -.05); b(wood, .052, .05, .18, 0, .028, -.28); b(wood, .04, .028, .15, 0, .07, -.27);
    c(steel, .011, .34, 0, .03, -.5); c(edge, .009, .16, 0, .068, -.42); c(steel, .016, .05, 0, .03, -.68); b(steel, .008, .06, .012, 0, .075, -.6); b(steel, .03, .018, .03, 0, .09, -.2);
    b(wood, .036, .1, .042, 0, -.045, .045, .3); b(wood, .038, .075, .22, 0, .01, .19, .12); b(steel, .04, .085, .012, 0, -.004, .3);
    b(steel, .012, .008, .07, 0, -.03, 0); b(edge, .034, .012, .02, .03, .055, -.04);
    b(edge, .03, .08, .06, 0, -.04, -.1, .15, mag); b(edge, .03, .08, .058, 0, -.1, -.118, .4, mag); b(edge, .03, .06, .056, 0, -.15, -.145, .62, mag);
    g.userData.muzzle = V(0, .03, -.72);
  } else if (id === 'sniper') {
    b(poly, .055, .07, .46, 0, 0, -.1); b(poly, .05, .1, .2, 0, -.025, .24); b(poly, .042, .04, .12, 0, .045, .24); b(M.dark, .052, .13, .02, 0, -.02, .345); b(poly, .04, .1, .045, 0, -.07, .08, .3);
    b(steel, .042, .04, .26, 0, .045, -.02); c(steel, .014, .62, 0, .045, -.45); c(edge, .022, .09, 0, .045, -.78);
    c(M.dark, .02, .26, 0, .125, -.04); c(M.dark, .022, .08, 0, .125, -.2, .032); c(M.dark, .03, .06, 0, .125, .1, .024); b(steel, .014, .04, .02, 0, .09, -.1); b(steel, .014, .04, .02, 0, .09, .04);
    const bolt = b(edge, .06, .014, .014, .05, .045, .06); mesh(new THREE.SphereGeometry(.014, 8, 6), edge, .035, 0, 0, bolt); g.userData.bolt = bolt;
    b(steel, .034, .07, .09, 0, -.055, -.06, 0, mag); g.userData.muzzle = V(0, .045, -.84);
  } else {
    b(edge, .032, .036, .2, 0, .035, -.06); b(steel, .03, .028, .17, 0, .008, -.05); b(poly, .032, .11, .048, 0, -.045, .028, .22); c(steel, .008, .02, 0, .038, -.168);
    b(steel, .006, .012, .008, 0, .058, -.15); b(steel, .022, .012, .01, 0, .058, .03); b(steel, .01, .006, .05, 0, -.03, -.03);
    b(M.dark, .026, .03, .042, 0, -.105, .042, .22, mag); g.userData.muzzle = V(0, .036, -.18);
  }
  return g;
}
const COATS = [0x1f9a95, 0xe14a2b], PACKS = [0xf2e8df, 0x3a2b52];
function soldier(team) {
  const g = new THREE.Group(), coat = flat(COATS[team], { roughness: .95 }), pack = flat(PACKS[team]), pants = flat(0x4a3f60), fur = flat(0xf3e3d3, { roughness: 1 });
  const up = new THREE.Group(); up.position.y = .82; g.add(up);
  const torso = mesh(new THREE.CylinderGeometry(.2, .27, .62, 10), coat, 0, .28, 0, up); torso.scale.z = .75;
  mesh(new THREE.CylinderGeometry(.275, .275, .07, 10), pack, 0, .06, 0, up).scale.z = .76;
  mesh(new THREE.BoxGeometry(.34, .42, .17), pack, 0, .32, .23, up);
  const head = new THREE.Group(); head.position.y = .76; up.add(head);
  mesh(new THREE.SphereGeometry(.18, 14, 10), coat, 0, 0, .02, head);
  const ring = mesh(new THREE.TorusGeometry(.125, .045, 8, 16), fur, 0, 0, -.12, head); ring.scale.y = 1.12;
  mesh(new THREE.SphereGeometry(.125, 12, 8), flat(0x3b2b40), 0, 0, -.07, head);
  mesh(new THREE.BoxGeometry(.2, .075, .06), flat(team ? 0xffd166 : 0xbff6ff, { roughness: .15, emissive: team ? 0x8a5a00 : 0x1c6a78 }), 0, .025, -.17, head);
  const arms = new THREE.Group(); arms.position.set(0, .45, 0); up.add(arms);
  const limb = (x, tx, ty, tz) => { const a = V(x, 0, 0), b = V(tx, ty, tz), m = mesh(new THREE.CapsuleGeometry(.065, a.distanceTo(b), 4, 8), coat, 0, 0, 0, arms); m.position.copy(a).add(b).multiplyScalar(.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); mesh(new THREE.SphereGeometry(.07, 8, 6), pants, tx, ty, tz, arms); };
  limb(.24, .1, -.08, -.32); limb(-.24, .03, -.04, -.58);
  const legs = [-1, 1].map(s => { const l = new THREE.Group(); l.position.set(s * .11, .84, 0); g.add(l); mesh(new THREE.CapsuleGeometry(.09, .52, 4, 8), pants, 0, -.36, 0, l); mesh(new THREE.BoxGeometry(.16, .14, .28), M.dark, 0, -.76, -.05, l); return l; });
  scene.add(g); return { g, up, head, arms, legs, gun: null };
}
function giveGun(e) {
  if (e.body.gun) e.body.arms.remove(e.body.gun);
  const m = gunModel(e.weapon); m.position.set(.09, -.02, -.32); m.scale.setScalar(1.15); e.body.arms.add(m); e.body.gun = m;
}

// ---------- Sonido sintetizado ----------
let AC, out, noise;
function audioOn() {
  if (AC) { AC.resume(); return; }
  try {
    AC = new (window.AudioContext || webkitAudioContext)(); out = AC.createGain(); out.gain.value = cfg.vol; const lim = AC.createDynamicsCompressor(); out.connect(lim); lim.connect(AC.destination);
    noise = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const w = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(), l = AC.createOscillator(), lg = AC.createGain();
    w.buffer = noise; w.loop = true; f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 1.2; g.gain.value = .05; l.frequency.value = .13; lg.gain.value = 180; l.connect(lg); lg.connect(f.frequency); w.connect(f); f.connect(g); g.connect(out); w.start(); l.start();
  } catch { AC = null; }
}
function hiss(dest, type, freq, dur, vol, delay = 0, end = freq) {
  const t = AC.currentTime + delay, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noise; f.type = type; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(end, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
  s.connect(f); f.connect(g); g.connect(dest); s.start(t, rnd(1), dur + .05);
}
function tone(dest, type, a, b, dur, vol, delay = 0) {
  const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + .02);
}
function sound(k, e, vol = 1) {
  if (!AC || !cfg.vol) return;
  let dest = out;
  if (e && e !== me) {
    const dx = e.pos.x - camera.position.x, dz = e.pos.z - camera.position.z, d = Math.hypot(dx, dz), g = AC.createGain(), p = AC.createStereoPanner();
    g.gain.value = vol * (/ak|sniper|pistol/.test(k) ? 1 / (1 + d * .09) : Math.max(0, 1 - d / 20) * 1.3); if (g.gain.value < .01) return;
    p.pan.value = clamp((dx * Math.cos(camera.rotation.y) - dz * Math.sin(camera.rotation.y)) / (d + 1), -.9, .9); g.connect(p); p.connect(out); dest = g;
  }
  switch (k) {
    case 'ak': hiss(dest, 'lowpass', 5200, .17, .75, 0, 500); tone(dest, 'triangle', 190, 48, .12, .7); break;
    case 'sniper': hiss(dest, 'lowpass', 7000, .6, 1, 0, 180); tone(dest, 'triangle', 150, 30, .3, 1); hiss(dest, 'bandpass', 2500, .05, .25, .55); hiss(dest, 'bandpass', 1900, .05, .25, .8); break;
    case 'pistol': hiss(dest, 'lowpass', 6500, .11, .55, 0, 900); tone(dest, 'triangle', 280, 80, .08, .5); break;
    case 'step': hiss(dest, 'bandpass', 1500, .09, .13 * vol, 0, 700); hiss(dest, 'bandpass', 2600, .05, .07, .04); break;
    case 'jump': hiss(dest, 'bandpass', 700, .1, .12); break;
    case 'out': hiss(dest, 'bandpass', 2200, .05, .3); tone(dest, 'square', 900, 500, .03, .06); break;
    case 'in': hiss(dest, 'bandpass', 1500, .06, .4); tone(dest, 'square', 500, 700, .04, .08); break;
    case 'dry': hiss(dest, 'bandpass', 3500, .03, .25); break;
    case 'hit': tone(dest, 'sine', 1250, 900, .06, .22); break;
    case 'head': tone(dest, 'sine', 1900, 1500, .13, .3); break;
    case 'ouch': tone(dest, 'sawtooth', 170, 70, .13, .25); break;
    case 'start': tone(dest, 'sawtooth', 110, 108, .7, .16); tone(dest, 'sawtooth', 165, 163, .7, .12); break;
    case 'win': [262, 330, 392, 523].forEach((f, i) => tone(dest, 'triangle', f, f, .35, .25, i * .13)); break;
    case 'lose': [330, 262, 208].forEach((f, i) => tone(dest, 'triangle', f, f, .45, .25, i * .2)); break;
  }
}

// ---------- Efectos ----------
const fx = [];
const puffGeo = new THREE.IcosahedronGeometry(1, 0);
function puff(p, n, color, k = 1, size = .04) {
  for (let i = 0; i < k; i++) { const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true })); m.position.copy(p); m.scale.setScalar(size * rnd(.6, 1.5)); scene.add(m); fx.push({ m, v: n.clone().multiplyScalar(rnd(.6, 2.2)).add(V(rnd(-1, 1), rnd(1.4), rnd(-1, 1))), life: .5, max: .5 }); }
}
const trailGeo = new THREE.CylinderGeometry(.012, .012, 1, 5).rotateX(Math.PI / 2);
function tracer(a, b) {
  const m = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ color: 0xffe3b0, transparent: true, opacity: .6 }));
  m.position.copy(a).add(b).multiplyScalar(.5); m.lookAt(b); m.scale.z = a.distanceTo(b); scene.add(m); fx.push({ m, life: .07, max: .07 });
}
const holes = [], holeGeo = new THREE.CircleGeometry(.045, 8), holeMat = new THREE.MeshBasicMaterial({ color: 0x2a2030, polygonOffset: true, polygonOffsetFactor: -2 });
function hole(p, n) { const m = holes.length > 90 ? holes.shift() : new THREE.Mesh(holeGeo, holeMat); m.position.copy(p).addScaledVector(n, .012); m.lookAt(p.clone().add(n)); scene.add(m); holes.push(m); }
function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.life -= dt;
    if (f.life <= 0) { scene.remove(f.m); f.m.material.dispose(); fx.splice(i, 1); continue; }
    f.m.material.opacity = f.life / f.max; if (f.v) { f.v.y -= 5 * dt; f.m.position.addScaledVector(f.v, dt); }
  }
  const a = flakes.geometry.attributes.position;
  for (let i = 0; i < a.count; i++) { let y = a.getY(i) - dt * (1 + i % 5 * .2), x = a.getX(i) + dt * .7; if (y < 0) y += 16; if (x > 26) x -= 52; a.setY(i, y); a.setX(i, x); }
  a.needsUpdate = true; mast.rotation.y += dt * .5;
}

// ---------- Primera persona ----------
const vmScene = new THREE.Scene(), vmCam = new THREE.PerspectiveCamera(58, 1, .01, 5);
vmScene.add(new THREE.HemisphereLight(0xcfc8ff, 0xe8b9b0, 2.2)); { const l = new THREE.DirectionalLight(0xffc49a, 3); l.position.set(-1, 1.4, .8); vmScene.add(l); }
const vm = { root: new THREE.Group(), guns: {}, ads: 0, kick: 0, swap: 0, sway: V() }; vmScene.add(vm.root);
const flash = new THREE.Mesh(new THREE.IcosahedronGeometry(.05, 0), new THREE.MeshBasicMaterial({ color: 0xffd98a })); flash.visible = false;
const flashLight = new THREE.PointLight(0xffc070, 0, 9, 1.5); scene.add(flashLight);
for (const id of ORDER) {
  const g = gunModel(id), sleeve = flat(COATS[0], { roughness: .95 }), glove = flat(0x4a3f60), front = id === 'pistol' ? [-.015, -.07, .03] : [-.01, -.02, -.28];
  for (const [x, y, z, ex, ez] of [[.012, -.055, .06, .09, .4], [...front, -.17, front[2] + .36]]) {
    mesh(new THREE.SphereGeometry(.036, 10, 8), glove, x, y, z, g).scale.set(1, 1.1, 1.3);
    const a = V(x, y, z + .02), b = V(ex, y - .17, ez), s = mesh(new THREE.CylinderGeometry(.034, .055, a.distanceTo(b), 10), sleeve, 0, 0, 0, g); s.position.copy(a).add(b).multiplyScalar(.5); s.quaternion.setFromUnitVectors(V(0, 1, 0), a.clone().sub(b).normalize());
  }
  g.visible = false; vm.root.add(g); vm.guns[id] = g;
}

// ---------- Partida ----------
let ents = [], me = null, phase = 'menu', phaseT = 0, now = 0, score = [0, 0], swapped = false, playing = false, locked = false, dragLook = false;
const input = { x: 0, z: 0, jump: false, crouch: false, fire: false, aim: false, trigger: false };
const keys = {};
const NAMES = [['Nilo', 'Alba', 'Teo', 'Runa'], ['Ceniza', 'Yesca', 'Tizón', 'Lumbre', 'Hollín']];
function newEnt(team, name, bot) {
  return { team, name, bot, pos: V(), vel: V(), yaw: 0, pitch: 0, h: STAND, eye: 1.6, duck: false, ground: true, stride: 0, hp: 100, alive: true, kills: 0, deaths: 0, weapon: 'ak', ammo: {}, next: 0, reload: 0, punch: 0, punchY: 0, shots: 0, deadT: 0, body: soldier(team), ai: {} };
}
function newMatch() {
  for (const e of ents) scene.remove(e.body.g);
  ents = [me = newEnt(0, 'Tú', false)];
  for (let i = 1; i < cfg.size; i++) ents.push(newEnt(0, NAMES[0][i - 1], true));
  for (let i = 0; i < cfg.size; i++) ents.push(newEnt(1, NAMES[1][i], true));
  score = [0, 0]; swapped = false; $('feed').textContent = ''; newRound();
}
function newRound() {
  const count = [0, 0];
  for (const e of ents) {
    const side = (e.team === 0) !== swapped ? 1 : -1, i = count[e.team]++;
    e.pos.set((i % 2 ? 1 : -1) * Math.ceil(i / 2) * 3 * side, 0, side * 25.5); e.vel.set(0, 0, 0);
    Object.assign(e, { yaw: side > 0 ? 0 : Math.PI, pitch: 0, hp: 100, alive: true, duck: false, h: STAND, eye: 1.6, reload: 0, next: 0, punch: 0, punchY: 0, shots: 0, deadT: 0 });
    for (const k of ORDER) e.ammo[k] = { mag: WEAPONS[k].mag, res: WEAPONS[k].res };
    e.weapon = e.bot ? pick(['ak', 'ak', 'ak', 'sniper', 'pistol']) : me.weapon;
    e.ai = { path: [], think: rnd(.2), target: null, react: 0, last: null, lane: pick([-20.5, 0, 20.5]), leg: 0, strafe: 1, strafeT: 0, ex: 0, ey: 0, burst: 0, stuck: 0 };
    e.body.g.visible = e.bot; e.body.g.rotation.set(0, e.yaw, 0); giveGun(e);
  }
  zoom = 0; vm.swap = 1; input.trigger = false;
  phase = 'ready'; phaseT = 2.5; say(`Ronda ${score[0] + score[1] + 1}`, 'Prepárate'); board(false);
}
function endRound(w) {
  phase = 'over'; phaseT = 4;
  if (w >= 0) score[w]++;
  if (w >= 0 && score[w] >= WIN) { phase = 'end'; phaseT = 9; say(w ? 'Gana Brasa' : '¡Victoria de Faro!', `Resultado final: ${score[0]} a ${score[1]}. Empieza otra partida enseguida.`); board(true); }
  else say(w < 0 ? 'Empate' : `Ronda para ${TEAMS[w]}`, w === 0 ? 'Buen trabajo' : w === 1 ? 'La próxima es vuestra' : 'Se acabó el tiempo');
  swapped = !swapped; sound(w === 0 ? 'win' : 'lose'); hud();
}
let sayT = 0;
function say(a, b = '', t = 0) { $('msg').children[0].textContent = a; $('msg').children[1].textContent = b; sayT = t; }

// ---------- Armas ----------
let zoom = 0;
const fovNow = () => { const w = WEAPONS[me.weapon]; return zoom && me.alive ? w.zoom[zoom - 1] : 75; };
function setWeapon(id) { if (!me?.alive || me.weapon === id) return; vm.prev = me.weapon; me.weapon = id; me.reload = 0; me.next = now + .45; zoom = 0; vm.swap = 1; giveGun(me); sound('in'); }
function reload(e) { const w = WEAPONS[e.weapon], a = e.ammo[e.weapon]; if (e.reload || a.mag === w.mag || !a.res || !e.alive) return; e.reload = w.reload; if (e === me) zoom = 0; sound('out', e); }
function tryFire(e) {
  const w = WEAPONS[e.weapon], a = e.ammo[e.weapon]; if (now < e.next || e.reload || !e.alive || phase === 'ready') return false;
  if (!a.mag) { sound('dry', e); e.next = now + .25; reload(e); return false; }
  a.mag--; e.next = now + w.rate; e.shots++;
  const mv = Math.hypot(e.vel.x, e.vel.z) / 5.4, scoped = e.bot || zoom;
  let sp = (w.scope && scoped ? .0006 : w.spread * (scoped ? .6 : 1)) + w.move * (e.bot ? .35 : 1) * mv * mv + (e.ground ? 0 : .09); if (e.duck) sp *= .7;
  sp += w.scope ? 0 : Math.min(e.shots, 10) * .0011;
  const r = Math.sqrt(rnd()) * sp, th = rnd(6.283), d = dirFrom(e.yaw + e.punchY + Math.cos(th) * r, clamp(e.pitch + e.punch + Math.sin(th) * r, -1.55, 1.55));
  const o = V(e.pos.x, e.pos.y + e.eye, e.pos.z), wall = rayWorld(o, d);
  let best = wall.t, victim = null, zone = '';
  for (const t of ents) {
    if (!t.alive || t.team === e.team) continue;
    const { x, y, z } = t.pos, h = t.h;
    for (const [nm, r2, y0, y1] of [['head', .17, h - .34, h + .01], ['body', .28, h * .45, h - .34], ['legs', .23, 0, h * .45]]) { const q = rayBox(o, d, x - r2, y + y0, z - r2, x + r2, y + y1, z + r2); if (q && q.t < best) { best = q.t; victim = t; zone = nm; } }
  }
  const p = o.clone().addScaledVector(d, best), side = V(Math.cos(e.yaw), 0, -Math.sin(e.yaw));
  const from = o.clone().addScaledVector(d, .8).addScaledVector(side, e === me && zoom ? 0 : .12); from.y -= .1;
  if (best > 2) tracer(from, p);
  if (victim) {
    puff(p, d.clone().negate(), zone === 'head' ? 0xffd166 : 0xffffff, 7, .035); // plumón de la parka
    hurt(victim, e, w.dmg * (zone === 'head' ? w.head : zone === 'legs' ? .75 : 1) * (w.scope ? 1 : clamp(1.1 - best / 110, .6, 1)) * (victim === me ? LEVELS[cfg.diff].dmg : 1), zone === 'head');
  } else if (wall.hit) { puff(p, wall.n, { snow: 0xffffff, wood: 0xd9a066, metal: 0xffd98a, stone: 0xcfc4d8 }[wall.kind], 4); if (wall.kind !== 'snow') hole(p, wall.n); }
  e.punch += w.kick * (e.bot ? .25 : e.duck ? .75 : 1); e.punchY += rnd(-1, 1) * w.kick * (e.shots > 5 ? .7 : .3) * (e.bot ? .25 : 1);
  flashLight.position.copy(from); flashLight.intensity = 14; sound(e.weapon, e);
  if (e === me) { vm.kick = 1; flash.visible = true; flash.rotation.z = rnd(6); flashT = .04; }
  for (const b of ents) if (b.bot && b.alive && b.team !== e.team && !b.ai.target && b.pos.distanceTo(e.pos) < 26 && Math.random() < .3) { b.ai.last = e.pos.clone(); b.ai.path = []; }
  return true;
}
let flashT = 0, hurtA = 0, hitA = 0, dirA = 0, dirSrc = V();
function hurt(v, by, dmg, hs) {
  if (phase !== 'live') return;
  v.hp -= Math.round(dmg);
  if (v === me) { hurtA = .9; dirA = 1; dirSrc.copy(by.pos); me.punch += .012; sound('ouch'); }
  if (by === me) { hitA = 1; $('hit').style.color = hs ? '#ffd166' : '#fff'; sound(hs ? 'head' : 'hit'); }
  if (v.bot && !v.ai.target) { v.ai.last = by.pos.clone(); v.ai.path = []; v.ai.alert = now + 1.5; v.ai.lookAt = by.pos.clone(); }
  if (v.hp > 0) return;
  v.hp = 0; v.alive = false; v.deaths++; by.kills++; v.deadT = .001; v.body.g.visible = true; v.fall = pick([-1, 1]);
  const d = document.createElement('div'), s = (t, c) => { const q = document.createElement('span'); q.textContent = t; q.className = c; d.append(q); };
  s(by.name, 't' + by.team); s(`  ${WEAPONS[by.weapon].name}${hs ? ' (cabeza)' : ''}  `, ''); s(v.name, 't' + v.team); $('feed').append(d); while ($('feed').children.length > 5) $('feed').firstChild.remove(); setTimeout(() => d.remove(), 6000);
  if (v === me) { zoom = 0; say('Has caído', `Te eliminó ${by.name}. Sigues la ronda con tu equipo.`, 3); }
  const n = [0, 1].map(t => ents.filter(e => e.team === t && e.alive).length); if (!n[0]) endRound(1); else if (!n[1]) endRound(0);
}

// ---------- Bots ----------
function bot(e, dt) {
  const L = LEVELS[cfg.diff], a = e.ai, w = WEAPONS[e.weapon], eye = V(e.pos.x, e.pos.y + e.eye, e.pos.z);
  if ((a.think -= dt) <= 0) {
    a.think = .12; let best = null, bd = 1e9;
    for (const t of ents) {
      if (!t.alive || t.team === e.team) continue;
      const d = t.pos.distanceTo(e.pos), off = Math.abs(angle(Math.atan2(e.pos.x - t.pos.x, e.pos.z - t.pos.z) - e.yaw));
      if (off > (a.alert > now ? 3.2 : 1.05) || d > bd) continue;
      if (sees(eye, V(t.pos.x, t.pos.y + t.h - .2, t.pos.z)) || sees(eye, V(t.pos.x, t.pos.y + t.h * .6, t.pos.z))) { best = t; bd = d; }
    }
    if (best && best !== a.target) { a.react = now + L.react * rnd(.7, 1.4); a.ex = rnd(-1, 1) * L.err * 2.2; a.ey = rnd(-1, 1) * L.err; a.head = Math.random() < .12 + cfg.diff * .12; }
    if (a.target && !best) { a.path = []; }
    a.target = best; if (best) { a.last = best.pos.clone(); best.spotted = now + .5; }
  }
  let wx = 0, wz = 0, duck = false, ty = e.yaw, tp = 0, speed = w.speed * .9;
  if (a.target?.alive) {
    const t = a.target, aim = V(t.pos.x, t.pos.y + (a.head ? t.h - .16 : t.h * .66), t.pos.z), d = aim.clone().sub(eye), dist = d.length();
    const k = Math.exp(-dt * 1.6); a.ex = a.ex * k + rnd(-1, 1) * L.err * dt * 9; a.ey = a.ey * k + rnd(-1, 1) * L.err * dt * 5;
    ty = Math.atan2(-d.x, -d.z) + a.ex; tp = Math.asin(d.y / dist) + a.ey - e.punch * .6;
    if ((a.strafeT -= dt) <= 0) { a.strafeT = rnd(.4, 1.1); a.strafe = pick([-1, 1, 0]); a.low = dist > 12 && Math.random() < .4; }
    const s = w.scope ? 0 : a.strafe; wx = Math.cos(e.yaw) * s; wz = -Math.sin(e.yaw) * s; speed *= .6; duck = a.low;
    if (now > a.react && Math.abs(angle(ty - e.yaw)) < .09 && now > a.burst) { if (tryFire(e) && (w.auto ? e.shots % (dist > 16 ? 4 : 9) === 0 : true)) a.burst = now + (w.auto ? rnd(.25, .5) : w.scope ? rnd(.1, .5) : rnd(.1, .25)); }
  } else {
    e.shots = 0; if (e.ammo[e.weapon].mag < w.mag * .45) reload(e);
    if (!a.path.length) {
      const s = (e.team === 0) !== swapped ? 1 : -1; let g;
      if (a.last) { g = a.last; a.last = null; } else if (a.leg === 0) { g = V(a.lane + (a.lane ? 0 : pick([-3.4, 3.4])), 0, 0); a.leg = 1; } else if (a.leg === 1) { g = V(rnd(-18, 18), 0, -s * 23); a.leg = 2; } else g = V(pick([-20.5, -3.4, 3.4, 20.5]), 0, rnd(-24, 24));
      a.path = route(e.pos, g); a.stuck = 0; a.pathT = now;
    }
    while (a.path.length > 1 && (Math.hypot(a.path[0].x - e.pos.x, a.path[0].z - e.pos.z) < .35 || (a.path.length > 2 && clearWalk(e.pos, a.path[1])))) a.path.shift();
    const p = a.path[0];
    if (p) {
      const dx = p.x - e.pos.x, dz = p.z - e.pos.z, l = Math.hypot(dx, dz);
      if (l < .4) a.path.shift(); else { wx = dx / l; wz = dz / l; ty = Math.atan2(-dx, -dz); }
      a.stuck = Math.hypot(e.vel.x, e.vel.z) < .6 ? a.stuck + dt : 0; if (a.stuck > .8 || now - a.pathT > 25) { a.path = []; a.stuck = 0; }
    }
    if (a.alert > now && a.lookAt) ty = Math.atan2(e.pos.x - a.lookAt.x, e.pos.z - a.lookAt.z);
  }
  const m = L.turn * dt; e.yaw += clamp(angle(ty - e.yaw), -m, m); e.pitch += clamp(tp - e.pitch, -m, m);
  for (const o of ents) if (o !== e && o.alive) { const dx = e.pos.x - o.pos.x, dz = e.pos.z - o.pos.z, d = Math.hypot(dx, dz); if (d < .85 && d > .01) { wx += dx / d * .7; wz += dz / d * .7; } }
  const l = Math.hypot(wx, wz); if (l > 1) { wx /= l; wz /= l; }
  physics(e, wx, wz, speed, a.stuck > .4, duck, dt);
}

// ---------- Simulación ----------
function step(dt) {
  now += dt; phaseT -= dt;
  if (phase === 'ready' && phaseT <= 0) { phase = 'live'; phaseT = ROUND; say('¡Adelante!', '', 1); sound('start'); }
  else if (phase === 'live' && phaseT <= 0) { const h = [0, 1].map(t => ents.filter(e => e.team === t && e.alive).length); endRound(h[0] === h[1] ? -1 : h[0] > h[1] ? 0 : 1); }
  else if (phase === 'over' && phaseT <= 0) newRound(); else if (phase === 'end' && phaseT <= 0) newMatch();
  if (sayT > 0 && (sayT -= dt) <= 0) say('');
  for (const e of ents) {
    if (!e.alive) { e.deadT += dt; continue; }
    if (e.reload) { const was = e.reload; e.reload = Math.max(0, e.reload - dt); const w = WEAPONS[e.weapon]; if (was > w.reload * .3 && e.reload <= w.reload * .3) sound('in', e); if (!e.reload) { const a = e.ammo[e.weapon], n = Math.min(w.mag - a.mag, a.res); a.mag += n; if (!e.bot) a.res -= n; } }
    const k = Math.exp(-dt * 7); e.punch *= k; e.punchY *= k;
    if (phase === 'ready') { physics(e, 0, 0, 0, false, !e.bot && input.crouch, dt); continue; }
    if (e.bot) { bot(e, dt); continue; }
    const w = WEAPONS[e.weapon], s = Math.sin(e.yaw), c = Math.cos(e.yaw), l = Math.max(1, Math.hypot(input.x, input.z));
    physics(e, (c * input.x + s * input.z) / l, (-s * input.x + c * input.z) / l, w.speed * (zoom ? .6 : 1), input.jump, input.crouch, dt);
    if (input.fire && (w.auto || input.trigger)) { if (now >= e.next) { tryFire(e); input.trigger = false; if (w.scope) unscope = .12; } } else if (!input.fire) e.shots = 0;
  }
}
let unscope = 0;
function animate(e, dt) {
  const b = e.body; if (!b.g.visible) return;
  b.g.position.copy(e.pos);
  if (!e.alive) { const k = Math.min(1, e.deadT * 2.6); b.g.rotation.set(0, e.yaw, 0); b.g.rotateX(-k * k * 1.5 * e.fall); b.g.position.y = e.pos.y + k * .18; if (e.pos.y > 0 && !blocked(e.pos.x, e.pos.y - .1, e.pos.z, 1)) e.pos.y = Math.max(0, e.pos.y - dt * 6); return; }
  b.g.rotation.set(0, e.yaw, 0);
  const sp = Math.hypot(e.vel.x, e.vel.z), sw = Math.sin(e.stride / 2.1 * Math.PI) * Math.min(1, sp / 3); e.foot = e.foot || 1; if (e.stride < e.lastS) e.foot *= -1; e.lastS = e.stride;
  const dk = (1.6 - e.eye) / .52;
  b.legs.forEach((l, i) => { l.rotation.x = (i ? 1 : -1) * (sw * .7 * e.foot + dk * .75); l.scale.y = 1 - dk * .4; l.position.y = .84 - dk * .36; });
  b.up.position.y = .82 - dk * .5; b.arms.rotation.x = e.pitch - (e.reload ? .5 : 0); b.head.rotation.x = e.pitch * .7;
}

// ---------- Cámara y arma en mano ----------
let spin = 0;
function view(dt) {
  let fov = 75, spec = null;
  if (!playing && (phase === 'menu' || !me)) { spin += dt * .06; camera.position.set(Math.sin(spin + 2.6) * 27, 15, Math.cos(spin + 2.6) * 31); camera.lookAt(innerWidth > 900 ? -5 * Math.cos(spin + 2.6) : 0, 1, innerWidth > 900 ? 5 * Math.sin(spin + 2.6) : 0); fov = 60; }
  else if (me.alive) { camera.position.set(me.pos.x, me.pos.y + me.eye, me.pos.z); camera.rotation.set(clamp(me.pitch + me.punch, -1.55, 1.55), me.yaw + me.punchY, 0); fov = fovNow(); }
  else {
    spec = me.deadT > 2 ? ents.find(e => e.alive && e.team === 0) : null; const f = spec || me, o = V(f.pos.x, f.pos.y + 1.7, f.pos.z), d = dirFrom(f.yaw, -.25).negate(), t = Math.min(3.4, rayWorld(o, d).t - .2);
    camera.position.copy(o).addScaledVector(d, Math.max(.3, t)); camera.rotation.set(-.25, f.yaw, 0);
  }
  const scoped = me?.alive && zoom && WEAPONS[me.weapon].scope;
  camera.fov += (fov - camera.fov) * Math.min(1, dt * (scoped ? 30 : 16)); camera.updateProjectionMatrix();
  const show = playing || (me && phase !== 'menu') ? me.alive && !scoped : false; vm.root.visible = show;
  $('scope').hidden = !scoped;
  if (!show) return;
  const w = WEAPONS[me.weapon], g = vm.guns[me.weapon]; for (const k in vm.guns) vm.guns[k].visible = k === me.weapon;
  vm.ads += ((zoom && !w.scope ? 1 : 0) - vm.ads) * Math.min(1, dt * 14); vm.kick *= Math.exp(-dt * 13); vm.swap = Math.max(0, vm.swap - dt * 2.6);
  vm.sway.x *= Math.exp(-dt * 9); vm.sway.y *= Math.exp(-dt * 9);
  const sp = Math.hypot(me.vel.x, me.vel.z) * (me.ground ? 1 : .15), t = now * 9, bob = Math.min(1, sp / 5) * (1 - vm.ads * .85), a = vm.ads;
  const x = w.hold[0] * (1 - a), y = w.hold[1] * (1 - a) - w.sight * a;
  let rl = 0, mg = 0; if (me.reload) { const q = 1 - me.reload / w.reload; rl = Math.sin(Math.min(1, q * 4) * 1.57) * Math.min(1, (1 - q) * 6); mg = q > .12 && q < .7 ? Math.sin((q - .12) / .58 * Math.PI) : 0; }
  vm.root.position.set(x + Math.cos(t / 2) * .012 * bob + vm.sway.x, y - Math.abs(Math.sin(t / 2)) * .014 * bob - vm.swap * .28 - rl * .05 + vm.sway.y, w.hold[2] + vm.kick * (w.scope ? .1 : .045) - a * .1);
  vm.root.rotation.set(vm.kick * (w.scope ? .12 : .035) + rl * .45 - vm.swap * .7, .04 * (1 - a), rl * -.5);
  g.userData.mag.position.set(0, -mg * .3, mg * .06);
  if (g.userData.bolt) { const q = clamp(1 - (me.next - now) / w.rate, 0, 1); g.userData.bolt.position.z = .06 + (q > .35 && q < .85 && !vm.swap ? Math.sin((q - .35) * 6.28) * .08 : 0); }
  if (flashT > 0) { flashT -= dt; g.add(flash); flash.position.copy(g.userData.muzzle); } else flash.visible = false;
}

// ---------- HUD ----------
const cache = {}, put = (id, v) => { if (cache[id] !== v) { cache[id] = v; $(id).textContent = v; } };
const mapC = $('map').getContext('2d'); let mapT = 0;
function hud() {
  if (!me) return; const w = WEAPONS[me.weapon], a = me.ammo[me.weapon];
  put('hp', String(me.hp)); $('bar').firstChild.style.width = me.hp + '%'; $('bar').firstChild.style.background = me.hp > 35 ? 'var(--teal)' : 'var(--coral)';
  put('mag', `${a.mag} / ${a.res}`); put('wname', me.reload ? 'Recargando' : w.name); put('nA', String(score[0])); put('nB', String(score[1]));
  const t = Math.max(0, Math.ceil(phase === 'live' ? phaseT : phase === 'ready' ? ROUND : 0)); put('time', `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`);
  put('alive', [0, 1].map(k => ents.filter(e => e.team === k && e.alive).length).join(' vs '));
  [...$('slots').children].forEach((s, i) => s.classList.toggle('on', ORDER[i] === me.weapon));
}
function overlay(dt) {
  hurtA = Math.max(0, hurtA - dt * 1.8); hitA = Math.max(0, hitA - dt * 5); dirA = Math.max(0, dirA - dt * .8);
  $('hurt').style.opacity = hurtA; $('hit').style.opacity = hitA; $('dir').style.opacity = dirA;
  if (dirA) $('dir').style.transform = `rotate(${angle(me.yaw - Math.atan2(me.pos.x - dirSrc.x, me.pos.z - dirSrc.z))}rad)`;
  const w = WEAPONS[me.weapon], c = $('cross'); c.hidden = !me.alive || (zoom > 0) || w.scope;
  if (!c.hidden) {
    const mv = Math.hypot(me.vel.x, me.vel.z) / 5.4, s = w.spread + w.move * mv * mv + (me.ground ? 0 : .09), g = 4 + s * innerHeight / (2 * Math.tan(.654)) * (me.duck ? .7 : 1);
    [[g, -1, 9, 2], [-g - 9, -1, 9, 2], [-1, g, 2, 9], [-1, -g - 9, 2, 9]].forEach(([x, y, W, H], i) => { c.children[i].style.cssText = `width:${W}px;height:${H}px;transform:translate(${x}px,${y}px)`; });
  }
  if ((mapT -= dt) > 0) return; mapT = .06; hud();
  const S = 4.6, g = mapC; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 240, 280); g.fillStyle = 'rgba(42,30,63,.72)'; g.fillRect(0, 0, 240, 280); g.translate(120, 140);
  // El mapa se orienta con tu lado siempre abajo
  if (swapped) g.rotate(Math.PI);
  for (const b of solids) { if (b.y0 > 0) continue; g.fillStyle = b.y1 > 3 ? '#fff6f1' : 'rgba(255,246,241,.55)'; g.fillRect(b.x0 * S, b.z0 * S, (b.x1 - b.x0) * S, (b.z1 - b.z0) * S); }
  for (const e of ents) {
    if (!e.alive || (e.team && !(e.spotted > now))) continue;
    g.save(); g.translate(e.pos.x * S, e.pos.z * S); g.rotate(-e.yaw); g.fillStyle = e === me ? '#ffd166' : e.team ? '#ff5a3c' : '#35c4bd'; g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(-8, 8); g.fill(); g.restore();
  }
}
function board(on) {
  $('board').hidden = !on; if (!on) return;
  $('board').innerHTML = [0, 1].map(t => `<table><tr><th class="t${t}">${TEAMS[t]} ${score[t]}</th><th>Bajas</th><th>Muertes</th></tr>${ents.filter(e => e.team === t).sort((a, b) => b.kills - a.kills).map(e => `<tr class="${e.alive ? '' : 'dead'}"><td>${e.name}</td><td>${e.kills}</td><td>${e.deaths}</td></tr>`).join('')}</table>`).join('<br>');
}

// ---------- Controles ----------
function readKeys() { input.x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0); input.z = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0); input.jump = !!keys.Space; input.crouch = !!(keys.ShiftLeft || keys.ShiftRight || keys.KeyC); }
function look(dx, dy) {
  if (!me?.alive) return; const k = .0021 * cfg.sens * camera.fov / 75;
  me.yaw -= dx * k; me.pitch = clamp(me.pitch - dy * k, -1.54, 1.54); vm.sway.x = clamp(vm.sway.x - dx * .00012, -.03, .03); vm.sway.y = clamp(vm.sway.y + dy * .00012, -.03, .03);
}
function aim(down) {
  if (!me?.alive || me.reload) { if (!down) zoom = 0; return; }
  const w = WEAPONS[me.weapon]; if (w.scope) { if (down) { zoom = (zoom + 1) % 3; sound('dry'); } } else zoom = down ? 1 : 0;
}
const cycle = d => me && setWeapon(ORDER[(ORDER.indexOf(me.weapon) + d + 3) % 3]);
addEventListener('keydown', e => {
  if (!playing) return; if (e.code !== 'Escape' && !e.metaKey) e.preventDefault(); if (e.repeat) return;
  keys[e.code] = true; readKeys();
  if (e.code === 'KeyR') reload(me); if (e.code === 'KeyQ') setWeapon(vm.prev || 'pistol'); if (e.code === 'Tab') board(true);
  const n = +e.code.replace('Digit', ''); if (n >= 1 && n <= 3) setWeapon(ORDER[n - 1]);
  if (e.code === 'Escape' && !locked) pause();
});
addEventListener('keyup', e => { keys[e.code] = false; if (!isTouch) readKeys(); if (e.code === 'Tab' && phase !== 'end') board(false); });
addEventListener('mousedown', e => {
  if (!playing || isTouch || e.target.closest('#touch')) return; e.preventDefault();
  if (!locked) { lock(); if (!dragLook) return; }
  if (e.button === 0) { input.fire = input.trigger = true; } if (e.button === 2) aim(true);
});
addEventListener('mouseup', e => { if (e.button === 0) input.fire = false; if (e.button === 2 && playing && me && !WEAPONS[me.weapon].scope) aim(false); });
let edge = 0;
addEventListener('mousemove', e => { edge = e.clientX < innerWidth * .06 ? -1 : e.clientX > innerWidth * .94 ? 1 : 0; if (playing && !isTouch && (locked || dragLook)) look(clamp(e.movementX, -300, 300), clamp(e.movementY, -300, 300)); });
addEventListener('wheel', e => { if (playing) cycle(Math.sign(e.deltaY)); }, { passive: true });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => { for (const k in keys) keys[k] = false; readKeys(); input.fire = false; if (playing) pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && playing) pause(); });
document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement === $('view'); if (locked && !l && playing) { locked = false; pause(); } locked = l; });
// Si el navegador niega el bloqueo del ratón, se juega con el cursor libre
document.addEventListener('pointerlockerror', () => { dragLook = true; });
function lock() { if (isTouch) return; try { const p = $('view').requestPointerLock(); p?.catch?.(() => { dragLook = true; }); } catch { dragLook = true; } }

if (isTouch) {
  document.body.classList.add('touch'); $('keys').hidden = true;
  let stick = null, eye = null; const T0 = $('touch'), S = $('stick');
  T0.addEventListener('pointerdown', e => {
    const k = e.target.dataset?.k; T0.setPointerCapture?.(e.pointerId);
    if (k) {
      if (k === 'fire') { input.fire = input.trigger = true; eye = { id: e.pointerId, x: e.clientX, y: e.clientY, fire: true }; }
      if (k === 'jump') { input.jump = true; setTimeout(() => { input.jump = false; }, 140); }
      if (k === 'crouch') { input.crouch = !input.crouch; e.target.classList.toggle('on', input.crouch); }
      if (k === 'aim') WEAPONS[me.weapon].scope ? aim(true) : aim(!zoom);
      if (k === 'reload') reload(me); if (k === 'next') cycle(1); if (k === 'pause') pause(); return;
    }
    if (e.clientX < innerWidth * .45 && !stick) { stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; S.hidden = false; S.style.left = e.clientX + 'px'; S.style.top = e.clientY + 'px'; S.firstElementChild.style.transform = ''; }
    else if (!eye) eye = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  T0.addEventListener('pointermove', e => {
    if (stick?.id === e.pointerId) { let x = e.clientX - stick.x, y = e.clientY - stick.y; const l = Math.max(1, Math.hypot(x, y) / 46); x /= l; y /= l; S.firstElementChild.style.transform = `translate(${x}px,${y}px)`; input.x = x / 46; input.z = y / 46; }
    else if (eye?.id === e.pointerId) { look((e.clientX - eye.x) * 2.6, (e.clientY - eye.y) * 2.6); eye.x = e.clientX; eye.y = e.clientY; }
  });
  const up = e => { if (stick?.id === e.pointerId) { stick = null; S.hidden = true; input.x = input.z = 0; } if (eye?.id === e.pointerId) { if (eye.fire) input.fire = false; eye = null; } };
  T0.addEventListener('pointerup', up); T0.addEventListener('pointercancel', up);
}

// ---------- Menú ----------
function seg(id, get, set) { const b = [...$(id).children], draw = () => b.forEach((x, i) => x.setAttribute('aria-pressed', i === get())); b.forEach((x, i) => x.onclick = () => { set(i); save(); draw(); }); draw(); }
seg('size', () => cfg.size - 1, i => { cfg.size = i + 1; }); seg('diff', () => cfg.diff, i => { cfg.diff = i; });
for (const k of ['sens', 'vol']) { $(k).value = cfg[k]; $(k).oninput = e => { cfg[k] = +e.target.value; save(); if (out) out.gain.value = cfg.vol; }; }
function play(fresh) {
  audioOn(); playing = true; $('menu').hidden = true; $('hud').hidden = false; $('touch').hidden = !isTouch; document.activeElement?.blur();
  if (fresh || !me) newMatch(); lock();
}
function pause() {
  playing = false; input.fire = false; zoom = 0; $('menu').hidden = false; $('touch').hidden = true; $('play').textContent = 'Continuar'; $('restart').hidden = false; $('title').textContent = 'En pausa';
  $('intro').textContent = `Faro ${score[0]}, Brasa ${score[1]}. El número de jugadores cambia al empezar una partida nueva.`;
  if (document.pointerLockElement) document.exitPointerLock();
}
$('play').onclick = () => play(false); $('restart').onclick = () => play(true);

function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = vmCam.aspect = innerWidth / innerHeight; vmCam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
let last = performance.now();
function frame(t) {
  requestAnimationFrame(frame); let dt = Math.min(.1, (t - last) / 1000); last = t;
  if (playing && dragLook && !locked && edge) look(edge * 1100 * dt, 0); // sin bloqueo, el borde sigue girando
  if (playing) { const n = Math.max(1, Math.ceil(dt * 60)); for (let i = 0; i < n; i++) step(dt / n); if (unscope > 0 && (unscope -= dt) <= 0) zoom = 0; for (const e of ents) animate(e, dt); overlay(dt); }
  if (playing || phase === 'menu') updateFx(dt);
  flashLight.intensity *= Math.exp(-dt * 40); view(dt);
  renderer.clear(); renderer.render(scene, camera); if (vm.root.visible) { renderer.clearDepth(); renderer.render(vmScene, vmCam); }
}
requestAnimationFrame(frame);
window.cuatroVientos = { input, step, setWeapon, reload, aim, get me() { return me; }, get ents() { return ents; }, get phase() { return phase; }, get score() { return score; }, get zoom() { return zoom; } }; // para pruebas
}
