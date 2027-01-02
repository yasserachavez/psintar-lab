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
  sniper: { name: 'Barrett .50', tag: 'Barrett', dmg: 112, head: 3, rate: 1.35, mag: 5, res: 20, reload: 3.1, spread: .075, move: .09, kick: .05, speed: 4.9, zoom: [28, 11], scope: true, hold: [.185, -.215, -.43], sight: .13 },
  shotgun: { name: 'M590A1', dmg: 14, pellets: 9, head: 1.5, rate: .85, mag: 8, res: 32, reload: .55, shell: true, spread: .05, move: .02, kick: .06, speed: 5.3, zoom: [60], hold: [.165, -.165, -.4], sight: .0795 }, // escopeta de bombeo: nueve perdigones y se carga de uno en uno
  lmg: { name: 'M249', dmg: 30, head: 3.4, rate: .075, mag: 60, res: 180, reload: 5, auto: true, burst: 12, spread: .008, move: .06, kick: .014, speed: 4.6 }, // solo la lleva el jefe de Brasil
};
for (const [id, name] of [['karambit', 'Karambit'], ['butterfly', 'Mariposa']]) WEAPONS[id] = { name, knife: true, dmg: 55, back: 2.6, reach: 2.1, rate: .46, mag: 1, res: 0, auto: true, spread: 0, move: 0, kick: 0, speed: 5.4 * 1.2, zoom: [], hold: [.115, -.108, -.36], sight: 0 }; // cuchillos: 20 % más rápido que con la AK, y por la espalda matan de uno
const ORDER = ['ak', 'sniper', 'shotgun', 'karambit', 'butterfly']; // todo lo que puede llevar J1
const SIGHTS = { // miras de la AK y la escopeta. eye: distancia del ojo al apuntar; en cada arma, altura y posición del centro
  holo: { name: 'Holográfica', eye: .118, ak: [.1285, .01], shotgun: [.1105, -.06] },
  acog: { name: 'ACOG', eye: .047, fov: 31, ak: [.1155, .055], shotgun: [.0985, .0] },
}, RAILS = ['ak', 'shotgun'];
const LEVELS = [ // brain: cuánto usan la cabeza (cubrirse, rodear, oír); drop: lo rápido que bajan la mira si te tiras al suelo
  { react: .9, err: .12, turn: 4, dmg: .6, brain: .45, drop: 1.8 },
  { react: .55, err: .075, turn: 6.5, dmg: .85, brain: .8, drop: 2.6 },
  { react: .28, err: .04, turn: 10, dmg: 1, brain: 1, drop: 4 },
];
const TEAMS = ['Aliados', 'Enemigos'], WIN = 8, ROUND = 120;
const SIZES = [2, 4]; // siempre J1 y una CPU contra cuatro CPU
let HX = 24, HZ = 28; // media anchura y medio largo del mapa en uso
const STAND = 1.78, DUCK = 1.24, PRONE = .5, R = .36;
const isTouch = matchMedia('(pointer:coarse)').matches;

const cfg = { diff: 1, sens: 1, vol: .7 };
try { Object.assign(cfg, JSON.parse(localStorage.getItem('cuatro-vientos') || '{}')); } catch {}
if (cfg.role !== 0) cfg.role = 1; // especialidad del compañero: 0 francotirador, 1 fusilero
if (typeof cfg.cycle !== 'boolean') cfg.cycle = true; // alterna día y noche; si no, siempre de día
if (typeof cfg.auto !== 'boolean') cfg.auto = true; // al disparar se apunta solo
cfg.carry = { ak: true, sniper: true, shotgun: true, karambit: true, ...cfg.carry }; if (!cfg.optic) cfg.optic = { ak: cfg.holo?.ak === false ? '' : 'holo', shotgun: cfg.holo?.shotgun === false ? '' : 'holo' }; delete cfg.holo; // equipo de J1
let kit = []; const pack = () => { kit = ORDER.filter(id => cfg.carry[id]); if (!kit.length) kit = ['ak']; }; pack();
const HD = !cfg.lite2; // materiales físicos; `lite` se activa solo en equipos que no pueden con ellos
const save = () => { try { localStorage.setItem('cuatro-vientos', JSON.stringify(cfg)); } catch {} };

// ---------- Escena ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; // el mapa no se mueve: sus sombras se calculan una vez
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.autoClear = false;
const scene = new THREE.Scene(), vmScene = new THREE.Scene(); // el mundo y el arma en mano
let dirty = 0; // fotogramas por dibujar aunque el juego esté en pausa
const refresh = () => { dirty = 2; };
scene.fog = new THREE.Fog(0xa9cdea, 45, 330);
let daySky; const night = { on: false, next: false, dress: {} };
const camera = new THREE.PerspectiveCamera(75, 1, .05, 600);
camera.rotation.order = 'YXZ';
const SUN = V(-.62, .42, .5).normalize();
const sky = new THREE.HemisphereLight(0xe4e6ec, 0xb8b4b0, 1.7); scene.add(sky);
const sun = new THREE.DirectionalLight(0xfff0de, 2.8);
sun.position.copy(SUN).multiplyScalar(80);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(!HD ? 1024 : isTouch ? 2048 : 4096);
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 36, bottom: -36, near: 10, far: 160 });
sun.shadow.bias = -.0006; sun.shadow.normalBias = .04;
scene.add(sun);

// Atajos en los sombreados de Three.js: mismo resultado con menos lecturas de textura
{
  const S = THREE.ShaderChunk, R = (k, a, b) => { S[k] = S[k].split(a).join(b); };
  // Sombra: si las cuatro esquinas y el centro coinciden, el resto también (solo el borde necesita las 16 lecturas)
  R('shadowmap_pars_fragment', 'uv -= f * texelSize;', `uv -= f * texelSize;
			float s5 = texture2DCompare( shadowMap, uv, shadowCoord.z ) + texture2DCompare( shadowMap, uv + vec2( -dx, -dy ), shadowCoord.z ) + texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, -dy ), shadowCoord.z ) + texture2DCompare( shadowMap, uv + vec2( -dx, 2.0 * dy ), shadowCoord.z ) + texture2DCompare( shadowMap, uv + 2.0 * texelSize, shadowCoord.z );
			if ( s5 < 0.5 ) return 0.0; if ( s5 > 4.5 ) return 1.0;`);
  R('lights_fragment_begin', 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directional', 'directLight.color *= ( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 ) ? getShadow( directional'); // de espaldas al sol no hace falta
  const a = S.lights_fragment_begin.indexOf('getPointLightInfo('), re = 'RE_Direct( directLight,'; S.lights_fragment_begin = S.lights_fragment_begin.slice(0, a) + S.lights_fragment_begin.slice(a).replace(re, 'if ( directLight.visible ) ' + re); // luces apagadas o lejanas
  R('lights_fragment_maps', 'radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', `
		#ifdef ROUGH
			radiance += iblIrradiance * RECIPROCAL_PI;
		#else
			radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
		#endif`); // en lo muy áspero el reflejo es la misma luz de relleno
}

// Texturas dibujadas en canvas
function tex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
const speckle = (g, s, n, cols, max) => { for (let i = 0; i < n; i++) { g.fillStyle = pick(cols); g.globalAlpha = rnd(.05, .3); const r = rnd(1, max); g.fillRect(rnd(s), rnd(s), r, r); } g.globalAlpha = 1; };
// Manchas suaves que se repiten sin costura
const blots = (g, s, n, cols, a, b, o) => { for (let i = 0; i < n; i++) { const x = rnd(s), y = rnd(s), q = rnd(a, b), c = pick(cols); for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) { if (x + dx + q < 0 || x + dx - q > s || y + dy + q < 0 || y + dy - q > s) continue; const G = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, q); G.addColorStop(0, `rgba(${c},${o})`); G.addColorStop(1, `rgba(${c},0)`); g.fillStyle = G; g.fillRect(x + dx - q, y + dy - q, q * 2, q * 2); } } };
// Relieve a partir de la claridad de una textura: lo claro sobresale, lo oscuro se hunde
function relief(t, k) {
  const c = t.image, s = c.width, src = c.getContext('2d').getImageData(0, 0, s, s).data, L = new Float32Array(s * s), out = new Uint8Array(s * s * 4);
  for (let i = 0; i < L.length; i++) L[i] = (src[i * 4] * .3 + src[i * 4 + 1] * .59 + src[i * 4 + 2] * .11) / 255;
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const i = y * s + x, dx = (L[y * s + (x + s - 1) % s] - L[y * s + (x + 1) % s]) * k, dy = (L[(y + 1) % s * s + x] - L[(y + s - 1) % s * s + x]) * k, l = 127.5 / Math.hypot(dx, dy, 1);
    out[i * 4] = 127.5 + dx * l; out[i * 4 + 1] = 127.5 + dy * l; out[i * 4 + 2] = 127.5 + l; out[i * 4 + 3] = 255;
  }
  const n = new THREE.DataTexture(out, s, s); n.flipY = true; n.wrapS = n.wrapT = THREE.RepeatWrapping; n.magFilter = THREE.LinearFilter; n.minFilter = THREE.LinearMipmapLinearFilter; n.generateMipmaps = true; n.anisotropy = Math.min(4, t.anisotropy); n.needsUpdate = true; return n; // el color sí usa el filtro completo
}
// Ruido que se repite: R y G inclinan la superficie, B es el grano fino y A las manchas grandes
const grain = !HD ? null : (() => {
  const s = 256, oct = (f, o) => { const A = new Float32Array(s * s); let w = 1, W = 0; for (let k = 0; k < o; k++, f *= 2, w *= .55) { const g = Float32Array.from({ length: f * f }, Math.random), S = f / s; W += w; for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const u = x * S, v = y * S, i = u | 0, j = v | 0, a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), i1 = (i + 1) % f, j1 = (j + 1) % f; A[y * s + x] += w * ((g[j * f + i] * (1 - p) + g[j * f + i1] * p) * (1 - q) + (g[j1 * f + i] * (1 - p) + g[j1 * f + i1] * p) * q); } } return A.map(v => v / W); };
  const F = oct(32, 3), B = oct(4, 5), d = new Uint8Array(s * s * 4), c = v => clamp(v * 255, 0, 255);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const i = y * s + x; d[i * 4] = c(.5 + (F[y * s + (x + s - 1) % s] - F[y * s + (x + 1) % s]) * 2); d[i * 4 + 1] = c(.5 + (F[(y + s - 1) % s * s + x] - F[(y + 1) % s * s + x]) * 2); d[i * 4 + 2] = c(.5 + (F[i] - .5) * 1.6); d[i * 4 + 3] = c(.5 + (B[i] - .5) * 2.2); }
  const t = new THREE.DataTexture(d, s, s); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true; return t;
})(), coarse = HD ? grain.clone() : null; // las manchas grandes son suaves: no necesitan el filtro caro
if (HD) { coarse.anisotropy = 1; coarse.needsUpdate = true; }
const fill = { fU: { value: new THREE.Color(0) }, fH: { value: new THREE.Color(0) }, fD: { value: new THREE.Color(0) } }; // luz de relleno hacia arriba, de lado y hacia abajo
// Material del juego. d: [escala del ruido, grano, manchas, relieve], grime: suciedad que sube del suelo, bump: fuerza del relieve de la textura
function surf(o, { d = [1, .2, .2, .2], grime = 0, bump = 0, rough = .9, gloss = false, leaf = false, ground = null, soil = 0x6b5a45 } = {}) {
  if (!HD) return new THREE.MeshLambertMaterial(o);
  if (leaf) { // hojas y pasto: se descartan los huecos antes que nada y la luz del cielo sale de tres colores
    const m = new THREE.MeshLambertMaterial(o);
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, fill); const R = (a, b) => { s.fragmentShader = s.fragmentShader.replace(a, b); };
      R('#include <common>', '#include <common>\nuniform vec3 fU; uniform vec3 fH; uniform vec3 fD; uniform mat4 viewMatrix0;'); R('uniform mat4 viewMatrix0;', '');
      if (o.alphaTest) R('#include <map_fragment>', `vec4 sampledDiffuseColor = texture2D(map, vMapUv); if (sampledDiffuseColor.a < ${o.alphaTest.toFixed(2)}) discard; diffuseColor *= sampledDiffuseColor;`);
      R('#include <normal_fragment_maps>', 'normal = normalize(vNormal);');
      R('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nfloat fY = inverseTransformDirection(geometryNormal, viewMatrix).y; irradiance += PI * mix(fH, fY > 0. ? fU : fD, abs(fY));');
      R('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse += mix(fH, fU, max(fY, 0.)) * .05 + reflectedLight.directDiffuse * .06;'); // brillo ceroso
    }; return m;
  }
  const m = new THREE.MeshStandardMaterial({ roughness: rough, ...o }); if (rough >= .88 && !gloss) m.defines.ROUGH = ''; if (bump) m.normalMap = relief(o.map, bump);
  const U = { gT: { value: grain }, gC: { value: coarse }, gK: { value: new THREE.Vector4(...d) }, gG: { value: grime }, gS: { value: new THREE.Color(soil) } };
  if (ground) { U.aT = ground.t; U.aS = ground.s; }
  m.customProgramCacheKey = () => `surf${gloss}${!!ground}`;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    const R = (k, a, b) => { s[k] = s[k].replace(a, `${a}\n${b}`); };
    R('vertexShader', '#include <common>', `varying vec3 gP; varying vec3 gN; ${gloss ? 'attribute vec2 rm; varying vec2 gR;' : ''}`);
    R('vertexShader', '#include <begin_vertex>', `gP = position; gN = normal; ${gloss ? 'gR = rm;' : ''}
      #ifdef USE_INSTANCING
        gP = (instanceMatrix * vec4(position, 1.)).xyz;
      #endif`);
    R('fragmentShader', '#include <common>', `varying vec3 gP; varying vec3 gN; ${gloss ? 'varying vec2 gR;' : ''} uniform sampler2D gT; uniform sampler2D gC; uniform vec4 gK; uniform float gG; uniform vec3 gS; uniform mat3 normalMatrix;`);
    R('fragmentShader', '#include <color_fragment>', `vec3 gA = abs(gN); bool gY = gA.y > gA.x && gA.y > gA.z, gX = !gY && gA.x > gA.z; vec2 gQ = (gY ? gP.xz : gX ? gP.zy : gP.xy) * gK.x;
      vec4 g1 = texture2D(gT, gQ), g2 = texture2D(gC, gQ * .137 + .37);
      diffuseColor.rgb *= 1. + (g1.b - .5) * gK.y + (g2.a - .5) * gK.z;
      float gD = gG * smoothstep(.85, 0., gP.y + (g2.a - .5) * .9) * (gY ? .5 : 1.);
      diffuseColor.rgb = mix(diffuseColor.rgb, gS * (.7 + g1.b * .6), gD);`);
    R('fragmentShader', '#include <roughnessmap_fragment>', `${gloss ? 'roughnessFactor = 1. - gR.x;' : ''} roughnessFactor = clamp(roughnessFactor + (g2.a - .45) * .35 * roughnessFactor + gD * .5, .06, 1.);`);
    if (ground) { // sombra de contacto pintada en el propio suelo
      R('vertexShader', 'gP = position; gN = normal;', 'gW = (modelMatrix * vec4(position, 1.)).xz;'); R('vertexShader', 'varying vec3 gP;', 'varying vec2 gW;'); R('fragmentShader', 'varying vec3 gP;', 'varying vec2 gW; uniform sampler2D aT; uniform vec2 aS;');
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'vec2 aU = gW / aS * .5 + .5; if (all(greaterThan(aU, vec2(0.))) && all(lessThan(aU, vec2(1.)))) outgoingLight *= 1. - texture2D(aT, aU).r;\n#include <opaque_fragment>');
    }
    if (gloss) {
      R('fragmentShader', '#include <metalnessmap_fragment>', 'metalnessFactor = max(gR.y, 0.) * (1. - gD);');
      s.fragmentShader = s.fragmentShader.replace('float gD = gG', `if (gR.y < -.5) { // madera: vetas a lo largo
        vec2 gV = gY ? gP.xz : gP.yz; float v1 = texture2D(gT, gV * vec2(7., .55)).a, v2 = texture2D(gT, gV * vec2(22., 1.1) + .3).b; diffuseColor.rgb *= mix(.5, 1.35, smoothstep(.25, .8, v1 * .65 + v2 * .35)) * vec3(1., .97, .92); }
      float gD = gG`);
    }
    R('fragmentShader', '#include <normal_fragment_maps>', 'vec2 gB = (g1.rg - .5) * gK.w * smoothstep(.1, .7, roughnessFactor); normal = normalize(normal + normalMatrix * (gY ? vec3(gB.x, 0., gB.y) : gX ? vec3(0., gB.y, gB.x) : vec3(gB, 0.)));');
  };
  return m;
}
// Copia de un material para otro tipo de malla u otra escena: si uno solo sirve a las dos, Three.js lo prepara de nuevo en cada cuadro
function twin(m) { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; if (m.defines) c.defines = { ...m.defines }; return c; }
// Concreto colado: juntas, marcas de la cimbra, poros, escurrimientos y fisuras
const concrete = base => tex(HD ? 1024 : 512, (g, s) => {
  const u = s / 512; g.fillStyle = base; g.fillRect(0, 0, s, s); blots(g, s, 60, ['92,90,86', '176,174,168', '120,112,100'], 30 * u, 120 * u, .16); speckle(g, s, 9000, ['#77777a', '#b9b8b4', '#8b8a88'], 2.5 * u);
  for (let y = 0; y < 8; y++) { g.fillStyle = `rgba(${pick(['60,58,54', '200,198,190'])},${rnd(.02, .055)})`; g.fillRect(0, y * s / 8, s, s / 8); g.fillStyle = 'rgba(50,48,46,.2)'; g.fillRect(0, y * s / 8, s, 1.2 * u); } // tablas de la cimbra
  for (let i = 0; i < 46; i++) { const x = rnd(s), w = rnd(3, 16) * u, l = rnd(.15, .7) * s, G = g.createLinearGradient(0, 0, 0, l), c = pick(['58,54,48', '58,54,48', '205,203,196']); G.addColorStop(0, `rgba(${c},${rnd(.08, .24)})`); G.addColorStop(1, `rgba(${c},0)`); g.fillStyle = G; g.fillRect(x, 3 * u, w, l); } // escurrimientos
  for (let i = 0; i < 420; i++) { g.fillStyle = `rgba(40,38,36,${rnd(.2, .55)})`; g.beginPath(); g.arc(rnd(s), rnd(s), rnd(.5, 2) * u, 0, 7); g.fill(); } // poros
  for (const x of [.125, .375, .625, .875]) for (const y of [.19, .69]) { g.fillStyle = 'rgba(190,188,182,.5)'; g.beginPath(); g.arc(x * s, y * s, 7 * u, 0, 7); g.fill(); g.fillStyle = '#4b4946'; g.beginPath(); g.arc(x * s, y * s, 4.6 * u, 0, 7); g.fill(); } // tensores
  g.strokeStyle = 'rgba(44,42,40,.6)'; for (let i = 0; i < 5; i++) { let x = rnd(.1, .9) * s, y = rnd(.05, .6) * s; g.lineWidth = rnd(.7, 1.5) * u; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 14; k++) g.lineTo(x += rnd(-9, 9) * u, y += rnd(2, 15) * u); g.stroke(); }
  g.fillStyle = 'rgba(34,32,31,.8)'; g.fillRect(0, 0, s, 3 * u); g.fillRect(0, 0, 3 * u, s); g.fillStyle = 'rgba(215,213,206,.35)'; g.fillRect(0, 3 * u, s, 1.5 * u); g.fillRect(3 * u, 0, 1.5 * u, s);
});
// Tierra seca: manchas, grano, terrones y piedritas con su sombra
const dirt = tex(HD ? 1024 : 512, (g, s) => {
  const u = s / 512; g.fillStyle = '#8a7053'; g.fillRect(0, 0, s, s); blots(g, s, 60, ['112,86,58', '164,138,104', '98,76,54', '146,118,84'], 24 * u, 95 * u, .32);
  speckle(g, s, 16000, ['#5f4a33', '#b39a76', '#705639', '#cbb793'], 2.6 * u);
  for (let i = 0; i < 520; i++) { const x = rnd(s), y = rnd(s), q = (Math.random() ** 3 * 5 + .9) * u, a = rnd(3); g.fillStyle = 'rgba(48,34,20,.55)'; g.beginPath(); g.ellipse(x + q * .35, y + q * .45, q * 1.1, q * .85, a, 0, 7); g.fill(); g.fillStyle = pick(['#a59684', '#8f806d', '#bba98f', '#9c8160', '#9c8160']); g.beginPath(); g.ellipse(x, y, q, q * .72, a, 0, 7); g.fill(); g.fillStyle = 'rgba(255,246,228,.28)'; g.beginPath(); g.ellipse(x - q * .2, y - q * .2, q * .5, q * .34, a, 0, 7); g.fill(); }
});
// Arpillera: trama cruzada, manchas de polvo y una costura
const burlap = tex(256, (g, s) => {
  g.fillStyle = '#c2a878'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < s; i += 4) { g.fillStyle = `rgba(90,68,38,${rnd(.12, .3)})`; g.fillRect(i, 0, 1.5, s); g.fillStyle = `rgba(255,236,196,${rnd(.08, .22)})`; g.fillRect(0, i, s, 1.5); }
  speckle(g, s, 900, ['#7d6239', '#e2cda0', '#94774a'], 5);
  g.fillStyle = 'rgba(80,58,30,.55)'; g.fillRect(0, 120, s, 3); g.fillStyle = '#efe0bd'; for (let x = 0; x < s; x += 16) g.fillRect(x, 117, 8, 9);
});
const T = { floor: dirt, wall: concrete('#96948f'), cover: burlap };
const M = {};
const contact = () => ({ t: { value: null }, s: { value: new THREE.Vector2(1, 1) } }), aoGaza = contact(), aoRoad = contact(); // se rellenan cuando el mapa está hecho
M.floor = surf({ map: T.floor }, { ground: aoGaza, d: [.5, .22, .5, .3], bump: 2.6, rough: 1 });
M.wall = surf({ map: T.wall }, { d: [.55, .16, .3, .16], grime: .6, bump: 2.2, rough: .92 });
M.wall.shadowSide = THREE.DoubleSide; // sin rayas de sol al pie del muro
M.cover = surf({ map: T.cover, color: HD ? 0xcfc3ae : 0xffffff }, { d: [1.3, .25, .45, .3], grime: .45, bump: 2, rough: 1 });
// Caja con los cantos matados: los mismos vértices que una normal, pero los bordes atrapan la luz
let boxIx; // los triángulos son los mismos en todas: se calculan una vez
function boxG(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d); if (!HD) return g;
  const r = Math.min(Math.min(w, h, d) * .22, .022), p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < 24; i++) { const a = i >> 3, X = p.getX(i), Y = p.getY(i), Z = p.getZ(i); p.setXYZ(i, a === 0 ? X : X - Math.sign(X) * r, a === 1 ? Y : Y - Math.sign(Y) * r, a === 2 ? Z : Z - Math.sign(Z) * r); }
  if (!boxIx) {
    const at = {}, ix = boxIx = [...g.index.array], A = V(), B = V(), C = V(), N = V(); for (let i = 0; i < 24; i++) at[(i >> 3) + [p.getX(i), p.getY(i), p.getZ(i)].map(v => v > 0 ? 1 : 0).join('')] = i;
    const tri = (a, b, c) => { A.fromBufferAttribute(p, a); B.fromBufferAttribute(p, b).sub(A); C.fromBufferAttribute(p, c).sub(A); N.set(0, 0, 0); for (const q of [a, b, c]) { N.x += n.getX(q); N.y += n.getY(q); N.z += n.getZ(q); } B.cross(C).dot(N) > 0 ? ix.push(a, b, c) : ix.push(a, c, b); };
    for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3; for (const sa of [0, 1]) for (const sb of [0, 1]) { const k = s => { const q = [0, 0, 0]; q[a] = sa; q[b] = sb; q[c] = s; return q.join(''); }; tri(at[a + k(0)], at[b + k(0)], at[a + k(1)]); tri(at[b + k(0)], at[b + k(1)], at[a + k(1)]); } }
    for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) { const k = `${x}${y}${z}`; tri(at['0' + k], at['1' + k], at['2' + k]); }
  }
  g.setIndex(boxIx); return g;
}
const flat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .7, ...o });
M.white = flat(0xf7f1f7, { roughness: 1 });
M.dark = flat(0x232326); M.metal = flat(0x4a4a50, { metalness: .5, roughness: .45 });

// Cajas del mundo: lo visible y lo que choca
let solids = [], root = new THREE.Group(); scene.add(root); // del mapa que se construye o se juega
const MAPS = {}, BUILD = {}, addMap = o => ({ root, solids, HX, HZ, ...o });
const solid = (x, y, z, w, h, d, kind) => { const b = { x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + h, z0: z - d / 2, z1: z + d / 2, kind }; solids.push(b); return b; };
function mesh(geo, mat, x, y, z, parent = root, shadow = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = shadow; parent.add(m); return m;
}
function tiled(w, h, d, tile) {
  const g = new THREE.BoxGeometry(w, h, d); if (!tile) return g;
  const uv = g.attributes.uv, s = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < 24; i++) { const [a, b] = s[i >> 2]; uv.setXY(i, uv.getX(i) * a / tile, uv.getY(i) * b / tile); }
  return g;
}
// Muros y losas dibujados antes que nada y sin color: lo que queda detrás ya no calcula su material. Van un pelo más atrás para no pelear con los de verdad
const frontMat = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
function front(list) {
  const pos = [], idx = []; for (const { g } of list) { const v = pos.length / 3, P = g.attributes.position.array, x = g.index?.array; for (const a of P) pos.push(a); for (let i = 0, n = x ? x.length : P.length / 3; i < n; i++) idx.push((x ? x[i] : i) + v); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const m = mesh(g, frontMat, 0, 0, 0, root, false); m.renderOrder = -5; return m;
}
// Une varias geometrías en una sola: un dibujado en lugar de decenas
function merge(list) {
  let N = 0, I = 0; for (const { g } of list) { const n = g.attributes.position.count; N += n; I += g.index ? g.index.count : n; }
  const A = k => new Float32Array(N * k), pos = A(3), nor = A(3), uv = A(2), col = list[0].c && A(3), rm = list[0].m && A(2), idx = new (N > 65535 ? Uint32Array : Uint16Array)(I); let v = 0, i = 0;
  for (const { g, c, m } of list) {
    const n = g.attributes.position.count, x = g.index?.array; pos.set(g.attributes.position.array, v * 3); nor.set(g.attributes.normal.array, v * 3); uv.set(g.attributes.uv.array, v * 2);
    if (col && g.attributes.color) col.set(g.attributes.color.array, v * 3); else if (col) for (let k = v; k < v + n; k++) { col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; } if (rm && g.attributes.rm) rm.set(g.attributes.rm.array, v * 2); else if (rm && m) for (let k = v; k < v + n; k++) { rm[k * 2] = m[0]; rm[k * 2 + 1] = m[1]; }
    if (x) for (let k = 0; k < x.length; k++) idx[i++] = x[k] + v; else for (let k = 0; k < n; k++) idx[i++] = v + k;
    v += n; g.dispose();
  }
  const out = new THREE.BufferGeometry(), F = (k, a, n) => out.setAttribute(k, new THREE.BufferAttribute(a, n));
  F('position', pos, 3); F('normal', nor, 3); F('uv', uv, 2); if (col) F('color', col, 3); if (rm) F('rm', rm, 2); out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
// Reparte una malla del mapa en zonas: lo que queda fuera de la vista no se dibuja, y lo cercano se dibuja antes y tapa al resto
function zones(m, size = 14) {
  const g = m.geometry, p = g.attributes.position, x = g.index.array, cells = new Map(), v = V();
  for (let i = 0; i < x.length; i += 3) { const a = x[i], b = x[i + 1], c = x[i + 2], k = Math.floor((p.getX(a) + p.getX(b) + p.getX(c)) / 3 / size + .5) * 1000 + Math.floor((p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3 / size + .5); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(a, b, c); }
  for (const l of cells.values()) {
    const q = new THREE.BufferGeometry(), B = new THREE.Box3(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(new THREE.BufferAttribute(new x.constructor(l), 1));
    for (const i of l) B.expandByPoint(v.fromBufferAttribute(p, i)); q.boundingBox = B; q.boundingSphere = B.getBoundingSphere(new THREE.Sphere());
    const o = new THREE.Mesh(q, m.material); o.position.copy(m.position); o.castShadow = m.castShadow; o.receiveShadow = m.receiveShadow; m.parent.add(o);
  }
  m.removeFromParent(); return m;
}
// Junta mallas ya fundidas del mismo material antes de repartirlas en zonas: la mitad de llamadas de dibujo
function together(m, geos, size) { const c = new THREE.Color(1, 1, 1); m.geometry = merge([m.geometry, ...geos].map(g => ({ g, c, m: [0, 0] }))); zones(m, size); }
// Funde las piezas de un grupo con su color por vértice; `keep` son las partes que se animan aparte
const painted = surf({ vertexColors: true }, { d: [2.4, .26, .3, .26], gloss: true }); // personajes: trama de tela
const props3 = surf({ vertexColors: true }, { d: [.8, .1, .34, .1], gloss: true, grime: .26 }); // cosas del mapa: polvo abajo
const gunMat = surf({ vertexColors: true }, { d: [5, .2, .3, .14], gloss: true });
function bake(group, keep = [], mat = painted) {
  const list = [];
  (function walk(o, m) {
    for (const k of o.children) {
      if (keep.includes(k)) continue;
      k.updateMatrix(); const mm = m.clone().multiply(k.matrix);
      if (k.isMesh) { const c = k.material.color.clone(); if (k.material.emissive) c.add(k.material.emissive); list.push({ g: k.geometry.clone().applyMatrix4(mm), c, m: [1 - (k.material.roughness ?? 1), k.material.metalness || 0] }); }
      walk(k, mm);
    }
  })(group, new THREE.Matrix4());
  for (const k of [...group.children]) if (!keep.includes(k)) group.remove(k);
  const big = [], bits = []; let at = 0; const S = V(); // solo las piezas grandes: bastan para la silueta de la sombra
  for (const { g } of list) { g.computeBoundingBox(); const n = g.index ? g.index.count : g.attributes.position.count; const z = g.boundingBox.getSize(S).length(); bits.push([at, n, z]); if (z > .13) big.push([at, n]); at += n; }
  const out = new THREE.Mesh(merge(list), mat); { const g = out.geometry, q = new THREE.BufferGeometry(), x = g.index.array, l = []; for (const [a, n] of big) for (let i = a; i < a + n; i++) l.push(x[i]); q.setAttribute('position', g.attributes.position); q.setIndex(l); g.userData.cast = l.length ? q : null; g.userData.bits = bits; } out.receiveShadow = mat === painted || mat === props3; group.add(out); return out;
}
const world = new Map(); // material -> cajas pendientes de unir
function block(x, y, z, w, h, d, mat, tile, kind = 'stone') {
  solid(x, y, z, w, h, d, kind).wall = mat === M.wall;
  if (!world.has(mat)) world.set(mat, []);
  world.get(mat).push({ g: tiled(w, h, d, tile).translate(x, y + h / 2, z) });
}


// El cielo se dibuja al final y solo donde nada lo tapa
const dome = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({ uniforms: { e: { value: null } }, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
  vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position.z = gl_Position.w; }',
  fragmentShader: 'uniform samplerCube e; varying vec3 d; void main() { gl_FragColor = vec4(textureCube(e, d).rgb, 1.);\n#include <colorspace_fragment>\n}' }));
dome.renderOrder = 6; dome.frustumCulled = false; dome.visible = false; scene.add(dome);
function setSky(t) { // un color liso, o una panorámica que se pasa a cubo una sola vez
  scene.background = t.isColor ? t : null; dome.visible = !t.isColor; if (t.isColor) return;
  t.userData.cube ||= new THREE.WebGLCubeRenderTarget(t.image.height / 2).fromEquirectangularTexture(renderer, t).texture; dome.material.uniforms.e.value = t.userData.cube;
}

// --- Suelo, horizonte y cielo
{
  T.floor.repeat.set(300, 300);
  const g = mesh(new THREE.PlaneGeometry(1200, 1200), M.floor, 0, 0, 0); g.rotation.x = -Math.PI / 2; g.castShadow = false; g.renderOrder = 5; // el suelo, al final: casi todo lo demás ya lo tapa
  // Cielo: sky.png es una panorámica 360x180, se puede cambiar por otra. Mientras carga, azul liso
  daySky = new THREE.Color(0x6fb0ea); setSky(daySky);
  fetch('sky.png').then(q => q.ok ? q.blob() : Promise.reject()).then(b => new THREE.TextureLoader().load(URL.createObjectURL(b), t => {
    t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; daySky = t; if (!night.on) setSky(t); URL.revokeObjectURL(t.image.src); refresh();
  })).catch(() => {});
}

// Pila de sacos de arena: choca como una caja lisa y se dibuja con sacos sueltos (todos en un solo dibujado)
const bags = [];
function sandbags(x, z, w, d, h) {
  solid(x, 0, z, w, h, d, 'sand');
  if (!world.has(M.cover)) world.set(M.cover, []);
  world.get(M.cover).push({ g: tiled(w - .16, h - .1, d - .16, .8).translate(x, (h - .1) / 2, z) }); // relleno: tapa los huecos
  const rows = Math.max(1, Math.round(h / .27)), H = h / rows, thin = Math.min(w, d) <= .8;
  for (let k = 0; k < rows; k++) {
    const alongX = thin ? w >= d : k % 2 === 0, L = alongX ? w : d, D = alongX ? d : w; // las hiladas se cruzan
    const n = Math.max(1, Math.round(L / .72)), m = thin ? 1 : Math.round(D / .42), half = thin && k % 2 && n > 1;
    for (let i = 0; i < n + (half ? 1 : 0); i++) for (let j = 0; j < m; j++) {
      if (k < rows - 1 && i > 0 && i < n - 1 && j > 0 && j < m - 1) continue; // los de dentro no se ven
      const cut = half && (i === 0 || i === n), len = L / n * (cut ? .5 : 1), a = half ? (i === 0 ? len / 2 : i === n ? L - len / 2 : i * L / n) : (i + .5) * L / n;
      const u = a - L / 2, v = (j + .5) * D / m - D / 2;
      bags.push([x + (alongX ? u : v), (k + .5) * H, z + (alongX ? v : u), len, H, D / m, (alongX ? 0 : Math.PI / 2) + rnd(-.035, .035)]);
    }
  }
}
// --- Mapa: muros y bloques de cemento gris, y coberturas de sacos de arena
for (const s of [-1, 1]) {
  if (s < 0) block(s * (HX + .5), 0, 0, 1, 4.2, HZ * 2 + 2, M.wall, 4); // el muro este lleva la grieta
  block(0, 0, s * (HZ + .5), HX * 2, 4.2, 1, M.wall, 4);
}
// Cuatro bloques iguales, centrados y simétricos: entre ellos queda una cruz recta
const BX = 10.75, BZ = 11.25, BW = 12.5, BD = 13.5; // centro y medidas de cada bloque
// A cada uno le falta la esquina interior: un hueco abierto hacia el cruce
const TER = 3.6, IX = BX - BW / 2, IZ = BZ - BD / 2;
for (const x of [-1, 1]) for (const z of [-1, 1]) {
  block(x * (BX + TER / 2), 0, z * BZ, BW - TER, 4.6, BD, M.wall, 4);
  block(x * (IX + TER / 2), 0, z * (BZ + TER / 2), TER, 4.6, BD - TER, M.wall, 4);
}
const cover = sandbags;
for (const s of [-1, 1]) {
  cover(s * -3.2, s * 10, 1.35, 1.35, 1.35); cover(0, s * 15, 3, .6, 2.3); // pantalla alta: evita tiros de base a base
  cover(s * 12, s * -3.2, 1.35, 1.35, 1.35); cover(s * 8.5, s * 2.2, .6, 2.6, 1.1);
  cover(s * 22.6, s * 7.5, 1.5, 1.5, 1.5); cover(s * 19.4, s * -9, 3.2, .6, 1.1);
  cover(s * -10.75, s * 21.5, 4, .7, 1.1); cover(s * 10.75, s * 21.5, 4, .7, 1.1);
}

// --- Grieta en el muro este, al fondo del cruce. Las balas la atraviesan; nadie puede salir por ella
{
  const L = HZ + 1, gap = [[-1.35, 0], [-1.2, .55], [-1.32, 1.05], [-.98, 1.6], [-1.08, 2.1], [-.66, 2.55], [-.72, 2.95], [-.3, 3.35], [-.38, 3.75], [-.12, 4.2], [.16, 4.2], [.02, 3.7], [.34, 3.3], [.4, 2.8], [.86, 2.4], [.8, 1.95], [1.2, 1.5], [1.08, .95], [1.38, .45], [1.3, 0]];
  // La grieta llega hasta arriba, así que el muro son dos mitades
  const half = pts => { const q = new THREE.Shape(); pts.forEach(([z, y], i) => q[i ? 'lineTo' : 'moveTo'](z, y)); return q; };
  const g = new THREE.ExtrudeGeometry([half([[-L, 0], ...gap.slice(0, 10), [-L, 4.2]]), half([[L, 4.2], ...gap.slice(10), [L, 0]])], { depth: 1, bevelEnabled: false });
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + L) / 4, uv.getY(i) / 4);
  world.get(M.wall).push({ g: g.rotateY(-Math.PI / 2).translate(HX + 1, 0, 0) });
  for (const [y0, y1, w] of [[0, 1.6, 1.2], [1.6, 2.5, .9], [2.5, 3.3, .45], [3.3, 4.2, .1]]) for (const s of [-1, 1]) solid(HX + .5, y0, s * (L + w) / 2, 1, y1 - y0, L - w, 'stone');
  solid(HX + .5, 0, 0, 1, 4.2, 2.8, 'gap');
  // Cascotes: por dentro son bajos y quedan pegados al muro
  for (let i = 0; i < 26; i++) {
    const s = rnd(.1, .34), out = i % 2, z = rnd(-1.5, 1.5), x = out ? HX + rnd(1.1, 2.6) : HX + rnd(-.15, .5);
    world.get(M.wall).push({ g: tiled(s * rnd(.8, 1.5), s * .7, s, 4).rotateX(rnd(-.5, .5)).rotateY(rnd(3)).rotateZ(rnd(-.4, .4)).translate(x, s * .28, z) });
  }
  // Fisuras que salen del borde
  const t = tex(512, (c, s) => {
    const X = z => (z + 4) / 8 * s, Y = y => s - y / 4.2 * s; c.strokeStyle = 'rgba(28,28,32,.85)'; c.lineCap = 'round';
    const run = (z, y, a, n, w) => { for (; n > 0; n--) { const l = rnd(.14, .34), b = a + rnd(-.8, .8), z1 = z + Math.cos(b) * l, y1 = y + Math.sin(b) * l; c.lineWidth = w; c.beginPath(); c.moveTo(X(z), Y(y)); c.lineTo(X(z1), Y(y1)); c.stroke(); z = z1; y = y1; w *= .86; if (n > 3 && Math.random() < .25) run(z, y, a + pick([-.9, .9]), n - 3, w * .7); } };
    for (const i of [1, 3, 5, 7]) run(...gap[i], Math.PI + rnd(-.5, .3), 9, 5); for (const i of [12, 14, 16, 18]) run(...gap[i], rnd(-.3, .5), 9, 5);
  });
  const m = mesh(new THREE.PlaneGeometry(8, 4.2), surf({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), HX - .01, 2.1, 0, root, false); m.rotation.y = -Math.PI / 2;
}

if (world.get(M.wall)) front(world.get(M.wall));
for (const [mat, list] of world) zones(mesh(merge(list), mat, 0, 0, 0), 20);

let bagGeo;
{
  // Un saco: almohadilla redondeada con los extremos fruncidos en el eje largo
  const g = new THREE.SphereGeometry(1, isTouch ? 6 : 8, isTouch ? 4 : 5).rotateZ(Math.PI / 2), a = g.attributes.position, f = (v, e) => Math.sign(v) * Math.abs(v) ** e * .5;
  for (let i = 0; i < a.count; i++) a.setXYZ(i, f(a.getX(i), .75), f(a.getY(i), .62), f(a.getZ(i), .62));
  g.computeVertexNormals(); bagGeo = g;
  const o = new THREE.Object3D(), c = new THREE.Color(), Z = new Map(), sack = twin(M.cover); for (const b of bags) { const k = Math.round(b[0] / 16) * 99 + Math.round(b[2] / 16); Z.has(k) ? Z.get(k).push(b) : Z.set(k, [b]); }
  for (const L of Z.values()) { const im = new THREE.InstancedMesh(g, sack, L.length); L.forEach(([x, y, z, l, h, d, ry], i) => { o.position.set(x, y, z); o.rotation.y = ry; o.scale.set(l * 1.05, h * 1.16, d * 1.08); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.setHSL(rnd(.09, .115), rnd(.1, .3), rnd(.72, .95))); });
  im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); root.add(im); }
}

// --- Grafitis. Fotos de Wikimedia Commons con licencia CC0, recortadas:
// graffiti.png: "Political graffiti displaying the message FREE PALESTINE", de FrogMan1666
// birds.png: "Graffiti Vögel An der Michaelbrücke 1 Berlin-Friedrichshain", de Singlespeedfahrer
function mural(file, w, places, parent = root) { // places: [x, z, giro, y del borde inferior]
  fetch(file).then(q => q.ok ? q.blob() : Promise.reject()).then(b => new THREE.TextureLoader().load(URL.createObjectURL(b), t => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); URL.revokeObjectURL(t.image.src);
    const H = w * t.image.height / t.image.width, geo = new THREE.PlaneGeometry(w, H), mat = surf({ map: t, transparent: true, opacity: .93, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }, { d: [.55, .3, .45, .3], grime: .6, rough: .8 }); // pintura gastada
    for (const [x, z, ry, y] of places) { const m = mesh(geo, mat, x, y + H / 2, z, parent, false); m.receiveShadow = true; m.rotation.y = ry; }
    refresh();
  })).catch(() => {});
}
// En la pared trasera de las dos bases (los equipos cambian de lado cada ronda)
mural('graffiti.png', 16, [[0, HZ - .01, Math.PI, 1.15], [0, -HZ + .01, 0, 1.15]]);
// En un bloque frente a cada base y en el muro oeste, al fondo del cruce
{ const z = BZ + BD / 2 + .01; mural('birds.png', 10.5, [[BX, z, 0, 0], [-BX, -z, Math.PI, 0], [-HX + .01, 0, Math.PI / 2, 0]]); }

// Follaje: ramitas con hojas recortadas repartidas sobre cada mata, con la luz de una copa redonda
const leafMat = (() => {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
  const leaf = (x, y, a, l) => { g.save(); g.translate(x, y); g.rotate(a); const v = rnd(120, 235) | 0; g.fillStyle = `rgb(${v},${v},${v * .86 | 0})`; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * .45, -l * .36, l, 0); g.quadraticCurveTo(l * .45, l * .36, 0, 0); g.fill(); g.strokeStyle = 'rgba(60,70,40,.5)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(l * .9, 0); g.stroke(); g.restore(); };
  for (let k = 0; k < 15; k++) { const a = k / 15 * 6.283 + rnd(-.2, .2), L = rnd(60, 98); g.strokeStyle = '#5a4a34'; g.lineWidth = 2; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * L, 128 + Math.sin(a) * L); g.stroke(); for (let q = .15; q <= 1; q += .15) for (const e of [-1, 1]) leaf(128 + Math.cos(a) * L * q, 128 + Math.sin(a) * L * q, a + e * rnd(.3, 1.1), rnd(20, 32)); }
  const d = g.getImageData(0, 0, s, s), D = new Uint8Array(d.data.buffer); for (let i = 0; i < D.length; i += 4) if (D[i + 3] < 8) { D[i] = D[i + 1] = 170; D[i + 2] = 150; } // sin borde negro
  const t = new THREE.DataTexture(D, s, s); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true;
  return surf({ map: t, vertexColors: true, alphaTest: .38, side: THREE.DoubleSide }, { d: [.6, .1, .3, 0], leaf: true, rough: .75 });
})();
function canopy(blobs, size = .95) { // blobs: [x, y, z, radio, aplastado, color, hojas]
  const pos = [], nor = [], uv = [], col = [], idx = [], n = V(), a = V(), b = V(), f = V(), lo = Math.min(...blobs.map(q => q[1] - q[3]));
  for (const [x, y, z, r, k, c, N] of blobs) for (let i = 0; i < N; i++) {
    n.set(rnd(-1, 1), rnd(-.75, 1), rnd(-1, 1)).normalize(); const d = r * rnd(.62, 1), px = x + n.x * d, py = y + n.y * d * k, pz = z + n.z * d, s = r * size * rnd(.38, .6);
    f.copy(n).add(a.set(rnd(-.8, .8), rnd(-.3, .8), rnd(-.8, .8))).normalize(); a.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).cross(f).normalize(); b.crossVectors(f, a);
    const o = pos.length / 3, v = rnd(.75, 1.2) * (.5 + .5 * clamp(n.y * .5 + .6, 0, 1)) * (.55 + .45 * (d / r)); n.y += .35; n.normalize();
    for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(px + (a.x * u + b.x * w) * s, Math.max(.02, py + (a.y * u + b.y * w) * s), pz + (a.z * u + b.z * w) * s); nor.push(n.x, n.y, n.z); uv.push(u / 2 + .5, w / 2 + .5); col.push(c.r * v, c.g * v, c.b * v); }
    idx.push([d / r, o, o + 1, o + 2, o, o + 2, o + 3]);
  }
  idx.sort((a, b) => b[0] - a[0]); // de fuera hacia dentro: las hojas de afuera tapan y ahorran las de adentro
  const g = new THREE.BufferGeometry(), F = (q, l, m) => g.setAttribute(q, new THREE.Float32BufferAttribute(l, m)); F('position', pos, 3); F('normal', nor, 3); F('uv', uv, 2); F('color', col, 3); g.setIndex(idx.flatMap(q => q.slice(1))); return mesh(g, leafMat, 0, 0, 0);
}
const DEEP = new THREE.Color(0x2b3b1b);

// --- Árbol del centro: el tronco cubre y para balas; la copa va por encima de la vista y es solo decorado
solid(0, 0, 0, .8, 4.4, .8, 'wood');
{
  const bark = [0x6b5440, 0x6e5742, 0x67503c].map(c => new THREE.Color(c)), greens = [0x7d9a50, 0x8fab58, 0x9db765, 0x739048, 0xaabd6c].map(c => new THREE.Color(c));
  const wood = [], leaves = [], up = V(0, 1, 0), q = new THREE.Quaternion(), m = new THREE.Matrix4();
  const branch = (a, b, r0, r1) => { const d = b.clone().sub(a), l = d.length(); m.compose(a.clone().add(b).multiplyScalar(.5), q.setFromUnitVectors(up, d.divideScalar(l)), V(1, 1, 1)); wood.push({ g: new THREE.CylinderGeometry(r1, r0, l, 12).applyMatrix4(m), c: pick(bark) }); };
  branch(V(0, -.1, 0), V(0, .6, 0), .54, .42); branch(V(0, .55, 0), V(.05, 2.4, .04), .42, .34); branch(V(.05, 2.35, .04), V(-.05, 4.6, 0), .34, .22);
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + rnd(-.2, .2), l = rnd(.75, 1.1); branch(V(Math.cos(a) * .25, .3, Math.sin(a) * .25), V(Math.cos(a) * l, -.04, Math.sin(a) * l), .17, .05); } // raíces
  const blobs = [[0, 6.3, 0, 1.9]];
  for (let i = 0; i < 7; i++) { const a = i * .898 + rnd(-.15, .15), d = rnd(1.9, 2.4), y = rnd(4.7, 5.4); blobs.push([Math.cos(a) * d, y, Math.sin(a) * d, rnd(1.25, 1.6)]); branch(V(0, rnd(2.9, 3.7), 0), V(Math.cos(a) * d * .85, y - .3, Math.sin(a) * d * .85), .15, .06); }
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + .5; blobs.push([Math.cos(a) * 1.3, 6.9 + rnd(-.2, .3), Math.sin(a) * 1.3, rnd(1.1, 1.35)]); }
  for (const [x, y, z, r] of blobs) leaves.push({ g: new THREE.IcosahedronGeometry(r * .6, 2).scale(1, .8, 1).translate(x, y, z), c: DEEP });
  mesh(merge([...wood, ...leaves]), props3, 0, 0, 0); zones(canopy(blobs.map(([x, y, z, r]) => [x, y, z, r * 1.08, .85, pick(greens), isTouch ? 90 : 190]), .78), 2.2);
}

MAPS.gaza = addMap({ name: 'Gaza', chief: true, // un jefe que camina con su escuadra y lanza una granada por ronda
  sun: 40, orbit: [27, 15, 31], shot: [17, 21, 32, 0, 0, 2],
  ground: () => 'dirt', lanes: [-20.5, 0, 20.5], cols: [-20.5, -3.4, 3.4, 20.5], mid: x => x || pick([-3.4, 3.4]), push: s => V(rnd(-18, 18), 0, -s * 23), roam: () => V(pick([-20.5, -3.4, 3.4, 20.5]), 0, rnd(-24, 24)) });

// ---------- Mapa 2: carretera mexicana ----------
// El doble de largo que Gaza. Simétrico por giro: lo que hay a un lado de una base está al otro lado de la otra
BUILD.carretera = () => {
  root = new THREE.Group(); root.visible = false; scene.add(root); solids = []; HX = 15; HZ = 56; world.clear();
  const SH = 6.6, props = new THREE.Group(), cols = {}, SHINE = { .06: [0x1a222b, 0x161c23, 0x26323e, 0x46606f, 0x4f9a84], .22: [0xf2f2ef, 0x17181c, 0xc4141c, 0xe6e6e2, 0x2f8f7a, 0xd98a1f, 0xf3f1ea, 0xb01e1a, 0xe0221c, 0xfdf6e0], .45: [0x1e2024, 0x292b30, 0x111215, 0x0c0c0e] };
  const METAL = [0x8d9298, 0xc6cad0, 0xa9adb3, 0xb4bac0, 0x8e979f, 0x858b92, 0x8b9198, 0xcfd4d8, 0xaab0b6, 0xd5d9dd, 0xdfe3e6, 0x6d675c, 0x8a8172, 0xa89a80, 0x6b727a];
  const C = c => cols[c] ||= METAL.includes(c) ? flat(c, { metalness: .75, roughness: .36 }) : flat(c, { roughness: +(Object.keys(SHINE).find(k => SHINE[k].includes(c)) || .82) });
  const box = (c, w, h, d, x, y, z, p = props) => mesh(Math.min(w, h, d) < .05 || isTouch && Math.max(w, h, d) < .6 ? new THREE.BoxGeometry(w, h, d) : boxG(w, h, d), C(c), x, y, z, p);
  const cyl = (c, a, b, h, x, y, z, p = props, n = 12) => mesh(new THREE.CylinderGeometry(a, b, h, n), C(c), x, y, z, p);
  const ball = (c, r, x, y, z, p = props) => mesh(new THREE.IcosahedronGeometry(r, 1), C(c), x, y, z, p);

  // Asfalto con sus rayas pintadas en la textura, y pasto a los dos lados
  const road = tex(1024, (g, s) => {
    const X = m => (m + SH) / (2 * SH) * s; g.fillStyle = '#5f5e5c'; g.fillRect(0, 0, s, s); blots(g, s, 40, ['40,40,42', '128,124,118'], 40, 160, .2); speckle(g, s, 42000, ['#37373a', '#85837f', '#474749', '#a09d97'], 2.6);
    for (const m of [-2.5, 2.5]) for (const d of [-.8, .8]) { const G = g.createLinearGradient(X(m + d - .45), 0, X(m + d + .45), 0); G.addColorStop(0, 'rgba(25,25,28,0)'); G.addColorStop(.5, 'rgba(25,25,28,.2)'); G.addColorStop(1, 'rgba(25,25,28,0)'); g.fillStyle = G; g.fillRect(X(m + d - .45), 0, s * .07, s); }
    g.fillStyle = '#8a8375'; g.fillRect(0, 0, X(-5.6), s); g.fillRect(X(5.6), 0, s, s); g.save(); speckle(g, s, 1200, ['#6b685f', '#b1ada0'], 4); g.restore();
    g.fillStyle = '#d9d8d2'; for (const m of [-5.1, 5.1]) g.fillRect(X(m - .08), 0, X(.16) - X(0), s);
    g.fillStyle = '#cf9a2c'; for (const m of [-.17, .17]) g.fillRect(X(m - .06), 0, X(.12) - X(0), s);
    speckle(g, s, 15000, ['#5f5e5c', '#4a4a4b', '#4a4a4b'], 3.4); // pintura gastada
    g.strokeStyle = 'rgba(30,30,33,.55)'; g.lineWidth = 2; for (let i = 0; i < 5; i++) { let x = rnd(X(-4.8), X(4.8)), y = rnd(s * .1, s * .5); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) g.lineTo(x += rnd(-22, 22), y += rnd(8, 34)); g.stroke(); }
  });
  const grass = tex(512, (g, s) => {
    g.fillStyle = '#5c6b35'; g.fillRect(0, 0, s, s); blots(g, s, 50, ['74,92,40', '126,118,72', '58,72,32', '110,96,62'], 20, 80, .4);
    for (let i = 0; i < 9000; i++) { const x = rnd(s), y = rnd(s), l = rnd(5, 15), a = rnd(-.6, .6) - 1.57; g.strokeStyle = pick(['#4d6a2a', '#77893f', '#93994f', '#39501f', '#5f7a34', '#a39a5c']); g.lineWidth = rnd(1, 2.4); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  });
  const ground = (map, x0, x1, tw) => { const w = x1 - x0, L = 1000, g = new THREE.PlaneGeometry(w, L), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * w / tw, uv.getY(i) * L / tw); const m = mesh(g, surf({ map }, map === road ? { ground: aoRoad, d: [.9, .3, .4, .35], bump: 2.2, rough: .88 } : { ground: aoRoad, d: [.35, .2, .6, .3], bump: 1.6, rough: 1 }), (x0 + x1) / 2, 0, 0); m.rotation.x = -Math.PI / 2; m.castShadow = false; m.renderOrder = 5; };
  ground(road, -SH, SH, SH * 2); ground(grass, SH, 500, 5); ground(grass, -500, -SH, 5);

  // Barrera de contención de acero: doble viga ondulada con postes. Encima, un tope invisible para que nadie salte fuera
  const rail = (x, z, len, ry) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; props.add(g);
    for (const y of [.2, .7]) {
      const P = [[0, 0], [.09, .05], [.09, .13], [.01, .18], [.01, .22], [.09, .27], [.09, .35], [0, .4]], q = new THREE.Shape(); P.forEach(([a, b], i) => q[i ? 'lineTo' : 'moveTo'](a, b)); for (const [a, b] of [...P].reverse()) q.lineTo(a - .025, b);
      mesh(new THREE.ExtrudeGeometry(q, { depth: len, bevelEnabled: false }), C(0x8e979f), 0, y, -len / 2, g);
    }
    const n = Math.round(len / 3.5); for (let i = 0; i <= n; i++) box(0x6b727a, .12, 1.12, .1, -.09, .56, (i / n - .5) * (len - .2), g);
  };
  for (const s of [-1, 1]) {
    rail(s * (HX + .1), 0, HZ * 2 + .4, s > 0 ? Math.PI : 0); rail(0, s * (HZ + .1), HX * 2 + .4, s > 0 ? Math.PI / 2 : -Math.PI / 2);
    solid(s * (HX + .15), 0, 0, .3, 1.12, HZ * 2 + .6, 'metal'); solid(s * (HX + .5), 0, 0, 1, 7, HZ * 2 + 2, 'gap');
    solid(0, 0, s * (HZ + .15), HX * 2, 1.12, .3, 'metal'); solid(0, 0, s * (HZ + .5), HX * 2 + 2, 7, 1, 'gap');
  }

  // Rótulos: una sola textura para todos
  const NAMES = [['TACOS', '#c8201c'], ['ELOTES', '#1d7a33'], ['GORDITAS', '#d2571a'], ['AGUAS FRESCAS', '#1766a8'], ['FRUTA', '#c22a6b'], ['TAMALES', '#7a3b1c'], ['BARBACOA', '#a01818'], ['ANTOJITOS', '#6a2a86'], ['COCOS', '#22763f'], ['QUESADILLAS', '#c77a08']], signs = [];
  const atlas = tex(1024, (g, s) => {
    const F = 'px "Arial Black", Impact, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    NAMES.forEach(([t, c], i) => { const x = i % 2 * 512, y = (i >> 1) * 128; g.fillStyle = c; g.fillRect(x, y, 512, 128); g.strokeStyle = '#ffe27a'; g.lineWidth = 8; g.strokeRect(x + 10, y + 10, 492, 108); g.font = `900 ${t.length > 8 ? 52 : 74}${F}`; g.lineWidth = 10; g.strokeStyle = '#1a1010'; g.lineJoin = 'round'; g.strokeText(t, x + 256, y + 68, 450); g.fillStyle = '#fff'; g.fillText(t, x + 256, y + 68, 450); });
    g.fillStyle = '#0d6b46'; g.fillRect(0, 768, s, 200); g.strokeStyle = '#eef6ef'; g.lineWidth = 6; g.strokeRect(9, 777, s - 18, 182); g.fillStyle = '#f2f7f2';
    g.font = '700 50px Arial, sans-serif'; g.fillText('B I E N V E N I D O S   A', s / 2, 815, 620); g.font = '700 58px Arial, sans-serif'; g.fillText('N U E V O   P A D I L L A', s / 2, 872, 700); g.font = '700 38px Arial, sans-serif'; g.fillText('P U E B L O   H I S T Ó R I C O', s / 2, 927, 620);
  });
  const sign = (w, h, x, y, z, ry, u0, v0, u1, v1) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0)); signs.push({ g: g.rotateY(ry).translate(x, y, z) }); };

  // Puesto de comida: mostrador hacia la carretera, lona de rayas y una pared de lona que tapa la vista a lo largo
  const FOOD = {
    pot: (x, g, c = 0xaab0b6) => { cyl(c, .24, .22, .34, x, 1.2, .9, g); cyl(0xd5d9dd, .25, .25, .03, x, 1.385, .9, g); ball(0x222226, .035, x, 1.42, .9, g); },
    comal: (x, g, c) => { cyl(0x222226, .36, .33, .06, x, 1.06, .9, g, 16); for (let i = 0; i < 6; i++) cyl(c, .085, .085, .035, x + Math.cos(i * 1.05) * .21, 1.105, .9 + Math.sin(i * 1.05) * .21, g, 10); },
    trompo: (x, g) => { cyl(0x8b9198, .015, .015, .95, x, 1.5, .9, g); for (let i = 0; i < 7; i++) cyl(i % 2 ? 0xb8431c : 0xd2622a, .1 + i * .02, .09 + i * .02, .085, x, 1.16 + i * .085, .9, g); cyl(0xf2c230, .1, .13, .09, x, 1.79, .9, g); cyl(0x222226, .2, .2, .04, x, 1.05, .9, g); },
    jars: (x, g) => [0xd3203a, 0xf3ead2, 0x7cba3a, 0xf0902a].forEach((c, i) => { cyl(c, .15, .15, .36, x + (i - 1.5) * .36, 1.21, .9, g); cyl(0xe9f2f5, .1, .15, .08, x + (i - 1.5) * .36, 1.43, .9, g); cyl(0x2c6fb0, .1, .1, .03, x + (i - 1.5) * .36, 1.485, .9, g); }),
    cobs: (x, g) => { for (let i = 0; i < 7; i++) { const c = cyl(0xf4c832, .035, .045, .24, x + (i - 3) * .11, 1.09, .9, g, 8), h = cyl(0x6ea23a, .05, .02, .12, x + (i - 3) * .11, 1.09, 1.05, g, 6); c.rotation.x = h.rotation.x = Math.PI / 2; } },
    crate: (x, g, cs, r = .085) => { for (const [w, d, a, b] of [[.6, .03, 0, -.24], [.6, .03, 0, .24], [.03, .48, -.3, 0], [.03, .48, .3, 0]]) box(0xb98a52, w, .16, d, x + a, 1.11, .9 + b, g); for (let i = 0; i < 9; i++) ball(pick(cs), r, x + (i % 3 - 1) * .18, 1.13 + rnd(.04), .9 + ((i / 3 | 0) - 1) * .15, g); },
    leaf: (x, g) => { for (let i = 0; i < 8; i++) box(0xe3cf95, .1, .07, .22, x + (i % 4 - 1.5) * .13, 1.07 + (i >> 2) * .07, .9, g).rotation.y = rnd(-.15, .15); },
  };
  const MENU = [g => { FOOD.trompo(-.9, g); FOOD.comal(.1, g, 0xf0dca4); FOOD.pot(1, g); }, g => { FOOD.pot(-1, g); FOOD.cobs(.1, g); FOOD.pot(1.1, g, 0x3a6fb0); }, g => { FOOD.comal(-.7, g, 0xe9c06a); FOOD.comal(.3, g, 0xe2b45c); FOOD.pot(1.15, g, 0xa3482a); }, g => { FOOD.jars(-.4, g); FOOD.crate(.95, g, [0x8fc93a, 0xf0902a]); },
    g => { FOOD.crate(-1, g, [0xf28a1c, 0xf5b22c]); FOOD.crate(-.2, g, [0xd3203a, 0xb81a30]); FOOD.crate(.6, g, [0x2f7d32, 0x3f9440], .11); FOOD.crate(1.25, g, [0xf6d13a], .07); }, g => { FOOD.pot(-1, g); FOOD.leaf(-.2, g); FOOD.pot(.8, g); }, g => { FOOD.pot(-1, g, 0xa3482a); FOOD.comal(0, g, 0xf0dca4); FOOD.pot(1, g, 0xa3482a); },
    g => { FOOD.comal(-.8, g, 0xe2b45c); FOOD.cobs(.2, g); FOOD.crate(1.1, g, [0xd3203a, 0x7cba3a]); }, g => { FOOD.crate(-.9, g, [0x5d8f35, 0x7a5230], .12); FOOD.crate(0, g, [0x5d8f35, 0x6fa03c], .12); FOOD.jars(.95, g); }, g => { FOOD.comal(-.8, g, 0xf3df9e); FOOD.comal(.2, g, 0xe9c06a); FOOD.pot(1.1, g); }];
  const stand = (s, x, z, i) => {
    const g = new THREE.Group(), c = new THREE.Color(NAMES[i][1]).getHex(), hue = c; g.position.set(s * x, 0, z); g.rotation.y = -s * Math.PI / 2; props.add(g);
    const at = (a, b) => [s * (x - b), z + s * a]; // de coordenadas del puesto a las del mapa
    for (const a of [-1.75, 1.75]) for (const b of [-1.2, 1.2]) cyl(0x9aa0a6, .035, .035, 2.55, a, 1.27, b, g, 6);
    for (let k = 0; k < 8; k++) { const col = k % 2 ? 0xf5f2ea : hue, r = box(col, .48, .04, 3.1, (k - 3.5) * .48, 2.62, 0, g); r.rotation.x = .1; box(col, .48, .24, .03, (k - 3.5) * .48, 2.36, 1.54, g); }
    box(hue, 3.3, .96, .56, 0, .48, .95, g); box(0xf5f2ea, 3.32, .12, .58, 0, .62, .95, g); box(0xcfd4d8, 3.42, .05, .7, 0, 1, .95, g); solid(...[at(0, .95)[0], 0, at(0, .95)[1]], .68, 1.02, 3.4, 'metal');
    box(0xf1ead8, .05, 2.2, 2.5, 1.75, 1.2, 0, g); box(hue, .06, .3, 2.52, 1.75, 1.6, 0, g); { const [a, b] = at(1.75, 0); solid(a, 0, b, 2.6, 2.3, .12, 'wood'); }
    box(0xb98a52, 1.5, .06, .55, -.7, .78, -1, g); for (const a of [-1.35, -.05]) box(0x8f6a3e, .06, .76, .5, a, .38, -1, g); { const [a, b] = at(-.7, -1); solid(a, 0, b, .55, .82, 1.5, 'wood'); }
    box(0xd8392f, .4, .3, .34, -1, .96, -1, g); box(0xf5f2ea, .41, .06, .35, -1, 1.12, -1, g); // hielera
    cyl(0xdfe3e6, .17, .17, .75, 1.35, .4, -1, g); cyl(0x8b9198, .08, .08, .1, 1.35, .82, -1, g); // tanque de gas
    for (const a of [-1.1, .2]) { cyl(hue, .15, .19, .4, a, .2, 1.85, g, 8); const [p, q] = at(a, 1.85); solid(p, 0, q, .34, .4, .34, 'wood'); } // bancos
    MENU[i](g);
    const [u, v] = [i % 2 / 2, 1 - ((i >> 1) + 1) / 8], [a, b] = at(0, 1.62); sign(2.7, .68, a, 2.98, b, -s * Math.PI / 2, u, v, u + .5, v + .125); box(0x3a3a40, 2.76, .74, .04, 0, 2.98, 1.58, g); for (const e of [-1, 1]) box(0x3a3a40, .04, .5, .04, e, 2.7, 1.55, g);
  };
  [-46, -27, -9.5, 11, 28].forEach((z, k) => { const x = k % 2 ? 11.4 : 10.7; stand(1, x, z, k); stand(-1, x, -z, k + 5); });

  // Vehículos parados: dan cobertura en la recta. Todos miran a lo largo de z
  // Perfil lateral (z, y) extruido a lo ancho; arches: huecos de las ruedas [z, altura del eje, radio]
  const side = (g, c, pts, w, x = 0, arches = [], bev = .035) => {
    const s = new THREE.Shape(), y0 = pts[0][1]; s.moveTo(...pts[0]);
    for (const [cz, cy, R] of arches) { const a = Math.asin((y0 - cy) / R); s.lineTo(cz - Math.cos(a) * R, y0); s.absarc(cz, cy, R, Math.PI - a, a, true); }
    for (const q of pts.slice(1)) s.lineTo(...q); s.closePath();
    const o = new THREE.ExtrudeGeometry(s, { depth: w - bev * 2, bevelEnabled: bev > 0, bevelSize: bev, bevelThickness: bev, bevelSegments: 2, curveSegments: 10 }); o.translate(0, 0, bev - w / 2); o.rotateY(-Math.PI / 2);
    return mesh(o, C(c), x, 0, 0, g);
  };
  const rim = (g, w, z, r, n, c, hub, split) => { for (const s of [-1, 1]) { // llanta con rin de n rayos
    const o = (m, a, l, d) => { const q = cyl(m, a, a, l, s * d, r, z, g, 22); q.rotation.z = Math.PI / 2; }; o(0x141416, r, .27, w); o(hub, r * .72, .28, w); o(c, r * .17, .3, w);
    for (let k = 0; k < n; k++) for (const e of split ? [-.11, .11] : [0]) { const a = k / n * 6.2832 + e, q = box(c, .03, r * .62, r * (split ? .085 : .17), s * (w + .135), r + Math.cos(a) * r * .38, z + Math.sin(a) * r * .38, g); q.rotation.x = a; }
    const lip = mesh(new THREE.TorusGeometry(r * .71, r * .045, 6, 26), C(c), s * (w + .135), r, z, g); lip.rotation.y = Math.PI / 2;
  } };
  const truck = (g, c) => { // camioneta grande de doble cabina
    const K = 0x0c0c0e, GL = 0x1a222b, CR = 0x8d9298, DK = 0x24262a, LED = 0xfdf6e0, AR = [[-1.88, .47, .57], [1.86, .47, .57]];
    side(g, c, [[-2.86, .56], [2.9, .56], [2.94, 1.3], [.98, 1.31], [-1.02, 1.33], [-2.6, 1.27], [-2.88, 1.14]], 2.06, 0, AR); box(K, 1.7, .5, 5.3, 0, .72, 0, g);
    side(g, c, [[-1.12, 1.28], [.98, 1.28], [.86, 1.95], [.7, 1.99], [-.32, 1.99], [-.46, 1.95]], 1.78);
    side(g, GL, [[-.86, 1.36], [-.06, 1.36], [-.06, 1.86], [-.38, 1.86]], 1.82, 0, [], .01); side(g, GL, [[.04, 1.36], [.82, 1.36], [.74, 1.86], [.04, 1.86]], 1.82, 0, [], .01); // ventanillas
    const ws = box(GL, 1.58, .84, .03, 0, 1.625, -.81, g); ws.rotation.x = .78; box(GL, 1.5, .44, .04, 0, 1.63, .935, g).rotation.x = -.17;
    side(g, c, [[-2.5, 1.27], [-1.1, 1.3], [-1.12, 1.39], [-2.3, 1.36]], 1.1); for (const s of [-1, 1]) box(K, .22, .03, .5, s * .34, 1.395, -1.55, g); // domo del cofre y tomas de aire
    box(K, 1.66, .035, 1.8, 0, 1.325, 1.94, g); for (const s of [-1, 1]) box(DK, .13, .07, 1.92, s * .95, 1.35, 1.95, g); box(c, 1.9, .1, .1, 0, 1.33, 2.9, g); // caja
    box(K, 1.42, .56, .06, 0, .98, -2.9, g); for (let k = 0; k < 5; k++) box(CR, 1.36, .035, .05, 0, .77 + k * .105, -2.93, g); for (let k = -4; k <= 4; k++) box(DK, .03, .5, .04, k * .15, .98, -2.925, g); box(CR, 1.5, .05, .07, 0, 1.28, -2.88, g); box(0xb3262a, .3, .07, .03, 0, .98, -2.965, g); // parrilla
    for (const s of [-1, 1]) {
      box(K, .3, .5, .1, s * .87, 1, -2.87, g); box(LED, .05, .46, .06, s * .99, 1, -2.915, g); box(LED, .25, .05, .06, s * .88, 1.215, -2.915, g); box(LED, .25, .05, .06, s * .88, .79, -2.915, g); box(0xe8e2cc, .13, .15, .05, s * .86, 1, -2.915, g); // faros en C
      box(0xb01e1a, .13, .42, .08, s * .97, 1.08, 2.94, g); box(LED, .1, .1, .085, s * .97, 1.02, 2.945, g); box(0xc0392b, .06, .06, .03, s * .72, .52, -3.04, g);
      box(DK, .2, .07, 2.1, s * 1.05, .5, 0, g); for (const z of [-.06, .96]) box(K, .012, .74, .014, s * 1.034, .95, z, g); box(K, .012, .74, .014, s * 1.034, .95, -1.02, g); for (const z of [-.22, .78]) box(CR, .03, .035, .2, s * 1.04, 1.2, z, g); // estribo, puertas y manijas
      box(K, .16, .04, .06, s * 1.0, 1.42, -.84, g); box(c === 0xf2f2ef ? K : c, .15, .34, .12, s * 1.15, 1.5, -.86, g); box(0x9fb0bd, .12, .28, .02, s * 1.15, 1.5, -.795, g); box(CR, .02, .1, .34, s * 1.035, 1.13, -1.3, g);
      for (const [z, cy, R] of AR) { const a = mesh(new THREE.TorusGeometry(R + .015, .035, 6, 16, Math.PI), C(K), s * 1.02, cy, z, g); a.rotation.y = Math.PI / 2; }
      box(DK, .035, .05, 1.1, s * .74, 2.03, .2, g);
    }
    box(DK, 2.04, .3, .24, 0, .54, -2.92, g); box(K, 1.2, .16, .26, 0, .56, -2.93, g); box(CR, 1, .05, .27, 0, .42, -2.93, g); box(CR, 2, .2, .2, 0, .58, 2.98, g); box(0xf0f0ea, .34, .16, .02, 0, .62, 3.09, g); box(c, .5, .07, .03, 0, 1.12, 2.985, g);
    for (let k = -2; k <= 2; k++) box(0xffa726, .09, .035, .05, k * .2, 2.03, -.3, g); rim(g, .9, -1.88, .47, 6, 0xa9adb3, 0x1a1a1d, true); rim(g, .9, 1.86, .47, 6, 0xa9adb3, 0x1a1a1d, true);
  };
  const sport = (g, c) => { // deportivo bajo y ancho, de cofre largo
    const K = 0x0c0c0e, GL = 0x161c23, SV = 0xc6cad0, AR = [[-1.45, .36, .42], [1.38, .37, .43]];
    side(g, c, [[-2.26, .27], [2.24, .27], [2.38, .6], [2.34, .98], [1.7, 1.03], [-.7, .95], [-1.7, .88], [-2.2, .76], [-2.36, .6]], 1.86, 0, AR, .05); box(K, 1.5, .4, 4, 0, .42, 0, g);
    for (const s of [-1, 1]) { side(g, c, [[.72, .5], [2.1, .5], [2.2, .86], [1.6, 1], [.95, .88]], .16, s * .9, [AR[1]], .06); side(g, c, [[-2.05, .55], [-.85, .55], [-.9, .86], [-1.5, .88], [-2, .74]], .12, s * .9, [AR[0]], .05); }
    side(g, c, [[-.82, .93], [1.86, 1], [.98, 1.3], [.62, 1.345], [.12, 1.335], [-.02, 1.31]], 1.46, 0, [], .06); // techo
    side(g, GL, [[-.55, 1.0], [.95, 1.02], [.78, 1.25], [.12, 1.275]], 1.5, 0, [], .01); side(g, GL, [[1.05, 1.04], [1.3, 1.06], [.98, 1.22]], 1.5, 0, [], .01);
    const ws = box(GL, 1.3, .84, .03, 0, 1.196, -.458, g); ws.rotation.x = 1.127; const rw = box(GL, 1.2, .8, .03, 0, 1.222, 1.446, g); rw.rotation.x = -1.24; box(K, .9, .012, .42, 0, 1.352, .36, g);
    side(g, c, [[-2.0, .8], [-.85, .93], [-.9, .985], [-1.85, .87]], .84, 0, [], .03); for (const s of [-1, 1]) box(K, .2, .02, .42, s * .24, .965, -1.18, g).rotation.x = -.1; // cofre con salidas de aire
    box(K, 1.5, .1, .1, 0, .67, -2.345, g).rotation.x = .2; box(K, 1.36, .26, .1, 0, .43, -2.335, g); for (let k = 0; k < 3; k++) box(0x2b2d31, 1.3, .02, .03, 0, .36 + k * .07, -2.39, g); box(K, 1.8, .05, .3, 0, .245, -2.3, g); box(SV, .16, .05, .03, 0, .68, -2.405, g);
    for (const s of [-1, 1]) {
      const f = box(0x2a2d32, .42, .1, .12, s * .7, .7, -2.27, g); f.rotation.set(.2, s * -.3, s * .1); const l = box(0xfdf6e0, .36, .028, .05, s * .71, .735, -2.325, g); l.rotation.set(.2, s * -.3, s * .1);
      const v = box(K, .2, .26, .08, s * .78, .45, -2.29, g); v.rotation.y = s * -.3; box(0xfdf6e0, .16, .025, .03, s * .76, .55, -2.355, g).rotation.y = s * -.3;
      box(c, .22, .13, .14, s * 1.0, 1.05, -.42, g); box(K, .1, .03, .05, s * .88, 1.0, -.42, g); box(K, .012, .5, .012, s * .934, .68, -.62, g); box(K, .012, .5, .012, s * .934, .7, .62, g); box(K, .02, .035, .18, s * .935, .85, .42, g); box(K, .1, .08, 1.9, s * .9, .27, -.03, g);
      for (const x of [.5, .76]) box(0xe0221c, .21, .1, .05, s * x, .83, 2.435, g); const e = cyl(SV, .055, .055, .16, s * .6, .33, 2.36, g, 12); e.rotation.x = Math.PI / 2;
    }
    box(K, 1.66, .17, .05, 0, .83, 2.42, g); box(c, 1.62, .035, .24, 0, 1.115, 2.18, g); for (const s of [-1, 1]) box(c, .05, .1, .16, s * .7, 1.06, 2.16, g); box(K, 1.5, .2, .08, 0, .4, 2.34, g); box(0xf0f0ea, .34, .15, .02, 0, .62, 2.45, g); // alerón y difusor
    rim(g, .86, -1.45, .37, 5, SV, 0x2a2c30, true); rim(g, .87, 1.38, .38, 5, SV, 0x2a2c30, true);
  };
  const mamba = (g, c) => { // blindado 4x4 negro, anguloso, con torreta en el techo
    const K = 0x111215, P = 0x292b30, E = 0x464a51, GL = 0x46606f, ST = 0x858b92, W = [-1.88, 1.72], AR = W.map(z => [z, .54, .68]);
    side(g, c, [[-2.55, .66], [2.78, .66], [2.86, 1.3], [2.8, 1.44], [-1.36, 1.44], [-2.72, 1.24], [-2.78, .95]], 1.72, 0, AR); box(K, 1.4, .4, 5, 0, .7, 0, g); // bajos y cofre
    side(g, c, [[-1.42, .66], [2.78, .66], [2.86, 1.3], [2.82, 1.46], [-1.42, 1.46]], 2.02, 0, [AR[1]]); // costados
    side(g, c, [[-1.4, 1.42], [2.82, 1.42], [2.66, 2.16], [2.5, 2.24], [-.5, 2.24], [-.66, 2.18]], 1.8); // cabina blindada
    const sl = (w, hh, col, x, y, z, d = .03) => { const q = box(col, w, hh, d, x, y, z, g); q.rotation.x = .77; return q; }; sl(1.72, .98, K, 0, 1.81, -1.045); for (const s of [-1, 1]) sl(.76, .74, GL, s * .41, 1.815, -1.06, .035); // parabrisas en dos hojas
    box(P, 1.1, .035, .9, 0, 1.375, -2.0, g).rotation.x = .145; for (const s of [-1, 1]) for (let k = 0; k < 3; k++) box(K, .3, .02, .05, s * .3, 1.37 + k * .018, -2.12 + k * .13, g).rotation.x = .145; // cofre y rejillas
    box(K, 1.06, .4, .06, 0, 1.0, -2.79, g); for (let k = 0; k < 5; k++) box(E, 1.02, .035, .07, 0, .85 + k * .08, -2.815, g).rotation.x = .4;
    box(P, 2.0, .26, .34, 0, .66, -2.86, g); box(K, 1.1, .14, .1, 0, .64, -3.02, g); const wn = cyl(ST, .06, .06, .5, 0, .66, -3.07, g, 10); wn.rotation.z = Math.PI / 2; box(ST, .1, .12, .1, .42, .6, -3.08, g); // defensa y cabrestante
    for (const s of [-1, 1]) {
      box(K, .3, .24, .06, s * .7, 1.05, -2.78, g); for (const y of [1.0, 1.1]) box(0xf4f1df, .24, .06, .05, s * .7, y, -2.81, g); box(0xf4f1df, .16, .05, .04, s * .76, .68, -3.04, g); // faros
      for (const z of W) { const a = AR[W.indexOf(z)]; side(g, P, [[z - .98, .74], [z + .98, .74], [z + .7, 1.3], [z - .7, 1.3]], .3, s * .98, [a], .03); }
      for (const [z0, z1, cut] of [[-1.3, -.3, 1], [-.2, .72, 0]]) { // puertas con ventanilla
        side(g, P, [[z0 + .1, .8], [z1 - .1, .8], [z1, .92], [z1, 1.44], [z0, 1.44], [z0, .92]], .05, s * 1.02, [], .012); const q = side(g, P, [[z0 + .02, 0], [z1, 0], [z1, .66], [z0 + (cut ? .6 : .06), .66]], .04, 0, [], .01); q.position.set(s * .915, 1.46, 0);
        const v = side(g, GL, [[z0 + (cut ? .22 : .12), .14], [z1 - .1, .14], [z1 - .1, .52], [z0 + (cut ? .54 : .12), .52]], .05, 0, [], .008); v.position.set(s * .925, 1.46, 0);
        box(ST, .035, .04, .15, s * 1.06, 1.3, z1 - .16, g); for (const y of [.98, 1.32]) box(K, .05, .09, .08, s * 1.055, y, z0 + .06, g);
      }
      for (const z of [1.2, 1.95]) { box(K, .05, .2, .5, s * .92, 1.86, z, g); box(E, .1, .05, .56, s * .95, 1.98, z, g); cyl(ST, .05, .05, .06, s * .93, 1.62, z, g, 10).rotation.z = Math.PI / 2; } // troneras
      box(K, .26, .06, 1.75, s * 1.06, .56, -.12, g); box(K, .14, .05, .05, s * 1.06, 1.62, -1.02, g); box(P, .1, .34, .2, s * 1.16, 1.68, -1.02, g); box(E, .05, .06, 2.1, s * .72, 2.27, 1.2, g);
      box(0xa81c18, .14, .22, .05, s * .84, 1.12, 2.87, g); cyl(K, .012, .012, .9, s * .8, 2.6, 2.3, g, 5);
      for (const z of W) { // rueda todoterreno con tacos
        const w = (m, a, l, d) => { const q = cyl(m, a, a, l, s * d, .54, z, g, 20); q.rotation.z = Math.PI / 2; }; w(0x141416, .52, .32, .92); w(0x2a2c30, .31, .33, .925); w(K, .24, .34, .925); w(E, .1, .36, .925);
        for (let k = 0; k < 18; k++) { const a = k / 18 * 6.2832; box(0x1b1b1e, .33, .07, .09, s * .92, .54 + Math.cos(a) * .515, z + Math.sin(a) * .515, g).rotation.x = a; } for (let k = 0; k < 8; k++) { const a = k / 8 * 6.2832; box(E, .35, .035, .16, s * .925, .54 + Math.cos(a) * .2, z + Math.sin(a) * .2, g).rotation.x = a + Math.PI / 2; }
      }
    }
    box(K, 1.3, .07, .16, 0, 2.28, -.36, g); box(0xe0221c, .52, .09, .13, -.36, 2.33, -.36, g); box(0x2458e0, .52, .09, .13, .36, 2.33, -.36, g); box(0xf4f1df, .18, .09, .13, 0, 2.33, -.36, g); // torreta de luces
    side(g, P, [[2.84, .82], [2.9, .82], [2.86, 1.4], [2.74, 2.05], [2.68, 2.05], [2.8, 1.4]], 1.3, 0, [], .01); box(K, .02, 1.1, .03, 0, 1.4, 2.89, g); box(P, 1.9, .2, .2, 0, .64, 2.84, g);
    // Torreta con ametralladora apuntando al cielo
    cyl(K, .62, .66, .1, 0, 2.28, .75, g, 16); for (const s of [-1, 1]) { box(P, .06, .46, .95, s * .52, 2.54, .8, g).rotation.z = s * .1; box(GL, .07, .13, .3, s * .535, 2.6, .7, g).rotation.z = s * .1; } box(P, 1.0, .42, .06, 0, 2.52, 1.28, g).rotation.x = -.12;
    for (const s of [-1, 1]) { const q = box(P, .4, .5, .05, s * .31, 2.55, .3, g); q.rotation.set(.15, s * -.25, 0); }
    const mg = new THREE.Group(); mg.position.set(0, 2.72, .5); mg.rotation.x = .36; g.add(mg); box(K, .13, .16, .7, 0, 0, .1, mg); box(E, .2, .2, .26, -.17, -.02, .1, mg); for (const [a, l, z] of [[.03, 1.3, -.85], [.045, .5, -.45], [.045, .12, -1.5]]) cyl(K, a, a, l, 0, .02, z, mg, 10).rotation.x = Math.PI / 2; box(ST, .02, .06, .02, 0, .1, -1.4, mg);
  };
  const car = (type, x, z, c, turn, across = false) => { // across: atravesado en la carretera
    const g = new THREE.Group(), f = turn ? -1 : 1; g.position.set(x, 0, z); g.rotation.y = across ? (turn ? -1 : 1) * Math.PI / 2 : turn ? Math.PI : 0; props.add(g);
    if (type === 'mamba') { mamba(g, c); solid(x - .7, 0, z, 4.35, 2.26, 2.04, 'metal'); solid(x + 2.2, 0, z, 1.5, 1.36, 2.04, 'metal'); solid(x - .8, 2.26, z, 1.05, .5, 1.05, 'metal'); return; } // siempre atravesado, con el cofre hacia +x
    if (type === 'troca') { truck(g, c); solid(x, 0, z, 2.08, 1.36, 5.9, 'metal'); solid(x, 0, z + .1 * f, 1.8, 2, 1.8, 'metal'); return; }
    if (type === 'deportivo') { sport(g, c); solid(x, 0, z, 1.9, .95, 4.7, 'metal'); solid(x, 0, z + .5 * f, 1.5, 1.34, 1.7, 'metal'); return; }
  };
  for (const s of [-1, 1]) { const t = s < 0; car('troca', 3 * s, 15 * s, t ? 0xf2f2ef : 0x17181c, t); }
  car('deportivo', 2.7, 40, 0xc4141c, false);
  car('mamba', 1.85, 50.4, 0x1e2024, true, true); // barrera en la salida de los Aliados: tapa los tiros del jefe
  { // Tráiler atravesado en el centro: la caja calcinada es una barrera baja. Se dispara por encima, pero no se puede saltar
    const BURNT = [0x1a1918, 0x242120, 0x2f2a27, 0x3a2f29, 0x5e3521, 0x74432a], ash = 0x6d6965, soot = () => pick(BURNT), TOP = 1.25;
    const bit = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, c = soot()) => { const q = box(c, w, h, d, x, y, z); q.rotation.set(rx, ry, rz); return q; };
    for (const z of [-.5, .5]) bit(13, .16, .12, -.2, .42, z, 0, 0, 0, 0x242120); for (let x = -6.6; x < 6; x += 1.1) bit(.1, .1, 2.2, x, .5, 0); bit(9.8, .06, 2.4, -2.1, .55, 0, 0, 0, 0, 0x1a1918); // chasis y piso
    for (const s of [-1, 1]) for (let k = 0; k < 17; k++) { // restos de las paredes de la caja, con el borde roto
      const x = -6.72 + k * .58, a = rnd(.42, .64); bit(.6, a, .035, x, .55 + a / 2, s * 1.2, s * rnd(-.02, .1), 0, rnd(-.03, .03)); if (k % 2) bit(.05, .68, .06, x + .28, .89, s * 1.22, 0, 0, rnd(-.05, .05), 0x3a2f29);
    }
    for (const z of [-1.22, 1.22]) { bit(4.4, .05, .05, -4.6, 1.2, z, 0, 0, .012); bit(3.2, .05, .05, .4, 1.14, z, 0, 0, -.03); } bit(.05, .66, 2.4, -6.98, .88, 0); bit(.05, .6, 2.4, 2.8, .85, 0);
    for (let i = 0; i < 26; i++) bit(rnd(.3, .9), rnd(.08, .3), rnd(.25, .8), rnd(-6.4, 2.3), rnd(.62, .9), rnd(-.85, .85), rnd(-.4, .4), rnd(3), rnd(-.4, .4), i % 5 ? soot() : ash); // carga quemada
    // Cabina entera pero chamuscada: conserva la forma y parte del rojo; vidrios rotos
    const RED = 0x9c2b20, DULL = 0x6e2a20, SOOT = 0x241f1d, HOLE = 0x0e0e10;
    bit(2.1, 1.25, 2.35, 4.1, 1.33, 0, 0, 0, 0, RED); bit(2.1, .1, 2.35, 4.1, 2.78, 0, 0, 0, 0, SOOT); bit(.1, .8, 2.35, 3.1, 2.35, 0, 0, 0, 0, SOOT); // cuerpo, techo y respaldo
    for (const s of [-1, 1]) { for (const x of [3.12, 3.98, 5.08]) bit(.12, .84, .1, x, 2.33, s * 1.125, 0, 0, 0, x < 4 ? SOOT : DULL); bit(1.9, .06, .06, 4.1, 1.98, s * 1.15, 0, 0, 0, SOOT); } bit(.1, .84, .1, 5.1, 2.33, 0, 0, 0, 0, DULL);
    bit(1.9, .06, 2.1, 4.1, 1.97, 0, 0, 0, 0, HOLE); for (const s of [-1, 1]) { bit(.5, .75, .5, 3.55, 2.2, s * .5, 0, 0, 0, SOOT); bit(.3, .1, .02, 4.7, 2.03, s * 1.14, 0, 0, .3, 0x4a5a66); bit(.02, .14, .4, 5.12, 2.05, s * .75, s * .3, 0, 0, 0x4a5a66); } // asientos y restos de vidrio
    const wheel = cyl(0x1a1918, .22, .22, .03, 4.75, 2.12, -.5); wheel.rotation.z = 1.1;
    bit(1.55, .95, 2, 5.9, 1.22, 0, 0, 0, 0, RED); bit(1.5, .05, 1.7, 5.9, 1.71, 0, 0, 0, -.03, DULL); for (const s of [-1, 1]) bit(1.35, .12, .36, 5.92, 1.13, s * 1.08, 0, 0, 0, DULL); // cofre y salpicaderas
    bit(.06, .8, 1.3, 6.69, 1.18, 0, 0, 0, 0, 0x4c4f53); for (let k = 0; k < 5; k++) bit(.03, .06, 1.16, 6.73, .9 + k * .14, 0, 0, 0, 0, 0x1a1918); bit(.16, .28, 2.3, 6.76, .55, 0, 0, .03, .04, 0x55585c); for (const s of [-1, 1]) bit(.05, .2, .28, 6.7, 1.1, s * .82, 0, 0, 0, s > 0 ? 0xb9b39a : HOLE); // parrilla, defensa y faros
    for (const s of [-1, 1]) { // puertas, estribo, escapes y manchas de humo que suben de las ventanas
      bit(.03, 1.05, .02, 3.45, 1.4, s * 1.18, 0, 0, 0, SOOT); bit(.03, 1.05, .02, 4.75, 1.4, s * 1.18, 0, 0, 0, SOOT); bit(.18, .04, .04, 3.65, 1.6, s * 1.19, 0, 0, 0, 0x4c4f53); bit(1.5, .08, .3, 4.1, .62, s * 1.15, 0, 0, 0, 0x2f2a27); const pipe = cyl(0x3a2f29, .07, .07, 2.1, 2.98, 2.05, s * 1.02, props, 8); pipe.rotation.z = s * .03;
      for (const [x, y, w, a] of [[3.6, 1.86, .7, .2], [4.5, 1.88, .5, .14], [3.3, .95, .45, .34], [4.35, .82, .6, .16]]) bit(w, a, .012, x, y, s * 1.178, 0, 0, rnd(-.12, .12), x < 4 ? SOOT : DULL); bit(.5, .3, .012, 5.45, 1.45, s * 1.003, 0, 0, .2, SOOT); bit(.35, .22, .012, 6.2, 1.5, s * 1.003, 0, 0, -.15, 0x74432a);
    }
    for (const x of [3.35, 5.9]) for (const z of [-1, 1]) { const a = cyl(0x1d1d20, .5, .5, .34, x, .5, z, props, 16), b = cyl(0x7a6a5e, .25, .25, .35, x, .5, z, props, 10); a.rotation.x = b.rotation.x = Math.PI / 2; }
    solid(4.1, 0, 0, 2.2, 1.99, 2.36, 'metal'); solid(4.1, 2.73, 0, 2.1, .1, 2.36, 'metal'); solid(3.1, 1.99, 0, .12, .74, 2.36, 'metal'); // por las ventanas sí pasa la bala solid(5.95, 0, 0, 1.6, 1.74, 2.3, 'metal');
    for (const x of [-6, -4.9]) for (const z of [-1, 1]) { const a = cyl(0x5e3521, .3, .3, .28, x, .3, z, props, 14), b = cyl(0x1a1918, .17, .17, .3, x, .3, z, props, 10), c = mesh(new THREE.TorusGeometry(.33, .025, 5, 16), C(0x2f2a27), x, .33, z, props); a.rotation.x = b.rotation.x = Math.PI / 2; c.rotation.x = rnd(-.15, .15); } // rines sin llanta
    for (let i = 0; i < 34; i++) { const a = rnd(6.28), s = rnd(.06, .22); bit(s * 1.6, s * .5, s, Math.cos(a) * rnd(6.6, 7.9) * rnd(.5, 1), s * .25, Math.sin(a) * rnd(1.6, 2.7), 0, rnd(3), rnd(-.2, .2), i % 4 ? soot() : ash); }
    solid(-.12, 0, 0, 13.8, TOP, 2.5, 'metal'); solid(-.12, TOP, 0, 13.8, 6, 2.5, 'gap');
    // Mancha de hollín en el asfalto
    const burn = tex(512, (g, s) => { for (let i = 0; i < 80; i++) { const a = rnd(6.28), d = rnd(.31) ** .8 * s, x = s / 2 + Math.cos(a) * d, y = s / 2 + Math.sin(a) * d, q = rnd(35, 78), G = g.createRadialGradient(x, y, 0, x, y, q); G.addColorStop(0, 'rgba(12,11,11,.36)'); G.addColorStop(1, 'rgba(12,11,11,0)'); g.fillStyle = G; g.fillRect(x - q, y - q, q * 2, q * 2); } });
    const m = mesh(new THREE.PlaneGeometry(19, 9), new THREE.MeshLambertMaterial({ map: burn, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 0, .012, 0, root, false); m.rotation.x = -Math.PI / 2; m.receiveShadow = true;
  }
  { // Camión blindado artesanal al fondo, en la base enemiga. El jefe asoma la cabeza por la escotilla de la torreta
    const g = new THREE.Group(); g.position.set(0, 0, -51); props.add(g);
    const PL = [0x4b443b, 0x57493c, 0x5f5a50, 0x6b4a33, 0x7c4e30, 0x50534f], K = 0x111113, plate = () => pick(PL);
    const b = (c, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => { const q = box(c, w, h, d, x, y, z, g); q.rotation.set(rx, ry, rz); return q; };
    b(0x4b443b, 2.6, 2, 6.1, 0, 1.75, -1.15); b(0x3a352f, 2.3, .3, 8, 0, .68, -.1); b(0x57493c, 1.8, .6, 2.5, 0, 3.05, -.35); // caja, chasis y torreta
    b(0x4f473d, 1.9, 1.1, 2, 0, 1.3, 2.9); b(0x5f5a50, 1.8, .06, 1.95, 0, 1.87, 2.9, .03); // cofre
    for (const s of [-1, 1]) {
      for (let k = 0; k < 7; k++) for (let j = 0; j < 2; j++) b(plate(), .85, .97, .02, s * 1.305, 1.25 + j * .99, -3.75 + k * .87, 0, Math.PI / 2, rnd(-.012, .012)); // placas soldadas
      for (let k = 0; k < 9; k++) b(pick([0x7c4e30, 0x8a5a36, 0x3a352f]), rnd(.25, .6), rnd(.1, .35), .014, s * 1.322, rnd(.95, 2.6), rnd(-3.9, 1.6), 0, Math.PI / 2, rnd(-.3, .3));
      for (let k = 0; k < 5; k++) { const z = -3.55 + k * 1.02; b(0x6d675c, .42, .36, .05, s * 1.33, 2.12, z, 0, Math.PI / 2); b(K, .26, .2, .06, s * 1.337, 2.12, z, 0, Math.PI / 2); b(plate(), .4, .05, .13, s * 1.38, 2.32, z, 0, Math.PI / 2, 0); } // troneras
      for (let k = 0; k < 14; k++) for (const y of [.8, 2.7]) b(0x8a8172, .04, .04, .04, s * 1.32, y, -4.1 + k * .45); // remaches
      for (const y of [.62, .8]) b(0x6d675c, .07, .07, 3.3, s * 1.36, y, .05); for (const z of [-1.4, -.3, .8]) b(0x4b443b, .1, .3, .08, s * 1.33, .72, z); // estribo
      b(0x5f5a50, .52, .06, 1.75, s * 1.12, 1.2, 2.95); b(0x57493c, .5, .06, .6, s * 1.12, 1.08, 3.98, .5); b(0x57493c, .04, .28, 1.7, s * 1.37, 1.08, 2.9); b(plate(), .3, .9, .06, s * 1.12, 1.6, 1.96); // salpicaderas
      b(0x6d675c, .56, .34, .06, s * .62, 2.35, 1.93); b(0x4f9a84, .42, .2, .07, s * .62, 2.35, 1.94); b(plate(), .6, .05, .16, s * .62, 2.55, 1.98, .3); // parabrisas de vidrio blindado
      b(0x6d675c, .4, .3, .05, s * .45, 3.08, .92); b(0x4f9a84, .28, .17, .06, s * .45, 3.08, .93); b(0x6d675c, .5, .28, .05, s * .91, 3.08, -.5, 0, Math.PI / 2); b(K, .34, .14, .06, s * .915, 3.08, -.5, 0, Math.PI / 2);
      for (const [x, y, z] of [[1.12, 2.86, 1.75], [1.12, 2.86, -4], [.78, 3.44, -1.45]]) { b(0x3a352f, .2, .2, .16, s * x, y, z); b(0xf2ead0, .15, .15, .02, s * x, y, z + (z > 0 ? .09 : -.09)); } // faros del techo
      const lamp = cyl(0xf2ead0, .12, .12, .06, s * .82, 1.52, 3.95, g, 14); lamp.rotation.x = Math.PI / 2;
      for (const z of [2.95, -2.05, -3.3]) { const a = cyl(0x2b2723, .56, .56, .42, s * 1.12, .56, z, g, 18), c = cyl(0xa89a80, .34, .34, .44, s * 1.12, .56, z, g, 14), e = cyl(0x5f5a50, .13, .13, .5, s * 1.12, .56, z, g, 8); a.rotation.z = c.rotation.z = e.rotation.z = Math.PI / 2; }
    }
    b(0x3a352f, 1.7, 1.3, .3, 0, 1.42, 4.02); for (let k = 0; k < 6; k++) b(k % 2 ? 0x7c4e30 : 0x6d5a42, 2, .15, .14, 0, .9 + k * .22, 4.22); for (const s of [-1, 1]) b(0x5f5a50, .1, 1.4, .2, s * .98, 1.45, 4.2); // parrilla de vigas
    b(0x6b4a33, 2.75, .42, .3, 0, .78, 4.45); b(0x7c4e30, 2.6, .08, .34, 0, 1.02, 4.46); for (const s of [-1, 1]) b(0x57493c, .12, .5, .9, s * 1.32, .8, 4.05); // ariete
    for (const z of [-4.23]) for (const s of [-1, 1]) { b(plate(), 1.2, 1.8, .03, s * .62, 1.75, z); b(0x8a8172, .06, .3, .06, s * .12, 1.7, z - .03); } // puertas traseras
    const ring = mesh(new THREE.TorusGeometry(.36, .045, 6, 20), C(0x6d675c), 0, 3.37, .45, g); ring.rotation.x = Math.PI / 2; cyl(K, .35, .35, .02, 0, 3.352, .45, g, 20); cyl(0x57493c, .36, .36, .05, 0, 3.39, -.45, g, 20); b(0x8a8172, .3, .04, .06, 0, 3.44, -.45); // escotilla abierta
    solid(0, 0, -52.15, 2.66, 2.75, 6.1, 'metal'); solid(0, 2.75, -51.35, 1.82, .6, 2.5, 'metal'); solid(0, 0, -48.1, 2.7, 1.88, 2, 'metal'); solid(0, 0, -46.75, 2.75, 2.1, .7, 'metal');
  }

  // Letreros sobre la carretera, uno a cada lado del mapa
  for (const z of [-33, 33]) {
    for (const x of [-8.2, 8.2]) { box(0x6f675c, .34, 6.8, .34, x, 3.4, z); solid(x, 0, z, .36, 6.8, .36, 'metal'); }
    for (const y of [5.35, 6.25]) box(0x26262a, 17.4, .16, .2, 0, y, z); box(0x0b4f35, 9.6, 1.9, .12, 0, 5.8, z); for (const x of [-5.1, 5.1]) box(0x5a3325, .7, 2, .2, x, 5.8, z); solid(0, 4.8, z, 10.9, 2, .24, 'metal');
    for (const s of [-1, 1]) sign(9.5, 1.86, 0, 5.8, z + s * .135, s > 0 ? 0 : Math.PI, 0, 1 - 968 / 1024, 1, 1 - 768 / 1024);
  }
  const scenery = bake(props, [], props3); scenery.castShadow = true; root.add(props);
  mesh(merge(signs), surf({ map: atlas }, { d: [.8, .08, .25, .05], rough: .55 }), 0, 0, 0).castShadow = false;

  // Ponchallantas: cuatro puntas de varilla corrugada soldadas, tres apoyadas y una hacia arriba. Son bajos: no estorban al caminar
  {
    const N = 20, L = .25, r = .017, rust = [0x54382a, 0x452e25, 0x5e3d2a].map(c => new THREE.Color(c)), parts = [{ g: new THREE.IcosahedronGeometry(.032, 0), c: new THREE.Color(0x3a3230), m: [.45, .5] }], up = V(0, 1, 0);
    const ribs = isTouch ? 0 : 6, line = [new THREE.Vector2(0, 0), new THREE.Vector2(r, 0)]; for (let i = 0; i < ribs; i++) { const y = (i + .5) / ribs * L; line.push(new THREE.Vector2(r * 1.16, y), new THREE.Vector2(r, y + L / ribs / 2)); } if (!ribs) line.push(new THREE.Vector2(r, L)); line.push(new THREE.Vector2(0, L)); const thin = [];
    for (let i = 0; i < 4; i++) { const a = i * 2.094, d = i < 3 ? V(Math.cos(a) * .943, -.333, Math.sin(a) * .943) : up; const q = new THREE.Quaternion().setFromUnitVectors(up, d); parts.push({ g: new THREE.LatheGeometry(line, 5).applyQuaternion(q), c: pick(rust), m: [.3, .35] }); thin.push({ g: new THREE.CylinderGeometry(r, r, L, 4, 1, true).translate(0, L / 2, 0).applyQuaternion(q) }); }
    const im = new THREE.InstancedMesh(merge(parts), twin(props3), N), o = new THREE.Object3D(), c = new THREE.Color();
    for (let i = 0; i < N; i++) { // uno por tramo, a un lado u otro de la raya y nunca bajo un vehículo
      let x, z, t = 0; do { x = (i % 2 ? 1 : -1) * rnd(.5, 5.3); z = ((i + rnd(.1, .9)) / N - .5) * 102; } while (solids.some(b => b.y0 < .5 && x > b.x0 - .5 && x < b.x1 + .5 && z > b.z0 - .5 && z < b.z1 + .5) && ++t < 40);
      o.position.set(x, L / 3 + .004, z); o.rotation.set(rnd(-.06, .06), rnd(6.283), rnd(-.06, .06)); o.scale.setScalar(t < 40 ? rnd(.9, 1.15) : 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.setScalar(rnd(.8, 1.25)));
    }
    im.receiveShadow = true; im.computeBoundingSphere(); root.add(im); root.userData.spikes = im; im.userData.thin = merge(thin); // su sombra es demasiado fina para el mapa de sombras: se proyecta aparte
  }

  // Vegetación: matas bajas dentro (no tapan a nadie), arbustos y árboles detrás de la barrera
  { const p = [], n = [], ix = []; for (let i = 0; i < 5; i++) { const a = i * 1.257, x = Math.cos(a) * .1, z = Math.sin(a) * .1, tx = Math.cos(a) * .24, tz = Math.sin(a) * .24, k = p.length / 3; p.push(x - z * .3, 0, z + x * .3, x + z * .3, 0, z - x * .3, tx, rnd(.7, 1), tz); for (let q = 0; q < 3; q++) n.push(0, 1, 0); ix.push(k, k + 1, k + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix);
    const Z = 7, N = isTouch ? 160 : 600, mat = surf({ color: 0xffffff, side: THREE.DoubleSide }, { leaf: true }), o = new THREE.Object3D(), c = new THREE.Color();
    for (let t = 0; t < Z; t++) { const im = new THREE.InstancedMesh(g, mat, N), z0 = -HZ - 4, dz = (HZ * 2 + 8) / Z; for (let i = 0; i < N; i++) { const out = i % 4 === 0, x = pick([-1, 1]) * (out ? rnd(HX + .4, HX + 7) : rnd(SH + .15, HX - .1)), k = out ? rnd(.4, .9) : rnd(.13, .3); o.position.set(x, 0, z0 + (t + Math.random()) * dz); o.rotation.y = rnd(6.28); o.scale.set(k * 1.3, k, k * 1.3); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.setHSL(rnd(.17, .26), rnd(.28, .45), rnd(.2, .36))); }
    im.receiveShadow = true; im.computeBoundingSphere(); root.add(im); } }
  const green = [0x7f9a4e, 0x93a85a, 0x718c45, 0xa5b063, 0x6a8442].map(c => new THREE.Color(c)), bark = new THREE.Color(0x5b4330), veg = [], v = V();
  const crowns = [], bush = (x, y, z, r, f = .8) => { veg.push({ g: new THREE.IcosahedronGeometry(r * .62, 1).scale(1, f, 1).translate(x, y, z), c: DEEP }); crowns.push([x, y, z, r * 1.08, f, pick(green), isTouch ? 26 : 62]); };
  const tree = (x, z, k) => { veg.push({ g: new THREE.CylinderGeometry(.13 * k, .24 * k, 2.6 * k, 7).translate(x, 1.3 * k, z), c: bark }); for (let i = 0; i < 4; i++) { const a = i * 1.57 + rnd(.8); bush(x + Math.cos(a) * 1.15 * k, rnd(2.7, 3.4) * k, z + Math.sin(a) * 1.15 * k, rnd(1.05, 1.4) * k, .72); } bush(x, 3.9 * k, z, 1.3 * k, .75); };
  for (const s of [-1, 1]) {
    for (let i = 0; i < 24; i++) bush(s * rnd(HX + 1.8, HX + 5), .3, (i / 23 - .5) * 128 + rnd(-2, 2), rnd(.7, 1.5));
    for (let i = 0; i < 11; i++) tree(s * rnd(HX + 5, HX + 13), (i / 10 - .5) * 136 + rnd(-4, 4), rnd(.9, 1.7));
    for (let i = 0; i < 7; i++) { bush(rnd(SH + 1, HX + 8) * pick([-1, 1]), .3, s * rnd(HZ + 2, HZ + 9), rnd(.8, 1.4)); tree(pick([-1, 1]) * rnd(9, 26), s * rnd(HZ + 8, HZ + 46), rnd(1, 1.8)); }
  }
  together(scenery, [merge(veg)], 18); zones(canopy(crowns, 1.15), 22);

  MAPS.carretera = addMap({ name: 'México', street: true, boss: V(0, 3.35 - 1.45, -50.55), // el jefe: solo la cabeza sobresale
     sun: 62, orbit: [21, 13, 48], shot: [7.5, 6.2, 53, -1, 1.5, 18],
    ground: x => Math.abs(x) < SH ? 'stone' : 'grass', lanes: [-13.4, -8, 8, 13.4], cols: [-13.4, -8, 8, 13.4], mid: x => x, push: s => V(rnd(-12, 12), 0, -s * 51), roam: () => V(pick([-13.4, -7.6, 0, 7.6, 13.4]), 0, rnd(-51, 51)) });
};

// ---------- Mapa 3: favela de Brasil ----------
// Calle larga como la de México, con casas vacías de uno y dos pisos a cada lado. Todo se sube: escalera adentro, azotea, puentes
// y ventanas salientes con reja. Simétrico por giro. Las medidas caen en la rejilla de 1 m para que las CPU también quepan
BUILD.brasil = () => {
  root = new THREE.Group(); root.visible = false; scene.add(root); solids = []; HX = 16; HZ = 56;
  const props = new THREE.Group(), cols = {}, STEEL = [0x3c4046, 0x8d9298, 0x2f6f9f, 0x5b6066], C = c => cols[c] ||= STEEL.includes(c) ? flat(c, { metalness: .6, roughness: .45 }) : flat(c, { roughness: .8 });
  const box = (c, w, h, d, x, y, z, p = props) => mesh(Math.min(w, h, d) < .05 || isTouch && Math.max(w, h, d) < .6 ? new THREE.BoxGeometry(w, h, d) : boxG(w, h, d), C(c), x, y, z, p);
  const cyl = (c, a, b, h, x, y, z, p = props, n = 12) => mesh(new THREE.CylinderGeometry(a, b, h, n), C(c), x, y, z, p);
  const CUT = 4.9, FH = 3.2, TH = .2; // frente de las casas, altura de piso a piso y grueso de losa

  // --- Texturas: ladrillo hueco a la vista, aplanado pintado y desgastado, y piso de la calle
  const brick = tex(HD ? 1024 : 512, (g, s) => {
    g.fillStyle = '#9b9186'; g.fillRect(0, 0, s, s); const R = 10, N = 5, h = s / R, w = s / N, j = s / 130;
    for (let r = 0; r < R; r++) for (let i = -1; i < N; i++) {
      const x = i * w + (r % 2 ? w / 2 : 0), c = pick(['#a8684a', '#b27352', '#9c5d42', '#ad6a4a', '#b87e5e', '#96573c']);
      for (const X of i < 0 ? [x, x + s] : [x]) { g.fillStyle = c; g.fillRect(X + j, r * h + j, w - j * 2, h - j * 2); g.fillStyle = 'rgba(70,26,12,.28)'; for (let k = 1; k < 4; k++) g.fillRect(X + j, r * h + k * h / 4, w - j * 2, j * .7); g.fillStyle = 'rgba(255,214,180,.16)'; g.fillRect(X + j, r * h + j, w - j * 2, j); }
    }
    blots(g, s, 26, ['70,46,34', '196,170,150', '60,54,48'], s * .05, s * .2, .2); speckle(g, s, 5000, ['#7e4128', '#d78d62', '#8d8377'], s / 260);
  });
  const plaster = tex(512, (g, s) => { // claro: el color lo pone cada casa
    g.fillStyle = '#e9e6e0'; g.fillRect(0, 0, s, s); blots(g, s, 46, ['150,142,130', '255,255,255', '120,112,102'], 20, 110, .2); speckle(g, s, 5000, ['#cfcac0', '#ffffff', '#a59f94'], 2.6);
    for (let i = 0; i < 26; i++) { const x = rnd(s), w = rnd(3, 14), l = rnd(.2, .8) * s, G = g.createLinearGradient(0, 0, 0, l); G.addColorStop(0, `rgba(70,62,52,${rnd(.08, .22)})`); G.addColorStop(1, 'rgba(70,62,52,0)'); g.fillStyle = G; g.fillRect(x, 0, w, l); }
    for (let i = 0; i < 9; i++) { // pintura descascarada: asoma el cemento
      const x = rnd(40, s - 40), y = rnd(40, s - 40), R = rnd(8, 30), P = new Path2D(); for (let k = 0; k < 26; k++) { const a = k / 26 * 6.283, q = R * rnd(.55, 1.1); P[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q * 1.5, y + Math.sin(a) * q); } P.closePath();
      g.fillStyle = `rgba(${pick(['128,122,114', '150,144,134'])},${rnd(.35, .6)})`; g.fill(P); g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 1; g.stroke(P);
    }
    g.strokeStyle = 'rgba(70,64,56,.4)'; for (let i = 0; i < 6; i++) { let x = rnd(s), y = rnd(s); g.lineWidth = rnd(.7, 1.6); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 10; k++) g.lineTo(x += rnd(-16, 16), y += rnd(4, 20)); g.stroke(); }
  });
  const street = tex(1024, (g, s) => { // 32 m de ancho: cemento parchado a los lados y asfalto viejo en el centro
    const X = m => (m + HX) / (2 * HX) * s; g.fillStyle = '#8d877c'; g.fillRect(0, 0, s, s); blots(g, s, 90, ['110,104,94', '160,152,138', '92,84,72', '128,110,86'], 14, 70, .3); speckle(g, s, 22000, ['#6f695f', '#aaa396', '#7c7467'], 2.2);
    g.strokeStyle = 'rgba(62,57,50,.5)'; g.lineWidth = 1.4; for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(0, i * s / 8 + 2); g.lineTo(s, i * s / 8 + 2); g.stroke(); }
    g.fillStyle = '#595856'; g.fillRect(X(-3.9), 0, X(3.9) - X(-3.9), s); g.save(); g.beginPath(); g.rect(X(-3.9), 0, X(3.9) - X(-3.9), s); g.clip(); blots(g, s, 60, ['38,38,40', '120,114,104', '96,84,68'], 16, 60, .26); speckle(g, s, 30000, ['#3c3c3e', '#7d7a74', '#4c4b4b'], 2);
    for (let i = 0; i < 9; i++) { g.fillStyle = pick(['rgba(40,40,42,.55)', 'rgba(118,110,98,.5)']); g.fillRect(rnd(X(-3.6), X(2.4)), rnd(s * .9), rnd(20, 60), rnd(24, 90)); } g.restore();
    g.fillStyle = '#a7a196'; for (const m of [-4.05, 3.9]) g.fillRect(X(m), 0, X(.15) - X(0), s); g.strokeStyle = 'rgba(30,30,32,.5)'; for (let i = 0; i < 9; i++) { let x = rnd(s), y = rnd(s * .6); g.lineWidth = rnd(.8, 1.6); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) g.lineTo(x += rnd(-14, 14), y += rnd(6, 24)); g.stroke(); }
  });
  const earth = tex(512, (g, s) => { g.fillStyle = '#6a5a3c'; g.fillRect(0, 0, s, s); blots(g, s, 60, ['74,92,40', '122,100,66', '58,72,32', '96,78,52'], 20, 90, .4); speckle(g, s, 9000, ['#4d6a2a', '#8d7a54', '#7b8a46', '#54462f'], 3); });
  const ao = contact(), plane = (map, w, l, x, z, tw, ground, o) => { const g = new THREE.PlaneGeometry(w, l), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * w / tw, uv.getY(i) * l / tw); const m = mesh(g, surf({ map }, { ground, ...o }), x, 0, z); m.rotation.x = -Math.PI / 2; m.castShadow = false; m.renderOrder = 5; };
  plane(street, HX * 2, HZ * 2, 0, 0, HX * 2, ao, { d: [.9, .3, .4, .35], bump: 2, rough: .92 });
  for (const s of [-1, 1]) { plane(earth, 480, 1000, s * (HX + 240), 0, 6, null, { d: [.35, .2, .6, .3], bump: 1.6, rough: 1 }); plane(earth, HX * 2, 440, 0, s * (HZ + 220), 6, null, { d: [.35, .2, .6, .3], bump: 1.6, rough: 1 }); }

  // --- Muros y losas: cajas que chocan, con la textura alineada a las coordenadas del mapa para que las piezas casen
  const raw = [], paint = [], slabs = [], white = new THREE.Color(1, 1, 1), lean = (x0, y0, z0, x1, y1, z1, tile) => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < 24; i++) { const a = i >> 3, x = p.getX(i), y = p.getY(i), z = p.getZ(i); uv.setXY(i, (a === 0 ? z : x) / tile, (a === 1 ? z : y) / tile); } return g;
  };
  const put = (c, ax, a0, a1, y0, y1, z0, z1, kind = 'stone') => { // c: null ladrillo, 'slab' concreto o un color; ax: 1 o -1 refleja en x
    const x0 = Math.min(a0 * ax, a1 * ax), x1 = Math.max(a0 * ax, a1 * ax); [z0, z1] = [Math.min(z0, z1), Math.max(z0, z1)]; if (x1 - x0 < .01 || y1 - y0 < .01 || z1 - z0 < .01) return;
    solids.push({ x0, x1, y0, y1, z0, z1, kind, wall: true }); (c === 'slab' ? slabs : c ? paint : raw).push({ g: lean(x0, y0, z0, x1, y1, z1, c === 'slab' ? 3.7 : c ? 3.4 : 1.7), c: c === 'slab' ? undefined : c || white });
  };
  const fence = (s, a0, a1, y0, y1, z0, z1) => solids.push({ x0: Math.min(a0 * s, a1 * s), x1: Math.max(a0 * s, a1 * s), y0, y1, z0: Math.min(z0, z1), z1: Math.max(z0, z1), kind: 'gap' }); // para a las personas, no a las balas
  const BAR = 0x3c4046, steel = [], rod = (w, h, d, x, y, z, c = BAR) => steel.push({ g: new THREE.BoxGeometry(w, h, d).translate(x, y, z), c: C(c).color, m: [.5, .55] });
  const grille = (x0, x1, y0, y1, z0, z1, gap = .15, t = .024) => { // reja: barrotes y dos travesaños, entre dos esquinas
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / gap)), ax = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    for (let i = 0; i <= n; i++) rod(t, y1 - y0, t, x0 + (x1 - x0) * i / n, (y0 + y1) / 2, z0 + (z1 - z0) * i / n);
    for (const y of [y0 + .03, y1 - .03]) rod(ax ? L : .04, .04, ax ? .04 : L, (x0 + x1) / 2, y, (z0 + z1) / 2);
  };
  // Muro con huecos. along 'z': el muro corre en z a la altura x = at; along 'x': corre en x a la altura z = at. ops: [centro, ancho, desde, hasta]
  const wall = (c, s, along, at, a0, a1, y, h, ops = []) => {
    const P = (p, q, u, v) => along === 'z' ? put(c, s, at - .1, at + .1, u, v, p, q) : put(c, s, p, q, u, v, at - .1, at + .1); let a = a0;
    for (const [m, w, lo, hi] of [...ops].sort((p, q) => p[0] - q[0])) { P(a, m - w / 2, y, y + h); P(m - w / 2, m + w / 2, y, y + lo); P(m - w / 2, m + w / 2, y + hi, y + h); a = m + w / 2; } P(a, a1, y, y + h);
  };
  // Ventana saliente: se entra en ella y se ve la calle entera a los dos lados. Solo la del segundo piso lleva reja
  const posts = [], bulbs = [];
  const bay = (s, z, y, c) => {
    const X = CUT - .88, a = z - .92, b = z + .92, H = 2.15, M = .5; // M: antepecho macizo; arriba, solo barrotes
    if (y) put('slab', s, X - .06, CUT, y - .14, y, a - .06, b + .06); put(c, s, X - .06, X, y, y + M, a - .06, b + .06); put(c, s, X, CUT, y, y + M, a - .06, a); put(c, s, X, CUT, y, y + M, b, b + .06);
    put('slab', s, X - .14, CUT, y + H, y + H + .09, a - .14, b + .14); posts.push(V(4.5 * s, y, z)); if (!y) return; const x = (X - .03) * s, w = CUT * s;
    grille(x, x, y + M, y + H, a - .03, b + .03, .2, .02); grille(x, w, y + M, y + H, a - .03, a - .03, .2, .02); grille(x, w, y + M, y + H, b + .03, b + .03, .2, .02); for (const k of [1, 1.95]) { rod(.03, .03, b - a, x, y + k, z); for (const e of [a - .03, b + .03]) rod(CUT - X, .03, .03, (x + w) / 2, y + k, e); }
    fence(s, X - .06, X, y + M, y + H, a - .06, b + .06); fence(s, X, CUT, y + M, y + H, a - .06, a); fence(s, X, CUT, y + M, y + H, b, b + .06);
  };

  // --- Casa: x de 4.9 a 12.1 y 12 m de largo. f: hacia dónde sube la escalera
  const BX = 8.5, X1 = 12, LEN = 6, RUN = .34, N = 10, UP = FH / N; // BX: por dónde cruzan los puentes
  const house = (s, zc, n, f, c0, c1, { ends = [], cross = null }) => { // ends: lados (±1) con puente al vecino; cross: [piso, z] de un puente sobre la calle
    const Z = w => zc + f * w, A = -2, B = A + RUN * (N - 1);
    for (let k = 0; k < n; k++) {
      const y = k * FH, h = FH - TH, c = k ? c1 : c0, front = [], back = [], e = { [-1]: [], 1: [] };
      if (!k) { front.push([Z(-3.5), 1.3, 0, 2.25], [Z(2.5), 1.84, 0, 2.15]); bay(s, Z(2.5), 0, c); back.push([Z(4.5), 1.3, 0, 2.25], [Z(-4), 1.3, .95, 2.1]); for (const q of [-1, 1]) { e[q].push([7.5, 1.5, .95, 2.1]); } }
      else { for (const w of [-3.5, 2.5]) { front.push([Z(w), 1.84, 0, 2.15]); bay(s, Z(w), y, c); } back.push([Z(3.5), 1.5, .95, 2.1]); for (const q of ends) e[q].push([BX, 1.3, 0, 2.25]); }
      wall(c, s, 'z', 5, zc - LEN - .1, zc + LEN + .1, y, h, front); wall(c, s, 'z', X1, zc - LEN - .1, zc + LEN + .1, y, h, back); for (const q of [-1, 1]) wall(c, s, 'x', zc + q * LEN, 5.1, X1 - .1, y, h, e[q]);
      // Losa con el hueco de la escalera
      const t = y + FH, x0 = CUT, x1 = X1 + .1, hx0 = 10.86, hx1 = 11.9; put('slab', s, x0, hx0, t - TH, t, zc - LEN - .1, zc + LEN + .1); put('slab', s, hx1, x1, t - TH, t, zc - LEN - .1, zc + LEN + .1); put('slab', s, hx0, hx1, t - TH, t, Z(-LEN - .1), Z(A)); put('slab', s, hx0, hx1, t - TH, t, Z(B), Z(LEN + .1));
      for (let i = 1; i < N; i++) put('slab', s, 10.9, 11.9, k ? y + i * UP - .24 : 0, y + i * UP, Z(A + (i - 1) * RUN), Z(A + i * RUN));
      bulbs.push([8 * s, y + 2.78, zc]); box(0x1c1c1f, .02, .2, .02, 8 * s, y + 2.9, zc); box(0xfff0c4, .09, .12, .09, 8 * s, y + 2.78, zc);
    }
    // Azotea: pretil, tinaco azul, varillas para el piso que nunca se construyó, antena y tendedero
    const y = n * FH, P = 1.12, top = n > 1 ? c1 : c0, gate = (q, m) => [m, 1.5, 0, P];
    wall(top, s, 'z', 5, zc - LEN - .1, zc + LEN + .1, y, P, cross && cross[0] === n ? [gate(0, cross[1])] : []); wall(top, s, 'z', X1, zc - LEN - .1, zc + LEN + .1, y, P);
    for (const q of [-1, 1]) wall(top, s, 'x', zc + q * LEN, 5.1, X1 - .1, y, P, n === 1 && ends.includes(q) ? [gate(q, BX)] : []);
    put(top, s, 10.66, 10.8, y, y + P, Z(A - .1), Z(B)); put(top, s, 10.66, 11.9, y, y + P, Z(A - .1), Z(A - .24));
    { const w = Z(-4.7), x = 11.1 * s; solid(x, y, w, 1.3, 1.5, 1.3, 'metal'); for (const a of [-.45, .45]) for (const b of [-.45, .45]) box(0x8f877a, .16, .4, .16, x + a, y + .2, w + b); cyl(0x2f6fb0, .64, .52, .95, x, y + .9, w, props, 18); cyl(0x275f99, .68, .68, .08, x, y + 1.4, w, props, 18); cyl(0x2f6fb0, .2, .62, .1, x, y + 1.48, w, props, 18); }
    for (const a of [5, X1]) for (const q of [-1, 1]) for (const [i, j] of [[-.05, -.05], [.05, .05], [.05, -.05]]) rod(.014, rnd(.5, .9), .014, a * s + i, y + P + .3, zc + q * LEN + j, 0x7a4a30);
    { const x = 10.1 * s, w = Z(4.9); cyl(0x8d9298, .025, .025, 1.1, x, y + .55, w, props, 6); const d = cyl(0xd9dbdd, .42, .1, .14, x, y + 1.15, w, props, 16); d.rotation.set(.9, 0, s * .5); }
    { const x = 6.4 * s, a = Z(3.2), b = Z(5.4), m = (a + b) / 2; for (const w of [a, b]) cyl(0x6b4a30, .03, .03, 2, x, y + 1, w, props, 6); box(0xd8d8d8, .012, .012, 2.2, x, y + 1.92, m); for (let i = 0; i < 4; i++) box([0xf2d32c, 0x1f9a4a, 0xf1f0ea, 0x2b62b8, 0xd2453a][(i + (zc + 40 | 0)) % 5], .02, rnd(.5, .75), .4, x, y + 1.6, a + (b - a) * (i + .5) / 4); } // ropa: solo se ve
    for (const a of [-4.6, 0, 4.6]) box(0x9a948a, .24, n * FH, .24, 4.96 * s, n * FH / 2, zc + a * 1.326); // castillos de concreto en la fachada
    posts.push(V(5.5 * s, y, zc + 3), V(5.5 * s, y, zc - 3), V(8.5 * s, y, Z(-4)));
  };
  const K = c => new THREE.Color(c), HUES = [[0x3fa7a0, null], [0xe2b23a, null], [0xd9694f, 0xf0e3c4], [0x6f9fd8, null], [0xe58fa6, null], [0x7cb35c, null], [0xe9dcc0, 0x3f7fb0], [0xcf7f3a, null], [0x8d78b8, 0xe7c04f], [0xd8d2c4, null]];
  const row = [-36, -18, 0, 18, 36], LV = [1, 2, 1, 2, 1], HIGH = 18.5;
  for (const s of [1, -1]) row.forEach((z, i) => {
    const [a, b] = HUES[i + (s < 0 ? 5 : 0)], f = (i % 2 ? 1 : -1) * s, n = LV[i], ends = [-1, 1].filter(q => row[i + q] !== undefined), cross = !i || i === 4 ? null : n > 1 ? [2, Math.sign(z) * HIGH] : [1, .5];
    house(s, z, n, f, s > 0 && i === 2 ? null : K(a), b ? K(b) : null, { ends, cross });
  });
  // --- Puentes de tablones sin barandal: entre vecinos (del techo de una al segundo piso de la otra) y sobre la calle
  const plank = (x0, x1, y, z0, z1) => {
    solids.push({ x0, x1, y0: y - .12, y1: y, z0, z1, kind: 'wood' }); const ax = x1 - x0 > z1 - z0, L = ax ? x1 - x0 : z1 - z0, n = Math.round(L / .3), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (let i = 0; i < n; i++) { const t = (i + .5) / n * L, c = pick([0x8a6a48, 0x7a5c3e, 0x94754f, 0x6d5238]); ax ? box(c, L / n - .025, .06, z1 - z0, x0 + t, y - .03, cz) : box(c, x1 - x0, .06, L / n - .025, cx, y - .03, z0 + t); }
    for (const q of [-1, 1]) ax ? box(0x4a3626, L, .1, .12, cx, y - .1, cz + q * (z1 - z0) * .36) : box(0x4a3626, .12, .1, L, cx + q * (x1 - x0) * .36, y - .1, cz);
  };
  for (const s of [-1, 1]) for (const z of [-27, -9, 9, 27]) plank(s * BX - .74, s * BX + .74, FH, z - 2.9, z + 2.9);
  plank(-CUT, CUT, FH, .5 - .74, .5 + .74); for (const s of [-1, 1]) plank(-CUT, CUT, FH * 2, s * HIGH - .74, s * HIGH + .74);

  // --- En la calle y los callejones: coberturas
  // Blindado 6x6 de la policía, atravesado en la salida de cada base. El casco lleva su pintura en una textura: costados, frente y lámina lisa
  const livery = tex(1024, (g, s) => {
    const K = '#1d1f23', G = '#7f858b', W = '#d9dad6', poly = (c, l) => { g.fillStyle = c; g.beginPath(); l.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.fill(); }, F = 'px "Arial Black", Impact, Arial, sans-serif';
    g.fillStyle = K; g.fillRect(0, 0, s, s);
    for (const B of [0, 1]) { // costados de 1024x300; el segundo es el izquierdo, con el frente al otro lado
      g.save(); g.beginPath(); g.rect(0, B * 300, s, 300); g.clip(); g.translate(0, B * 300); g.save(); if (B) { g.translate(s, 0); g.scale(-1, 1); }
      poly(G, [[0, 60], [120, 40], [190, 130], [330, 120], [300, 210], [120, 190], [0, 200]]); poly(W, [[150, 0], [470, 0], [560, 90], [700, 110], [820, 190], [640, 175], [480, 150], [330, 130], [250, 60]]); poly(G, [[470, 0], [700, 0], [820, 120], [700, 110], [560, 90]]); poly(K, [[560, 0], [640, 0], [690, 60], [610, 55]]);
      for (const [x, y, w, h] of [[500, 90, 74, 150], [205, 80, 60, 64]]) { g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 3; g.strokeRect(x, y, w, h); g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 2; g.strokeRect(x + 3, y + 3, w, h); } // puerta y trampilla
      g.fillStyle = 'rgba(0,0,0,.5)'; for (let x = 20; x < s; x += 34) { g.beginPath(); g.arc(x, 288, 3, 0, 7); g.fill(); } g.restore();
      g.fillStyle = '#eceae4'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = '700 24' + F; g.fillText('2404', B ? 950 : 74, 222); g.restore();
    }
    blots(g, s, 30, ['120,108,90', '20,20,22', '150,140,122'], 20, 90, .13); g.fillStyle = 'rgba(122,106,82,.16)'; for (const y of [270, 570]) g.fillRect(0, y, s, 30); speckle(g, s, 2600, ['#0e0f11', '#a8a69e'], 2.4);
  });
  const hulls = [], rides = new THREE.Group(), armored = (x, z, turn) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = turn ? Math.PI : 0; rides.add(g); g.updateMatrix(); const K = 0x1b1d21, D = 0x0f1012, GR = 0x6f757b, ST = 0x3c4046, GL = 0x26323c;
    // Perfil (largo, alto) extruido a lo ancho; arriba de `bend` los costados se meten
    const hull = (pts, w, bend = 9, k = 0) => {
      const S = new THREE.Shape(); pts.forEach(([a, b], i) => S[i ? 'lineTo' : 'moveTo'](a, b)); const q = new THREE.ExtrudeGeometry(S, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).toNonIndexed(), P = q.attributes.position, uv = q.attributes.uv;
      for (let i = 0; i < P.count; i++) P.setZ(i, P.getZ(i) * (1 - Math.max(0, P.getY(i) - bend) * k)); q.computeVertexNormals(); const N = q.attributes.normal;
      for (let i = 0; i < P.count; i++) { const X = P.getX(i), Y = P.getY(i), Z = P.getZ(i), u = (X + 3.1) / 6.2, v = (Y - 1.05) / 1.0; // v: 0 abajo del costado, 1 arriba
        if (Math.abs(N.getZ(i)) > .6 && w === 2.5) Z > 0 ? uv.setXY(i, u, 1 - (1 - v) * 300 / 1024) : uv.setXY(i, 1 - u, 1 - (300 + (1 - v) * 300) / 1024); // costados
        else if (N.getX(i) > .45 && N.getY(i) < 0 && w > 2) uv.setXY(i, (.5 - Z / 2.5) * 600 / 1024, 1 - (620 + (1.55 - Y) / .95 * 260) / 1024); else uv.setXY(i, .7 + (X + 3) * .045, .05 + (Z + 1.5) * .1); }
      hulls.push({ g: q.applyMatrix4(g.matrix) });
    };
    hull([[-3.05, 1.1], [2.3, 1.1], [3.1, 1.5], [3.1, 1.58], [1.75, 1.93], [1.2, 2.03], [-2.85, 2.03]], 2.5, 1.35, .24); hull([[2.18, .6], [2.36, .6], [3.1, 1.5], [2.18, 1.3]], 2.46); hull([[-2.8, .55], [2.3, .55], [2.3, 1.15], [-2.95, 1.15]], 1.5);
    // Seis ruedas con tacos
    for (const s of [-1, 1]) for (const a of [-2.12, -.82, 1.5]) {
      const y = .58, o = (c, r, l, d, n = 22) => { const q = cyl(c, r, r, l, a, y, s * d, g, n); q.rotation.x = Math.PI / 2; }; o(0x151517, .56, .34, 1.03); o(0x202226, .36, .36, 1.035); o(D, .27, .37, 1.04); o(0x44494f, .12, .44, 1.04, 10);
      const lug = isTouch ? 10 : 20; for (let k = 0; k < lug; k++) { const t = k / lug * 6.2832; for (const e of [-1, 1]) { const q = box(0x1b1b1d, .11, .05, .16, a + Math.sin(t + e * .07) * .565, y + Math.cos(t + e * .07) * .565, s * 1.03 + e * .085, g); q.rotation.z = -t; } }
      for (let k = 0; k < 8; k++) { const t = k / 8 * 6.2832; box(0x5b6066, .035, .035, .03, a + Math.sin(t) * .19, y + Math.cos(t) * .19, s * 1.235, g); } box(D, .5, .1, .5, a, .62, s * .7, g);
    }
    for (const s of [-1, 1]) {
      for (let k = 0; k < 6; k++) box(GR, .74, .022, .05, 1.28, 1.42 + k * .045, s * (1.235 - k * .01), g); box(D, .78, .3, .02, 1.28, 1.53, s * 1.205, g); // rejilla del motor
      for (const a of [-2.5, -2.05, -1.6, -1.15]) { const q = cyl(ST, .075, .075, .06, a, 1.8, s * 1.13, g, 10); q.rotation.x = Math.PI / 2 - s * .24; box(D, .16, .025, .03, a + .04, 1.72, s * 1.165, g).rotation.z = -.5; } // troneras
      for (const [a, b] of [[.33, 1.75], [.33, 1.3]]) box(ST, .09, .05, .06, a, b, s * 1.22, g); box(D, .05, .2, .05, .02, 1.52, s * 1.225, g); // bisagras y manija de la puerta
      cyl(0x6f757b, .1, .1, .02, 2.72, 1.53, s * .97, g); for (const e of [-.15, .13]) { const q = cyl(0xfdf3d2, .085, .085, .05, 2.985, 1.335, s * (.9 + e), g, 14); q.rotation.z = .88; const r = cyl(D, .115, .115, .04, 2.965, 1.345, s * (.9 + e), g, 14); r.rotation.z = .88; } // faros hundidos
      box(D, .34, .05, .06, 2.15, 1.9, s * .82, g); box(ST, .05, .26, .04, 1.95, 2.02, s * 1.08, g); box(D, .05, .2, .2, 1.95, 2.22, s * 1.12, g); box(0xb01e1a, .04, .09, .16, -3.02, 1.28, s * 1.05, g); cyl(D, .05, .05, .16, 2.75, .92, s * .6, g, 8).rotation.z = Math.PI / 2; // espejos, calaveras y ganchos
    }
    { const q = cyl(D, .15, .15, 1.15, -.1, 1.99, 1.13, g, 16); q.rotation.z = Math.PI / 2; for (const a of [-.55, .35]) { const r = cyl(ST, .165, .165, .05, a, 1.99, 1.13, g, 16); r.rotation.z = Math.PI / 2; } const t = cyl(D, .06, .06, .4, -.82, 2.02, 1.13, g, 10); t.rotation.z = 1.2; } // escape
    { const q = box(K, 1.32, .045, 2.1, 2.42, 1.795, 0, g); q.rotation.z = -.253; for (const a of [-.7, 0, .7]) box(ST, 1.2, .03, .05, 2.42, 1.825, a, g).rotation.z = -.253; } // tapa del cofre
    // Cabina blindada con vidrios
    box(K, 1.1, .1, 1.3, .95, 2.07, -.35, g); box(K, .98, .5, 1.14, .95, 2.33, -.35, g); box(0xc9cbc8, 1.06, .07, 1.22, .95, 2.61, -.35, g); for (const e of [-.3, .3]) box(GL, .03, .3, .46, 1.445, 2.36, -.35 + e, g); for (const s of [-1, 1]) for (const e of [-.24, .24]) box(GL, .38, .3, .03, .95 + e, 2.36, -.35 + s * .575, g); box(GL, .03, .26, .5, .455, 2.37, -.35, g);
    // Escotilla del tirador: escudo y ametralladora
    cyl(D, .46, .5, .12, -.45, 2.08, .1, g, 18); cyl(ST, .4, .4, .04, -.45, 2.15, .1, g, 18); for (const e of [-.24, .24]) { const q = box(K, .05, .44, .36, .02, 2.36, .1 + e, g); q.rotation.y = e * 1.1; }
    { const m = new THREE.Group(); m.position.set(-.1, 2.5, .1); m.rotation.z = .14; g.add(m); box(D, .55, .11, .09, 0, 0, 0, m); const a = cyl(D, .022, .022, .75, .6, .01, 0, m, 8), b = cyl(ST, .038, .038, .34, .42, .01, 0, m, 8), c = cyl(D, .035, .035, .1, .98, .01, 0, m, 8); a.rotation.z = b.rotation.z = c.rotation.z = Math.PI / 2; box(0x4d5238, .18, .16, .13, .02, -.06, .13, m); box(D, .05, .12, .05, -.28, -.08, 0, m); cyl(ST, .03, .03, .34, -.02, -.2, 0, m, 8); }
    for (const [a, b] of [[-1.6, -.5], [-1.6, .5]]) { box(K, .74, .06, .7, a, 2.06, b, g); box(ST, .1, .05, .16, a + .2, 2.11, b, g); } for (const a of [-2.35, -2.35]) { cyl(D, .2, .2, .07, a, 2.06, 0, g, 14); } cyl(D, .008, .012, 1.5, -2.6, 2.75, -.7, g, 5); // escotillas y antena
    for (let k = 0; k < 4; k++) { const q = cyl(D, .05, .05, .22, .35, 2.14, .62 + k * .12, g, 8); q.rotation.z = -.9; } // lanzahumos
    const d = turn ? -1 : 1; solid(x, 0, z, 6.1, 2.03, 2.5, 'metal'); solid(x + .95 * d, 2.03, z - .35 * d, 1.06, .62, 1.22, 'metal');
  };
  const skip = (x, z) => { const Y = 0xd99a1e; for (const q of [-1, 1]) { const a = box(Y, 1.7, 1.15, .07, x, .66, z + q * 1.45); a.rotation.x = q * .1; box(Y, .07, 1.15, 2.9, x + q * .84, .66, z); box(0xa87512, .12, .1, 3.05, x + q * .86, 1.22, z); for (const k of [-.9, 0, .9]) box(0xa87512, .07, 1, .1, x + q * .9, .66, z + k); } box(0x6d665c, 1.55, .5, 2.7, x, .7, z); for (let i = 0; i < 16; i++) { const q = box(pick([0x9a9388, 0xb5603a, 0x7d766b]), rnd(.15, .45), rnd(.1, .25), rnd(.15, .4), x + rnd(-.6, .6), rnd(.95, 1.15), z + rnd(-1.15, 1.15)); q.rotation.set(rnd(-.4, .4), rnd(3), rnd(-.4, .4)); } solid(x, 0, z, 1.8, 1.25, 3.05, 'metal'); };
  const bricks = (x, z, w, d, h) => { solids.push({ x0: x - w / 2, x1: x + w / 2, y0: 0, y1: h, z0: z - d / 2, z1: z + d / 2, kind: 'stone' }); raw.push({ g: lean(x - w / 2, .12, z - d / 2, x + w / 2, h, z + d / 2, 1.3), c: white }); box(0x8a6a48, w + .08, .12, d + .08, x, .06, z); };
  const pipes = (x, z) => { for (const [a, y] of [[-.56, .55], [.56, .55], [0, 1.5]]) { const g = new THREE.LatheGeometry([[.42, -1.1], [.55, -1.1], [.55, 1.1], [.42, 1.1], [.42, -1.1]].map(q => new THREE.Vector2(...q)), 20); mesh(g, C(0xa39d92), x + a, y, z, props).rotation.x = Math.PI / 2; } solid(x, 0, z, 2.2, 1.1, 2.2, 'stone'); solid(x, 1.1, z, 1.1, .92, 2.2, 'stone'); };
  const drums = (x, z) => { for (const [a, b, c] of [[-.32, 0, 0x2b62b8], [.32, .1, 0x1f7a44], [0, -.52, 0xb33a2a]]) { cyl(c, .29, .29, .9, x + a, .45, z + b, props, 14); for (const y of [.3, .6, .88]) cyl(c, .305, .305, .03, x + a, y, z + b, props, 14); } solid(x, 0, z - .2, 1.25, .92, 1.15, 'metal'); };
  for (const s of [-1, 1]) {
    skip(-s * 2.5, s * 29.5); bricks(s * 2.6, s * 24, 1.6, 1.1, 1.3); bricks(-s * 2.9, s * 11, 1.3, 1.5, 1.45); pipes(s * 2.4, s * 8.5); bricks(s * .2, s * 36.5, 2, 1, 1.25); drums(-s * .3, s * 16.5); drums(s * 3.2, s * 33.5);
    for (const q of [-1, 1]) { bricks(q * 13.2, s * (q * s > 0 ? 9.5 : 27.5), 1.5, 1, 1.35); bricks(q * 14.9, s * (q * s > 0 ? 36.5 : 18.5), 1.5, 1, 1.35); drums(q * 14.7, s * (q * s > 0 ? 22 : 3.5)); drums(q * 9.2, s * 45.4); bricks(q * 7, s * (q * s > 0 ? 27 : 9), 1.4, 1, 1.3); }
  }
  armored(.6, 45.5, false); // solo en la salida de los Aliados
  drums(3.3, .2); drums(-3.3, -.2);

  // --- Reja perimetral: zócalo de concreto, postes y barrotes con punta. Encima, un tope invisible
  for (const s of [-1, 1]) {
    put('slab', 1, s * HX, s * (HX + .2), 0, .45, -HZ - .2, HZ + .2); put('slab', 1, -HX, HX, 0, .45, s * HZ, s * (HZ + .2));
    fence(s, HX, HX + 1, .45, 15, -HZ - 1, HZ + 1); fence(1, -HX - 1, HX + 1, .45, 15, s * HZ, s * (HZ + 1));
    for (const [L, at] of [[HZ, (a, y, w, h) => rod(w, h, w, s * (HX + .1), y, a)], [HX, (a, y, w, h) => rod(w, h, w, a, y, s * (HZ + .1))]]) { const n = Math.round(L * 2 / .2); for (let i = 0; i <= n; i++) i % 15 ? at(i / n * L * 2 - L, 1.66, .028, 2.5) : at(i / n * L * 2 - L, 1.72, .1, 2.6); }
    for (const y of [.62, 1.6, 2.6]) { rod(.05, .05, HZ * 2, s * (HX + .1), y, 0); rod(HX * 2, .05, .05, 0, y, s * (HZ + .1)); }
  }
  // --- Banderitas y cables sobre la calle
  const flags = [], up = V(0, 1, 0), wire = (a, b, sag, n = 8, cb) => { let p = a; for (let i = 1; i <= n; i++) { const t = i / n, q = a.clone().lerp(b, t); q.y -= Math.sin(t * Math.PI) * sag; const d = q.clone().sub(p), l = d.length(); steel.push({ g: new THREE.CylinderGeometry(.009, .009, l, 4, 1, true).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.normalize())).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2), c: C(0x1b1b1e).color, m: [.2, 0] }); cb?.(p, q, i); p = q; } };
  [-41, -31, -23, -13, -6, 6, 13, 23, 31, 41].forEach((z, k) => { const hi = Math.abs(z) > 11 && Math.abs(z) < 25 ? 6 : 4.25; wire(V(-5, hi, z), V(5, hi, z + rnd(-1.5, 1.5)), .5, 16, (p, q, i) => { const c = K([0x1f9a4a, 0xf2d32c, 0x2b62b8, 0xf4f2ea][(i + k) % 4]), g = new THREE.BufferGeometry(), m = p.clone().add(q).multiplyScalar(.5); g.setAttribute('position', new THREE.Float32BufferAttribute([p.x, p.y, p.z, q.x, q.y, q.z, m.x, m.y - .42, m.z], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, .5, 1], 2)); g.setIndex([0, 1, 2]); flags.push({ g, c }); }); });
  const poles = [-45, -27, -9, 9, 27, 45].map((z, i) => [(i % 2 ? 1 : -1) * 4.45, z + (i % 2 ? 1.5 : -1.5)]); // postes de luz pegados a las casas
  poles.forEach(([x, z], i) => { cyl(0x8f8a80, .1, .14, 7.6, x, 3.8, z, props, 10); solid(x, 0, z, .26, 7.6, .26, 'stone'); box(0x6b4a30, .1, .1, 1.5, x, 7.2, z); const s = Math.sign(x); box(0x3c4046, 1.3, .06, .06, x - s * .65, 6.9, z); box(0x24262a, .5, .1, .24, x - s * 1.3, 6.9, z); box(0xe9e4d2, .4, .03, .18, x - s * 1.3, 6.83, z); const q = poles[i + 1]; if (q) for (const e of [-.6, 0, .6]) wire(V(x, 7.27, z + e), V(q[0], 7.27, q[1] + e), rnd(.5, .9), 10); });

  // --- El morro: detrás de la reja solo se ve, así que es una foto. morro.png y morro-noche.png traen 4 filas de casas que se
  // repiten cada 72.6 m; cada fila va en su propio plano y al moverse conservan la profundidad
  const hill = [[], []], strip = (r, n, ry, x, z, len, off) => { const g = new THREE.PlaneGeometry(len, 9.5), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, off + uv.getX(i) * len / 72.6, (r + .004 + uv.getY(i) * .992) / 4); hill[n].push({ g: g.rotateY(ry).translate(x, r * 3.6 + 2.15, z) }); };
  for (let r = 0; r < 4; r++) {
    for (const s of [-1, 1]) strip(r, s > 0 ? 0 : 1, -s * Math.PI / 2, s * (21.2 + r * 6.4), 0, 152, s * .21); // los dos lados no salen iguales
    if (r < 3) for (const s of [-1, 1]) strip(r, s > 0 ? 1 : 0, s > 0 ? Math.PI : 0, 0, s * (63.2 + r * 6.4), 46 + r * 12.8, .37 + s * .1);
  }
  const hills = hill.map(l => { const o = mesh(merge(l), new THREE.MeshBasicMaterial({ alphaTest: .5, toneMapped: false }), 0, 0, 0, root, false); o.visible = false; return o; });
  const photo = { day: null, night: null, set(on) { const t = on ? photo.night : photo.day; hills.forEach((o, i) => { o.visible = !!t; if (t) { if (!o.material.map) o.material.needsUpdate = true; o.material.map = t; o.material.color.setHex((i === 0) !== on ? 0xffffff : on ? 0x8a90a8 : 0x9aa3b8); } }); } }; // un lado recibe el sol y el otro la luna
  for (const [k, file] of [['day', 'morro.png'], ['night', 'morro-noche.png']]) fetch(file).then(q => q.ok ? q.blob() : Promise.reject()).then(b => new THREE.TextureLoader().load(URL.createObjectURL(b), t => {
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); photo[k] = t; URL.revokeObjectURL(t.image.src); photo.set(night.on); refresh();
  })).catch(() => {});
  const veg = []; { const green = [0x6f9a4e, 0x83a85a, 0x5f8a45, 0x91b063].map(K), crowns = [], bush = (x, y, z, r, f = .8) => { veg.push({ g: new THREE.IcosahedronGeometry(r * .62, 1).scale(1, f, 1).translate(x, y, z), c: DEEP }); crowns.push([x, y, z, r * 1.08, f, pick(green), isTouch ? 24 : 54]); };
    const tree = (x, z, k) => { veg.push({ g: new THREE.CylinderGeometry(.13 * k, .24 * k, 2.6 * k, 7).translate(x, 1.3 * k, z), c: K(0x5b4330) }); for (let i = 0; i < 4; i++) { const a = i * 1.57 + rnd(.8); bush(x + Math.cos(a) * 1.1 * k, rnd(2.7, 3.4) * k, z + Math.sin(a) * 1.1 * k, rnd(1, 1.35) * k, .72); } };
    for (const s of [-1, 1]) { for (let i = 0; i < 16; i++) bush(s * rnd(HX + 1.4, HX + 4), .3, (i / 15 - .5) * 120 + rnd(-3, 3), rnd(.6, 1.3)); for (let i = 0; i < 6; i++) tree(s * rnd(HX + 2.2, HX + 3.6), (i / 5 - .5) * 108 + rnd(-6, 6), rnd(1, 1.5)); for (let i = 0; i < 5; i++) bush((i - 2) * 7 + rnd(-2, 2), .3, s * (HZ + rnd(2, 5)), rnd(.8, 1.3)); }
    zones(canopy(crowns, 1.15), 22); }

  // --- Todo a pocas mallas, repartidas en zonas
  mesh(merge(hulls), surf({ map: livery }, { d: [.9, .1, .3, .12], grime: .2, rough: .62 }), 0, 0, 0); bake(rides, [], twin(gunMat)).castShadow = true; root.add(rides); zones(rides.children[0], 60);
  const bMat = surf({ map: brick, vertexColors: true }, { d: [.8, .16, .3, .2], grime: .5, bump: 2.2, rough: .95 }), pMat = surf({ map: plaster, vertexColors: true }, { d: [.7, .14, .26, .16], grime: .55, bump: 1.4, rough: .9 }); bMat.shadowSide = pMat.shadowSide = THREE.DoubleSide;
  front([...raw, ...paint, ...slabs]); zones(mesh(merge(raw), bMat, 0, 0, 0), 22); zones(mesh(merge(paint), pMat, 0, 0, 0), 22); zones(mesh(merge(slabs), M.wall, 0, 0, 0), 22);
  { const m = bake(props, [], props3); m.castShadow = true; root.add(props); together(m, [merge(steel), merge(veg)], 22); }
  { const o = mesh(merge(flags), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 0, 0, 0); o.castShadow = true; }

  const flatPosts = posts.filter(p => p.y < 7), spot = () => pick(flatPosts).clone();
  MAPS.brasil = addMap({ name: 'Brasil', street: true, tall: true, bare: true, chief: 'ops', // enemigos sin camisa y un jefe operador especial con M249, siempre en una azotea
    roofs: [[-36, FH], [-18, FH * 2], [0, FH]], hides: [[2.5, -31.8], [-2.6, -25.3], [2.9, -12.6], [-2.4, -10.4], [-.2, -37.8]], // dónde se plantan los enemigos
    ao, posts: flatPosts, poles, bulbs, photo, soil: ['#6f6a60', '#15161c'], // tall: se camina en varios pisos
    sun: 62, orbit: [14, 17, 50], shot: [2.6, 7.6, 41, -1.6, 2.2, 8],
    ground: () => 'stone', lanes: [-14, -2.4, 2.4, 14], cols: [-14, -2.4, 2.4, 14], mid: x => x, push: s => V(rnd(-12, 12), 0, -s * 51), roam: () => Math.random() < .5 ? spot() : V(pick([-14, -2.4, 0, 2.4, 14]), 0, rnd(-51, 51)) });
};

// ---------- Geometría: rayos y choques ----------
const HIT = { t: 0, ax: -1 }; // resultado compartido: se lee al momento
function rayBox(o, d, x0, y0, z0, x1, y1, z1) {
  let t0 = 0, t1 = 1e9, ax = -1, a, b, k;
  if (Math.abs(d.x) < 1e-9) { if (o.x < x0 || o.x > x1) return null; }
  else { k = 1 / d.x; a = (x0 - o.x) * k; b = (x1 - o.x) * k; if (a > b) { const q = a; a = b; b = q; } if (a > t0) { t0 = a; ax = 0; } if (b < t1) t1 = b; if (t0 > t1) return null; }
  if (Math.abs(d.y) < 1e-9) { if (o.y < y0 || o.y > y1) return null; }
  else { k = 1 / d.y; a = (y0 - o.y) * k; b = (y1 - o.y) * k; if (a > b) { const q = a; a = b; b = q; } if (a > t0) { t0 = a; ax = 1; } if (b < t1) t1 = b; if (t0 > t1) return null; }
  if (Math.abs(d.z) < 1e-9) { if (o.z < z0 || o.z > z1) return null; }
  else { k = 1 / d.z; a = (z0 - o.z) * k; b = (z1 - o.z) * k; if (a > b) { const q = a; a = b; b = q; } if (a > t0) { t0 = a; ax = 2; } if (b < t1) t1 = b; if (t0 > t1) return null; }
  HIT.t = t0; HIT.ax = ax; return HIT;
}
function rayWorld(o, d, max = 200) {
  let best = { t: max, hit: false };
  if (d.y < 0) { const t = -o.y / d.y; if (t < best.t) best = { t, hit: true, n: V(0, 1, 0), kind: cur.ground(o.x + d.x * t) }; }
  for (const b of solids) {
    if (b.kind === 'gap') continue;
    const h = rayBox(o, d, b.x0, b.y0, b.z0, b.x1, b.y1, b.z1);
    if (h && h.ax >= 0 && h.t < best.t) { const n = V(); n.setComponent(h.ax, -Math.sign(d.getComponent(h.ax))); best = { t: h.t, hit: true, n, kind: b.kind }; }
  }
  return best;
}
const seeD = V();
function sees(a, b) {
  const d = seeD.subVectors(b, a), l = d.length(); d.divideScalar(l);
  const lx = Math.min(a.x, b.x), hx = Math.max(a.x, b.x), ly = Math.min(a.y, b.y), hy = Math.max(a.y, b.y), lz = Math.min(a.z, b.z), hz = Math.max(a.z, b.z);
  for (const q of solids) { if (q.kind === 'gap' || q.x1 < lx || q.x0 > hx || q.z1 < lz || q.z0 > hz || q.y1 < ly || q.y0 > hy) continue; const h = rayBox(a, d, q.x0, q.y0, q.z0, q.x1, q.y1, q.z1); if (h && h.ax >= 0 && h.t < l - .01) return false; }
  return true;
}
const blocked = (x, y, z, h) => {
  for (const b of cur.near ? cur.near[cell(x, z)] : solids) if (x + R > b.x0 && x - R < b.x1 && z + R > b.z0 && z - R < b.z1 && y + h > b.y0 + .001 && y < b.y1 - .001) return b;
  return null;
};
function slide(e, ax, amt) {
  const p = e.pos, old = p[ax]; p[ax] += amt;
  const b = blocked(p.x, p.y, p.z, e.h); if (!b) return;
  if (e.ground && b.y1 - p.y <= .42 && !blocked(p.x, b.y1, p.z, e.h)) { if (e === me && cur.tall) e.eye = Math.max(.4, e.eye - b.y1 + p.y); p.y = b.y1; return; } // en la escalera la vista sube suave
  p[ax] = old; e.vel[ax] = 0;
}
function physics(e, wx, wz, max, jump, duck, dt) { // duck: 0 de pie, 1 agachado, 2 pecho tierra
  // Agacharse encoge desde los pies en el aire: así se llega a sitios más altos
  if (duck && !e.duck) { e.duck = true; e.h = DUCK; if (!e.ground && !blocked(e.pos.x, e.pos.y + STAND - DUCK, e.pos.z, DUCK)) e.pos.y += STAND - DUCK; }
  else if (!duck && e.duck) {
    const drop = e.ground ? 0 : Math.min(STAND - DUCK, e.pos.y);
    if (!blocked(e.pos.x, e.pos.y - drop, e.pos.z, STAND)) { e.duck = false; e.h = STAND; e.pos.y -= drop; }
    else if (!blocked(e.pos.x, e.pos.y, e.pos.z, STAND)) { e.duck = false; e.h = STAND; }
  }
  const low = e.duck && duck === 2 && e.ground; // al suelo solo se tira con los pies en él
  if (low && !e.prone) { e.prone = true; e.h = PRONE; sound('step', e, 1.3); }
  else if (e.prone && !low) { if (!e.duck) e.prone = false; else if (!blocked(e.pos.x, e.pos.y, e.pos.z, DUCK)) { e.prone = false; e.h = DUCK; } }
  if (e.duck) max *= e.prone ? .22 : .45;
  const v = e.vel;
  if (e.ground && jump) { v.y = 6.9; e.ground = false; sound('jump', e); }
  if (e.ground) { const s = Math.hypot(v.x, v.z), k = s > 0 ? Math.max(0, s - Math.max(s, e.prone ? .4 : 2) * 9 * dt) / s : 0; v.x *= k; v.z *= k; }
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
  e.eye += ((e.prone ? .36 : e.duck ? 1.08 : 1.6) - e.eye) * Math.min(1, dt * 14);
}

// ---------- Rutas de los bots (rejilla de 1 m) ----------
// ---------- Noche: luna y, en México, lámparas
// Cada lámpara deja un charco de luz y un halo baratos; las más cercanas a J1 además alumbran de verdad
const MOON = V(.5, .62, -.42).normalize(), NEAR = isTouch ? 3 : 6;
{
  const dot = (stops, n = 128) => { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), q = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); stops.forEach(([o, s]) => q.addColorStop(o, s)); g.fillStyle = q; g.fillRect(0, 0, n, n); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const halo = dot([[0, 'rgba(255,255,255,1)'], [.08, 'rgba(255,255,255,.8)'], [.25, 'rgba(255,255,255,.22)'], [.6, 'rgba(255,255,255,.05)'], [1, 'rgba(255,255,255,0)']]), pool = dot([[0, 'rgba(255,255,255,.75)'], [.35, 'rgba(255,255,255,.4)'], [.7, 'rgba(255,255,255,.1)'], [1, 'rgba(255,255,255,0)']]);
  const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true };
  const poolMat = new THREE.MeshBasicMaterial({ ...add, map: pool, opacity: .42, polygonOffset: true, polygonOffsetFactor: -4 }), haloMat = s => new THREE.PointsMaterial({ ...add, map: halo, size: s, fog: false });
  // Lámparas: x, y, z de la bombilla; r radio del charco; I intensidad real; c color; s halo grande o chico; px, pz centro del charco
  const dress = (map, lamps, fixtures) => {
    const g = new THREE.Group(), list = [], C = new THREE.Color(); map.root.add(g); g.visible = false; map.night = g; map.lamps = lamps.filter(l => l.I);
    for (const l of lamps) if (l.r) list.push({ g: new THREE.PlaneGeometry(l.r * 2, l.r * 2 * (l.k || 1)).rotateX(-Math.PI / 2).translate(l.px ?? l.x, .035, l.pz ?? l.z), c: C.clone().set(l.c) });
    const m = mesh(merge(list), poolMat, 0, 0, 0, g, false); m.receiveShadow = false; m.renderOrder = 1;
    for (const big of [true, false]) { const L = lamps.filter(l => (l.s !== 0) === big); if (!L.length) continue; const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(L.flatMap(l => [l.x, l.y, l.z]), 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(L.flatMap(l => { C.set(l.c); return [C.r, C.g, C.b]; }), 3)); const o = new THREE.Points(q, haloMat(big ? 3.2 : 1.1)); o.renderOrder = 2; o.frustumCulled = false; g.add(o); }
    if (fixtures.children.length) { map.root.add(fixtures); bake(fixtures, [], props3).castShadow = true; }
  };
  const part = (g, c, w, hh, d, x, y, z, rz = 0) => { const q = mesh(boxG(w, hh, d), flat(c), x, y, z, g); q.rotation.z = rz; return q; }, STEEL = 0x3b3f45, WARM = 0xffc27a, WHITE = 0xdfe9ff, LED = 0xfff0cc;
  MAPS.gaza.lamps = []; // Gaza solo tiene la luz de la luna
  night.dress.carretera = () => { // México: postes tras la valla, un foco en cada puesto, faros encendidos y brasas en el tráiler
    const f = new THREE.Group(), L = [];
    [-45, -27, -9, 9, 27, 45].forEach((z, i) => { const s = i % 2 ? 1 : -1; part(f, STEEL, .16, 6.8, .16, s * 15.7, 3.4, z); part(f, STEEL, 5, .1, .1, s * 13.3, 6.75, z, -s * .03); part(f, 0x24262a, .8, .12, .34, s * 10.7, 6.78, z); part(f, 0xe9e4d2, .6, .03, .24, s * 10.7, 6.7, z); L.push({ x: s * 10.7, y: 6.62, z, r: 9.5, I: 105, c: WARM, px: s * 9 }); });
    [-46, -27, -9.5, 11, 28].forEach((z, k) => { const x = k % 2 ? 11.4 : 10.7; for (const s of [-1, 1]) { part(f, 0x1c1c1f, .02, .3, .02, s * x, 2.45, s * z); part(f, 0xfff0c4, .09, .11, .09, s * x, 2.26, s * z); L.push({ x: s * x, y: 2.24, z: s * z, r: 3.6, I: 13, c: 0xffd08a, s: 0 }); } });
    for (const [x, y, z, w, d, c] of [[3, 1, 11.95, .92, -1, WHITE], [-3, 1, -11.95, .92, 1, WHITE], [2.7, .74, 37.5, .71, -1, WHITE], [0, 1.52, -46.9, .82, 1, LED]]) { for (const s of [-1, 1]) L.push({ x: x + s * w, y, z, c, s: 0, r: 0 }); L.push({ x, y: -9, z, c, s: 0, r: 3.2, k: 2.2, pz: z + d * 6.2 }); }
    L.push({ x: -3, y: 1.1, z: 0, r: 5, I: 16, c: 0xff5a1c, s: 0, ember: true }, { x: 1, y: 1, z: 0, r: 3.5, c: 0xff5a1c, s: 0 });
    dress(MAPS.carretera, L, f);
  };
  night.dress.brasil = () => { // Brasil: postes de luz, y un foco por cuarto
    const m = MAPS.brasil, L = m.poles.map(([x, z]) => ({ x: x - Math.sign(x) * 1.3, y: 6.78, z, r: 7.5, I: 80, c: WARM }));
    for (const [x, y, z] of m.bulbs) L.push({ x, y, z, r: y < 3 ? 3.4 : 0, I: 15, c: 0xffd08a, s: 0 });
    dress(m, L, new THREE.Group());
  };
  night.make = () => { // cielo de noche, se dibuja la primera vez que hace falta
    const c = document.createElement('canvas'), W = c.width = 16, H = c.height = 512, g = c.getContext('2d'), q = g.createLinearGradient(0, 0, 0, H * .54); q.addColorStop(0, '#040818'); q.addColorStop(.6, '#0b1636'); q.addColorStop(1, '#22335f'); g.fillStyle = q; g.fillRect(0, 0, W, H);
    const t = night.sky = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
    const mc = document.createElement('canvas'); mc.width = mc.height = 256; const m = mc.getContext('2d'), k = m.createRadialGradient(128, 128, 40, 128, 128, 128); k.addColorStop(0, 'rgba(190,210,255,.55)'); k.addColorStop(.4, 'rgba(150,180,255,.14)'); k.addColorStop(1, 'rgba(150,180,255,0)'); m.fillStyle = k; m.fillRect(0, 0, 256, 256);
    m.fillStyle = '#f3f5ff'; m.beginPath(); m.arc(128, 128, 46, 0, 7); m.fill(); m.save(); m.clip(); m.fillStyle = 'rgba(150,162,196,.5)'; for (const [x, y, z] of [[112, 112, 13], [140, 122, 9], [124, 146, 15], [150, 148, 7], [104, 138, 6], [138, 98, 6]]) { m.beginPath(); m.arc(x, y, z, 0, 7); m.fill(); } m.restore();
    const mt = new THREE.CanvasTexture(mc); mt.colorSpace = THREE.SRGBColorSpace; night.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: mt, fog: false, depthWrite: false, toneMapped: false })); night.moon.scale.setScalar(75); night.moon.position.copy(MOON).multiplyScalar(420); night.moon.renderOrder = -1; scene.add(night.moon);
  };
  night.slots = Array.from({ length: NEAR }, () => { const l = new THREE.PointLight(0xffffff, 0, 22, 2); l.visible = false; scene.add(l); return { l, lamp: null, k: 0 }; });
}
// Reflejos y luz de relleno: una esfera de cielo, horizonte y suelo por mapa y hora
const envs = {}, pmrem = HD && new THREE.PMREMGenerator(renderer);
function envFrom(stops, glow) {
  const c = document.createElement('canvas'), W = c.width = 512, H = c.height = 256, g = c.getContext('2d'), q = g.createLinearGradient(0, 0, 0, H); stops.forEach(([o, s]) => q.addColorStop(o, s)); g.fillStyle = q; g.fillRect(0, 0, W, H);
  if (glow) { const [d, col, R] = glow, x = (Math.atan2(d.z, d.x) / 6.2832 + .5) * W, y = Math.acos(d.y) / Math.PI * H, G = g.createRadialGradient(x, y, 0, x, y, R); G.addColorStop(0, col); G.addColorStop(.25, col); G.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = G; g.fillRect(0, 0, W, H * .5); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; const e = pmrem.fromEquirectangular(t).texture; t.dispose();
  const D = g.getImageData(0, 0, W, H).data, C = new THREE.Color(), L = [V(0, 1, 0), V(1, 0, 0), V(0, 0, 1), V(-1, 0, 0), V(0, 0, -1), V(0, -1, 0)].map(n => { const S = [0, 0, 0]; let w = 0; for (let y = 4; y < H; y += 8) for (let x = 8; x < W; x += 16) { const a = y / H * Math.PI, b = (x / W - .5) * 6.2832, k = Math.max(0, n.x * Math.sin(a) * Math.cos(b) + n.y * Math.cos(a) + n.z * Math.sin(a) * Math.sin(b)) * Math.sin(a), i = (y * W + x) * 4; C.setRGB(D[i] / 255, D[i + 1] / 255, D[i + 2] / 255, THREE.SRGBColorSpace); S[0] += C.r * k; S[1] += C.g * k; S[2] += C.b * k; w += k; } return S.map(v => v / w); });
  e.fill = { fU: L[0], fH: [0, 1, 2].map(k => (L[1][k] + L[2][k] + L[3][k] + L[4][k]) / 4), fD: L[5] }; return e;
}
function setEnv() {
  if (!HD) return; const on = night.on, k = cur.name + on, soil = cur.soil ? cur.soil[+on] : cur.street ? on ? '#14161c' : '#6c6a58' : on ? '#171a24' : '#94785a';
  scene.environment = vmScene.environment = envs[k] ||= envFrom(on ? [[0, '#0a1230'], [.44, '#22335c'], [.5, '#3a4a74'], [.515, soil], [1, soil]] : [[0, '#3d78ba'], [.3, '#6fa6da'], [.46, '#c3daee'], [.5, '#e4ecf0'], [.515, soil], [1, soil]], on ? [MOON, 'rgba(200,214,255,.9)', 20] : [SUN, '#fff6e4', 34]);
  for (const q in fill) fill[q].value.setRGB(...envs[k].fill[q]);
}
function setNight(on) {
  if (on && !night.sky) night.make();
  night.on = on; setEnv(); setSky(on ? night.sky : daySky); if (night.moon) night.moon.visible = on;
  sky.color.setHex(on ? 0x8ea6e6 : 0xf2ece4); sky.groundColor.setHex(on ? 0x3a4060 : 0xb8b4b0); const lit = cur.lamps.length > 0; sky.intensity = (on ? lit ? .85 : 1.9 : 1.7) * (HD ? on ? .85 : .62 : 1); // sin lámparas, la luna alumbra más
  sun.color.setHex(on ? 0xa9c1ff : 0xffe9cc); sun.intensity = on ? lit ? 1.15 : 2.1 : HD ? 3.7 : 2.8; sun.position.copy(on ? MOON : SUN).multiplyScalar(80); baked = false; // la luna da sus propias sombras
  scene.fog.color.setHex(on ? 0x18264c : 0xa9cdea); scene.fog.near = on ? 60 : 45; scene.fog.far = on ? 230 : 250; vmSky.intensity = (on ? .8 : 2.2) * (HD ? .5 : 1); vmSun.intensity = on ? 1.1 : 3; vmSun.color.setHex(on ? 0xbfd0ff : 0xffe4c8);
  aimSpikes();
  MAPS.brasil?.photo.set(on); for (const k in MAPS) if (MAPS[k].night) MAPS[k].night.visible = on; for (const s of night.slots) { s.l.visible = on && cur.lamps.length > 0; s.l.intensity = 0; s.lamp = null; s.k = 0; } dirty = 2;
}
const turnNight = () => { night.next = cfg.cycle && !night.next; setNight(cfg.cycle && !night.next); }; // día, noche, día, noche… next: si toca noche en la próxima ronda
function moveNight(dt) {
  if (!night.on || !cur.lamps.length) return; const c = camera.position, far = q => Math.hypot(q.x - c.x, q.z - c.z, cur.tall ? (q.y - c.y) * 1.5 : 0), near = [...cur.lamps].sort((a, b) => far(a) - far(b)).slice(0, NEAR);
  for (const s of night.slots) { // cambian de lámpara apagándose y encendiéndose poco a poco
    const keep = s.lamp && near.includes(s.lamp); s.k = clamp(s.k + (keep ? dt : -dt) * 4, 0, 1);
    if (!keep && s.k <= 0) { s.lamp = near.find(l => !night.slots.some(o => o.lamp === l)) || null; if (s.lamp) { s.l.position.set(s.lamp.x, s.lamp.y - .1, s.lamp.z); s.l.color.setHex(s.lamp.c); } }
    s.l.intensity = s.lamp ? s.lamp.I * s.k * (s.lamp.ember ? .8 + Math.sin(now * 9) * .12 + Math.sin(now * 23) * .08 : 1) : 0;
  }
}
// Sombra de contacto: el suelo se oscurece junto a muros, coches y sacos
function contactShade(m) {
  const ao = m.ao || (m.street ? aoRoad : aoGaza), K = isTouch ? 4 : 6, W = (m.HX * 2 + 2) * K, H = (m.HZ * 2 + 2) * K, L = m.solids.filter(b => b.kind !== 'gap' && b.y0 < .3 && b.y1 > .25); 
  const D = new Uint8Array(W * H);
  for (const b of L) { const k = Math.min(1, (b.y1 - b.y0) / 1.2), R = .35 + .75 * k, X = v => (v + m.HX + 1) * K, Z = v => (v + m.HZ + 1) * K; for (let j = Math.max(0, Z(b.z0 - R * 2) | 0); j < Math.min(H, Z(b.z1 + R * 2)); j++) for (let i = Math.max(0, X(b.x0 - R * 2) | 0); i < Math.min(W, X(b.x1 + R * 2)); i++) { const x = (i + .5) / K - m.HX - 1, z = (j + .5) / K - m.HZ - 1, d = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1)), q = j * W + i; D[q] = 255 - (255 - D[q]) * (1 - .62 * k * Math.exp(-d * 2.2 / R) * clamp(2 - d / R, 0, 1)); } }
  const t = ao.t.value = new THREE.DataTexture(D, W, H, THREE.RedFormat); t.unpackAlignment = 1; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; ao.s.value.set(m.HX + 1, m.HZ + 1);
}
contactShade(MAPS.gaza);
// Cada mapa se arma la primera vez que se elige: el juego abre antes y no ocupa memoria con mapas que no se juegan
function make(id) {
  const was = [root, solids, HX, HZ]; BUILD[id](); [root, solids, HX, HZ] = was; night.dress[id](); const m = MAPS[id]; contactShade(m); m.night.visible = night.on;
  const s = m.root.userData.spikes; if (s) { spikeShade = new THREE.InstancedMesh(s.userData.thin, castMat.clone(), s.count); spikeShade.instanceMatrix = s.instanceMatrix; spikeShade.frustumCulled = false; m.root.add(spikeShade); }
  still(m.root); aimSpikes();
}
// Sombra de los ponchallantas: las mismas piezas aplastadas contra el asfalto, según el sol o la luna
let spikeShade = null; const aimSpikes = () => { if (!spikeShade) return; const L = sun.position, kx = L.x / L.y, kz = L.z / L.y, Y = .012; spikeShade.matrix.set(1, -kx, 0, kx * Y, 0, 0, 0, Y, 0, -kz, 1, kz * Y, 0, 0, 0, 1); spikeShade.matrixWorldNeedsUpdate = true; spikeShade.material.opacity = night.on ? .4 : .55; };
let NX, NZ, free, prev, cur = null, baked = false;
function useMap(id) {
  if (!MAPS[id]) make(id); if (cur === MAPS[id]) return; cur = MAPS[id];
  ({ HX, HZ, solids } = cur); NX = HX * 2; NZ = HZ * 2; prev = new Int32Array(NX * NZ);
  if (cur.tall && !cur.near) { const L = Array.from({ length: NX * NZ }, () => []); for (const b of solids) for (let z = Math.max(0, Math.floor(b.z0 - .5 + HZ)); z <= Math.min(NZ - 1, Math.floor(b.z1 + .5 + HZ)); z++) for (let x = Math.max(0, Math.floor(b.x0 - .5 + HX)); x <= Math.min(NX - 1, Math.floor(b.x1 + .5 + HX)); x++) L[z * NX + x].push(b); cur.near = L; } // lo que hay junto a cada casilla
  if (!cur.free) { cur.free = new Uint8Array(NX * NZ); for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) cur.free[z * NX + x] = blocked(x - HX + .5, .1, z - HZ + .5, STAND) ? 0 : 1; }
  free = cur.free; for (const k in MAPS) MAPS[k].root.visible = MAPS[k] === cur;
  const c = sun.shadow.camera, q = cur.sun; Object.assign(c, { left: -q, right: q, top: q * .9, bottom: -q * .9 }); c.updateProjectionMatrix(); baked = false; setEnv(); // sus sombras se calculan al dibujarlo
}
// --- Mapas de varios pisos: cada casilla puede tener varios suelos. Un enlace une dos suelos vecinos si se puede ir andando
function tread(p, q, y) { // camina de p a q a partir de la altura y; devuelve la altura final, o null si algo lo impide
  const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / .16));
  for (let i = 1; i <= n; i++) {
    const x = p.x + (q.x - p.x) * i / n, z = p.z + (q.z - p.z) * i / n;
    for (let k = 0, b; b = blocked(x, y, z, STAND); k++) { if (k > 2 || b.y1 - y > .42) return null; y = b.y1; }
    let f = 0; for (const b of cur.near[cell(x, z)]) if (b.y1 > f && b.y1 <= y + .002 && x + R > b.x0 && x - R < b.x1 && z + R > b.z0 && z - R < b.z1) f = b.y1;
    if (y - f > .7) return null; y = f;
  }
  return y;
}
function nav() {
  if (cur.nav) return cur.nav; const N = [], at = Array.from({ length: NX * NZ }, () => []);
  for (let c = 0; c < NX * NZ; c++) { const x = c % NX - HX + .5, z = (c / NX | 0) - HZ + .5, Y = new Set([0]); for (const b of cur.near[c]) if (x + R > b.x0 && x - R < b.x1 && z + R > b.z0 && z - R < b.z1) Y.add(b.y1); for (const y of Y) if (!blocked(x, y, z, STAND)) { const p = V(x, y, z); p.to = []; p.i = N.length; at[c].push(p); N.push(p); } }
  for (const p of N) { const cx = Math.floor(p.x + HX), cz = Math.floor(p.z + HZ); for (const [dx, dz] of STEPS) { const X = cx + dx, Z = cz + dz; if (X < 0 || Z < 0 || X >= NX || Z >= NZ) continue; for (const q of at[Z * NX + X]) if (Math.abs(q.y - p.y) < 1.7) { const y = tread(p, q, p.y); if (y !== null && Math.abs(y - q.y) < .05) p.to.push(q); } } }
  const back = N.map(() => []); for (const p of N) for (const q of p.to) back[q.i].push(p); N.forEach(p => { p.to = p.to.filter(q => q.to.includes(p)); }); // solo de ida y vuelta
  const seen = new Uint8Array(N.length), q = [at[cell(0, HZ - 2.5)][0]]; seen[q[0].i] = 1; for (let i = 0; i < q.length; i++) for (const n of q[i].to) if (!seen[n.i]) { seen[n.i] = 1; q.push(n); } // fuera lo inalcanzable
  for (const l of at) for (let i = l.length - 1; i >= 0; i--) if (!seen[l[i].i]) l.splice(i, 1);
  return cur.nav = { N, at, prev: new Int32Array(N.length), reach: q };
}
function nearNode(p) { // el suelo alcanzable más cercano; estar en otro piso pesa más que estar lejos
  const { at, reach } = nav(), cost = q => Math.hypot(q.x - p.x, q.z - p.z) + Math.abs(q.y - p.y) * 2.5; let best = null, bd = 1e9;
  const X = Math.floor(p.x + HX), Z = Math.floor(p.z + HZ); for (let z = Z - 1; z <= Z + 1; z++) for (let x = X - 1; x <= X + 1; x++) if (x >= 0 && z >= 0 && x < NX && z < NZ) for (const q of at[z * NX + x]) { const d = cost(q); if (d < bd) { bd = d; best = q; } }
  if (bd > 1.6) for (const q of reach) { const d = cost(q); if (d < bd) { bd = d; best = q; } } return best;
}
function climb(from, to) {
  const { N, prev } = nav(), a = nearNode(from), g = nearNode(to), q = [g], out = []; prev.fill(-1); prev[g.i] = g.i;
  for (let i = 0; i < q.length && prev[a.i] < 0; i++) for (const n of q[i].to) if (prev[n.i] < 0) { prev[n.i] = q[i].i; q.push(n); }
  if (prev[a.i] < 0) return out; for (let c = a; ; c = N[prev[c.i]]) { out.push(c.clone()); if (c === g) break; } return out;
}
const cell = (x, z) => clamp(Math.floor(z + HZ), 0, NZ - 1) * NX + clamp(Math.floor(x + HX), 0, NX - 1);
useMap('gaza');
function nearFree(x, z) {
  let c = cell(x, z), best = c, bd = 1e9; if (free[c]) return c;
  for (let i = 0; i < free.length; i++) if (free[i]) { const d = Math.hypot(i % NX - HX + .5 - x, (i / NX | 0) - HZ + .5 - z); if (d < bd) { bd = d; best = i; } }
  return best;
}
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function route(from, to) {
  if (cur.tall) return climb(from, to);
  const a = nearFree(from.x, from.z), g = nearFree(to.x, to.z), q = [g]; prev.fill(-1); prev[g] = g;
  for (let i = 0; i < q.length && prev[a] < 0; i++) {
    const c = q[i], x = c % NX, z = c / NX | 0;
    for (const [dx, dz] of STEPS) {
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
  if (cur.tall) { const y = tread(a, b, a.y); return y !== null && Math.abs(y - b.y) < .4; }
  const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / .3);
  for (let i = 1; i <= n; i++) if (blocked(a.x + (b.x - a.x) * i / n, .1, a.z + (b.z - a.z) * i / n, 1)) return false;
  return true;
}

// ---------- Modelos ----------
// Suaviza las caras que casi coinciden y deja vivos los cantos de verdad
function crease(g, min = .7) {
  if (g.index) g = g.toNonIndexed(); g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal, at = new Map(), out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`; at.has(k) ? at.get(k).push(i) : at.set(k, [i]); }
  for (const l of at.values()) for (const i of l) { let x = 0, y = 0, z = 0; for (const j of l) if (n.getX(i) * n.getX(j) + n.getY(i) * n.getY(j) + n.getZ(i) * n.getZ(j) > min) { x += n.getX(j); y += n.getY(j); z += n.getZ(j); } const d = Math.hypot(x, y, z) || 1; out[i * 3] = x / d; out[i * 3 + 1] = y / d; out[i * 3 + 2] = z / d; }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3)); return g;
}
// Armas. El cañón apunta a -z; las miras, la boca y el cargador están donde los esperan el apuntado y las animaciones
function gunModel(id, open = false, low = false) { // open: bípode desplegado, para la portada; low: la que llevan los demás
  const g = new THREE.Group(), mat = (c, metalness, roughness) => flat(c, { metalness, roughness }), sight = flat(0xff1010, { emissive: 0x900000 });
  const b = (m, w, h, d, x, y, z, rx = 0, p = g) => { const q = mesh(boxG(w, h, d), m, x, y, z, p); q.rotation.x = rx; return q; };
  const rod = (m, r, A, B, r2 = r, p = g, n = 10) => { const a = V(...A), e = V(...B), q = mesh(new THREE.CylinderGeometry(r2, r, a.distanceTo(e), low ? 6 : n), m, 0, 0, 0, p); q.position.copy(a).add(e).multiplyScalar(.5); q.quaternion.setFromUnitVectors(V(0, 1, 0), e.sub(a).normalize()); return q; };
  // Pieza torneada a lo largo del cañón: pts [radio, z] de atrás hacia delante
  const turn = (m, pts, x, y, p = g, n = 20) => { const c = []; pts.forEach(([a, z]) => c.push(new THREE.Vector2(Math.max(a, .0001), -z))); return mesh(crease(new THREE.LatheGeometry(c, low ? 10 : n).rotateX(-Math.PI / 2), .8), m, x, y, 0, p); };
  const path = (pts, smooth) => { let P = pts.map(q => new THREE.Vector2(...q)); if (smooth) { const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => V(x, y)), true, 'centripetal'); P = c.getPoints(pts.length * (low ? 2 : 4)).slice(0, -1).map(q => new THREE.Vector2(q.x, q.y)); } return P; };
  const solidOf = (pts, d, bev, smooth, holes, seg) => { const s = new THREE.Shape(path(pts, smooth)); for (const q of holes) s.holes.push(new THREE.Path(path(q, true))); return new THREE.ExtrudeGeometry(s, { depth: d - bev * 2, bevelEnabled: bev > 0, bevelSize: bev, bevelThickness: bev, bevelOffset: -bev, bevelSegments: seg }).translate(0, 0, bev); };
  // Perfil visto de lado [z, y], con ancho w
  const side = (m, pts, w, { x = 0, bev = .003, smooth = false, holes = [], seg = 2, p = g } = {}) => mesh(crease(solidOf(pts, w, bev, smooth, holes, low ? 1 : seg).translate(0, 0, -w / 2).rotateY(-Math.PI / 2)), m, x, 0, 0, p);
  // Sección vista de frente [x, y], alargada de z0 a z1
  const bar = (m, pts, z0, z1, bev = .0015, p = g) => mesh(crease(solidOf(pts, z1 - z0, bev, false, [], 1).translate(0, 0, z0)), m, 0, 0, 0, p);
  const arch = (w, y0, y1, n = 8) => { const q = [[-w, y0], [w, y0]]; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI; q.push([Math.cos(a) * w, y1 + Math.sin(a) * w * .75]); } return q; };
  const tube = (m, r, pts, p = g, n = 14) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => V(...q))), low ? 5 : n, r, low ? 4 : 7), m, 0, 0, 0, p);
  const pin = (m, r, y, z, w) => { if (low) return; const q = mesh(new THREE.CylinderGeometry(r, r, w, 10), m, 0, y, z, g); q.rotation.z = Math.PI / 2; return q; };
  const mag = new THREE.Group(); g.add(mag); g.userData.mag = mag;
  // Silueta vista de frente [x, y] con grosor en z: para los cuchillos y el marco de la mira
  const plate = (m, pts, d, { z = 0, bev = .001, smooth = false, holes = [], seg = 2, p = g } = {}) => mesh(crease(solidOf(pts, d, bev, smooth, holes, low ? 1 : seg).translate(0, 0, z - d / 2)), m, 0, 0, 0, p);
  const curve = (pts, n = 18) => new THREE.SplineCurve(pts.map(q => new THREE.Vector2(...q))).getPoints(low ? 7 : n).map(q => [q.x, q.y]);
  const oval = (x, y, a, c, n = 10) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 6.283) * a, y + Math.sin(i / n * 6.283) * c]);
  const rail = RAILS.includes(id) && !low; if (rail) { // las dos miras van en el modelo y solo se ve la elegida. El origen de cada una es el centro de su cristal
    const S = mat(0xb39a72, .05, .62), S2 = mat(0x8f7a58, .05, .7), K = mat(0x1b1a19, .2, .55), B = mat(0x0c0c0d, .1, .36), P = mat(0x2b2723, .1, .6), E = mat(0xa9a59b, .6, .4), D = mat(0x050505, 0, .9), top = id === 'ak' ? .0755 : .0575, O = g.userData.optics = {};
    const ink = l => { const m = mesh(merge(l.map(([g, c]) => ({ g, c: new THREE.Color(c) }))), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide }), 0, 0, 0, root, false); m.removeFromParent(); m.renderOrder = 12; return m; }; // retícula lisa y opaca: el arma se dibuja antes que el mapa
    const start = k => { const h = new THREE.Group(), [y, z] = SIGHTS[k][id]; h.position.set(0, y, z); h.scale.setScalar(.8); g.add(h); return [h, (top - y) / .8]; }, back = (m, a, x, y, z0, z1, h, n) => rod(m, a, [x, y, z0], [x, y, z1], a, h, n);
    { // holográfica: toda negra, ventana ancha y tapa trasera con cuatro tornillos de cruz
      const S = mat(0x1a1b1d, .15, .5), S2 = mat(0x26272a, .1, .62), P = mat(0x1d1f23, .1, .6), [h, base] = start('holo'), win = (a, c, q) => [[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]].flatMap(([x, y, t]) => [...Array.from({ length: 5 }, (_, i) => { const w = (t + i * 22.5) * Math.PI / 180; return [x * (a - q) + Math.cos(w) * q, y * (c - q) + Math.sin(w) * q]; }), ...(x === y ? [.25, .5, .75].map(k => [x * (a - q) * (1 - 2 * k), y * c]) : [.25, .5, .75].map(k => [x * a, y * (c - q) * (1 - 2 * k)]))]), skin = (m, o, w, d, z, bev) => plate(m, o, d, { p: h, z, bev, holes: [w] });
      skin(S, [[-.0425, -.03], [.0425, -.03], [.0415, -.006], [.0395, .024], [.0335, .0315], [-.0335, .0315], [-.0395, .024], [-.0415, -.006]], win(.0335, .0245, .006), .052, 0, .0025);
      skin(S2, win(.036, .027, .006), win(.0295, .0205, .005), .024, .004, .002); skin(K, win(.0315, .0225, .005), win(.0266, .0177, .004), .018, .009, .0015);
      side(S, [[-.036, -.024], [.024, -.024], [.026, -.034], [.026, base + .006], [-.036, base + .006]], .084, { p: h, bev: .004, seg: 3 }); side(P, [[-.03, base - .002], [.016, base - .002], [.016, base + .01], [-.03, base + .01]], .05, { p: h, bev: .002 });
      plate(P, [[-.037, base + .004], [.037, base + .004], [.0375, -.0285], [.034, -.0262], [.018, -.0268], [.015, -.0245], [-.015, -.0245], [-.018, -.0268], [-.034, -.0262], [-.0375, -.0285]], .007, { p: h, z: .0275, bev: .0015 }); // tapa
      for (const x of [-.0262, .0262]) for (const y of [-.0345, base + .0115]) { back(E, .0062, x, y, .027, .0325, h, 18); for (const a of [0, 1]) plate(D, a ? [[-.0042, -.0009], [.0042, -.0009], [.0042, .0009], [-.0042, .0009]] : [[-.0009, -.0042], [.0009, -.0042], [.0009, .0042], [-.0009, .0042]], .0006, { p: h, z: .0327, bev: 0 }).position.set(x, y, 0); }
      side(K, [[-.02, base + .004], [.024, base + .004], [.026, -.027], [-.018, -.027]], .006, { p: h, x: -.0455, bev: .0015 }); for (const y of [-.036, -.046]) rod(E, .003, [.041, y, -.006], [.0455, y, -.006], .003, h, 12); // palanca y botones
      const L = [[new THREE.RingGeometry(.00305, .0035, 44), 0xff1408], [new THREE.CircleGeometry(.00042, 14), 0xff1408]]; for (let i = 0; i < 4; i++) L.push([new THREE.PlaneGeometry(.00045, .0013).translate(0, .0041, 0).rotateZ(i * Math.PI / 2), 0xff1408]); const dot = ink(L); h.add(dot); O.holo = { h, dot, keep: [dot] };
    }
    { // ACOG: ocular grueso de goma negra, cuerpo arena con pernos en las esquinas, perillas a los lados y torreta con fibra
      const [h, base] = start('acog');
      turn(B, [[.0165, .002], [.0178, .006], [.0215, .0078], [.025, .0055], [.027, -.0005], [.0268, -.01], [.0245, -.018], [.0165, -.019], [.0165, .002]], 0, 0, h, 44); turn(K, [[.0165, -.018], [.0235, -.0181], [.0235, -.024], [.0165, -.0241]], 0, 0, h, 36);
      turn(S, [[.016, -.0225], [.0275, -.023], [.0305, -.026], [.0305, -.041], [.027, -.047], [.0195, -.056], [.0185, -.085], [.0235, -.1], [.0245, -.104], [.0245, -.13], [.0215, -.1315], [.0205, -.128]], 0, 0, h, 36); turn(mat(0x1a2c4a, .1, .05), [[.0205, -.128], [.01, -.1262], [.0005, -.1258]], 0, 0, h, 24);
      plate(S, [[-.0305, -.0345], [.0305, -.0345], [.0375, -.0275], [.0365, -.012], [.0365, .012], [.0375, .0275], [.0305, .0345], [-.0305, .0345], [-.0375, .0275], [-.0365, .012], [-.0365, -.012], [-.0375, -.0275]], .014, { p: h, z: -.034, bev: .003 });
      for (const x of [-1, 1]) for (const y of [-1, 1]) { back(S, .0074, x * .0305, y * .0272, -.042, -.0245, h, 16); back(K, .0052, x * .0305, y * .0272, -.026, -.0205, h, 6); back(E, .0022, x * .0305, y * .0272, -.0206, -.02, h, 10); }
      for (const x of [-1, 1]) { rod(S2, .0115, [x * .028, 0, -.034], [x * .036, 0, -.034], .0115, h, 20); side(S, [[-.0435, -.0095], [-.0235, -.0095], [-.0235, .0095], [-.0435, .0095]], .013, { p: h, x: x * .0425, bev: .002 }); plate(K, [[-.0046, -.0062], [.0046, -.0062], [.0046, .0062], [-.0046, .0062]], .002, { p: h, z: -.0232, bev: .0005 }).position.x = x * .0425; }
      rod(S, .0135, [0, .025, -.039], [0, .0415, -.039], .0135, h, 24); rod(S2, .0142, [0, .0385, -.039], [0, .042, -.039], .0142, h, 24); rod(mat(0xd98a2b, 0, .4), .0022, [.006, .0435, -.032], [.013, .0435, -.036], .0022, h, 8); tube(E, .0011, [[.013, .0435, -.036], [.02, .0415, -.038], [.0265, .034, -.039], [.03, .024, -.04]], h, 12);
      side(S2, [[-.075, base - .001], [-.02, base - .001], [-.02, -.022], [-.07, -.017]], .024, { p: h, bev: .003 }); side(K, [[-.08, base - .002], [-.014, base - .002], [-.014, base + .009], [-.08, base + .009]], .04, { p: h, bev: .002 }); for (const z of [-.066, -.028]) rod(E, .0055, [.018, base + .0035, z], [.0255, base + .0035, z], .0055, h, 6);
      // Por el ocular no se ve el arma: al apuntar, este disco borra lo que haya detrás y deja que el mapa se dibuje ahí
      const lens = mesh(new THREE.CircleGeometry(.0167, 44), new THREE.ShaderMaterial({ depthFunc: THREE.AlwaysDepth, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'void main() { gl_FragColor = vec4(.5, .62, .74, 1.); gl_FragDepth = 1.; }' }), 0, 0, -.009, h, false), glass = mesh(new THREE.CircleGeometry(.0167, 30), flat(0x16263c, { roughness: .08, metalness: .2 }), 0, 0, -.009, h, false); lens.renderOrder = 10; lens.visible = false;
      const u = .000168, R = 0xf01810, N = 0x101010, q = (x0, y0, x1, y1, c, w = 2.2) => { const a = Math.hypot(x1 - x0, y1 - y0); return [new THREE.PlaneGeometry(a * u, w * u).rotateZ(Math.atan2(y1 - y0, x1 - x0)).translate((x0 + x1) / 2 * u, (y0 + y1) / 2 * u, 0), c]; }; // en pixeles de la foto, desde la punta de la flecha
      const num = (x, y, k) => (k === 4 ? [[0, 8, 0, 4], [0, 4, 5, 4], [4, 8, 4, 0]] : [[4, 8, 0, 8], [0, 8, 0, 0], [0, 0, 4.5, 0], [4.5, 0, 4.5, 4], [4.5, 4, 0, 4]]).map(([a, b, c, d]) => q(x + a, y + b, x + c, y + d, R, 1.3));
      const dot = ink([q(0, .6, -7, -10.5, R, 3.4), q(0, .6, 7, -10.5, R, 3.4), q(0, -9, 0, -44, R), q(0, -44, 0, -104, N, 2), q(-6, -14, 6, -14, R), q(-4, -26, 4, -26, N, 2), q(-6, -40, 6, -40, R), q(-3.5, -58, 3.5, -58, N, 2), q(-3.5, -104, 3.5, -104, N, 2), ...num(8, -18, 4), ...num(8, -44, 6)]); dot.position.z = -.0088; h.add(dot); dot.visible = false; O.acog = { h, dot, lens, glass, keep: [dot, lens, glass] };
    }
  }
  const tip = new THREE.Group(); if (rail) { g.add(tip); g.userData.tip = tip; } const post = rail ? tip : g; // las miras de hierro se guardan al poner otra
  if (id === 'ak') {
    const S = mat(0x44474d, .6, .4), K = mat(0x2b2d31, .5, .46), E = mat(0x8b8f96, .75, .32), W = mat(0x7b4526, -1, .42), W2 = mat(0x6a3a20, -1, .46), D = mat(0x08080a, .2, .8);
    // Cajón, tapa con nervios y munición a la vista
    side(S, [[-.205, -.006], [.088, -.006], [.09, .03], [.078, .05], [-.205, .05]], .034, { bev: .003 }); bar(S, arch(.0158, .046, .063), -.128, .082, .003); for (const z of [-.1, -.066, -.032, .002, .036]) bar(S, arch(.0171, .05, .063), z - .0045, z + .0045, .0015);
    side(K, [[-.072, .034], [.03, .034], [.03, .052], [-.072, .052]], .0355, { x: .001, bev: .001 }); rod(E, .0075, [.011, .05, -.07], [.011, .05, .02]); // ventana y portacerrojo
    rod(E, .0042, [.014, .052, -.045], [.04, .056, -.047]); mesh(new THREE.SphereGeometry(.0062, 10, 8), E, .041, .0562, -.047, g); // palanca de carga
    side(K, [[-.07, .012], [.05, .021], [.07, .034], [.07, .042], [.055, .038], [.045, .03], [-.07, .018]], .0035, { x: .0195, bev: .001 }); pin(E, .006, .034, .062, .041); // selector
    for (const [y, z, R] of [[.004, -.185, .0035], [.036, -.19, .0035], [.004, -.125, .003], [.008, -.02, .0035], [.008, .022, .0035], [.004, .07, .003], [.034, .078, .003]]) pin(E, R, y, z, .0362); // remaches y ejes
    for (const s of [-1, 1]) side(S, [[-.118, .004], [-.07, .004], [-.07, .022], [-.118, .022]], .0015, { x: s * .0172, bev: .0006, smooth: true }); // hundido sobre el cargador
    // Alza, tubo de gases, guardamanos y cañón
    side(S, [[-.215, .018], [-.128, .018], [-.128, .06], [-.15, .081], [-.2, .086], [-.215, .078]], .027, { bev: .003 }); side(E, [[-.205, .084], [-.13, .075], [-.13, .08], [-.205, .091]], .0135, { bev: .001 }); for (const s of [-1, 1]) b(K, .0075, .016, .009, s * .0108, .0945, -.2); rod(K, .0045, [-.0135, .083, -.188], [.0135, .083, -.188]);
    side(W, [[-.4, .006], [-.36, -.004], [-.3, -.006], [-.24, -.003], [-.212, .002], [-.212, .047], [-.3, .049], [-.4, .047]], .047, { bev: .012, seg: 4 }); for (const s of [-1, 1]) side(D, [[-.37, .034], [-.25, .034], [-.25, .038], [-.37, .038]], .001, { x: s * .0236, bev: 0 }); // madera baja con su ranura
    turn(W, [[.001, -.214], [.0155, -.215], [.0185, -.235], [.0185, -.33], [.0155, -.352], [.001, -.353]], 0, .068); for (const z of [-.212, -.403]) side(S, [[z - .006, -.002], [z + .006, -.002], [z + .006, z < -.3 ? .05 : .03], [z - .006, z < -.3 ? .05 : .03]], .05, { bev: .004 });
    turn(S, [[.001, -.35], [.0105, -.351], [.0105, -.44], [.0118, -.441], [.0118, -.452], [.0098, -.453], [.0098, -.478], [.001, -.479]], 0, .068); side(S, [[-.492, .02], [-.455, .02], [-.452, .045], [-.462, .08], [-.484, .08], [-.494, .045]], .022, { bev: .004 }); // bloque de gases
    turn(S, [[.001, -.2], [.0125, -.201], [.0125, -.45], [.0102, -.47], [.0102, -.585], [.0145, -.586], [.0145, -.628], [.0102, -.629], [.0102, -.672], [.0128, -.673], [.0128, -.715], [.0118, -.72], [.0062, -.72], [.0062, -.7], [.001, -.7]], 0, .03, g, 24); // cañón con boca hueca
    rod(E, .0032, [0, .011, -.4], [0, .011, -.655], .0032); rod(E, .0046, [0, .011, -.64], [0, .011, -.66]); // baqueta
    side(S, [[-.624, .036], [-.59, .036], [-.593, .058], [-.6, .07], [-.616, .07], [-.622, .058]], .018, { bev: .003 }); for (const s of [-1, 1]) side(S, [[-.617, .064], [-.598, .064], [-.6, .09], [-.607, .1], [-.613, .09]], .0042, { x: s * .0118, bev: .0012 }); rod(sight, .0027, [0, .066, -.607], [0, .105, -.607], .0023, post); // torre con orejas y punto rojo
    // Empuñadura, guardamonte y culata
    side(W2, [[.014, -.004], [.06, -.005], [.066, -.03], [.083, -.085], [.082, -.104], [.06, -.109], [.046, -.1], [.034, -.055], [.022, -.032]], .031, { bev: .01, seg: 4, smooth: true });
    tube(S, .0031, [[0, -.006, -.07], [0, -.03, -.068], [0, -.042, -.05], [0, -.043, -.01], [0, -.034, .016], [0, -.016, .026]]); tube(E, .0034, [[0, -.002, -.012], [0, -.018, -.011], [0, -.03, -.02], [0, -.034, -.024]], g, 8); side(S, [[-.083, -.004], [-.066, -.004], [-.07, -.026], [-.078, -.03]], .012, { bev: .002 }); // gatillo y retén
    side(W, [[.082, .046], [.12, .045], [.2, .038], [.302, .028], [.302, -.084], [.27, -.076], [.2, -.046], [.13, -.012], [.082, -.002]], .037, { bev: .0125, seg: 5 }); side(K, [[.298, .031], [.3055, .03], [.3055, -.087], [.298, -.088]], .038, { bev: .003 }); tube(S, .0024, [[-.02, -.03, .235], [-.027, -.034, .228], [-.027, -.05, .245], [-.02, -.05, .252]], g, 10);
    // Cargador curvo con nervios
    const C = [[-.097, .004], [-.1, -.04], [-.111, -.085], [-.13, -.13], [-.156, -.172]], off = (a, e, k = 1) => { const L = [], N = []; C.forEach(([z, y], i) => { const [z0, y0] = C[Math.max(0, i - 1)], [z1, y1] = C[Math.min(4, i + 1)], d = Math.hypot(z1 - z0, y1 - y0), nz = -(y1 - y0) / d, ny = (z1 - z0) / d; if (i < k) return; L.push([z + nz * a, y + ny * a]); N.unshift([z + nz * e, y + ny * e]); }); return [...L, ...N]; };
    const fine = pts => { const n = pts.length / 2, one = l => new THREE.SplineCurve(l.map(q => new THREE.Vector2(...q))).getPoints(low ? 6 : 14).map(q => [q.x, q.y]); return [...one(pts.slice(0, n)), ...one(pts.slice(n))]; };
    side(S, fine(off(-.031, .031, 0)), .0255, { p: mag, bev: .003 }); for (const a of [-.0265, -.009, .009, .0265]) side(S, fine(off(a - .0035, a + .0035)), .0285, { p: mag, bev: .0014, seg: 1 }); const base = b(S, .0285, .006, .068, 0, -.1735, -.1565, .56, mag); base.position.y -= .001;
    g.userData.muzzle = V(0, .03, -.72);
  } else if (id === 'sniper') {
    const K = mat(0x1d1e21, .35, .42), M = mat(0x303237, .5, .4), E = mat(0x62656c, .7, .33), R = mat(0x141416, 0, .8), D = mat(0x040405, 0, .9), G = mat(0x1a2c4a, .1, .05);
    // Cajón superior achaflanado con ventanas, e inferior con pozo del cargador
    bar(M, [[-.024, .016], [.024, .016], [.0285, .024], [.0285, .058], [.018, .077], [-.018, .077], [-.0285, .058], [-.0285, .024]], -.385, .2, .0025);
    for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) { const z = -.36 + i * .034; side(D, [[z, .034], [z + .02, .034], [z + .02, .05], [z, .05]], .002, { x: s * .0281, bev: 0, smooth: true }); } for (const z of [-.19, -.15, .16, .185]) { const q = mesh(new THREE.CylinderGeometry(.0034, .0034, .003, 6), E, s * .0287, .03, z, g); q.rotation.z = Math.PI / 2; } side(K, [[-.19, .021], [.19, .021], [.19, .0245], [-.19, .0245]], .002, { x: s * .0284, bev: 0 }); }
    side(D, [[-.1, .036], [-.01, .036], [-.01, .057], [-.1, .057]], .002, { x: .0282, bev: 0 }); side(E, [[-.096, .039], [-.014, .039], [-.014, .053], [-.096, .053]], .002, { x: .0288, bev: .0006 }); side(K, [[-.1, .03], [.07, .03], [.07, .034], [-.1, .034]], .005, { x: .0285, bev: .001 }); // ventana de expulsión
    side(K, [[-.33, .018], [-.325, -.004], [-.2, -.01], [-.135, -.03], [.0, -.03], [.03, -.024], [.2, -.022], [.205, .018]], .046, { bev: .003 }); side(M, [[-.13, -.045], [-.01, -.045], [-.006, -.018], [-.134, -.018]], .05, { bev: .004 }); for (const z of [-.3, -.17, .03, .15]) pin(E, .0042, .004, z, .0475);
    // Riel con dientes
    b(K, .016, .008, .55, 0, .08, -.1); for (let i = 0; i < 27; i++) side(M, [[-.372 + i * .0205, .082], [-.3605 + i * .0205, .082], [-.3605 + i * .0205, .09], [-.372 + i * .0205, .09]], .0215, { bev: .0012, seg: 1 });
    // Cañón pesado acanalado y freno de boca en flecha
    turn(M, [[.001, -.38], [.0245, -.381], [.0245, -.4], [.0225, -.404], [.021, -.47], [.0178, -.478], [.0168, -.84], [.019, -.842], [.019, -.868], [.001, -.869]], 0, .045, g, 28); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, q = b(D, .0032, .0016, .32, Math.cos(a) * .0172, .045 + Math.sin(a) * .0172, -.655); q.rotation.z = a + Math.PI / 2; }
    { const half = [[.0165, .864], [.021, .88], [.046, .862], [.048, .868], [.048, .88], [.027, .914], [.046, .9], [.048, .906], [.048, .918], [.026, .955], [.0185, .976]], o = solidOf([...half, ...half.map(([x, z]) => [-x, z]).reverse()], .036, .003, false, [], 2).translate(0, 0, -.018).rotateX(-Math.PI / 2); mesh(crease(o), K, 0, .045, 0, g); for (const s of [-1, 1]) for (const z of [-.893, -.931]) { const q = b(D, .016, .02, .008, s * .036, .045, z); q.rotation.y = s * .56; } turn(D, [[.001, -.9755], [.0085, -.9756], [.0085, -.9768], [.001, -.9769]], 0, .045); turn(E, [[.0085, -.975], [.0118, -.9752], [.0118, -.978], [.0085, -.978]], 0, .045); }
    // Mira telescópica
    turn(K, [[.0188, .0655], [.0192, .072], [.0222, .072], [.0228, .066], [.0228, .034], [.021, .03], [.0165, .018], [.0165, -.005], [.021, -.012], [.021, -.05], [.0165, -.058], [.0165, -.12], [.018, -.13], [.0285, -.168], [.0295, -.18], [.0295, -.262], [.0265, -.262], [.0265, -.25]], 0, .128, g, 28); for (const [z, a] of [[.05, .0236], [.056, .0236], [.062, .0236], [-.185, .0302], [-.256, .0302]]) turn(E, [[a - .002, z + .0018], [a, z + .0012], [a, z - .0012], [a - .002, z - .0018]], 0, .128, g, 28);
    turn(G, [[.0268, -.252], [.014, -.2485], [.001, -.247]], 0, .128, g, 24); turn(G, [[.001, .068], [.011, .0675], [.0195, .066]], 0, .128, g, 20);
    const knob = (x, y, z, ax) => { for (const [a, l, o, m] of [[.0105, .008, .004, K], [.0125, .014, .014, M], [.0105, .003, .0225, E]]) { const q = mesh(new THREE.CylinderGeometry(a, a, l, 18), m, x + (ax ? o : 0), y + (ax ? 0 : o), z, g); if (ax) q.rotation.z = Math.PI / 2; } if (!low) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, c = Math.cos(a) * .0125, s = Math.sin(a) * .0125; if (ax) rod(K, .0009, [x + .008, y + c, z + s], [x + .02, y + c, z + s], .0009, g, 4); else rod(K, .0009, [x + c, y + .008, z + s], [x + c, y + .02, z + s], .0009, g, 4); } }; knob(0, .147, -.031, false); knob(.019, .128, -.031, true);
    for (const z of [-.1, .008]) { turn(M, [[.016, z + .011], [.0205, z + .0105], [.0205, z - .0105], [.016, z - .011]], 0, .128); side(M, [[z - .012, .088], [z + .012, .088], [z + .009, .113], [z - .009, .113]], .024, { bev: .003 }); if (!low) for (const s of [-1, 1]) for (const e of [-.006, .006]) rod(E, .0022, [s * .021, .123, z + e], [s * .021, .134, z + e], .0022, g, 6); }
    // Culata hueca, cantonera de goma y monopié
    side(K, [[.195, .074], [.33, .071], [.342, .06], [.342, -.055], [.322, -.062], [.298, -.05], [.275, -.02], [.195, -.02]], .042, { bev: .005, seg: 3, holes: [[[.222, .006], [.3, .006], [.314, -.01], [.308, -.03], [.292, -.02], [.272, -.006], [.222, -.006]]] }); side(R, [[.2, .072], [.318, .07], [.312, .084], [.215, .085]], .03, { bev: .006, seg: 3 }); // carrillera
    side(R, [[.34, .068], [.358, .064], [.364, .03], [.363, -.03], [.356, -.062], [.34, -.06]], .047, { bev: .006, seg: 3 }); for (let i = 0; i < 9; i++) b(D, .0478, .0022, .01, 0, .046 - i * .012, .353); rod(M, .0085, [0, -.045, .305], [0, -.075, .305]); rod(E, .0055, [0, -.07, .305], [0, -.098, .305]); rod(R, .011, [0, -.095, .305], [0, -.104, .305]);
    // Empuñadura rugosa, guardamonte y gatillo
    side(R, [[.06, -.018], [.102, -.018], [.108, -.04], [.126, -.1], [.123, -.116], [.1, -.121], [.088, -.112], [.079, -.072], [.068, -.045]], .034, { bev: .011, seg: 4, smooth: true }); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const y = -.052 - i * .0095, z = .0955 + i * .0026; side(D, [[z - .012, y], [z + .012, y], [z + .012, y + .0022], [z - .012, y + .0022]], .0012, { x: s * .0168, bev: 0 }); }
    tube(K, .0036, [[0, -.024, -.012], [0, -.05, -.008], [0, -.06, .012], [0, -.06, .045], [0, -.05, .066]]); tube(E, .0036, [[0, -.02, .034], [0, -.034, .036], [0, -.045, .029], [0, -.05, .024]], g, 8);
    // Bípode
    side(M, [[-.345, -.02], [-.285, -.02], [-.285, .004], [-.345, .004]], .05, { bev: .004 }); rod(E, .005, [-.034, -.012, -.315], [.034, -.012, -.315]);
    for (const s of [-1, 1]) { const A = V(s * .027, -.012, -.315), B = open ? V(s * .088, -.232, -.335) : V(s * .037, -.014, -.585), at = k => A.clone().lerp(B, k).toArray(); rod(M, .0085, at(0), at(.55), .0075); rod(E, .0052, at(.5), at(.97)); rod(K, .0098, at(.5), at(.57)); rod(K, .0098, at(.04), at(.12)); const f = open ? mesh(new THREE.CylinderGeometry(.01, .019, .013, 14), R, B.x, -.2365, B.z, g) : rod(R, .0125, at(.97), at(1.03), .011); f.castShadow = true; }
    // Cerrojo y cargador
    const bolt = new THREE.Group(); bolt.position.set(.03, .05, .06); g.add(bolt); rod(E, .0055, [-.002, 0, 0], [.03, -.004, .004], .0048, bolt); mesh(new THREE.SphereGeometry(.0105, 14, 10), K, .036, -.005, .005, bolt); b(E, .006, .014, .03, 0, 0, 0, 0, bolt); g.userData.bolt = bolt;
    side(M, [[-.122, -.02], [-.022, -.02], [-.018, -.128], [-.112, -.128]], .037, { p: mag, bev: .003 }); for (const z of [-.1, -.076, -.052]) side(K, [[z, -.05], [z + .011, -.05], [z + .0125, -.12], [z + .0015, -.12]], .0395, { p: mag, bev: .0016, seg: 1 }); side(R, [[-.117, -.126], [-.013, -.126], [-.012, -.137], [-.117, -.137]], .042, { p: mag, bev: .003 });
    g.userData.muzzle = V(0, .045, -.98);
  } else if (id === 'lmg') { // M249 negra con caja de cinta
    const K = mat(0x1b1c1f, .45, .42), M = mat(0x2c2e33, .55, .4), E = mat(0x5d6067, .7, .34), F = mat(0x131315, 0, .72), D = mat(0x050506, 0, .9), B = mat(0xb98a3a, .8, .32), C = mat(0x8a4a22, .6, .4);
    side(M, [[-.215, -.018], [.1, -.018], [.112, -.006], [.112, .046], [-.215, .046]], .042, { bev: .003 }); side(K, [[-.19, .044], [.1, .044], [.1, .058], [.05, .07], [-.15, .074], [-.19, .064]], .046, { bev: .005, seg: 3 }); // cajón y tapa de alimentación
    for (let i = 0; i < 4; i++) side(D, [[-.14 + i * .035, .0735], [-.122 + i * .035, .0735], [-.122 + i * .035, .0755], [-.14 + i * .035, .0755]], .03, { bev: 0 }); for (const s of [-1, 1]) { side(E, [[-.2, .012], [.1, .012], [.1, .016], [-.2, .016]], .0015, { x: s * .0214, bev: 0 }); for (const z of [-.19, -.02, .05, .09]) rod(E, .0035, [s * .019, -.006, z], [s * .0228, -.006, z]); }
    rod(E, .005, [.022, .03, -.06], [.05, .03, -.06]); side(D, [[-.09, .0], [-.03, .0], [-.03, .022], [-.09, .022]], .002, { x: .0212, bev: 0 }); // palanca y expulsión
    side(K, [[.0, .07], [.04, .07], [.04, .088], [.012, .09]], .026, { bev: .002 }); // alza
    // Guardamanos, tubo de gases, cañón con aletas y apagallamas
    side(F, [[-.41, -.012], [-.39, -.03], [-.24, -.032], [-.212, -.02], [-.212, .03], [-.41, .03]], .052, { bev: .01, seg: 3 }); for (let i = 0; i < 5; i++) side(D, [[-.385 + i * .034, -.012], [-.365 + i * .034, -.012], [-.365 + i * .034, .012], [-.385 + i * .034, .012]], .0535, { bev: 0 });
    turn(K, [[.001, -.4], [.0115, -.401], [.0115, -.56], [.014, -.561], [.014, -.59], [.001, -.591]], 0, .006); side(M, [[-.59, .0], [-.562, .0], [-.562, .05], [-.59, .05]], .024, { bev: .003 });
    turn(M, [[.001, -.2], [.0165, -.201], [.0165, -.42], [.0125, -.425], [.0118, -.7], [.0165, -.701], [.0165, -.745], [.0145, -.79], [.008, -.79], [.008, -.77], [.001, -.77]], 0, .042, g, 24); side(K, [[-.42, .058], [-.215, .058], [-.215, .068], [-.42, .066]], .034, { bev: .003 });
    side(M, [[-.69, .05], [-.665, .05], [-.67, .098], [-.683, .098]], .008, { bev: .002 }); for (const s of [-1, 1]) side(M, [[-.69, .05], [-.665, .05], [-.668, .1], [-.685, .1]], .003, { x: s * .012, bev: .001 });
    tube(K, .0055, [[.012, .06, -.26], [.03, .105, -.265], [.03, .112, -.3], [.03, .112, -.38]]); rod(F, .0115, [.03, .112, -.285], [.03, .112, -.385]); // asa
    for (const s of [-1, 1]) { rod(M, .007, [s * .02, -.012, -.55], [s * .03, -.036, -.31]); rod(E, .005, [s * .03, -.036, -.31], [s * .033, -.042, -.25]); } side(M, [[-.565, -.02], [-.535, -.02], [-.535, .004], [-.565, .004]], .046, { bev: .003 }); // bípode plegado
    // Empuñadura, gatillo y culata
    side(F, [[.03, -.014], [.078, -.014], [.084, -.04], [.1, -.1], [.096, -.116], [.066, -.118], [.056, -.08], [.044, -.045]], .034, { bev: .01, seg: 3, smooth: true }); tube(K, .0036, [[0, -.016, -.03], [0, -.045, -.026], [0, -.052, .0], [0, -.05, .035], [0, -.04, .048]]); tube(E, .0034, [[0, -.014, .012], [0, -.028, .012], [0, -.04, .004]], g, 8);
    side(F, [[.11, .046], [.18, .05], [.335, .05], [.34, .04], [.34, -.078], [.325, -.086], [.29, -.074], [.22, -.03], [.11, -.014]], .038, { bev: .009, seg: 4 }); side(D, [[.338, .05], [.35, .048], [.35, -.084], [.338, -.086]], .042, { bev: .003 });
    // Caja de 60 cartuchos y cinta que entra por la izquierda
    side(F, [[-.205, -.045], [-.06, -.045], [-.056, -.056], [-.06, -.158], [-.07, -.166], [-.195, -.166], [-.205, -.156]], .082, { p: mag, x: -.018, bev: .008, seg: 3 }); side(K, [[-.19, -.022], [-.075, -.022], [-.07, -.05], [-.195, -.05]], .06, { p: mag, x: -.01, bev: .004 }); for (const z of [-.17, -.132, -.094]) side(D, [[z - .003, -.06], [z + .003, -.06], [z + .003, -.15], [z - .003, -.15]], .085, { p: mag, x: -.018, bev: .001 });
    for (let i = 0; i < 9; i++) { const t = i / 8, a = t * 1.9, x = -.026 - Math.sin(a) * .036, y = -.036 + t * .088; rod(B, .0052, [x, y, -.172], [x, y, -.128], .0052, mag); rod(C, .0036, [x, y, -.172], [x, y, -.19], .001, mag); rod(D, .006, [x, y, -.15], [x, y, -.143], .006, mag); }
    g.userData.muzzle = V(0, .042, -.79);
  } else if (WEAPONS[id].knife) { // de frente: la hoja sube hacia la izquierda y el mango baja hacia la derecha, como se ven en la mano
    const R = mat(0xb50d16, .5, .34), R2 = mat(0xe0262a, .55, .28), E = mat(0xd4d6da, .8, .25), F = mat(0x17171a, 0, .68), T = mat(0x0a0a0b, 0, .92), blade = new THREE.Group(); g.add(blade); g.userData.blade = blade;
    if (id === 'karambit') { // mango negro con cuatro surcos, garra roja y argolla roja al final
      const u = .00042, P = l => l.map(([x, y]) => [(x - 492) * u, (450 - y) * u]), px = (m, l, d, o = {}) => plate(m, P(l), d, { p: blade, ...o }); blade.position.set(62 * u, -150 * u, 0); // gira sobre la argolla
      const spine = curve([[60, 182], [112, 149], [178, 125], [245, 120], [302, 137], [362, 178]], 26), mid = curve([[66, 180], [130, 158], [200, 149], [262, 163], [308, 197], [338, 236]], 26), edge = curve([[60, 182], [140, 169], [202, 171], [252, 186], [292, 210], [322, 248]], 26), rim = edge.map(([x, y]) => [x - 1, y + 3.5]);
      px(R, [...spine, ...[...mid].reverse()], .0056, { bev: .0012 }); px(R2, [...mid, ...[...edge].reverse()], .0036, { bev: .0009 }); px(E, [...edge, ...[...rim].reverse()], .0012, { bev: 0 }); // lomo, desbaste y filo
      px(F, [[312, 250], [322, 265], [348, 252], [371, 243], [383, 258], [390, 282], [401, 303], [417, 301], [426, 316], [424, 340], [433, 359], [451, 351], [462, 364], [457, 388], [455, 408], [500, 404], [548, 419], [553, 396], [539, 355], [515, 308], [480, 250], [440, 205], [405, 174], [380, 152], [364, 160], [336, 205]], .017, { bev: .0045, seg: 4, smooth: true });
      px(T, [[398, 205], [436, 226], [487, 283], [508, 332], [482, 330], [441, 272], [402, 246]], .0182, { bev: .0006 }); px(T, [[372, 172], [392, 186], [352, 236], [332, 244], [342, 214]], .0176, { bev: .0006 }); // goma de las cachas
      if (!low) { for (let i = 0; i < 6; i++) { const q = b(T, .0035, .0016, .012, 0, 0, 0, 0, blade), [x, y] = P([[412 + i * 11, 176 + i * 11.5]])[0]; q.position.set(x, y, 0); q.rotation.z = .75; } for (let i = 0; i < 5; i++) { const q = b(T, .0042, .0028, .0125, 0, 0, 0, 0, blade), [x, y] = P([[525 + i * 6, 322 + i * 15]])[0]; q.position.set(x, y, 0); q.rotation.z = .3; } for (let i = 0; i < 7; i++) for (const z of [-1, 1]) { const [x, y] = P([[412 + i * 13, 226 + i * 15]])[0], q = b(F, .012, .0011, .0006, 0, 0, 0, 0, blade); q.position.set(x, y, z * .0092); q.rotation.z = .2; } }
      const [hx, hy] = P([[343, 183]])[0]; { const q = mesh(new THREE.CylinderGeometry(.0036, .0036, .0188, 14), T, hx, hy, 0, blade); q.rotation.x = Math.PI / 2; }
      const ring = oval(492, 450, 51, 47, 26); ring.splice(23, 1, [537, 492], [531, 508]); px(R, ring, .0068, { bev: .0014, holes: [P(oval(492, 450, 34, 31, 16))] }); // argolla con su punta
      g.userData.spin = k => { blade.rotation.z = -k * 6.283; }; g.userData.spin(0);
    } else { // mariposa: dos cachas caladas que giran sobre la hoja
      const A = .68, at = (x, y) => V(x * Math.cos(A) - y * Math.sin(A), x * Math.sin(A) + y * Math.cos(A), 0), held = new THREE.Group(), free = new THREE.Group(), C = .0078; held.position.copy(at(C, .056)); held.rotation.z = A; g.add(held); blade.position.copy(held.position); free.position.set(-2 * C, 0, 0); blade.add(free); g.userData.free = free;
      for (const p of [held, free]) {
        const out = [[-.0052, .0068], [.0052, .0068], [.0066, .002], [.006, -.03], [.0066, -.075], [.0071, -.118], [.005, -.1245], [-.005, -.1245], [-.0071, -.118], [-.0066, -.075], [-.006, -.03], [-.0066, .002]], holes = [-.024, -.047, -.07, -.093].map(y => oval(0, y, .0027, .0082));
        for (const t of [-1, 1]) plate(t > 0 ? R : R, out, .0036, { p, z: t * .0044, bev: .0009, holes }); plate(T, out.map(([x, y]) => [x * .8, y * .985]), .0052, { p, bev: 0 });
        for (const y of [0, -.114]) { const q = mesh(new THREE.CylinderGeometry(.0031, .0031, .0136, 12), E, 0, y, 0, p); q.rotation.x = Math.PI / 2; }
      }
      plate(E, [[-.0035, -.122], [.0035, -.122], [.0035, -.136], [.009, -.139], [.009, -.143], [-.0035, -.143]], .003, { p: free, bev: .0006 }); // seguro
      const sp = [[.0046, -.004], [.0046, .07], ...curve([[.0046, .07], [.0012, .088], [-.0045, .106], [-.0098, .122]], 10)], ed = [[-.0205, -.004], [-.0205, .012], [-.0175, .016], [-.0196, .022], ...curve([[-.0196, .022], [-.0202, .07], [-.0172, .098], [-.0098, .122]], 12)], md = [[-.0085, .02], [-.0085, .088], [-.0098, .122]];
      plate(R, [...sp, ...[...md].reverse(), [-.0175, .016], [-.0205, .012], [-.0205, -.004]], .0046, { p: blade, bev: .0009 }); plate(R2, [...md, ...[...ed.slice(3)].reverse()], .003, { p: blade, bev: .0007 }); const cut = ed.slice(4); plate(E, [...cut, ...cut.map(([x, y]) => [x + .0014, y - .0006]).reverse()], .0034, { p: blade, bev: 0 }); plate(T, [[-.0015, .024], [.0005, .024], [.0005, .066], [-.0015, .066]], .0049, { p: blade, bev: 0 });
      g.userData.spin = (k, x = 0) => { blade.rotation.z = A - k * Math.PI; free.rotation.z = (k * 3 + x * 2) * Math.PI; }; g.userData.spin(0); // k = 1: cerrada
    }
    if (low) { const q = new THREE.Group(); q.rotation.y = -Math.PI / 2; q.position.set(0, -.045, .05); for (const o of [...g.children]) if (o !== mag) q.add(o); g.add(q); }
    g.userData.muzzle = V();
  } else { // M590A1 negra: cañón pesado, tubo cargador, miras de anillo y culata de polímero
    const K = mat(0x1a1b1e, .35, .52), M = mat(0x26282c, .5, .44), E = mat(0x5f6269, .7, .34), F = mat(0x121214, 0, .74), D = mat(0x040405, 0, .9), R = mat(0x0c0c0d, 0, .9), pump = new THREE.Group(); g.add(pump); g.userData.pump = pump;
    // Cajón redondeado por arriba, ventana de expulsión y guardamonte
    bar(K, [[-.0195, -.02], [.0195, -.02], [.0215, -.012], [.0215, .036], [.017, .051], [.008, .0575], [-.008, .0575], [-.017, .051], [-.0215, .036], [-.0215, -.012]], -.19, .062, .003);
    side(D, [[-.135, .016], [-.05, .016], [-.05, .042], [-.135, .042]], .002, { x: .0212, bev: 0 }); side(E, [[-.131, .019], [-.056, .019], [-.056, .039], [-.131, .039]], .002, { x: .0218, bev: .0006 }); side(D, [[-.155, -.0215], [-.045, -.0215], [-.045, -.019], [-.155, -.019]], .027, { bev: 0 }); side(E, [[-.15, -.0225], [-.06, -.0215], [-.06, -.0195], [-.15, -.0195]], .019, { bev: .0006 }); // ventana y teja de carga
    for (const [y, z] of [[-.008, -.02], [-.006, .035], [.004, -.168]]) pin(E, .0034, y, z, .0442); side(E, [[.03, .056], [.05, .056], [.048, .0625], [.033, .0625]], .012, { bev: .0015 }); // pasadores y seguro de arriba
    tube(M, .0042, [[0, -.02, -.046], [0, -.042, -.044], [0, -.054, -.028], [0, -.055, .006], [0, -.046, .026], [0, -.024, .032]]); tube(E, .0034, [[0, -.018, -.002], [0, -.03, -.003], [0, -.041, -.01], [0, -.045, -.015]], g, 8);
    // Cañón de 20 pulgadas, tubo cargador hasta la boca, abrazadera y riel de bayoneta
    turn(M, [[.001, -.18], [.0185, -.181], [.0185, -.214], [.0145, -.222], [.0135, -.45], [.0135, -.768], [.0125, -.772], [.0092, -.772], [.0092, -.75], [.001, -.75]], 0, .035, g, 26); turn(D, [[.001, -.7495], [.0092, -.7496]], 0, .035);
    turn(K, [[.001, -.18], [.0142, -.181], [.0142, -.7], [.0165, -.701], [.0165, -.735], [.014, -.742], [.006, -.745], [.001, -.746]], 0, .002, g, 24); side(K, [[-.712, -.016], [-.684, -.016], [-.684, .05], [-.712, .05]], .0315, { bev: .005, seg: 3 }); side(M, [[-.752, -.0225], [-.69, -.0225], [-.69, -.0135], [-.752, -.0135]], .011, { bev: .0015 }); rod(E, .003, [-.0185, .018, -.698], [.0185, .018, -.698]);
    tube(E, .0026, [[-.006, -.0155, -.722], [-.006, -.03, -.718], [.006, -.03, -.718], [.006, -.0155, -.722]], g, 10);
    // Miras: anillo trasero con alas y poste con punto rojo
    side(K, [[-.035, .056], [.012, .056], [.01, .0635], [-.032, .0635]], .024, { bev: .0015 }); { const q = mesh(new THREE.TorusGeometry(.0078, .0023, 8, low ? 10 : 22), K, 0, .0795, -.01, post); q.castShadow = true; } b(K, .005, .01, .006, 0, .067, -.01, 0, post); for (const t of [-1, 1]) side(K, [[-.018, .062], [-.002, .062], [-.005, .088], [-.014, .088]], .003, { x: t * .0135, bev: .001, p: post });
    side(K, [[-.752, .046], [-.716, .046], [-.722, .058], [-.744, .058]], .014, { bev: .002 }); side(K, [[-.744, .056], [-.726, .056], [-.731, .077], [-.739, .077]], .0052, { bev: .001 }); rod(sight, .0042, [0, .069, -.733], [0, .0822, -.733], .0038, post);
    // Guardamanos de bombeo con costillas y sus dos barras
    turn(F, [[.0148, -.285], [.024, -.287], [.0262, -.295], [.0262, -.462], [.024, -.47], [.0148, -.472]], 0, .002, pump, 22); for (let k = 0; k < 9; k++) turn(F, [[.0255, -.299 - k * .0182], [.0285, -.302 - k * .0182], [.0285, -.309 - k * .0182], [.0255, -.312 - k * .0182]], 0, .002, pump, 22); for (const t of [-1, 1]) side(E, [[-.29, -.002], [-.15, -.002], [-.15, .005], [-.29, .005]], .0026, { x: t * .0168, p: pump, bev: .0005 });
    // Culata con empuñadura marcada y cantonera de goma
    side(F, [[.05, .046], [.085, .043], [.125, .03], [.2, .034], [.318, .032], [.322, -.088], [.3, -.092], [.21, -.062], [.15, -.046], [.124, -.066], [.104, -.108], [.082, -.118], [.056, -.108], [.045, -.07], [.04, -.03], [.046, -.018]], .034, { bev: .011, seg: 4 }); side(R, [[.316, .035], [.336, .032], [.342, -.03], [.337, -.092], [.318, -.094]], .037, { bev: .005, seg: 3 }); for (let k = 0; k < 8; k++) b(D, .0375, .002, .008, 0, .018 - k * .013, .335);
    if (!low) for (const t of [-1, 1]) for (let k = 0; k < 7; k++) { const q = b(D, .0008, .0022, .036, t * .0172, -.04 - k * .009, .074 + k * .0018); q.rotation.x = .1; } rod(E, .003, [-.012, -.083, .285], [.012, -.083, .285]); tube(E, .0026, [[-.006, -.08, .285], [-.006, -.1, .285], [.006, -.1, .285], [.006, -.08, .285]], g, 10);
    if (!low) { const S = mat(0x9c1f1c, 0, .5), L = mat(0xc49a45, .85, .3); rod(S, .0098, [0, -.02, -.1], [0, -.02, -.148], .0098, mag, 16); rod(L, .0101, [0, -.02, -.1], [0, -.02, -.085], .0101, mag, 16); rod(L, .0112, [0, -.02, -.086], [0, -.02, -.083], .0112, mag, 16); } // el cartucho que entra al recargar
    g.userData.muzzle = V(0, .035, -.78); if (low) pump.position.z = .1;
  }
  return g;
}
// Detalle según el tamaño en pantalla: a lo lejos se saltan las piezas que no llegan a un pixel. El índice guarda la versión completa y, detrás, las recortadas
function trim(g) {
  const { bits } = g.userData; if (!bits || g.userData.cuts) return g; const x = g.index.array, l = Array.from(x), cuts = [[0, 0, x.length]];
  for (const z of [.02, .035, .06, .1]) { const at = l.length; for (const [a, n, d] of bits) if (d >= z) for (let i = a; i < a + n; i++) l.push(x[i]); const n = l.length - at; if (n && n < cuts[cuts.length - 1][2] * .93) cuts.push([z, at, n]); else l.length = at; }
  g.setIndex(new THREE.BufferAttribute(new x.constructor(l), 1)); g.userData.cuts = cuts; g.setDrawRange(0, x.length); return g;
}
const trimEye = V(), trimAt = V();
function trimmed(r, s, cam) { // se elige al dibujar; sirve para cualquier cámara, también con la mira
  const { cuts } = this.geometry.userData; if (!cuts) return; const px = .7 * trimEye.setFromMatrixPosition(cam.matrixWorld).distanceTo(trimAt.setFromMatrixPosition(this.matrixWorld)) / (cam.projectionMatrix.elements[5] * r.domElement.height * .5); // metros que miden siete décimas de pixel
  let c = cuts[0]; for (const q of cuts) if (q[0] <= px) c = q; this.geometry.setDrawRange(c[1], c[2]);
}
// Funde un arma dejando sueltas las partes que se mueven o se quitan
function finish(g, mat) {
  const { mag, bolt, pump, blade, free, hand, curl, open, optics, tip } = g.userData, inner = [free, curl, open].filter(Boolean), O = Object.values(optics || {}), parts = [mag, bolt, pump, blade, hand, tip, ...O.map(o => o.h)].filter(Boolean); for (const q of inner) bake(q, [], mat);
  for (const q of parts) if (q.children.length) bake(q, [...inner, ...O.flatMap(o => o.keep)], mat); if (g.children.some(q => !parts.includes(q))) bake(g, parts, mat); return g;
}
const gunGeo = {}, botGun = id => gunGeo[id] ||= trim(bake(gunModel(id, false, true)).geometry);
// Sombra redonda bajo cada personaje: evita recalcular todo el mapa de sombras en cada fotograma
// Silueta aplastada contra el suelo en la dirección del sol; la plantilla evita que se sume sobre sí misma
const castMat = new THREE.MeshBasicMaterial({ forceSinglePass: true, color: 0x0b0a0c, transparent: true, opacity: .5, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
const shadeGeo = new THREE.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2), shadeMat = new THREE.MeshBasicMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(.35, 'rgba(255,255,255,.75)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })(), color: 0x0a090a, transparent: true, opacity: .62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
const SKIN = [0xb67f5c, 0xc99470], HOODIE = 0x34343c;
// Palestina negra: rejilla de rombos y franjas en gris claro
const scarfTex = tex(256, (g, s) => {
  g.fillStyle = '#17171b'; g.fillRect(0, 0, s, s); g.strokeStyle = '#8f8f98'; g.lineWidth = 5;
  for (let i = -8; i < 16; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 176, 176); g.moveTo(i * 32, 0); g.lineTo(i * 32 - 176, 176); g.stroke(); }
  g.fillStyle = '#17171b'; g.fillRect(0, 176, s, 80); g.fillStyle = '#c9c9d0'; g.fillRect(0, 186, s, 6); g.fillRect(0, 238, s, 6);
  for (let i = 0; i < 16; i++) g.fillRect(i * 16, 206 + (i % 2) * 10, 10, 8);
});
// Máscara del compañero: calavera con el verde, blanco y rojo de la bandera sobre pasamontañas negro
const skullTex = tex(512, (g, s) => {
  const X = u => u * s, face = () => { g.beginPath(); g.moveTo(X(.5), X(.1)); g.bezierCurveTo(X(.86), X(.1), X(.92), X(.3), X(.86), X(.44)); g.bezierCurveTo(X(.85), X(.54), X(.78), X(.56), X(.74), X(.62)); g.lineTo(X(.7), X(.82)); g.quadraticCurveTo(X(.6), X(.92), X(.5), X(.92)); g.quadraticCurveTo(X(.4), X(.92), X(.3), X(.82)); g.lineTo(X(.26), X(.62)); g.bezierCurveTo(X(.22), X(.56), X(.15), X(.54), X(.14), X(.44)); g.bezierCurveTo(X(.08), X(.3), X(.14), X(.1), X(.5), X(.1)); g.closePath(); };
  g.fillStyle = '#141416'; g.fillRect(0, 0, s, s); g.save(); face(); g.clip();
  g.fillStyle = '#0a8a4c'; g.fillRect(0, 0, X(.37), s); g.fillStyle = '#f6f4ec'; g.fillRect(X(.37), 0, X(.26), s); g.fillStyle = '#d3202c'; g.fillRect(X(.63), 0, s, s);
  const dark = (x, y, a, b, o) => { const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, `rgba(0,0,0,${o})`); q.addColorStop(1, 'rgba(0,0,0,0)'); g.save(); g.translate(X(x), X(y)); g.scale(X(a), X(b)); g.fillStyle = q; g.fillRect(-1, -1, 2, 2); g.restore(); };
  for (const m of [-1, 1]) { dark(.5 + m * .27, .63, .12, .13, .75); dark(.5 + m * .17, .4, .17, .14, .55); dark(.5 + m * .36, .3, .08, .2, .45); } dark(.5, .74, .25, .1, .3); // pómulos hundidos
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = X(.014); for (const m of [-1, 1]) { g.beginPath(); g.moveTo(X(.5 + m * .31), X(.52)); g.quadraticCurveTo(X(.5 + m * .22), X(.56), X(.5 + m * .13), X(.53)); g.stroke(); }
  g.fillStyle = '#08080a';
  for (const m of [-1, 1]) { g.beginPath(); g.moveTo(X(.5 + m * .07), X(.4)); g.bezierCurveTo(X(.5 + m * .09), X(.31), X(.5 + m * .25), X(.29), X(.5 + m * .275), X(.37)); g.bezierCurveTo(X(.5 + m * .29), X(.47), X(.5 + m * .11), X(.51), X(.5 + m * .07), X(.4)); g.fill(); }
  g.beginPath(); g.moveTo(X(.5), X(.47)); g.bezierCurveTo(X(.56), X(.52), X(.57), X(.59), X(.535), X(.6)); g.lineTo(X(.5), X(.575)); g.lineTo(X(.465), X(.6)); g.bezierCurveTo(X(.43), X(.59), X(.44), X(.52), X(.5), X(.47)); g.fill();
  g.beginPath(); g.moveTo(X(.29), X(.725)); g.quadraticCurveTo(X(.5), X(.765), X(.71), X(.725)); g.lineTo(X(.7), X(.745)); g.quadraticCurveTo(X(.5), X(.79), X(.3), X(.745)); g.fill(); // mordida
  g.strokeStyle = '#08080a'; g.lineWidth = X(.011); for (let i = -4; i <= 4; i++) { const x = .5 + i * .043, y = .755 - Math.abs(i) * .004; g.beginPath(); g.moveTo(X(x), X(y - .075)); g.lineTo(X(x + i * .001), X(y + .07)); g.stroke(); }
  g.lineWidth = X(.007); for (const c of [[.44, .2, .46, .26, .43, .31, .45, .35], [.69, .18, .66, .24, .7, .28], [.33, .84, .36, .8, .35, .77], [.62, .87, .6, .82, .63, .8]]) { g.beginPath(); g.moveTo(X(c[0]), X(c[1])); for (let i = 2; i < c.length; i += 2) g.lineTo(X(c[i]), X(c[i + 1])); g.stroke(); } // grietas
  g.restore(); face(); g.strokeStyle = '#08080a'; g.lineWidth = X(.012); g.stroke();
});
const skullMat = surf({ map: skullTex }, { d: [3, .15, .2, .1], rough: .6 });
const scarfMat = surf({ map: scarfTex }, { d: [3, .35, .3, .4], bump: 1.5, rough: 1 });
function rose(r) { // emblema del juego: rosa de los vientos de cuatro puntas
  const q = new THREE.Shape(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, d = i % 2 ? r * .3 : r; q[i ? 'lineTo' : 'moveTo'](Math.sin(a) * d, Math.cos(a) * d); } return new THREE.ShapeGeometry(q);
}
// Cuadros propios en beige, negro, crema y rojo para la ropa de los enemigos de México
const plaidMat = surf({ map: tex(256, (g, s) => {
  g.fillStyle = '#c9a26a'; g.fillRect(0, 0, s, s);
  for (const flip of [0, 1]) { g.save(); if (flip) { g.translate(s, 0); g.rotate(Math.PI / 2); }
    for (const [x, w, c] of [[18, 40, 'rgba(38,34,30,.62)'], [62, 26, 'rgba(246,238,220,.75)'], [92, 40, 'rgba(38,34,30,.62)'], [186, 13, 'rgba(196,38,34,.8)'], [226, 7, 'rgba(246,238,220,.6)']]) { g.fillStyle = c; g.fillRect(x, 0, w, s); } g.restore(); }
  g.fillStyle = 'rgba(0,0,0,.06)'; for (let i = 0; i < s; i += 4) g.fillRect(0, i, s, 1.5);
}) }, { d: [2.6, .35, .4, .5], rough: .95 });
// Enemigos de Brasil: torso desnudo con músculo sombreado. Mitad de arriba: torso (el frente al centro); abajo, los brazos lisos
const BARE = [0x7a4f36, 0x553526, 0x6a4430, 0x8a5c40]; let bareN = 0;
const bareTex = tex(1024, (g, s) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, s, s);
  const soft = (x, y, a, b, o) => { g.save(); g.translate(x, y); g.scale(a, b); const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, `rgba(40,12,4,${o})`); q.addColorStop(1, 'rgba(40,12,4,0)'); g.fillStyle = q; g.fillRect(-1, -1, 2, 2); g.restore(); };
  // Torso de 1024x512: y = 0 cuello, 512 cintura
  for (const m of [-1, 1]) { soft(512 + m * 78, 236, 82, 20, .6); soft(512 + m * 150, 190, 26, 70, .35); soft(512 + m * 90, 400, 22, 110, .35); for (let k = 0; k < 3; k++) soft(512 + m * 34, 300 + k * 46, 42, 9, .42); soft(512 + m * 92, 205, 9, 8, .75); soft(m < 0 ? 60 : 964, 210, 60, 60, .22); }
  soft(512, 300, 9, 190, .5); soft(512, 428, 9, 10, .8); soft(4, 300, 12, 200, .45); soft(1020, 300, 12, 200, .45);
});
const bareMats = {}, bareMat = c => bareMats[c] ||= surf({ map: bareTex, color: c }, { d: [2, .1, .22, .08], rough: .58 });
const uvs = (g, a, b) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * a, u.getY(i) * b); return g; };
function soldier(team, civil = false, boss = false, chief = false, skull = false, bare = false) { // civil: enemigos vestidos de calle; el jefe va sin casco; bare: los de Brasil, sin camisa
  const ops = chief === 'ops', tone = bare ? BARE[bareN++ % BARE.length] : SKIN[team], g = new THREE.Group(), ally = !team, street = !ally && civil && !bare, skin = flat(tone, bare ? { roughness: .58 } : {}), plaid = [];
  const zone = (q, y0, h) => { const u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, y0 + u.getY(i) * h); return q; }, sleeve = (q, x0, y0) => { const u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, x0 + u.getY(i) * .2, y0 + u.getX(i) * .25); return q; }; // a su franja de la textura de piel
  const check = (geo, x, y, z, p) => { let q = plaid.find(o => o.parent === p); if (!q) { q = new THREE.Group(); p.add(q); plaid.push(q); } return mesh(geo, M.white, x, y, z, q); };
  const cloth = flat(ally ? HOODIE : ops ? 0x5c1213 : 0x656b45), pants = flat(ally ? 0x25252b : street ? 0x2a4670 : ops ? 0x4a1011 : 0x585d3d), gear = flat(ops ? 0x17181b : 0x3b402c), blue = flat(0x1f55c4), white = flat(0xf4f4f6);
  const box = (m, w, h, d, x, y, z, p) => mesh(boxG(w, h, d), m, x, y, z, p);
  const tube = (m, a, b, h, y, p, sz = .75) => { const q = mesh(new THREE.CylinderGeometry(a, b, h, 14), m, 0, y, 0, p); q.scale.z = sz; return q; };
  // Cuerpo de revolución con pliegues de tela. pts: [radio, altura] de abajo arriba
  const lathe = (pts, sz = 1, fold = .03) => {
    const o = new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(q => new THREE.Vector2(...q))).getPoints(isTouch ? 10 : 14).map(q => q.setX(Math.max(.001, q.x))), isTouch ? 12 : 16), P = o.attributes.position, s0 = rnd(6);
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = Math.atan2(x, z), k = 1 + fold * (Math.sin(y * 46 + Math.sin(a * 2 + s0) * 2.4) * .6 + Math.sin(a * 5 + y * 17 + s0) * .4) * (1 - Math.cos(a) * .2); P.setXYZ(i, x * k, y, z * k * sz); } o.computeVertexNormals(); return o;
  };
  // Segmento de brazo de a hasta b, con las puntas redondeadas
  const seg = (a, b, r0, r1, fold) => { const L = a.distanceTo(b), o = lathe([[.001, -r0 * .9], [r0 * .82, -r0 * .5], [r0, 0], [(r0 + r1) / 2 * 1.03, L * .5], [r1, L], [r1 * .8, L + r1 * .5], [.001, L + r1 * .85]], 1, fold); return o.applyMatrix4(new THREE.Matrix4().compose(a, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()), V(1, 1, 1))); };
  const TORSO = [[.25, -.03], [.27, .02], [.252, .1], [.246, .25], [.25, .38], [.25, .45], [.205, .535], [.095, .61]];
  const up = new THREE.Group(); up.position.y = .82; g.add(up);
  if (!street && !bare) mesh(lathe(TORSO, .68, .022), cloth, 0, 0, 0, up);
  const head = new THREE.Group(); head.position.y = .76; up.add(head);
  const scarfH = new THREE.Group(), scarfB = new THREE.Group(), maskG = new THREE.Group();
  const ball = (m, a, x, y, z, p, sx = 1, sy = 1, sz = 1) => { const q = mesh(new THREE.SphereGeometry(a, a < .03 ? 8 : 12, a < .03 ? 6 : 9), m, x, y, z, p); q.scale.set(sx, sy, sz); return q; };
  const eyes = (z = -.14) => { const iris = flat(0x2a1a10, { roughness: .1 }), eye = flat(0xe9e4dc, { roughness: .15 }), lid = flat(new THREE.Color(tone).multiplyScalar(.82)), hair = flat(0x1d1512, { roughness: 1 });
    for (const s of [-1, 1]) { ball(eye, .0175, s * .05, .03, z, head); ball(iris, .0095, s * .05, .029, z - .0105, head); ball(lid, .0195, s * .05, .0385, z + .0015, head, 1.12, .72, 1); const b = box(hair, .05, .011, .014, s * .052, .06, z - .008, head); b.rotation.set(-.2, s * .3, s * -.1); } };
  const face = () => { // mandíbula, nariz, labios y orejas
    const lip = flat(new THREE.Color(tone).multiply(new THREE.Color(0xd99a8c))); ball(skin, .118, 0, -.07, -.03, head, .95, .88, .98); if (!bare) ball(skin, .03, 0, -.14, -.115, head, 1.25, .8, .8);
    ball(skin, .017, 0, .018, -.158, head, .8, 1.9, .9); ball(skin, .019, 0, -.012, -.17, head, 1, .85, 1); for (const s of [-1, 1]) { ball(skin, .012, s * .015, -.016, -.16, head); ball(skin, .032, s * .147, .005, .005, head, .4, 1, .7); if (!bare) ball(skin, .04, s * .068, -.02, -.118, head, 1, .8, .7); }
    ball(lip, .024, 0, -.063, -.139, head, 1.15, .28, .6); ball(lip, .022, 0, -.076, -.136, head, 1.05, .34, .6);
  };
  const helmet = (flags, tint = 0x222226) => { // casco táctico negro: concha con orejeras, rieles, montura frontal, correas y bandera de México a cada lado
    const shell = flat(tint), rail = flat(0x121214), felt = flat(0x34343a), HY = .055;
    const dome = mesh(new THREE.SphereGeometry(.188, 20, 10, 0, 6.3, 0, 1.6), shell, 0, HY, .008, head); dome.scale.set(.98, 1, 1.06);
    const rim = mesh(new THREE.CylinderGeometry(.187, .194, .03, 20), shell, 0, HY - .005, .008, head); rim.scale.z = 1.06;
    const brim = box(shell, .22, .014, .05, 0, HY + .002, -.19, head); brim.rotation.x = -.22;
    const nape = mesh(new THREE.CylinderGeometry(.186, .176, .085, 14, 1, true, -1.25, 2.5), new THREE.MeshStandardMaterial({ color: tint, side: THREE.DoubleSide }), 0, HY - .05, .012, head); nape.scale.z = 1.05;
    box(rail, .062, .075, .03, 0, HY + .075, -.182, head).rotation.x = .42; box(felt, .034, .045, .034, 0, HY + .075, -.186, head).rotation.x = .42; // montura
    for (const s of [-1, 1]) {
      const ear = box(shell, .022, .085, .13, s * .172, HY - .045, .035, head); ear.rotation.z = s * .06; box(felt, .006, .035, .07, s * .186, HY - .04, .035, head);
      box(rail, .024, .036, .21, s * .19, HY + .032, .0, head); for (let k = 0; k < 6; k++) box(felt, .026, .018, .012, s * .192, HY + .032, -.075 + k * .03, head); box(rail, .03, .05, .035, s * .182, HY + .03, -.1, head); // riel
      for (const [y0, z0, y1, z1] of [[HY - .02, -.075, -.125, -.105], [HY - .04, .09, -.115, -.075]]) { const a = V(s * .166, y0, z0), b = V(s * .085, y1, z1), q = box(rail, .012, a.distanceTo(b), .02, 0, 0, 0, head); q.position.copy(a).add(b).multiplyScalar(.5); q.quaternion.setFromUnitVectors(V(0, 1, 0), a.sub(b).normalize()); }
      if (!flags) continue;
      const flag = new THREE.Group(), n = V(s * .82, .57, .02).normalize(); flag.position.set(0, HY, .008).addScaledVector(n, .19); flag.lookAt(flag.position.clone().add(n)); head.add(flag);
      [0x0c7a45, 0xf4f4f0, 0xc8202c].forEach((c, k) => box(flat(c), .042, .078, .012, (k - 1) * .042, 0, 0, flag)); box(rail, .134, .086, .008, 0, 0, -.003, flag);
      const seal = mesh(new THREE.CylinderGeometry(.014, .014, .003, 10), flat(0x6b4a24), 0, .002, .0075, flag); seal.rotation.x = Math.PI / 2; box(flat(0x3f7a3a), .022, .005, .003, 0, -.014, .0075, flag);
    }
    box(rail, .17, .022, .035, 0, -.135, -.09, head); // barbiquejo
  };
  if (ally) {
    // Sudadera: elástico, bolsillo canguro, cordones y capucha caída
    tube(pants, .275, .275, .07, -.01, up); box(pants, .26, .15, .04, 0, .1, -.185, up);
    for (const s of [-1, 1]) box(white, .012, .13, .012, s * .05, .38, -.175, up);
    const hood = mesh(new THREE.SphereGeometry(.17, 12, 8), cloth, 0, .5, .13, up); hood.scale.set(1.05, .6, .7);
    if (skull) { // Compañero: pasamontañas, máscara de calavera, casco con visión nocturna y micrófono
      const blk = flat(0x141416), rub = flat(0x1c1c20), edge = flat(0x3a3a42), lens = flat(0x39ff88, { emissive: 0x0c8a3c });
      mesh(new THREE.SphereGeometry(.152, 18, 14), blk, 0, -.02, -.01, head).scale.y = 1.12; tube(blk, .1, .15, .17, -.2, head, .95);
      const f = mesh(new THREE.SphereGeometry(.16, 26, 20, Math.PI * 1.5 - 1.25, 2.5, .75, 2), M.white, 0, -.012, -.014, maskG); f.scale.y = 1.16; head.add(maskG);
      helmet(false);
      box(rub, .05, .05, .05, 0, .18, -.19, head); box(rub, .036, .09, .03, 0, .215, -.2, head).rotation.x = .3; box(rub, .2, .03, .04, 0, .255, -.2, head); // montura y puente
      [-.115, -.042, .042, .115].forEach((x, k) => { // cuatro tubos levantados
        const t = new THREE.Group(); t.position.set(x, .262, -.215); t.rotation.set(.3, x * -3.4, 0); head.add(t);
        const c = (m, a, b, l, z) => { const q = mesh(new THREE.CylinderGeometry(a, b, l, 14), m, 0, 0, z, t); q.rotation.x = Math.PI / 2; };
        c(rub, .034, .034, .1, 0); c(edge, .037, .037, .014, -.02); c(rub, .036, .042, .035, -.062); c(lens, .031, .031, .006, -.081); c(rub, .027, .03, .03, .06);
      });
      for (const s of [-1, 1]) { const q = mesh(new THREE.CylinderGeometry(.05, .055, .04, 14), rub, s * .178, -.025, .01, head); q.rotation.z = Math.PI / 2; mesh(new THREE.CylinderGeometry(.032, .032, .05, 12), edge, s * .182, -.025, .01, head).rotation.z = Math.PI / 2; } // auriculares
      const mic = new THREE.CatmullRomCurve3([V(-.185, -.05, 0), V(-.175, -.1, -.09), V(-.11, -.115, -.165), V(-.05, -.112, -.185)]); mesh(new THREE.TubeGeometry(mic, 10, .006, 6), rub, 0, 0, 0, head); mesh(new THREE.SphereGeometry(.021, 10, 8), rub, -.045, -.112, -.186, head).scale.x = 1.4;
    } else {
    // Cabeza envuelta: solo queda libre la franja de los ojos
    head.add(scarfH); up.add(scarfB);
    mesh(new THREE.SphereGeometry(.18, 18, 12), M.white, 0, 0, .01, scarfH);
    box(skin, .2, .07, .05, 0, .032, -.138, head); eyes(-.155); ball(skin, .016, 0, .012, -.168, head, .8, 1.7, .9);
    const brow = mesh(new THREE.TorusGeometry(.165, .034, 8, 20), M.white, 0, .09, 0, scarfH); brow.rotation.x = 1.42;
    const wrap = mesh(new THREE.SphereGeometry(.17, 16, 10), M.white, 0, -.075, -.03, scarfH); wrap.scale.set(1, .62, 1);
    const knot = mesh(new THREE.SphereGeometry(.05, 8, 6), M.white, .1, .08, .16, scarfH); knot.scale.y = .8;
    for (const x of [.08, .13]) { const t = box(M.white, .035, .15, .02, x, 0, .19, scarfH); t.rotation.x = -.25; }
    const cowl = mesh(new THREE.TorusGeometry(.15, .065, 8, 18), M.white, 0, .57, -.01, scarfB); cowl.rotation.x = 1.5;
    const drape = mesh(new THREE.ConeGeometry(.2, .3, 4, 1), M.white, 0, .41, -.12, scarfB); drape.rotation.set(Math.PI, 0, 0); drape.scale.z = .5;
    }
  } else if (ops) {
    // Jefe de Brasil: operador especial de rojo, con portaplacas, casco y visor negros
    const blk = flat(0x121214), web = flat(0x2a2b30), edge = flat(0x3a3b42), red = flat(0x8e1a19), lens = flat(0xff2a1c, { emissive: 0x8a0f08, roughness: .15 }), olive = flat(0x3a3d34);
    const at = (a, y, rad = 1) => [Math.sin(a) * .292 * rad, y, -Math.cos(a) * .215 * rad], on = (m, w, h, d, a, y, rad) => { const q = box(m, w, h, d, ...at(a, y, rad), up); q.rotation.y = -a; return q; };
    tube(gear, .25, .276, .37, .27, up); for (const y of [.14, .19, .24, .29, .34]) tube(web, .279 - y * .055, .28 - y * .055, .012, y, up); // chaleco con cintas
    box(gear, .3, .33, .06, 0, .31, -.185, up); box(web, .2, .06, .02, 0, .43, -.218, up); box(red, .11, .042, .01, 0, .43, -.231, up); // placa y parche
    for (const x of [-.096, 0, .096]) { box(blk, .084, .15, .055, x, .2, -.235, up); box(web, .088, .04, .06, x, .262, -.236, up); box(red, .03, .012, .006, x, .262, -.268, up); } // portacargadores
    for (const s of [-1, 1]) { on(blk, .1, .17, .07, s * 1.35, .19, 1.06); on(web, .104, .045, .074, s * 1.35, .262, 1.07); { const c = new THREE.CatmullRomCurve3([V(s * .11, .44, -.19), V(s * .135, .525, -.13), V(s * .145, .572, 0), V(s * .135, .525, .13), V(s * .11, .44, .2)]), q = mesh(new THREE.TubeGeometry(c, 14, .034, 7), gear, 0, 0, 0, up); q.scale.set(1, 1, 1.02); } const g1 = ball(olive, .036, s * .205, .36, -.165, up, 1, 1.35, 1); box(edge, .018, .03, .018, g1.position.x, .415, -.165, up); } // costados, tirantes y granadas
    { const q = box(blk, .055, .12, .045, .13, .46, -.17, up); q.rotation.x = -.12; const w = mesh(new THREE.CylinderGeometry(.004, .006, .3, 6), blk, .145, .66, -.14, up); w.rotation.z = -.12; tube(web, .285, .285, .05, .01, up); box(edge, .07, .045, .02, 0, .01, -.215, up); } // radio, antena y cinturón
    for (const s of [-1, 1]) { on(blk, .09, .1, .06, s * .75, .0, 1.04); on(blk, .09, .1, .06, s * 2.2, .0, 1.04); } box(gear, .3, .36, .13, 0, .33, .235, up); box(blk, .24, .15, .06, 0, .25, .32, up); box(web, .31, .025, .135, 0, .42, .237, up); box(red, .12, .045, .01, 0, .42, .306, up); // bolsas y mochila
    // Cabeza: pasamontañas, máscara, visor rojo, orejeras y visión nocturna levantada
    mesh(new THREE.SphereGeometry(.152, 18, 14), blk, 0, -.02, -.01, head).scale.y = 1.1; tube(blk, .1, .155, .17, -.2, head, .95); helmet(false, 0x541213);
    const jaw = mesh(new THREE.SphereGeometry(.125, 16, 10), web, 0, -.07, -.05, head); jaw.scale.set(.95, .62, 1); for (const s of [-1, 1]) for (let k = 0; k < 3; k++) box(blk, .03, .006, .012, s * .045, -.055 - k * .016, -.166, head).rotation.y = s * -.35;
    const gog = mesh(new THREE.CylinderGeometry(.166, .162, .082, 22, 1, false, Math.PI - 1.12, 2.24), blk, 0, .025, -.006, head), vis = mesh(new THREE.CylinderGeometry(.17, .167, .054, 22, 1, false, Math.PI - .98, 1.96), lens, 0, .026, -.007, head); gog.scale.z = vis.scale.z = 1.03; box(blk, .012, .055, .014, 0, .024, -.178, head);
    box(blk, .05, .05, .05, 0, .18, -.19, head); box(blk, .036, .09, .03, 0, .215, -.2, head).rotation.x = .3; box(blk, .13, .03, .04, 0, .255, -.2, head);
    for (const x of [-.042, .042]) { const t = new THREE.Group(); t.position.set(x, .262, -.215); t.rotation.set(.3, x * -2, 0); head.add(t); for (const [m, a, b, l, z] of [[blk, .034, .034, .11, 0], [edge, .037, .037, .014, -.02], [blk, .036, .042, .035, -.067], [lens, .031, .031, .006, -.086]]) { const q = mesh(new THREE.CylinderGeometry(a, b, l, 14), m, 0, 0, z, t); q.rotation.x = Math.PI / 2; } }
    for (const s of [-1, 1]) { for (const [m, a, l, x] of [[blk, .052, .04, .178], [edge, .032, .05, .182]]) { const q = mesh(new THREE.CylinderGeometry(a, a, l, 14), m, s * x, -.025, .01, head); q.rotation.z = Math.PI / 2; } }
    const mic = new THREE.CatmullRomCurve3([V(-.185, -.05, 0), V(-.175, -.1, -.09), V(-.11, -.11, -.16), V(-.05, -.105, -.185)]); mesh(new THREE.TubeGeometry(mic, 10, .006, 6), blk, 0, 0, 0, head); ball(blk, .02, -.045, -.105, -.186, head, 1.4);
  } else if (bare) {
    // Sin camisa: torso y short blanco
    check(zone(lathe([[.205, -.03], [.212, .03], [.203, .12], [.214, .24], [.246, .36], [.252, .44], [.2, .535], [.086, .61]], .68, .003), .5, .5), 0, 0, 0, up);
    tube(white, .222, .24, .12, -.02, up, .72); tube(flat(0xd9dade), .226, .226, .035, .035, up, .72); for (const e of [-1, 1]) box(flat(0xcfd0d4), .009, .085, .009, e * .018, -.015, -.176, up).rotation.z = e * .12; // pretina y cordón
    const hair = flat(0x120d0b, { roughness: 1 }), crop = bareN % 2; mesh(new THREE.SphereGeometry(.15, 16, 12), skin, 0, -.01, -.015, head); eyes(); face();
    const fade = flat(new THREE.Color(tone).lerp(new THREE.Color(0x120d0b), .62), { roughness: 1 }), cap = (m, r, t, y, k) => { const q = mesh(new THREE.SphereGeometry(r, 22, 12, 0, 6.3, 0, t), m, 0, y, .004, head); q.rotation.x = .3; q.scale.y = k; };
    cap(fade, .1535, 1.72, -.006, 1); cap(hair, .157, 1.3, -.004, crop ? 1 : 1.14); if (!crop) for (let k = 0; k < 26; k++) { const a = k * 2.4, d = Math.sqrt(k / 26) * .125; ball(hair, .027, Math.sin(a) * d, .012 + Math.sqrt(.157 * .157 - d * d) * 1.08, .03 + Math.cos(a) * d, head); } // rapado o con volumen arriba
    tube(skin, .082, .098, .13, -.175, head, 1);
  } else if (street) {
    // Camisa a cuadros con cuello y botones, y cinturón
    const navy = flat(0x1f2a4a), tan = flat(0xa9683a), gold = flat(0xd9b45a), hair = flat(0x1d1512), cream = flat(0xe9dcc0);
    check(uvs(lathe(TORSO, .68, .02), 3, 1.25), 0, 0, 0, up);
    tube(tan, .262, .262, .085, .0, up); tube(navy, .266, .266, .05, .0, up); box(gold, .085, .075, .02, 0, 0, -.203, up); box(tan, .05, .042, .024, 0, 0, -.204, up);
    box(flat(0xb98f58), .035, .5, .012, 0, .31, -.176, up).rotation.x = -.07; for (let i = 0; i < 5; i++) box(cream, .014, .014, .012, 0, .12 + i * .095, -.193 + i * .0068, up);
    for (const s of [-1, 1]) { const c = check(uvs(new THREE.BoxGeometry(.12, .075, .03), .5, .3), s * .062, .575, -.115, up); c.rotation.set(-.35, s * .35, s * .45); }
    // Cabeza: pelo corto con flequillo recto bajo el casco
    mesh(new THREE.SphereGeometry(.15, 16, 12), skin, 0, -.01, -.015, head); eyes(); face();
    
    mesh(new THREE.SphereGeometry(.16, 16, 10, 0, 6.3, 0, 1.75), hair, 0, .012, .018, head); box(hair, .22, .03, .04, 0, .078, -.135, head);
    if (!boss) {
      helmet(true);
    } else mesh(new THREE.SphereGeometry(.166, 16, 10, 0, 6.3, 0, 1.35), hair, 0, .022, .008, head);
    tube(skin, .08, .09, .12, -.17, head, 1);
  } else {
    // Uniforme militar: chaleco con franjas azules y blancas, bolsillos, casco
    tube(gear, .245, .29, .42, .27, up); tube(pants, .28, .28, .05, .0, up);
    for (const [y, m] of [[.2, blue], [.245, white], [.29, blue]]) tube(m, .287 - y * .03, .29 - y * .03, .045, y, up);
    if (!chief) for (const x of [-.15, 0, .15]) box(gear, .11, .11, .06, x, .1, -.215, up);
    else { // El jefe: chaleco cargado de explosivos por delante, a los costados y en la mochila
      const red = flat(0xd0261c), tape = flat(0x17171a), clay = flat(0xd9c48f), brass = flat(0xc9a13c), wire = [0xf2c21a, 0xf4f4f6, 0x2a78e0].map(c => flat(c)), olive = flat(0x4d5a2c);
      const stick = (x, y, z, ry = 0) => { const q = mesh(new THREE.CylinderGeometry(.029, .029, .2, 10), red, x, y, z, up); q.rotation.y = ry; mesh(new THREE.CylinderGeometry(.03, .03, .022, 10), tape, x, y + .045, z, up); mesh(new THREE.CylinderGeometry(.03, .03, .022, 10), tape, x, y - .055, z, up); mesh(new THREE.CylinderGeometry(.01, .01, .035, 6), brass, x, y + .115, z, up); };
      for (let i = 0; i < 9; i++) { const a = (i - 4) * .34; if (i !== 4) stick(Math.sin(a) * .315, .13, -Math.cos(a) * .25); }
      box(clay, .1, .15, .05, 0, .13, -.245, up); box(tape, .106, .02, .056, 0, .17, -.245, up); box(tape, .106, .02, .056, 0, .09, -.245, up); box(tape, .06, .04, .02, 0, .13, -.275, up); box(red, .016, .016, .012, .014, .13, -.288, up); // carga con detonador
      wire.forEach((m, i) => { for (const s of [-1, 1]) { const c = new THREE.CatmullRomCurve3([V(s * .02, .15 + i * .012, -.28), V(s * .09, .265 + i * .022, -.275), V(s * .2, .25 + i * .015, -.225), V(s * .28, .235, -.12)]); mesh(new THREE.TubeGeometry(c, 10, .0065, 5), m, 0, 0, 0, up); } });
      for (const s of [-1, 1]) { const q = mesh(new THREE.SphereGeometry(.045, 10, 8), olive, s * .165, .41, -.185, up); q.scale.y = 1.3; box(brass, .02, .03, .02, s * .165, .475, -.185, up); box(tape, .012, .07, .02, s * .19, .45, -.195, up); } // granadas en los tirantes
      for (let i = 0; i < 4; i++) { const q = mesh(new THREE.CylinderGeometry(.034, .034, .3, 10), red, (i - 1.5) * .07, .35, .325, up); mesh(new THREE.CylinderGeometry(.011, .011, .04, 6), brass, q.position.x, .52, .325, up); } box(tape, .3, .035, .075, 0, .42, .325, up); box(tape, .3, .035, .075, 0, .28, .325, up);
    }
    for (const s of [-1, 1]) box(gear, .07, .06, .3, s * .15, .5, 0, up);
    const disc = mesh(new THREE.CircleGeometry(.075, 20), blue, 0, .395, -.196, up); disc.rotation.y = Math.PI;
    const mark = mesh(rose(.066), white, 0, .395, -.2, up); mark.rotation.y = Math.PI;
    box(gear, .3, .3, .12, 0, .34, .23, up); box(white, .3, .04, .124, 0, .36, .232, up); box(blue, .3, .04, .124, 0, .4, .232, up); box(blue, .3, .04, .124, 0, .32, .232, up);
    mesh(new THREE.SphereGeometry(.15, 16, 12), skin, 0, -.01, -.015, head); eyes(); face();
    mesh(new THREE.SphereGeometry(.185, 18, 8, 0, 6.3, 0, 1.6), cloth, 0, .04, .01, head);
    const rim = mesh(new THREE.CylinderGeometry(.188, .2, .035, 18), gear, 0, .05, .005, head); rim.scale.z = 1.05;
    for (const s of [-1, 1]) box(M.dark, .012, .15, .025, s * .145, -.05, -.02, head); box(M.dark, .12, .02, .03, 0, -.14, -.1, head);
    tube(skin, .08, .09, .1, -.17, head, 1);
  }
  const arms = new THREE.Group(); arms.position.set(0, boss ? .64 : .45, 0); up.add(arms);
  const limb = (x, tx, ty, tz) => {
    const A = V(x * .9, -.045, 0), B = V(tx, ty, tz), E = x > 0 ? V(.3, -.25, -.09) : V(-.235, -.18, -.28); // hombro, mano y codo
    const hand = m => { ball(m, .05, tx, ty, tz - .01, arms, .85, .95, 1.1); for (let i = 0; i < 4; i++) { const q = box(m, .02, .055, .0185, tx - .043, ty + .018, tz - .05 + i * .021, arms); q.rotation.z = -.25; } const t = box(m, .019, .05, .022, tx + .04, ty + .02, tz - .012, arms); t.rotation.set(.5, 0, .3); };
    if (bare) { // brazos desnudos
      const y = x < 0 ? .25 : 0; check(sleeve(seg(A, E, .079, .061, .004), .02, y), 0, 0, 0, arms); check(sleeve(seg(E, B.clone().lerp(E, .08), .06, .037, .004), .2, y), 0, 0, 0, arms); hand(skin); return;
    }
    if (street) { // manga arremangada; el brazo izquierdo va tatuado, con los huesos de la mano
      const a = A, b = B, k = E, up1 = V(0, 1, 0), dir = b.clone().sub(k).normalize(), ink = flat(0x2b2626), bone = flat(0xd8bd9c), inked = x < 0;
      const part = (o, p, q) => { o.position.copy(p).add(q).multiplyScalar(.5); o.quaternion.setFromUnitVectors(up1, dir); return o; };
      check(uvs(seg(a, k, .074, .066, .04), 1.2, 1), 0, 0, 0, arms); part(check(uvs(new THREE.CylinderGeometry(.068, .07, .05, 12), 1.2, .15), 0, 0, 0, arms), k.clone().lerp(b, .1), k.clone().lerp(b, .1)); mesh(seg(k, b, .054, .036, .008), skin, 0, 0, 0, arms);
      if (inked) for (let i = 0; i < 5; i++) { const c = k.clone().lerp(b, .22 + i * .17), w = .0545 - (.22 + i * .17) * .012, o = mesh(new THREE.CylinderGeometry(w, w + .001, .03, 12), i % 2 ? flat(0x5a4a42) : ink, 0, 0, 0, arms); part(o, c, c); }
      hand(inked ? ink : skin);
      if (inked) for (let i = 0; i < 4; i++) { box(bone, .011, .012, .07, tx - .03 + i * .02, ty + .052 - Math.abs(i - 1.5) * .006, tz - .025, arms); box(bone, .012, .045, .012, tx - .056, ty + .02 - i * .001, tz - .055 + i * .022, arms); }
      return;
    }
    mesh(seg(A, E, .076, .064, .05), cloth, 0, 0, 0, arms); mesh(seg(E, B.clone().lerp(E, .14), .064, .046, .05), cloth, 0, 0, 0, arms);
    if (ops) { const q = ball(gear, .07, E.x, E.y, E.z, arms, 1.05, 1.05, 1.05); q.position.addScaledVector(V(Math.sign(x), -.2, .5), .012); const p = ball(gear, .088, x * 1.02, -.05, 0, arms, 1, .9, 1.05); p.castShadow = true; } // codera y hombrera
    else if (!ally) { const up1 = V(0, 1, 0), d = E.clone().sub(A).normalize(); [blue, white, blue].forEach((c, i) => { const q = mesh(new THREE.CylinderGeometry(.077, .077, .035, 14), c, 0, 0, 0, arms); q.position.copy(A).lerp(E, .42 + i * .035 / A.distanceTo(E)); q.quaternion.setFromUnitVectors(up1, d); }); }
    hand(ally ? skin : M.dark);
  };
  limb(.24, .1, -.08, -.32); limb(-.24, .03, -.04, -.58);
  const legs = [-1, 1].map(s => {
    const l = new THREE.Group(); l.position.set(s * .11, .84, 0); g.add(l); if (bare) mesh(lathe([[.108, -.4], [.124, -.39], [.121, -.25], [.118, -.08], [.104, .03], [.001, .07]], 1, .03), white, 0, 0, 0, l); mesh(lathe([[.062, -.74], [.076, -.69], [.07, -.62], [.083, -.5], [.079, -.41], [.086, -.36], [.1, -.2], [.112, -.05], [.1, .03], [.001, .07]], bare ? .96 : 1, bare ? .004 : .04), bare ? skin : pants, 0, 0, 0, l); { const c = ally || bare ? white : M.dark; ball(c, .07, 0, -.772, -.095, l, .93, .72, 1.5); ball(c, .066, 0, -.755, .035, l, .94, 1, .95); ball(c, .062, 0, -.72, -.025, l, .95, .8, 1.3); } // pierna con rodilla y pantorrilla, y pie
    if (ally) { box(flat(0xc4c4cc), .118, .028, .25, 0, -.825, -.05, l); box(flat(0xc4c4cc), .07, .012, .1, 0, -.712, -.09, l); } // tenis
    else if (bare) { const sole = flat(0xdcdde0), line = flat(0xb9bcc2); { const q = mesh(new THREE.CylinderGeometry(.07, .072, .03, 18), sole, 0, -.823, -.055, l); q.scale.z = 2; } for (const e of [-1, 1]) box(line, .008, .03, .07, e * .066, -.775, -.06, l).rotation.x = .5; for (let i = 0; i < 3; i++) box(line, .06, .007, .01, 0, -.722 - i * .012, -.1 - i * .022, l); const sock = mesh(new THREE.CylinderGeometry(.08, .074, .075, 14), white, 0, -.675, 0, l); sock.scale.z = 1.02; box(line, .008, .33, .026, s * .119, -.225, 0, l); } // tenis blancos, calceta y vivo del short
    else if (street) { // mezclilla rota y tenis negros
      const thread = flat(0xa9b9cc), bare = flat(0x6f87a8), blk = flat(0x131316), sole = flat(0x2c2c33);
      for (let i = 0; i < 5; i++) { const w = .1 - (i % 2) * .025, y = -.16 - i * .085 - (s > 0 ? .03 : 0), F = y > -.24 ? -.092 : y > -.34 ? -.081 : -.073; box(bare, w * .8, .026, .02, s * .008, y, F, l); box(thread, w * .7, .005, .023, s * .008, y + .006, F, l); box(thread, w * .55, .004, .023, s * .008, y - .007, F, l); }
      box(sole, .116, .028, .25, 0, -.823, -.05, l); box(flat(0x4a4a55), .142, .045, .1, 0, -.8, .055, l); box(sole, .05, .012, .1, 0, -.702, -.09, l);
    } else { mesh(new THREE.CylinderGeometry(.084, .08, .17, 14), M.dark, 0, -.66, 0, l); box(M.dark, .118, .03, .25, 0, -.825, -.055, l); box(gear, .13, .1, .04, 0, -.4, -.09, l); if (ops) { ball(gear, .07, 0, -.4, -.075, l, 1, 1.05, .6); for (const y of [-.15, -.24]) mesh(new THREE.CylinderGeometry(.118 + (y + .15) * .12, .116 + (y + .15) * .12, .022, 16), gear, 0, y, 0, l); box(flat(0x1e1f23), .05, .16, .13, s * .118, -.2, 0, l); } } // botas y rodillera; el operador, pistolera y correas
    return l;
  });
  head.scale.setScalar(.89);
  if (skull) bake(maskG, [], skullMat); else if (ally) { bake(scarfH, [], scarfMat); bake(scarfB, [], scarfMat); }
  for (const q of plaid) bake(q, [], bare ? bareMat(tone) : plaidMat);
  bake(head, [scarfH, maskG, ...plaid]); bake(arms, plaid); legs.forEach(l => bake(l)); bake(up, [head, arms, scarfB, ...plaid]);
  const gun = new THREE.Mesh(botGun('ak'), gunMat); gun.position.set(.09, -.02, -.32); gun.scale.setScalar(1.15); arms.add(gun);
  for (const o of [head, arms, ...legs, up]) for (const k of o.children) if (k.isMesh && k.material === painted) { trim(k.geometry); k.onBeforeRender = trimmed; } gun.onBeforeRender = trimmed;
  const shade = new THREE.Group(), blob = new THREE.Mesh(shadeGeo, shadeMat), flatten = new THREE.Matrix4(), dark = castMat.clone(), cast = []; shade.add(blob); scene.add(g); scene.add(shade);
  if (HD) g.traverse(o => { if (!o.isMesh) return; const q = new THREE.Mesh(o.geometry, dark); q.renderOrder = 1; q.updateMatrixWorld = () => { q.geometry = o.geometry.userData.cast || o.geometry; q.matrixWorld.multiplyMatrices(flatten, o.matrixWorld); }; q.frustumCulled = false; shade.add(q); cast.push(q); });
  return { g, up, head, arms, legs, gun, shade, blob, cast, dark, flatten };
}
// --- Corresponsal de guerra en la grieta: graba lo que pasa. Es decorado, no se le puede herir
const reporter = new THREE.Group();
{
  const g = reporter, blue = flat(0x1d3f7a), shirt = flat(0xb9ad94), pants = flat(0x6f6552), skin = flat(0xb98363), black = flat(0x1c1c20), grey = flat(0x55555c), white = flat(0xf4f4f6), glass = flat(0x27415e), red = flat(0xff2a1f), hair = flat(0x2a1d16), boot = flat(0x4a3524);
  const box = (m, w, h, d, x, y, z) => mesh(boxG(w, h, d), m, x, y, z, g);
  const rod = (m, a, b, l, x, y, z) => { const q = mesh(new THREE.CylinderGeometry(a, b, l, 14), m, x, y, z, g); q.rotation.x = Math.PI / 2; return q; };
  const limb = (m, r, a, b) => { const q = mesh(new THREE.CapsuleGeometry(r, a.distanceTo(b), 4, 8), m, 0, 0, 0, g); q.position.copy(a).add(b).multiplyScalar(.5); q.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); };
  for (const s of [-1, 1]) { limb(pants, .09, V(s * .11, .8, 0), V(s * .15, .16, s * .07)); box(boot, .13, .13, .27, s * .15, .065, s * .07 - .04); box(pants, .06, .16, .14, s * .23, .52, s * .03); }
  const torso = mesh(new THREE.CylinderGeometry(.2, .25, .6, 14), shirt, 0, 1.12, 0, g); torso.scale.z = .75;
  const vest = mesh(new THREE.CylinderGeometry(.245, .285, .48, 14), blue, 0, 1.12, 0, g); vest.scale.z = .8;
  for (const x of [-.13, .02]) box(blue, .12, .12, .07, x, .97, -.225); box(black, .5, .04, .4, 0, .87, 0);
  // Cabeza con casco azul
  mesh(new THREE.CylinderGeometry(.075, .085, .12, 10), skin, 0, 1.45, 0, g); mesh(new THREE.SphereGeometry(.145, 16, 12), skin, -.02, 1.6, -.01, g); box(skin, .03, .04, .03, -.03, 1.59, -.16);
  box(white, .036, .018, .01, -.075, 1.63, -.15); box(black, .016, .018, .012, -.075, 1.63, -.153); box(hair, .05, .012, .012, -.075, 1.657, -.148);
  mesh(new THREE.SphereGeometry(.18, 18, 8, 0, 6.3, 0, 1.6), blue, -.02, 1.645, .01, g); mesh(new THREE.CylinderGeometry(.183, .195, .03, 18), blue, -.02, 1.65, .005, g);
  // Cámara de hombro: cuerpo, asa, visor, parasol, micrófono y luz roja de grabación
  box(black, .13, .2, .4, .2, 1.56, .02); box(grey, .135, .05, .3, .2, 1.52, .02); box(black, .1, .13, .1, .2, 1.56, .27); box(black, .03, .03, .26, .2, 1.72, -.02); for (const z of [-.13, .1]) box(black, .03, .07, .03, .2, 1.69, z);
  rod(grey, .055, .05, .2, .2, 1.56, -.26); rod(black, .062, .062, .05, .2, 1.56, -.3); box(black, .17, .13, .08, .2, 1.56, -.39); box(glass, .13, .09, .01, .2, 1.56, -.434);
  rod(black, .025, .025, .12, .1, 1.61, -.14); rod(grey, .022, .022, .26, .3, 1.69, -.24); rod(black, .034, .034, .13, .3, 1.69, -.38); box(red, .025, .025, .02, .2, 1.645, -.19);
  // Brazos sujetando la cámara
  limb(shirt, .06, V(.24, 1.33, 0), V(.36, 1.14, -.12)); limb(shirt, .052, V(.36, 1.14, -.12), V(.28, 1.44, -.27)); mesh(new THREE.SphereGeometry(.055, 8, 6), skin, .27, 1.48, -.28, g);
  limb(shirt, .06, V(-.24, 1.33, 0), V(-.37, 1.08, .06)); limb(shirt, .052, V(-.37, 1.08, .06), V(-.27, .9, -.14)); mesh(new THREE.SphereGeometry(.055, 8, 6), skin, -.25, .88, -.17, g);
  bake(g);
  // Rótulo del chaleco y del casco
  const t = tex(256, (c, s) => { c.fillStyle = '#f4f4f6'; c.fillRect(0, 0, s, s); c.fillStyle = '#16305f'; c.font = '900 62px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.save(); c.scale(1, 2.6); c.fillText('PRENSA', s / 2, s / 5.2, s - 16); c.restore(); });
  const sign = (w, h, y, z, tilt) => { const m = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: t }), -.02, y, z, g, false); m.rotation.set(tilt, Math.PI, 0, 'YXZ'); };
  sign(.27, .1, 1.235, -.232, 0); sign(.15, .05, 1.725, -.172, .42);
  const shade = new THREE.Mesh(shadeGeo, shadeMat); shade.position.y = .012; g.add(shade);
  g.position.set(MAPS.gaza.HX + .75, 0, .05); g.rotation.y = Math.PI / 2; MAPS.gaza.root.add(g);
}
// El mapa no se mueve (solo el corresponsal gira): sus posiciones se calculan una vez y no en cada cuadro
scene.matrixAutoUpdate = false;
function still(g) { g.traverse(o => { if (o !== reporter) { o.updateMatrix(); o.matrixAutoUpdate = false; } }); }
still(MAPS.gaza.root);
const giveGun = e => { e.body.gun.geometry = botGun(e.weapon); };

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
    g.gain.value = vol * (/ak|sniper|shotgun|lmg|blast/.test(k) ? 1 / (1 + d * .09) : Math.max(0, 1 - d / 20) * 1.3); if (g.gain.value < .01) return;
    p.pan.value = clamp((dx * Math.cos(camera.rotation.y) - dz * Math.sin(camera.rotation.y)) / (d + 1), -.9, .9); g.connect(p); p.connect(out); dest = g;
  }
  switch (k) {
    case 'ak': hiss(dest, 'lowpass', 5200, .17, .75, 0, 500); tone(dest, 'triangle', 190, 48, .12, .7); break;
    case 'sniper': hiss(dest, 'lowpass', 7000, .6, 1, 0, 180); tone(dest, 'triangle', 150, 30, .3, 1); tone(dest, 'sine', 70, 24, .5, .8); hiss(dest, 'bandpass', 2300, .05, .22, .12); break;
    case 'lmg': hiss(dest, 'lowpass', 4300, .15, .85, 0, 420); tone(dest, 'triangle', 165, 42, .11, .8); hiss(dest, 'bandpass', 3100, .03, .16, .02); break;
    case 'blast': hiss(dest, 'lowpass', 3200, 1.1, 1.3, 0, 90); tone(dest, 'sine', 95, 22, .8, 1.2); hiss(dest, 'bandpass', 900, .4, .4, .1); break;
    case 'beep': tone(dest, 'square', 1700, 1700, .05, .16); break;
    case 'shotgun': hiss(dest, 'lowpass', 4800, .34, 1, 0, 240); tone(dest, 'triangle', 130, 32, .2, 1); tone(dest, 'sine', 62, 26, .28, .6); for (const [t, f] of [[.26, 1500], [.44, 2300]]) { hiss(dest, 'bandpass', f, .06, .42, t); tone(dest, 'square', f * .3, f * .2, .03, .05, t); } break; // disparo y bombeo
    case 'step': hiss(dest, 'lowpass', 900, .07, .22 * vol, 0, 250); hiss(dest, 'bandpass', 1900, .03, .06); break;
    case 'jump': hiss(dest, 'bandpass', 700, .1, .12); break;
    case 'out': hiss(dest, 'bandpass', 2200, .05, .3); tone(dest, 'square', 900, 500, .03, .06); break;
    case 'in': hiss(dest, 'bandpass', 1500, .06, .4); tone(dest, 'square', 500, 700, .04, .08); break;
    case 'slash': hiss(dest, 'bandpass', 1100, .15, .34, 0, 3600); break;
    case 'stab': hiss(dest, 'lowpass', 1500, .11, .7, 0, 260); tone(dest, 'triangle', 150, 60, .09, .4); break;
    case 'flick': for (const [t, f] of [[0, 3200], [.13, 4100], [.3, 3600]]) { hiss(dest, 'bandpass', f, .04, .3, t); tone(dest, 'triangle', f * .8, f * .7, .05, .05, t); } break; // el cuchillo al salir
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
// Todo se crea una vez y se recicla
const puffs = [], PUFFS = 520, mtx = new THREE.Matrix4(), dummy = new THREE.Object3D();
const puffMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), PUFFS);
puffMesh.setColorAt(0, new THREE.Color()); puffMesh.frustumCulled = false; puffMesh.count = 0; puffMesh.visible = false; scene.add(puffMesh);
function puff(p, n, color, k = 1, size = .04) {
  const c = new THREE.Color(color);
  for (let i = 0; i < k && puffs.length < PUFFS; i++) puffs.push({ p: p.clone(), v: n.clone().multiplyScalar(rnd(.6, 2.2)).add(V(rnd(-1, 1), rnd(1.4), rnd(-1, 1))), c, size: size * rnd(.6, 1.5), life: .5, max: .5 });
}
// Sangre al caer cualquier personaje: gotas que salen en la dirección del disparo, caen y se quedan un momento en el piso
const BLOOD = [0x8f0a0a, 0xb01212, 0x6d0606].map(c => new THREE.Color(c));
function blood(p, d) {
  for (let i = 0; i < 42 && puffs.length < PUFFS; i++) { const life = rnd(.9, 1.7); puffs.push({ p: p.clone(), v: d.clone().multiplyScalar(rnd(-.8, 2.6)).add(V(rnd(-1.5, 1.5), rnd(.2, 2.8), rnd(-1.5, 1.5))), c: pick(BLOOD), size: rnd(.018, .05), life, max: life, drop: true }); }
}
// Explosión amarilla del Barrett: bolas de fuego que se inflan y se apagan, más chispas que caen
const FIRE = [0xfff04a, 0xffe62e, 0xffdc1e, 0xffc400, 0xffa800].map(c => new THREE.Color(c));
function boom(p, d, k = 1) {
  for (let i = 0; i < 34 * k && puffs.length < PUFFS; i++) { const life = rnd(.22, .55); puffs.push({ p: p.clone().add(V(rnd(-.06, .06), rnd(-.06, .06), rnd(-.06, .06))), v: d.clone().multiplyScalar(rnd(.3, 2.4)).add(V(rnd(-1.6, 1.6), rnd(-.8, 2.2), rnd(-1.6, 1.6))), c: pick(FIRE), size: rnd(.1, .3) * k, life, max: life, fire: true }); }
  for (let i = 0; i < 34 * k && puffs.length < PUFFS; i++) { const life = rnd(.35, .8); puffs.push({ p: p.clone(), v: d.clone().multiplyScalar(rnd(1, 5)).add(V(rnd(-3.6, 3.6), rnd(-.5, 4.6), rnd(-3.6, 3.6))), c: FIRE[1 + (i & 3)], size: rnd(.018, .045), life, max: life, drop: true }); }
}
const trailGeo = new THREE.CylinderGeometry(.012, .012, 1, 5).rotateX(Math.PI / 2);
const trails = Array.from({ length: 12 }, () => { const m = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ color: 0xffe3b0, transparent: true })); m.visible = false; scene.add(m); return { m, life: 0 }; });
let trailI = 0, holeI = 0;
function tracer(a, b) {
  const t = trails[trailI++ % trails.length]; t.life = .07; t.m.visible = true;
  t.m.position.copy(a).add(b).multiplyScalar(.5); t.m.lookAt(b); t.m.scale.z = a.distanceTo(b);
}
// Trazadoras del jefe: bala roja incandescente que se ve viajar y deja una estela que se apaga despacio
const glowMat = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, fog: false, toneMapped: false });
const hots = Array.from({ length: 4 }, () => { const m = [[0xffe08a, 1, 2.4], [0xff1c08, .8, 6], [0xff2410, .6, 2.4]].map(([c, o, w], i) => { const q = new THREE.Mesh(trailGeo, glowMat(c, o)); q.scale.set(w, w, 1); q.visible = false; q.renderOrder = [3, 2, 1][i]; scene.add(q); return q; }); return { m, a: V(), d: V(), len: 0, t: 9 }; });
let hotI = 0;
function hotTracer(a, b) { const q = hots[hotI++ % hots.length]; q.a.copy(a); q.d.copy(b).sub(a); q.len = q.d.length(); q.d.normalize(); q.t = 0; }
function moveHots(dt) {
  for (const q of hots) {
    if (q.t > 1) continue;
    const head = q.t * 260, fly = head < q.len + 4, end = Math.min(head, q.len);
    const put = (m, s, e) => { m.visible = e - s > .05; if (!m.visible) return; m.position.copy(q.a).addScaledVector(q.d, (s + e) / 2); m.lookAt(m.position.clone().add(q.d)); m.scale.z = e - s; };
    put(q.m[0], fly ? Math.max(0, head - 3) : 0, fly ? end : 0); put(q.m[1], fly ? Math.max(0, head - 4.5) : 0, fly ? end : 0); put(q.m[2], 0, end);
    q.m[2].material.opacity = .6 * clamp(1 - (q.t - .15) / .5, 0, 1); q.t += dt; if (q.t > .65) { q.t = 9; q.m.forEach(m => { m.visible = false; }); }
  }
}
const HOLES = 90, holes = new THREE.InstancedMesh(new THREE.CircleGeometry(.045, 8), new THREE.MeshBasicMaterial({ color: 0x2a2030, polygonOffset: true, polygonOffsetFactor: -2 }), HOLES);
holes.count = 0; holes.frustumCulled = false; scene.add(holes);
function hole(p, n) {
  dummy.position.copy(p).addScaledVector(n, .012); dummy.lookAt(p.clone().add(n)); dummy.updateMatrix();
  holes.setMatrixAt(holeI++ % HOLES, dummy.matrix); holes.count = Math.min(holeI, HOLES); holes.instanceMatrix.needsUpdate = true;
}
function updateFx(dt) {
  moveHots(dt);
  for (const t of trails) if (t.life > 0) { t.life -= dt; t.m.visible = t.life > 0; t.m.material.opacity = Math.max(0, t.life / .07 * .6); }
  if (!puffs.length) { puffMesh.visible = false; return; }
  for (let i = puffs.length - 1; i >= 0; i--) { const f = puffs[i]; f.life -= dt; if (f.life <= 0) { puffs[i] = puffs[puffs.length - 1]; puffs.pop(); continue; } f.v.y -= (f.fire ? -1.5 : f.drop ? 9 : 5) * dt; f.p.addScaledVector(f.v, dt); if (f.drop && f.p.y < .02) { f.p.y = .02; f.v.set(0, 0, 0); } }
  puffs.forEach((f, i) => { const k = f.size * (f.fire ? Math.sin(Math.min(1, f.life / f.max * 1.25) * 2.6) : f.drop ? Math.min(1, f.life * 3) : f.life / f.max); puffMesh.setMatrixAt(i, mtx.makeScale(k, k, k).setPosition(f.p)); puffMesh.setColorAt(i, f.c); });
  puffMesh.count = puffs.length; puffMesh.visible = puffs.length > 0; puffMesh.instanceMatrix.needsUpdate = puffMesh.instanceColor.needsUpdate = true;
}

// ---------- Primera persona ----------
const vmCam = new THREE.PerspectiveCamera(58, 1, .01, 5);
const vmSky = new THREE.HemisphereLight(0xcfc8ff, 0xe8b9b0, 2.2), vmSun = new THREE.DirectionalLight(0xffe4c8, 3); vmSun.position.set(-1, 1.4, .8); vmScene.add(vmSky, vmSun);
const vm = { root: new THREE.Group(), guns: {}, ads: 0, kick: 0, swap: 0, cut: 9, dir: 1, draw: 9, sway: V(), lag: V(), sp: 0, ph: 0, tilt: 0, dip: 0, dipV: 0, lift: 0, y: null, fall: 0, idle: 0, trick: -1, flair: 0, pose: [0, 0, 0, 0, 0, 0] };
const soft = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, near = (k, dt) => 1 - Math.exp(-dt * k); // near: acercarse a un valor igual de suave a cualquier cantidad de cuadros
// Tajos [tiempo, x, y, z, giro x, y, z]: toma vuelo, cruza, sigue de largo y regresa
const SWINGS = [[[0, 0, 0, 0, 0, 0, 0], [.05, .03, .012, .03, .06, -.16, -.28], [.14, -.18, .035, -.085, 0, .26, .95], [.25, -.16, -.015, -.05, .1, .2, .72], [.45, 0, 0, 0, 0, 0, 0]], [[0, 0, 0, 0, 0, 0, 0], [.05, -.05, -.02, .02, .1, .1, .38], [.14, -.06, .065, -.15, -.55, 0, -.78], [.25, -.01, .0, -.08, -.25, 0, -.55], [.45, 0, 0, 0, 0, 0, 0]]];
const swingAt = (K, t, i) => { for (let n = 1; n < K.length; n++) if (t < K[n][0]) { const a = K[n - 1], b = K[n]; return a[i] + (b[i] - a[i]) * soft((t - a[0]) / (b[0] - a[0])); } return 0; };
// Truco con el cuchillo: cuánto dura y cada cuántos segundos
const TRICK = 1.7, EVERY = 10; vmScene.add(vm.root);
const flash = new THREE.Mesh(new THREE.IcosahedronGeometry(.05, 0), new THREE.MeshBasicMaterial({ color: 0xffd98a })); flash.visible = false;
const flashLight = new THREE.PointLight(0xffc070, 0, 9, 1.5); scene.add(flashLight);
const vmMat = twin(gunMat);
for (const id of ORDER) {
  const g = gunModel(id), sleeve = flat(HOODIE), glove = flat(SKIN[0]), pump = g.userData.pump, front = pump ? [-.01, -.03, -.37] : [-.01, -.02, -.28]; let to = g;
  const finger = (r, ...pts) => { mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => V(...q))), 12, r, 9), glove, 0, 0, 0, to); for (const q of [pts[0], pts[pts.length - 1]]) mesh(new THREE.SphereGeometry(r, 9, 7), glove, ...q, to); };
  const lump = (r, x, y, z, a, c, e) => mesh(new THREE.SphereGeometry(r, 14, 10), glove, x, y, z, to).scale.set(a, c, e);
  if (WEAPONS[id].knife) { // solo la derecha, cerrada sobre el mango: la palma por el lomo y las yemas del lado de la cara
    const h = to = new THREE.Group(); h.rotation.z = .68; lump(.03, .0245, -.004, -.004, .72, 1.42, .92); lump(.022, .027, -.036, .004, .95, 1.1, 1);
    const kar = id === 'karambit', hand = new THREE.Group(), curl = new THREE.Group(), open = new THREE.Group(); g.add(hand); hand.add(h, curl); curl.rotation.z = open.rotation.z = .68; g.userData.hand = hand; g.userData.curl = curl;
    if (kar) { // el índice pasa por la argolla y los demás quedan sueltos
      hand.add(open); g.userData.open = open; to = open; finger(.0096, [.022, .033, -.005], [.012, .037, -.022], [-.003, .0345, -.016], [-.0055, .034, .002], [-.004, .031, .017]);
      for (let k = 1; k < 4; k++) { const y = .031 - k * .0198; finger(.0093, [.022, y, -.011], [.006, y, -.031], [-.014, y - .003, -.034], [-.027, y - .008, -.019]); } finger(.0102, [.027, .012, .008], [.0215, .034, .019], [.014, .052, .026], [.009, .064, .025]);
      g.userData.slide = o => { hand.position.set(.05 * o, -.087 * o, 0); open.visible = o > .3; curl.visible = !open.visible; }; g.userData.slide(0);
    }
    to = curl; for (let k = 0; k < 4; k++) { const y = .031 - k * .0198, c = k === 3 ? -.001 : 0; finger(.0094 + c, [.022, y, -.013], [.004, y + .001, -.0215], [-.0185, y, -.0115], [-.0195, y - .001, .006], [-.0085, y - .002, .0155]); }
    finger(.0102, [.027, .012, .008], [.0225, .034, .0165], [.008, .0455, .0185], [-.006, .0475, .0165]);
    const a = V(.047, -.016, .004), b = V(.185, -.2, .36), s = mesh(new THREE.CylinderGeometry(.033, .056, a.distanceTo(b), 12), sleeve, 0, 0, 0, hand); s.position.copy(a).add(b).multiplyScalar(.5); s.quaternion.setFromUnitVectors(V(0, 1, 0), a.clone().sub(b).normalize());
    finish(g, vmMat); g.visible = false; vm.root.add(g); vm.guns[id] = g; continue;
  }
  { // mano derecha: palma tras la empuñadura, dedos que la rodean por delante y el índice en el gatillo
    const [Z, Y] = id === 'ak' ? [.045, -.045] : id === 'sniper' ? [.09, -.068] : [.064, -.052], w = .019; lump(.03, .012, Y - .008, Z + .034, .95, 1.25, .8); lump(.024, .019, Y + .012, Z + .018, .7, 1, 1.1);
    for (let k = 0; k < 3; k++) { const y = Y - .004 - k * .0185, z = Z + k * .0055; finger(.0092 - k * .0005, [w + .006, y, z + .022], [w + .005, y, z - .012], [.004, y - .001, z - .03], [-w, y, z - .019], [-w - .002, y + .001, z - .002]); }
    finger(.0086, [w + .005, Y + .022, Z + .018], [w + .004, Y + .03, Z - .018], [.013, Y + .027, Z - .045]); finger(.0098, [.008, Y + .024, Z + .036], [-.012, Y + .032, Z + .026], [-w - .001, Y + .031, Z - .002], [-w, Y + .03, Z - .022]);
  }
  to = pump || g; { // mano izquierda sosteniendo por debajo; en la escopeta va y viene con el bombeo
    const Y = id === 'ak' ? -.006 : pump ? -.019 : -.012, Z = id === 'ak' ? -.295 : pump ? -.38 : -.255, w = id === 'ak' ? .026 : pump ? .0285 : .027; lump(.034, -.004, Y - .018, Z + .01, 1.05, .62, 1.35);
    for (let k = 0; k < 4; k++) finger(.0092 - (k === 3 ? .001 : 0), [-.01, Y - .018, Z - .032 + k * .02], [.014, Y - .016, Z - .034 + k * .02], [w + .007, Y + .004, Z - .034 + k * .019], [w + .004, Y + .027, Z - .032 + k * .018]); finger(.01, [-.014, Y - .016, Z + .034], [-w - .006, Y - .002, Z + .014], [-w - .005, Y + .02, Z - .014]);
  }
  for (const [x, y, z, ex, ez] of [[.012, -.055, pump ? .09 : .06, .09, .4], [...front, -.17, front[2] + .36]]) {
    const a = V(x, y, z + .02), b = V(ex, y - .17, ez), s = mesh(new THREE.CylinderGeometry(.034, .055, a.distanceTo(b), 10), sleeve, 0, 0, 0, z < 0 ? to : g); s.position.copy(a).add(b).multiplyScalar(.5); s.quaternion.setFromUnitVectors(V(0, 1, 0), a.clone().sub(b).normalize());
  }
  finish(g, vmMat);
  g.visible = false; vm.root.add(g); vm.guns[id] = g;
}

// ---------- Partida ----------
let ents = [], me = null, phase = 'menu', phaseT = 0, now = 0, score = [0, 0], swapped = false, playing = false, locked = false, dragLook = false;
const input = { x: 0, z: 0, jump: false, crouch: 0, hold: -1, fire: false, aim: false, trigger: false };
const keys = {};
const NAMES = [['Picoporte'], ['Ceniza', 'Yesca', 'Tizón', 'Lumbre']];
const ROLES = [{ gun: 'sniper', text: 'Usa el Barrett .50. Si se queda sin balas, saca la escopeta.' }, { gun: 'ak', text: 'Usa la AK-47. Si se queda sin balas, saca la escopeta.' }];
function newEnt(team, name, bot, boss = false, chief = false) {
  return { team, name, bot, pos: V(), vel: V(), yaw: 0, pitch: 0, h: STAND, eye: 1.6, duck: false, ground: true, stride: 0, hp: 100, alive: true, kills: 0, deaths: 0, weapon: 'ak', ammo: {}, next: 0, reload: 0, punch: 0, punchY: 0, shots: 0, deadT: 0, boss, chief, nades: 0, toss: 0, body: soldier(team, cur.street && !chief, boss, chief, bot && !team, !!team && !!cur.bare && !chief), ai: {} };
}
function newMatch() {
  if (ents.length) for (const e of ents) e.kills = e.deaths = 0; // se reutilizan los personajes
  else {
    ents = [me = newEnt(0, 'J1', false)];
    for (let i = 1; i < SIZES[0]; i++) ents.push(newEnt(0, NAMES[0][i - 1], true));
    for (let i = 0; i < SIZES[1]; i++) { const last = i === SIZES[1] - 1, boss = last && !!cur.boss, chief = last && (cur.chief || false); ents.push(newEnt(1, boss || chief ? 'Jefe' : NAMES[1][i], true, boss, chief)); }
  }
  score = [0, 0]; swapped = false; night.next = false; warm(); if (cur.tall) coverSpots(); newRound(); // toda partida empieza de día
}
// Prepara de una vez los sombreados de día y de noche: así la primera ronda nocturna no da un tirón
const warmed = new Set();
function warm() {
  if (warmed.has(cur)) return; warmed.add(cur); const was = night.on;
  for (const on of [!was, was]) { setNight(on); renderer.compile(scene, camera); }
  renderer.compile(vmScene, vmCam);
}
// ---------- Escuadra enemiga: cada ronda sale con un plan y un reparto de armas distintos
const shuffle = l => { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
const deck = all => { let left = [], last = null; return () => { if (!left.length) { left = shuffle(all); if (left[left.length - 1] === last) left.reverse(); } return last = left.pop(); }; }; // salen todos antes de repetir, y nunca dos veces seguidas
const nextPlan = deck(['parejas', 'tres y uno', 'juntos', 'dispersos']);
const nextGuns = deck([['ak', 'sniper', 'shotgun'], ['ak', 'ak', 'sniper'], ['shotgun', 'ak', 'sniper'], ['ak', 'shotgun', 'shotgun'], ['sniper', 'sniper', 'shotgun'], ['ak', 'ak', 'shotgun']]);
let squad = { plan: '', groups: [] };
function newSquad() {
  const foes = shuffle(ents.filter(e => e.team && !e.boss)), n = foes.length, plan = nextPlan(), C = cur.cols, flip = pick([0, 1]), side = flip ? [C[3], C[2]] : [C[0], C[1]], other = flip ? [C[0], C[1]] : [C[3], C[2]];
  // Con el jefe fijo en su camión son tres a pie: él cuenta como el que va aparte o el que tiene escolta
  const parts = plan === 'dispersos' ? shuffle(C).slice(0, n).map(c => [1, c]) : plan === 'juntos' ? (n > 3 ? [[4, pick(C)]] : [[2, side[0]], [1, side[1]]]) : plan === 'parejas' ? (n > 3 ? [[2, pick(side)], [2, pick(other)]] : [[2, pick(side)], [1, pick(other), true]]) : n > 3 ? [[3, pick(side)], [1, pick(other)]] : [[3, pick(C)]];
  const guns = shuffle(nextGuns()), lead = cur.boss ? 'sniper' : 'ak'; let k = 0;
  if (guns.filter(q => q === lead).length > 1) guns[guns.indexOf(lead)] = ['ak', 'sniper', 'shotgun'].find(q => !guns.includes(q)); // contando la del jefe, nunca tres iguales
  for (const e of foes) if (!e.chief) { e.weapon = guns.pop() || 'ak'; giveGun(e); }
  squad = { plan, groups: parts.map(([size, col, guard]) => ({ col, guard, who: foes.slice(k, k += size), step: 0, goal: null, first: 0, hold: 0 })) };
  if (cur.roofs) { // Brasil: las casas y los escondites cambian cada ronda
    const first = foes.findIndex(e => e.weapon === 'sniper'); if (first > 0) foes.unshift(...foes.splice(first, 1)); foes.unshift(...foes.splice(foes.findIndex(e => e.chief), 1)); if (foes[1]?.weapon === 'shotgun') { const q = foes.findIndex((e, i) => i > 1 && e.weapon !== 'shotgun'); if (q > 0) [foes[1], foes[q]] = [foes[q], foes[1]]; } // la escopeta, a la calle; el jefe y, si toca, el Barrett: arriba
    const hide = shuffle(cur.hides), a = hide[0], b = hide.find(q => flatD(V(q[0], 0, q[1]), V(a[0], 0, a[1])) > 6), sides = shuffle([-1, 1]); squad = { plan: 'defensa', groups: [] };
    foes.forEach((e, i) => {
      const g = { col: 0, who: [e], step: 0, goal: null, first: 0, hold: 0, goals: [] }; let at; squad.groups.push(g); e.ai.group = g; e.ai.slot = 0;
      if (i < 2) { const [z, y] = pick(cur.roofs); e.ai.roof = { s: sides[i], z, y, t: 0 }; at = V(sides[i] * 6.5, y, z + pick([-2.5, .5, 3.5])); g.goal = at.clone(); }
      else { const q = i === 2 ? a : b; at = V(q[0], 0, q[1]); e.ai.hide = true; g.goal = at.clone(); g.hold = rnd(7, 16); g.goals = [[V(cur.mid(pick(C)), 0, 0), rnd(0, 3)], [cur.push(-1), 0]]; }
      const n = nearNode(at); e.pos.copy(n); g.goal.copy(n);
    }); return;
  }
  const s = swapped ? 1 : -1, xs = foes.map(e => e.pos.x).sort((a, b) => a - b); let i = 0;
  for (const g of [...squad.groups].sort((a, b) => a.col - b.col)) for (const e of g.who) { e.pos.x = xs[i++]; e.ai.group = g; e.ai.slot = g.who.indexOf(e); } // cada grupo sale junto
  for (const g of squad.groups) {
    const lone = g.who.every(e => e.weapon === 'sniper'), style = g.guard ? 'escolta' : lone ? 'acecho' : pick(['ataque', 'ataque', 'cautela', 'demora']); g.style = style;
    const own = V(g.guard ? Math.sign(g.col) * 5 : g.col, 0, s * HZ * (g.guard ? .8 : .5)), mid = V(cur.mid(g.col), 0, 0), cross = V(cur.mid(pick(C)), 0, 0);
    g.goals = [...(style === 'ataque' || style === 'cautela' ? [] : [[own, style === 'escolta' ? rnd(16, 26) : style === 'acecho' ? rnd(5, 9) : rnd(2, 5)]]), [mid, style === 'cautela' ? rnd(2.5, 6) : 0], ...(Math.random() < .35 ? [[cross, 0]] : []), [cur.push(s), 0]];
    if (cur.posts && Math.random() < .7) { const near = cur.posts.filter(p => p.z * s > -14 && p.z * s < 34 && (Math.abs(g.col) < 5 || p.x * g.col > 0)); if (near.length) g.goals.splice(style === 'ataque' ? 0 : 1, style === 'ataque' ? 0 : 1, [pick(near).clone(), rnd(4, 10)]); } // una ventana o azotea de camino
    [g.goal, g.hold] = g.goals.shift();
  }
}
function squadGoal(e) { // siguiente destino con su grupo; null mientras espera a los demás o aguarda
  const R = e.ai.roof; if (R) { // guardia de azotea: cambia de sitio sin bajar
    if (now < R.t) return null; R.t = now + rnd(5, 12); return V(R.s * pick([5.5, 6.5, 8.5]), R.y, R.z + rnd(-5, 5));
  }
  const a = e.ai, g = a.group, turn = [[0, 0], [1.2, .8], [-1.2, .8], [0, 1.9]][a.slot], spot = V(g.goal.x + turn[0], g.goal.y, g.goal.z + turn[1] * (swapped ? 1 : -1));
  if (a.step !== g.step) { a.step = g.step; a.tries = 0; a.there = false; return spot; }
  if (!a.there) { if ((Math.hypot(e.pos.x - spot.x, e.pos.z - spot.z) > 2.6 || Math.abs(e.pos.y - spot.y) > 1.5) && ++a.tries < 4) return spot; a.there = true; g.first = g.first || now; }
  const all = g.who.every(q => !q.alive || q.ai.target || (q.ai.there && q.ai.step === g.step));
  if (now - g.first < g.hold || (!all && now - g.first < g.hold + 4)) return null;
  [g.goal, g.hold] = g.goals.shift() || [cur.roam(), Math.random() < .3 ? rnd(1, 3) : 0]; g.step++; g.first = 0; return squadGoal(e);
}
function newRound() {
  const count = [0, 0]; clearGibs();
  for (const e of ents) {
    const side = (e.team === 0) !== swapped ? 1 : -1, i = count[e.team]++;
    e.pos.set((i % 2 ? 1 : -1) * Math.ceil(i / 2) * 3 * side, 0, side * (HZ - 2.5)); e.vel.set(0, 0, 0);
    Object.assign(e, { yaw: side > 0 ? 0 : Math.PI, pitch: 0, hp: 100, alive: true, duck: false, prone: false, h: STAND, eye: 1.6, reload: 0, next: 0, punch: 0, punchY: 0, shots: 0, deadT: 0 });
    for (const k in WEAPONS) e.ammo[k] = { mag: WEAPONS[k].mag, res: WEAPONS[k].res };
    e.main = e.bot && !e.team ? ROLES[cfg.role].gun : null; // el compañero respeta su especialidad
    e.weapon = e.main || (e.bot ? pick(['ak', 'ak', 'ak', 'sniper', 'shotgun']) : kit.includes(me.weapon) ? me.weapon : kit[0]);
    e.ai = { path: [], think: rnd(.2), target: null, react: 0, last: null, lane: pick(cur.lanes), leg: 0, strafe: 1, strafeT: 0, ex: 0, ey: 0, burst: 0, stuck: 0, know: null, cov: null, covT: 0, dest: null, via: [], hop: null, hops: 0, hitT: -9, nerve: rnd(2, 4) };
    if (e.boss) { e.pos.copy(cur.boss); e.hp = 250; e.weapon = 'sniper'; e.ammo.sniper.mag = magOf(e); } // 250 de vida y siempre con Barrett
    if (e.chief) { e.hp = 250; e.weapon = 'ak'; e.nades = 1; e.toss = 0; } // jefe de Gaza: 250 de vida y una granada
    if (e.chief === 'ops') { e.weapon = 'lmg'; e.nades = 0; } // el de Brasil: misma vida y M249
    e.body.g.visible = e.bot; e.body.g.rotation.set(0, e.yaw, 0); giveGun(e);
  }
  nade.on = nade.m.visible = false; intel[0] = intel[1] = null; newSquad(); turnNight();
  zoom = 0; vm.swap = 1; input.trigger = false; input.crouch = 0; input.hold = -1; lowBtn();
  phase = 'ready'; phaseT = 2.5; say(`Ronda ${score[0] + score[1] + 1}`, night.on ? 'De noche. Prepárate' : cfg.cycle ? 'De día. Prepárate' : 'Prepárate'); board(false);
}
function endRound(w, why) {
  phase = 'over'; phaseT = 4;
  if (w >= 0) score[w]++;
  if (w >= 0 && score[w] >= WIN) { phase = 'end'; phaseT = 9; say(w ? 'Ganan los Enemigos' : '¡Victoria de los Aliados!', `Resultado final: ${score[0]} a ${score[1]}. Empieza otra partida enseguida.`); board(true); }
  else say(w < 0 ? 'Empate' : `Ronda para los ${TEAMS[w]}`, why || (w === 0 ? 'Buen trabajo' : w === 1 ? 'La próxima es vuestra' : 'Se acabó el tiempo'));
  swapped = !cur.boss && !cur.roofs && !swapped; sound(w === 0 ? 'win' : 'lose'); hud();
}
// Con J1 caído, su compañero tiene SOLO segundos para sobrevivir; cada baja suya reinicia la cuenta. Si se agota, muere
const SOLO = 15; let solo = 0;
function lastStand(dt) {
  const e = !me.alive && ents.find(q => q.alive && !q.team); if (!e || phase !== 'live') { solo = 0; return; }
  if (!solo || e.kills !== e.soloK) { if (solo && solo < 5.1) say(''); solo = SOLO; e.soloK = e.kills; }
  const was = Math.ceil(solo); solo -= dt; const n = Math.ceil(solo);
  if (n < 1) { solo = 0; e.hp = 0; e.alive = false; e.deaths++; e.deadT = e.prone ? .3 : .001; e.fall = pick([-1, 1]); endRound(1, `A ${e.name} se le acabó el tiempo`); }
  else if (n < 6 && n !== was) say(String(n), `${e.name} necesita una baja`, 1.2);
}
let sayT = 0;
function say(a, b = '', t = 0) { $('msg').children[0].textContent = a; $('msg').children[1].textContent = b; sayT = t; }

// ---------- Armas ----------
let zoom = 0;
const sightOf = id => RAILS.includes(id) && SIGHTS[cfg.optic[id]];
const fovNow = () => { const w = WEAPONS[me.weapon]; return zoom && me.alive ? sightOf(me.weapon)?.fov || w.zoom[zoom - 1] : 75; };
function setWeapon(id) { if (!me?.alive || me.weapon === id) return; vm.prev = me.weapon; me.weapon = id; me.reload = 0; me.next = now + (WEAPONS[id].knife ? .3 : .45); zoom = held = 0; vm.swap = WEAPONS[id].knife ? .6 : 1; vm.draw = 0; vm.cut = 9; vm.idle = 0; vm.trick = -1; giveGun(me); sound(WEAPONS[id].knife ? 'flick' : 'in'); }
// ---------- Granada del jefe de Gaza: rebota, parpadea y pita antes de estallar. Los muros y sacos protegen
const nade = { on: false, p: V(), v: V(), t: 0, by: null, beep: 0, m: new THREE.Group() }, NADE_G = 13, NADE_R = 6;
{
  const o = new THREE.MeshStandardMaterial({ color: 0x4d5a2c, roughness: .7 }), k = new THREE.MeshStandardMaterial({ color: 0x1b1b1e }), b = mesh(new THREE.SphereGeometry(.075, 12, 9), o, 0, 0, 0, nade.m); b.scale.y = 1.3;
  mesh(new THREE.CylinderGeometry(.03, .035, .05, 8), k, 0, .11, 0, nade.m); mesh(new THREE.BoxGeometry(.02, .12, .03), k, .06, .07, 0, nade.m);
  nade.led = mesh(new THREE.SphereGeometry(.035, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2010, toneMapped: false }), 0, .15, 0, nade.m); nade.m.visible = false; scene.add(nade.m);
}
const inSolid = (x, y, z) => solids.some(q => q.kind !== 'gap' && x > q.x0 - .08 && x < q.x1 + .08 && y > q.y0 - .08 && y < q.y1 + .08 && z > q.z0 - .08 && z < q.z1 + .08);
function moveNade(p, v, dt) { // un paso con rebotes; sirve igual para lanzar que para prever dónde cae
  v.y -= NADE_G * dt; let hit = false;
  for (const k of ['x', 'z', 'y']) { const was = p[k]; p[k] += v[k] * dt; if (inSolid(p.x, p.y, p.z) || p.y < .1) { p[k] = was; const s = Math.abs(v[k]); v[k] *= -.35; if (k === 'y') { v.x *= .6; v.z *= .6; if (s < 1.2) v.y = 0; } hit = hit || s > 1.5; } }
  return hit;
}
function planNade(e, goal) { // busca un arco que de verdad caiga cerca; si un muro lo impide, no la tira
  const from = V(e.pos.x, e.pos.y + 1.75, e.pos.z), dx = goal.x - from.x, dz = goal.z - from.z, d = Math.hypot(dx, dz);
  for (const T of [d / 15 + .25, d / 11 + .4, d / 8 + .5]) {
    const v = V(dx / T, (goal.y + .1 - from.y) / T + NADE_G * T / 2, dz / T), p = from.clone(), w = v.clone();
    for (let t = 0; t < T + .9; t += 1 / 60) moveNade(p, w, 1 / 60);
    if (Math.hypot(p.x - goal.x, p.z - goal.z) < 3.2) return { v, T };
  }
  return null;
}
function throwNade(e, plan) {
  e.nades--; nade.on = nade.m.visible = true; nade.by = e; nade.p.set(e.pos.x, e.pos.y + 1.75, e.pos.z); nade.v.copy(plan.v); nade.t = plan.T + 1.1; nade.beep = 0; sound('jump', e);
}
function stepNade(dt) {
  if (!nade.on) return;
  if (moveNade(nade.p, nade.v, dt)) sound('dry', { pos: nade.p });
  nade.m.position.copy(nade.p); nade.m.rotation.x += nade.v.length() * dt; nade.m.rotation.z += nade.v.x * dt;
  if ((nade.beep -= dt) <= 0) { nade.beep = nade.t < .8 ? .11 : .28; nade.led.visible = !nade.led.visible; if (nade.led.visible) sound('beep', { pos: nade.p }); }
  if ((nade.t -= dt) > 0) return;
  nade.on = nade.m.visible = false; const at = nade.p.clone(); at.y += .25;
  for (let i = 0; i < 5; i++) boom(at.clone().add(V(rnd(-.7, .7), rnd(0, .8), rnd(-.7, .7))), V(0, 1, 0), 1.5);
  puff(at, V(0, 1, 0), 0x8d6a45, 14, .09); sound('blast', { pos: at }); flashLight.position.copy(at); flashLight.intensity = 60; flashLight.color.setHex(0xffb030);
  const shake = me.pos.distanceTo(at); if (shake < 16) me.punch += .05 * (1 - shake / 16);
  for (const t of ents) {
    if (!t.alive || t.team === nade.by.team) continue; const c = V(t.pos.x, t.pos.y + t.h * .6, t.pos.z), d = c.distanceTo(at);
    if (d < NADE_R && (sees(at, c) || sees(at, V(t.pos.x, t.pos.y + t.h - .1, t.pos.z)))) hurt(t, nade.by, 135 * (1 - d / NADE_R) * (t === me ? LEVELS[cfg.diff].dmg : 1), false, c, c.clone().sub(at).normalize());
  }
}
const magOf = e => WEAPONS[e.weapon].mag + (e.boss ? 2 : 0); // el jefe carga 2 balas más: 7
function reload(e) { const w = WEAPONS[e.weapon], a = e.ammo[e.weapon]; if (e.reload || a.mag === magOf(e) || !a.res || !e.alive) return; e.reload = w.reload; if (e === me) zoom = 0; if (!w.shell) sound('out', e); }
const LYING = [['head', .12, .25, .48, .12], ['body', .29, 0, .3, -.1], ['body', .26, 0, .34, -.5], ['legs', .2, 0, .28, -.95], ['legs', .2, 0, .26, -1.3]]; // tendido: la cabeza delante y el resto detrás [zona, radio, abajo, arriba, adelante]
// Cuchillazo: alcanza al enemigo más cercano que quede enfrente, sin muro de por medio. No hace ruido que oigan las CPU
function slash(e, w) {
  if (now < e.next || !e.alive || phase === 'ready') return false; e.next = now + w.rate; vm.cut = 0; vm.trick = -1; vm.dir *= -1; sound('slash', e);
  const o = V(e.pos.x, e.pos.y + e.eye, e.pos.z), f = dirFrom(e.yaw, e.pitch), fl = Math.cos(e.pitch) || 1; let hit = null, far = w.reach;
  for (const t of ents) {
    if (!t.alive || t.team === e.team) continue; const dx = t.pos.x - o.x, dz = t.pos.z - o.z, d = Math.hypot(dx, dz), y = clamp(o.y + f.y * d / fl, t.pos.y + .15, t.pos.y + t.h - .15);
    if (d > far || Math.abs(y - o.y) > 1.5 || (d > .5 && (f.x * dx + f.z * dz) / (fl * d) < .8)) continue; const p = V(t.pos.x, y, t.pos.z); if (sees(o, p)) { far = d; hit = { t, p, dx, dz, d }; }
  }
  if (hit) { const { t, p, dx, dz, d } = hit, back = (-Math.sin(t.yaw) * dx - Math.cos(t.yaw) * dz) / (d || 1) > .5, n = V(dx, 0, dz).normalize(); p.addScaledVector(n, -.25); puff(p, n.clone().negate(), 0xffffff, 6, .03); sound('stab'); hurt(t, e, w.dmg * (back ? w.back : 1), back, p, n); }
  else { const q = rayWorld(o, f); if (q.hit && q.t < w.reach - .4) { puff(o.addScaledVector(f, q.t), q.n, q.kind === 'metal' ? 0xffd98a : 0xcfcac6, 4, .02); sound('dry'); } }
  return true;
}
function tryFire(e) {
  if (WEAPONS[e.weapon].knife) return slash(e, WEAPONS[e.weapon]);
  const w = WEAPONS[e.weapon], a = e.ammo[e.weapon]; if (w.shell && e.reload && a.mag && now >= e.next && phase !== 'ready') e.reload = 0; // la recarga de la escopeta se corta disparando
  if (now < e.next || e.reload || !e.alive || phase === 'ready') return false;
  if (!a.mag) { sound('dry', e); e.next = now + .25; reload(e); return false; }
  a.mag--; e.next = now + w.rate; e.shots++;
  const mv = Math.hypot(e.vel.x, e.vel.z) / 5.4, scoped = e.bot || zoom;
  let sp = (w.scope && scoped ? .0006 : w.spread * (scoped ? .6 : 1)) + w.move * (e.bot ? .35 : 1) * mv * mv + (e.ground ? 0 : .09); if (e.duck) sp *= e.prone ? .5 : .7;
  sp += w.scope ? 0 : Math.min(e.shots, 10) * .0011;
  const hits = new Map(), side = V(Math.cos(e.yaw), 0, -Math.sin(e.yaw)), N = w.pellets || 1; let from;
  for (let n = 0; n < N; n++) {
  const r = Math.sqrt(rnd()) * sp, th = rnd(6.283), d = dirFrom(e.yaw + e.punchY + Math.cos(th) * r, clamp(e.pitch + e.punch + Math.sin(th) * r, -1.55, 1.55));
  const o = V(e.pos.x, e.pos.y + e.eye, e.pos.z), wall = rayWorld(o, d);
  let best = wall.t, victim = null, zone = '';
  for (const t of ents) {
    if (!t.alive || t.team === e.team) continue;
    const { y } = t.pos, h = t.h, fx = -Math.sin(t.yaw), fz = -Math.cos(t.yaw);
    for (const [nm, r2, y0, y1, f = 0] of t.prone ? LYING : [['head', .17, h - .34, h + .01], ['body', .28, h * .45, h - .34], ['legs', .23, 0, h * .45]]) { const x = t.pos.x + fx * f, z = t.pos.z + fz * f, q = rayBox(o, d, x - r2, y + y0, z - r2, x + r2, y + y1, z + r2); if (q && q.t < best) { best = q.t; victim = t; zone = nm; } }
  }
  const p = o.clone().addScaledVector(d, best);
  from = o.clone().addScaledVector(d, .8).addScaledVector(side, e === me && zoom ? 0 : .12); from.y -= .1;
  if (best > 2 && n % 3 === 0) (e.boss ? hotTracer : tracer)(from, p);
  if (victim) {
    if (victim !== me) puff(p, d.clone().negate(), zone === 'head' ? 0xffd166 : 0xffffff, N > 1 ? 2 : 7, .035); // polvo de la ropa
    const q = hits.get(victim) || { dmg: 0, head: 0, p, d }; hits.set(victim, q); q.head += zone === 'head' ? 1 / N : 0; // los perdigones se suman en un solo golpe
    q.dmg += w.dmg * (zone === 'head' ? w.head : zone === 'legs' ? .75 : 1) * (w.scope ? 1 : N > 1 ? clamp(1.2 - best / 40, .25, 1) : clamp(1.1 - best / 110, .6, 1)) * (victim === me ? LEVELS[cfg.diff].dmg : 1);
  } else if (wall.hit) { puff(p, wall.n, { dirt: 0x8d6a45, wood: 0xc79a62, sand: 0xd8c08c, grass: 0x5d9433, metal: 0xffd98a }[wall.kind] || 0xcfcac6, N > 1 ? 2 : wall.kind === 'sand' ? 9 : 4); if (wall.kind !== 'sand') hole(p, wall.n); }
  if (w.scope) { // Barrett: revienta donde pega y suelta fuego por la boca. Nunca encima de la cámara de J1
    if (victim ? victim !== me : wall.hit) boom(p, victim ? d.clone().negate() : wall.n);
    if (e !== me) boom(from.clone().addScaledVector(d, .5), d, .7);
    else if (!zoom) boom(o.clone().addScaledVector(d, 2.6).addScaledVector(side, .42).add(V(0, -.36, 0)), d.clone().multiplyScalar(1.6), .7);
  }
  }
  for (const [v, q] of hits) hurt(v, e, q.dmg, q.head >= .5, q.p, q.d);
  e.punch += w.kick * (e.bot ? .25 : e.prone ? .55 : e.duck ? .75 : 1); e.punchY += rnd(-1, 1) * w.kick * (e.shots > 5 ? .7 : .3) * (e.bot ? .25 : 1);
  flashLight.position.copy(from); flashLight.intensity = w.scope ? 34 : N > 1 ? 22 : 14; flashLight.color.setHex(w.scope ? 0xffd21f : 0xffc070); sound(e.weapon, e);
  if (e === me) { vm.kick = 1; flash.visible = true; flash.rotation.z = w.scope ? 0 : rnd(6); flash.scale.set(...(w.scope ? [4.2, 1.7, 1.7] : N > 1 ? [1.9, 1.9, 1.9] : [1, 1, 1])); flash.material.color.setHex(w.scope ? 0xffdc1e : 0xffd98a); flashT = w.scope ? .07 : .04; }
  for (const b of ents) if (b.bot && b.alive && b.team !== e.team && !b.ai.target && b.pos.distanceTo(e.pos) < 26 + cfg.diff * 8 && Math.random() < .25 + LEVELS[cfg.diff].brain * .25) { b.ai.last = e.pos.clone(); if (now - (b.ai.know?.t ?? -9) > 1.5) learn(b, e, 2.5); }
  return true;
}
let flashT = 0, hurtA = 0, hitA = 0, dirA = 0, dirSrc = V();
// ---------- Impacto de Barrett: el cuerpo se parte en trozos que vuelan, rebotan y quedan en el suelo hasta la ronda siguiente
const MEAT = new THREE.Color(0x6e0508), gibs = [];
// Se corta una vez por personaje y se reutiliza. Se prepara a ratos, sin pasar de un par de milisegundos por cuadro; si hace falta antes, se termina de golpe
function chunksOf(e, ms = Infinity) {
  const b = e.body, t = performance.now(); if (b.chunks) return b.chunks; b.cutting ||= cutUp(b); while (!b.cutting.next().done) if (performance.now() - t > ms) return null;
  b.cutting = null; return b.chunks;
}
function* cutUp(b) {
  const out = [];
  const cut = (tris, ax, at, s) => { // recorta los triángulos contra un plano, dejando el lado s
    const out = []; for (const t of tris) {
      const q = []; for (let i = 0; i < 3; i++) { const a = t[i], c = t[(i + 1) % 3], da = (a[ax] - at) * s, dc = (c[ax] - at) * s; if (da >= 0) q.push(a); if (da >= 0 !== dc >= 0) { const k = da / (da - dc); q.push(a.map((v, j) => v + (c[j] - v) * k)); } }
      for (let i = 2; i < q.length; i++) out.push([q[0], q[i - 1], q[i]]);
    } return out;
  };
  const parts = [b.head, b.arms, ...b.legs, b.up], plans = [[[]], [[0, 0, 1, 2, -.2, 1], [0, 0, 1, 2, -.2, -1], [0, 0, -1, 2, -.2, 1], [0, 0, -1, 2, -.2, -1]], [[1, -.4, 1], [1, -.4, -1]], [[1, -.4, 1], [1, -.4, -1]], [[0, 0, 1, 1, .3, 1], [0, 0, 1, 1, .3, -1], [0, 0, -1, 1, .3, 1], [0, 0, -1, 1, .3, -1]]];
  for (const [n, part] of parts.entries()) {
    yield; const mats = new Map(), inv = (part.updateMatrixWorld(true), part.matrixWorld.clone().invert());
    (function walk(o) { for (const k of o.children) {
      if (parts.includes(k) || k === b.gun) continue;
      if (k.isMesh) {
        const g = k.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color, m = inv.clone().multiply(k.matrixWorld), nm = new THREE.Matrix3().getNormalMatrix(m), v = V(), w = V(), I = g.index, L = g.userData.cuts ? g.userData.cuts[0][2] : I ? I.count : P.count, T = mats.get(k.material) || [];
        for (let i = 0; i < L; i += 3) T.push([0, 1, 2].map(j => { const q = I ? I.getX(i + j) : i + j; v.fromBufferAttribute(P, q).applyMatrix4(m); w.fromBufferAttribute(N, q).applyMatrix3(nm); return [v.x, v.y, v.z, w.x, w.y, w.z, U ? U.getX(q) : 0, U ? U.getY(q) : 0, C ? C.getX(q) : 1, C ? C.getY(q) : 1, C ? C.getZ(q) : 1]; }));
        mats.set(k.material, T);
      } walk(k);
    } })(part);
    for (const plan of plans[n]) {
      yield;
      const sets = [...mats].map(([m, t]) => { for (let i = 0; i < plan.length; i += 3) t = cut(t, plan[i], plan[i + 1], plan[i + 2]); return [m, t]; }).filter(q => q[1].length); if (!sets.length) continue;
      const box = new THREE.Box3(), v = V(); for (const [, t] of sets) for (const q of t) for (const a of q) box.expandByPoint(v.set(a[0], a[1], a[2]));
      const c = box.getCenter(V()), size = box.getSize(V()), o = new THREE.Group(), k = [.45, .5, .74, .74, .52][n];
      const core = new THREE.BoxGeometry(size.x * k, size.y * (n > 3 ? .8 : n > 1 ? .985 : k), size.z * k).toNonIndexed(), cp = core.attributes.position, cn = core.attributes.normal, meat = []; // carne: rellena el hueco del corte
      for (let i = 0; i < cp.count; i += 3) meat.push([0, 1, 2].map(j => [cp.getX(i + j) + c.x, cp.getY(i + j) + c.y, cp.getZ(i + j) + c.z, cn.getX(i + j), cn.getY(i + j), cn.getZ(i + j), 0, 0, MEAT.r, MEAT.g, MEAT.b])); core.dispose();
      const own = sets.find(q => q[0] === painted); if (own) own[1] = own[1].concat(meat); else sets.push([painted, meat]);
      for (const [m, t] of sets) {
        const g = new THREE.BufferGeometry(), f = t.flat(), F = (name, a, l) => g.setAttribute(name, new THREE.Float32BufferAttribute(f.flatMap(q => q.slice(a, a + l)), l)); F('position', 0, 3); F('normal', 3, 3); F('uv', 6, 2); if (m === painted) F('color', 8, 3);
        o.add(new THREE.Mesh(g.translate(-c.x, -c.y, -c.z), m));
      }
      out.push({ o, part, c, r: Math.max(.05, Math.min(size.x, size.y, size.z) * .42), low: n === 2 || n === 3 || (n === 4 && plan[5] < 0), v: V(), w: V() });
    }
  }
  const gun = new THREE.Group(); gun.add(new THREE.Mesh(b.gun.geometry, gunMat)); gun.children[0].onBeforeRender = trimmed; out.push({ o: gun, part: b.gun, c: V(), r: .05, gun: true, v: V(), w: V() });
  b.chunks = out;
}
function clearGibs() { for (const q of gibs) scene.remove(q.o); gibs.length = 0; }
function burst(e, dir) {
  const b = e.body, mid = V(e.pos.x, e.pos.y + e.h * .55, e.pos.z), m = new THREE.Matrix4(); b.g.visible = true; animate(e, 0); b.g.updateMatrixWorld(true);
  for (const q of chunksOf(e)) {
    if (e.boss && q.low) continue; // el resto del jefe queda dentro del camión
    if (q.gun) q.o.children[0].geometry = b.gun.geometry;
    m.copy(q.part.matrixWorld).multiply(new THREE.Matrix4().makeTranslation(q.c.x, q.c.y, q.c.z)).decompose(q.o.position, q.o.quaternion, q.o.scale);
    q.v.copy(q.o.position).sub(mid).normalize().multiplyScalar(rnd(1.6, 3.6)).addScaledVector(dir, rnd(1.5, 4.5)); q.v.y += rnd(1.8, 4.6); q.w.set(rnd(-11, 11), rnd(-11, 11), rnd(-11, 11)); q.t = 0; q.drip = 0; q.rest = false; scene.add(q.o); gibs.push(q);
  }
  for (let i = 0; i < 3; i++) blood(mid.clone().add(V(rnd(-.2, .2), rnd(-.4, .4), rnd(-.2, .2))), dir.clone().multiplyScalar(1 + i * .6));
  b.g.visible = b.shade.visible = false;
}
function stepGibs(dt) {
  for (const q of gibs) {
    if (q.rest) continue; const p = q.o.position, y = p.y; q.t += dt; q.v.y -= 13 * dt;
    if (!q.gun && q.t < .8 && (q.drip -= dt) <= 0 && puffs.length < PUFFS) { q.drip = .05; puffs.push({ p: p.clone(), v: q.v.clone().multiplyScalar(.3), c: pick(BLOOD), size: rnd(.018, .04), life: 1.1, max: 1.1, drop: true }); }
    for (const ax of ['x', 'z']) { const was = p[ax]; p[ax] += q.v[ax] * dt; if (solids.some(s => s.kind !== 'gap' && p.x > s.x0 && p.x < s.x1 && p.z > s.z0 && p.z < s.z1 && p.y > s.y0 && p.y < s.y1 - .15)) { p[ax] = was; q.v[ax] *= -.35; } }
    p.y += q.v.y * dt; let floor = 0; for (const s of solids) if (s.kind !== 'gap' && s.y1 > floor && s.y1 <= y + .2 && p.x > s.x0 && p.x < s.x1 && p.z > s.z0 && p.z < s.z1) floor = s.y1;
    if (p.y < floor + q.r) { p.y = floor + q.r; q.v.y = q.v.y < -1.4 ? q.v.y * -.32 : 0; q.v.x *= .6; q.v.z *= .6; q.w.multiplyScalar(.5); if (!q.v.y && Math.hypot(q.v.x, q.v.z) < .25) q.rest = true; }
    const a = q.w.length(); if (a > .01) q.o.quaternion.premultiply(spinQ.setFromAxisAngle(spinA.copy(q.w).divideScalar(a), a * dt));
  }
}
const spinQ = new THREE.Quaternion(), spinA = V();
function hurt(v, by, dmg, hs, at, dir) {
  if (phase !== 'live') return;
  v.hp -= Math.round(dmg);
  if (v === me) { hurtA = .9; dirA = 1; dirSrc.copy(by.pos); me.punch += .012; sound('ouch'); }
  if (by === me) { hitA = 1; $('hit').style.transform = hs ? 'scale(1.5)' : ''; sound(hs ? 'head' : 'hit'); }
  if (v.bot) { v.ai.hitT = now; v.ai.hitBy = by; }
  if (v.bot && !v.ai.target) { v.ai.last = by.pos.clone(); learn(v, by, 1); v.ai.alert = now + 1.5; v.ai.lookAt = by.pos.clone(); }
  if (v.hp > 0) return;
  blood(at, dir); const gore = WEAPONS[by.weapon].scope; if (gore) burst(v, dir);
  v.hp = 0; v.alive = false; v.deaths++; by.kills++; v.deadT = v.prone ? .3 : .001; v.body.g.visible = !gore; v.fall = v.boss ? -1 : pick([-1, 1]);
  if (v === me) zoom = 0;
  const n = [0, 1].map(t => ents.filter(e => e.team === t && e.alive).length); if (!n[0]) endRound(1); else if (!n[1]) endRound(0);
}

// ---------- Bots ----------
function sidearm(e) { // arma principal vacía con un enemigo cerca: escopeta. Al pasar el peligro vuelve a la suya y recarga
  const a = e.ai, foe = a.target?.alive, held = e.weapon === 'shotgun';
  const next = !held && foe && !e.ammo[e.main].mag && e.ammo.shotgun.mag && a.target.pos.distanceTo(e.pos) < 18 ? 'shotgun' : held && (!e.ammo.shotgun.mag || (!foe && now - (a.seen || 0) > 1)) ? e.main : null;
  if (next) { if (next === e.main) e.ammo.shotgun.mag = WEAPONS.shotgun.mag; e.weapon = next; e.reload = 0; e.shots = 0; e.next = now + .45; giveGun(e); sound('in', e); }
}
// --- Coberturas: casillas pegadas a algo que tapa (vehículos, puestos, sacos, muros)
const intel = [null, null]; // lo último que vio cada equipo: se avisan entre compañeros
function coverSpots() {
  if (cur.covers) return cur.covers; const out = [], L = solids.filter(b => b.kind !== 'gap' && b.y0 < .3 && b.y1 >= .9 && Math.abs(b.x0 + b.x1) / 2 < HX - 1 && Math.abs(b.z0 + b.z1) / 2 < HZ - 1); // sin los bordes del mapa
  if (cur.tall) { for (const p of nav().reach) { let near = false, car = false; for (const b of cur.near[cell(p.x, p.z)]) if (b.kind !== 'gap' && b.y0 < p.y + .3 && b.y1 >= p.y + .9 && Math.hypot(Math.max(b.x0 - p.x, p.x - b.x1, 0), Math.max(b.z0 - p.z, p.z - b.z1, 0)) < .9) { near = true; car ||= b.kind === 'metal'; } if (near) out.push({ p, car }); } return cur.covers = out; }
  for (let i = 0; i < free.length; i++) if (free[i]) {
    const x = i % NX - HX + .5, z = (i / NX | 0) - HZ + .5; let near = false, car = false;
    for (const b of L) if (Math.hypot(Math.max(b.x0 - x, x - b.x1, 0), Math.max(b.z0 - z, z - b.z1, 0)) < 1.1) { near = true; car ||= b.kind === 'metal' && Math.min(b.x1 - b.x0, b.z1 - b.z0) > 1.3; }
    if (near) out.push({ p: V(x, 0, z), car });
  }
  return cur.covers = out;
}
// ¿Tapa p de alguien cuyos ojos están en F? low: agachado queda oculto y de pie dispara por encima; peek: casilla desde la que se asoma
function shelter(p, F) {
  const l = Math.hypot(F.x - p.x, F.z - p.z) || 1, sx = (F.z - p.z) / l * .26, sz = -(F.x - p.x) / l * .26, hid = y => [0, 1, -1].every(o => !sees(F, V(p.x + sx * o, p.y + y, p.z + sz * o)));
  if (!hid(1.12) || !hid(.6)) return null;
  if (sees(V(p.x, p.y + 1.6, p.z), F)) return { low: true, peek: null };
  if (!hid(1.6)) return null;
  if (cur.tall) { for (const q of p.to || []) if (Math.abs(q.y - p.y) < .5 && sees(V(q.x, q.y + 1.6, q.z), F)) return { low: false, peek: q }; return { low: false, peek: null }; }
  for (const [dx, dz] of STEPS) { const q = V(p.x + dx, 0, p.z + dz); if (Math.abs(q.x) < HX && Math.abs(q.z) < HZ && free[cell(q.x, q.z)] && sees(V(q.x, 1.6, q.z), F) && clearWalk(p, q)) return { low: false, peek: q }; }
  return { low: false, peek: null };
}
const flatD = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const taken = (e, p) => ents.some(q => q !== e && q.alive && q.team === e.team && flatD(q.ai.cov?.p || q.ai.hop?.p || q.pos, p) < 1.6);
// La mejor cobertura frente a F. Con dest busca la siguiente parada del camino; sin él, la más cercana desde la que se pueda disparar
function findCover(e, F, dest) {
  const L = [], left = dest && flatD(e.pos, dest);
  for (const c of coverSpots()) {
    const d = flatD(c.p, e.pos); if (Math.abs(c.p.y - e.pos.y) > 1.2 || d > (dest ? 21 : 10) || flatD(c.p, F) < 5) continue; let k = d;
    if (dest) { const go = left - flatD(c.p, dest); if (go < 5) continue; k = Math.abs(go - 12) * .5 + (d - go) * 1.1 + rnd(3); }
    else k += Math.max(0, flatD(e.pos, F) - flatD(c.p, F)) * .5; // mejor no acercarse para cubrirse
    L.push([k - (c.car ? 4 : 0), c]);
  }
  L.sort((a, b) => a[0] - b[0]);
  for (let i = 0, n = 0; i < L.length && n < 22; i++) { const c = L[i][1]; if (taken(e, c.p)) continue; n++; const s = shelter(c.p, F); if (s && (dest || s.low || s.peek)) return { p: c.p, car: c.car, ...s }; }
  return null;
}
function learn(e, t, blur = 0) { // e se entera de dónde está t
  e.ai.know = { pos: V(t.pos.x + rnd(-blur, blur), cur.tall ? t.pos.y : 0, t.pos.z + rnd(-blur, blur)), eye: V(t.pos.x, t.pos.y + 1.55, t.pos.z), t: now, who: t };
}
function buddyGoal(e) { // el compañero va por delante de J1 y a un lado. Si J1 se queda quieto un rato, avanza por su cuenta
  const a = e.ai, s = swapped ? -1 : 1; if (!a.meAt || flatD(a.meAt, me.pos) > 4) { a.meAt = me.pos.clone(); a.meT = now; }
  if (me.alive && now - a.meT < 9) { const g = V(clamp(me.pos.x + (me.pos.x > 0 ? -5 : 5), 2 - HX, HX - 2), cur.tall ? me.pos.y : 0, clamp(me.pos.z - s * 7, 3 - HZ, HZ - 3)); return flatD(g, e.pos) > 6 ? g : null; }
  a.leg++; return a.leg === 1 ? V(cur.mid(a.lane), 0, 0) : a.leg === 2 ? cur.push(s) : cur.roam();
}
function follow(e) { // un paso por el camino trazado: devuelve la dirección
  const a = e.ai; while (a.path.length > 1 && (flatD(a.path[0], e.pos) < .35 || (a.path.length > 2 && clearWalk(e.pos, a.path[1])))) a.path.shift();
  const p = a.path[0]; if (!p) return null; if (cur.tall && Math.abs(p.y - e.pos.y) > 1.3 && e.ground) { a.path = []; return null; } // se cayó del camino
  const dx = p.x - e.pos.x, dz = p.z - e.pos.z, l = Math.hypot(dx, dz); if (l < .3) { a.path.shift(); return null; }
  return [dx / l, dz / l];
}
const goTo = (e, p) => { e.ai.path = route(e.pos, p); e.ai.stuck = 0; e.ai.pathT = now; };
const nudge = (e, p) => { const d = flatD(p, e.pos); return d < .12 ? null : [(p.x - e.pos.x) / Math.max(d, .5), (p.z - e.pos.z) / Math.max(d, .5)]; };
// En combate: llega a la cobertura, se esconde para recargar o respirar y se asoma a disparar
function useCover(e, w) {
  const a = e.ai, c = a.cov, mag = e.ammo[e.weapon].mag;
  if (c.st === 'go') { const m = follow(e); if (!a.path.length) { if (flatD(e.pos, c.p) < .8) { c.st = 'hide'; c.t = now + rnd(.1, .4); } else a.cov = null; } return { m, duck: false }; }
  if (c.st === 'hide') {
    if (mag < magOf(e) * .6) reload(e);
    if (now > c.t && !e.reload && e.next - now < .2 && now - a.hitT > .45) { c.st = 'out'; c.t = now + rnd(1, 2); c.mag = mag; c.saw = false; }
    return { m: nudge(e, c.p), duck: c.low };
  }
  c.saw ||= !!a.target; const win = a.target && now - a.hitT > .8 && mag && !w.scope; // le va ganando: no se esconde
  if ((w.scope && mag < c.mag) || !mag || (now > c.t && !win) || (now - a.hitT < .2 && Math.random() < .12)) { // vuelve a esconderse
    c.miss = c.saw ? 0 : (c.miss || 0) + 1; if (c.miss > 1) a.know.t = -99; // ya no está ahí: a buscarlo
    c.st = 'hide'; c.t = now + rnd(.25, .8) + (now - a.hitT < 1 ? .5 : 0);
  }
  return { m: nudge(e, c.peek || c.p), duck: false };
}
function hunt(e) { // perdió al rival: unos van directos y otros lo rodean por otra calle
  const a = e.ai, at = a.know.pos; a.know = null; a.cov = a.hop = null; a.path = []; a.hops = 0; a.nerve = rnd(2, 4) + (WEAPONS[e.weapon].scope ? 3 : 0); a.dest = at; a.via = [];
  if (flatD(at, e.pos) > 12 && Math.random() < LEVELS[cfg.diff].brain * (a.slot % 2 ? .9 : .35)) { const C = [...cur.cols].sort((x, y) => Math.abs(y - at.x) - Math.abs(x - at.x)); a.dest = V(C[Math.random() < .7 ? 0 : 1], 0, clamp(at.z + Math.sign(e.pos.z - at.z) * 3, 2 - HZ, HZ - 2)); a.via = [at]; }
}
function advance(e) { // de cobertura en cobertura hacia el destino, con una pausa para mirar en cada una
  const a = e.ai, s = (e.team === 0) !== swapped ? 1 : -1, hurry = phaseT < 65 ? .2 : 1;
  if (!a.dest) { a.dest = a.via.shift() || (a.group ? squadGoal(e) : buddyGoal(e)); a.hops = 0; a.hop = null; a.path = []; }
  if (!a.dest) return { m: null, duck: !!a.hide && a.group?.step === 0 && Math.sin(now * .8 + e.pos.x) > -.3, ty: (s > 0 ? 0 : Math.PI) + Math.sin(now * .9 + (a.slot || 0) * 2) * .8 }; // vigila mientras espera
  const dx = a.dest.x - e.pos.x, dz = a.dest.z - e.pos.z, L = Math.hypot(dx, dz) || 1, l = cur.tall && Math.abs(a.dest.y - e.pos.y) > 1.5 ? Math.max(L, 10) : L, ahead = V(clamp(a.dest.x + dx / L * 18, 1 - HX, HX - 1), 1.6, clamp(a.dest.z + dz / L * 18, 1 - HZ, HZ - 1));
  if (!a.path.length && a.hop) {
    a.wait ||= now + rnd(.25, .85) * hurry; const mate = a.group?.who.some(q => q !== e && q.alive && q.ai.path.length && flatD(q.pos, e.pos) < 15); // relevos: uno corre y el otro cubre
    if (now < a.wait || (mate && now < a.wait + hurry)) return { m: nudge(e, a.hop.p), duck: a.hop.low && now < a.wait - .3, ty: Math.atan2(e.pos.x - ahead.x, e.pos.z - ahead.z) };
    a.hop = null;
  }
  if (!a.path.length) {
    if (l < 2.6 || ++a.hops > 18) { a.dest = null; return { m: null, duck: false }; }
    a.wait = 0; if (l > 9 && Math.random() < .2 + LEVELS[cfg.diff].brain) a.hop = findCover(e, ahead, a.dest);
    if (a.hop) goTo(e, a.hop.p); else { goTo(e, a.dest); if (l > 9) a.path = a.path.slice(0, 10); }
    if (!a.path.length) { a.dest = a.hop = null; return { m: null, duck: false }; }
  }
  const m = follow(e); return { m, duck: false, ty: m ? Math.atan2(-m[0], -m[1]) : undefined };
}
function bot(e, dt) {
  if (e.main) sidearm(e);
  const L = LEVELS[cfg.diff], a = e.ai, w = WEAPONS[e.weapon], eye = V(e.pos.x, e.pos.y + e.eye, e.pos.z);
  if ((a.think -= dt) <= 0) {
    a.think = .12; let best = null, bd = 1e9;
    for (const t of ents) {
      if (!t.alive || t.team === e.team) continue;
      const d = t.pos.distanceTo(e.pos) * (t === a.target ? .75 : 1) * (t === a.hitBy && now - a.hitT < 2 ? .6 : 1), off = Math.abs(angle(Math.atan2(e.pos.x - t.pos.x, e.pos.z - t.pos.z) - e.yaw)); // no cambia de rival porque sí, y responde a quien le pega
      if (off > (a.alert > now ? 3.2 : 1.05) || d > bd) continue;
      if (sees(eye, V(t.pos.x, t.pos.y + t.h - .2, t.pos.z)) || sees(eye, V(t.pos.x, t.pos.y + t.h * .6, t.pos.z))) { best = t; bd = d; }
    }
    if (best && best !== a.target) { a.aimH = undefined; const same = a.know?.who === best && now - a.know.t < 4; a.react = now + L.react * rnd(.7, 1.4) * (same ? 1 - L.brain * .55 : 1); a.ex = rnd(-1, 1) * L.err * 2.2; a.ey = rnd(-1, 1) * L.err; a.head = Math.random() < .12 + cfg.diff * .12; }
    if (best && e.boss && !sees(eye, V(best.pos.x, best.pos.y + best.h * .66, best.pos.z))) a.head = true; // cuerpo tapado: a la cabeza
    a.target = best;
    if (best) { a.seen = now; a.last = best.pos.clone(); a.spot = a.last; learn(e, best); const k = intel[e.team]; intel[e.team] = { who: best, t: now, since: k && k.who === best && now - k.t < 1 ? k.since : now, pos: best.pos }; }
    else { const k = intel[e.team]; if (k && k.who.alive && now - k.t < .5 && now - k.since > 1.6 - L.brain && flatD(k.pos, e.pos) < 20 + L.brain * 20 && now - (a.know?.t ?? -9) > .5) learn(e, { pos: k.pos }, 1.5); } // un compañero lo está viendo y avisa
    if (a.know && a.know.who && !a.know.who.alive && !best) a.know = a.cov = null;
  }
  if (e.toss > 0) { // brazo atrás y suelta
    const was = e.toss; e.toss -= dt; if (was > .3 && e.toss <= .3) throwNade(e, a.plan);
  } else if (e.nades && a.spot && phaseT < ROUND - 3 && now - a.seen < 4 && now > (a.nadeT || 0) && !e.reload) {
    a.nadeT = now + .3; const d = a.spot.distanceTo(e.pos); if (d > 7 && d < 26 && (a.plan = planNade(e, a.spot))) { e.toss = .7; e.next = Math.max(e.next, now + .8); }
  }
  const foe = a.target?.alive ? a.target : null; let wx = 0, wz = 0, duck = false, ty = e.yaw, tp = 0, speed = w.speed * .9, go = null;
  if (!foe) { e.shots = 0; if (e.ammo[e.weapon].mag < magOf(e) * .45) reload(e); }
  if (e.boss) { if (!foe) ty = a.last && (a.alert > now || now - (a.seen || -9) < 3) ? Math.atan2(e.pos.x - a.last.x, e.pos.z - a.last.z) : Math.PI + Math.sin(now * .5) * .9; } // vigila la carretera
  else {
    if (a.roof && phaseT < 40 && !e.chief) a.roof = null; // al final de la ronda bajan a buscarte; el jefe se queda arriba
    const k = a.know, near = w.pellets && !a.roof && !e.reload && k && flatD(k.pos, e.pos) > 13 && now - a.hitT > .8, press = near || (cur.tall && !a.roof && !w.scope && k && flatD(k.pos, e.pos) > 38 && now - a.hitT > 1.2); // con escopeta hay que acercarse // en la favela, sin mira y de lejos no se quedan tirando: avanzan por casas y azoteas
    if (!press && k && (foe || now - (a.roof && !a.cov ? a.seen ?? -9 : k.t) < (a.cov ? a.nerve : 1.2))) {
      if (a.dest) { a.dest = a.hop = null; a.via = []; a.path = []; }
      if (a.cov && now > a.cov.chk) { a.cov.chk = now + .45; const q = shelter(a.cov.p, k.eye); if (!q || !(q.low || q.peek)) { a.cov = null; a.path = []; } else { a.cov.low = q.low; a.cov.peek = q.peek; } } // el rival se movió y ya no tapa
      if (!a.cov && now > a.covT) { a.covT = now + rnd(.6, 1.1); const need = !foe || now - a.hitT < 1 || e.reload || e.ammo[e.weapon].mag < 4 || e.hp < 50; if (Math.random() < L.brain * (need ? 1 : .3) && (a.cov = findCover(e, k.eye))) { a.cov.st = 'go'; a.cov.chk = now + .6; goTo(e, a.cov.p); } }
      if (a.cov) { go = useCover(e, w); if (!foe) ty = Math.atan2(e.pos.x - k.pos.x, e.pos.z - k.pos.z); }
      else if (foe) { // sin nada cerca con qué cubrirse: de lado a lado, y con escopeta acorta distancia
        const far = flatD(foe.pos, e.pos); if ((a.strafeT -= dt) <= 0) { a.strafeT = rnd(.4, 1.1); a.strafe = pick([-1, 1, 0]); a.low = far > 12 && Math.random() < .4; }
        const s = w.scope ? 0 : a.strafe, f = w.pellets && far > 7 ? .9 : 0; go = { m: [Math.cos(e.yaw) * s - Math.sin(e.yaw) * f, -Math.sin(e.yaw) * s - Math.cos(e.yaw) * f], duck: a.low && !f }; speed *= .6;
      } else ty = Math.atan2(e.pos.x - k.pos.x, e.pos.z - k.pos.z);
    } else { if (press) { if (a.cov) { a.cov = null; a.path = []; } if (near && !a.dest) { a.dest = k.pos.clone(); a.hops = 0; a.hop = null; a.path = []; } } else if (k) a.roof ? (a.know = a.cov = a.hop = null, a.path = []) : hunt(e); go = advance(e); if (go.ty !== undefined) ty = go.ty; }
    if (nade.on && nade.by.team !== e.team && flatD(nade.p, e.pos) < 7.5) { const d = flatD(nade.p, e.pos) || 1; go = { m: [(e.pos.x - nade.p.x) / d, (e.pos.z - nade.p.z) / d], duck: false }; speed = w.speed; } // ¡granada! se aparta
    if (go?.m) { [wx, wz] = go.m; } if (go) duck = go.duck;
    a.stuck = a.path.length && Math.hypot(e.vel.x, e.vel.z) < .6 ? a.stuck + dt : 0; if (a.stuck > .8 || (a.path.length && now - a.pathT > 25)) { a.path = []; a.stuck = 0; a.cov = a.hop = null; }
    if (!foe && a.alert > now && a.lookAt) ty = Math.atan2(e.pos.x - a.lookAt.x, e.pos.z - a.lookAt.z);
  }
  if (foe) {
    const t = foe, want = a.head || t.boss ? t.h - .16 : t.prone ? .15 : t.h * .66; if (a.aimAt !== t || a.aimH === undefined) { a.aimAt = t; a.aimH = want; } a.aimH += (want - a.aimH) * (1 - Math.exp(-dt * L.drop)); // si se tira al suelo, tardan en bajar la mira
    const lie = t.prone && !a.head ? .2 * (a.strafe || 1) : 0, aim = V(t.pos.x + Math.cos(t.yaw) * lie, t.pos.y + a.aimH, t.pos.z - Math.sin(t.yaw) * lie), d = aim.clone().sub(eye), dist = d.length();
    const k = Math.exp(-dt * 1.6); a.ex = a.ex * k + rnd(-1, 1) * L.err * dt * 9; a.ey = a.ey * k + rnd(-1, 1) * L.err * dt * 5;
    const calm = e.boss ? Math.min(1, 22 / dist) : 1; // el jefe usa la mira: a lo lejos falla por metros, no por grados
    ty = Math.atan2(-d.x, -d.z) + a.ex * calm; tp = Math.asin(d.y / dist) + a.ey * calm - e.punch * .6;
    if (now > a.react && (!w.pellets || dist < 26) && Math.abs(angle(ty - e.yaw)) < .09 && now > a.burst) { if (tryFire(e) && (w.auto ? e.shots % (w.burst || (dist > 16 ? 4 : 9)) === 0 : true)) a.burst = now + (w.auto ? rnd(.25, .5) : w.scope ? rnd(.1, .5) : rnd(.1, .25)); }
  }
  const m = L.turn * dt; e.yaw += clamp(angle(ty - e.yaw), -m, m); e.pitch += clamp(tp - e.pitch, -m, m);
  if (e.boss) return; // no sale del camión
  for (const o of ents) if (o !== e && o.alive) { const dx = e.pos.x - o.pos.x, dz = e.pos.z - o.pos.z, d = Math.hypot(dx, dz); if (d < .85 && d > .01) { wx += dx / d * .7; wz += dz / d * .7; } }
  const l = Math.hypot(wx, wz); if (l > 1) { wx /= l; wz /= l; }
  if (cur.tall && e.ground && e.pos.y > 2) { // en los puentes no hay barandal: las CPU no dan el paso que las tira
    const air = (x, z) => !blocked(x, e.pos.y - 1.2, z, 1.15), dx = Math.sign(wx || e.vel.x) * .4, dz = Math.sign(wz || e.vel.z) * .4;
    if (dx && air(e.pos.x + dx, e.pos.z)) wx = e.vel.x = 0; if (dz && air(e.pos.x, e.pos.z + dz)) wz = e.vel.z = 0;
  }
  physics(e, wx, wz, speed, a.stuck > .4, duck, dt);
}

// ---------- Simulación ----------
function step(dt) {
  now += dt; phaseT -= dt; if (me?.alive) stance();
  if (phase === 'ready' && phaseT <= 0) { phase = 'live'; phaseT = ROUND; say('¡Adelante!', '', 1); sound('start'); }
  else if (phase === 'live' && phaseT <= 0) { const h = [0, 1].map(t => ents.filter(e => e.team === t && e.alive).length); endRound(h[0] === h[1] ? -1 : h[0] > h[1] ? 0 : 1); }
  else if (phase === 'over' && phaseT <= 0) newRound(); else if (phase === 'end' && phaseT <= 0) newMatch();
  if (sayT > 0 && (sayT -= dt) <= 0) say('');
  for (const e of ents) {
    if (!e.alive) { e.deadT += dt; continue; }
    if (e.reload) { const was = e.reload; e.reload = Math.max(0, e.reload - dt); const w = WEAPONS[e.weapon]; if (was > w.reload * .3 && e.reload <= w.reload * .3) sound('in', e); if (!e.reload) { const a = e.ammo[e.weapon], n = Math.min(w.shell ? 1 : magOf(e), magOf(e) - a.mag, a.res); a.mag += n; if (!e.bot) a.res -= n; if (w.shell && a.mag < magOf(e) && a.res) e.reload = w.reload; } }
    const k = Math.exp(-dt * 7); e.punch *= k; e.punchY *= k;
    if (phase === 'ready') { if (!e.boss) physics(e, 0, 0, 0, false, e.bot ? 0 : input.crouch, dt); continue; }
    if (e.bot || e.boss) { bot(e, dt); continue; }
    const w = WEAPONS[e.weapon], s = Math.sin(e.yaw), c = Math.cos(e.yaw), l = Math.max(1, Math.hypot(input.x, input.z)), mine = cfg.auto && e === me && autoAim(e, w, dt);
    physics(e, (c * input.x + s * input.z) / l, (-s * input.x + c * input.z) / l, w.speed * (zoom ? .6 : 1), input.jump, input.crouch, dt);
    if (mine) continue; // el Barrett o la escopeta con apuntado automático ya decidió si dispara
    if (input.fire && (w.auto || input.trigger)) { if (now >= e.next) { tryFire(e); input.trigger = false; if (w.scope) unscope = .12; } } else if (!input.fire) e.shots = 0;
  }
  
  lastStand(dt); stepNade(dt); stepGibs(dt);
}
let unscope = 0, held = 0, relax = 0; // held: la mira la abrió el botón de disparo
// Apuntado automático: la AK usa la mira mientras disparas; el Barrett y la escopeta apuntan al mantener y disparan al soltar
function autoAim(e, w, dt) {
  if (!zoom) held = 0; if (w.knife) return false;
  if (!w.scope && !w.shell) {
    if (input.fire && !e.reload) { if (!zoom) { zoom = 1; held = 1; } relax = .22; } else if (held && !input.fire && (relax -= dt) <= 0) zoom = held = 0; // aguanta un instante para no parpadear entre tiros
    return false;
  }
  if (input.fire) { if (input.trigger) { input.trigger = false; if (!e.ammo[e.weapon].mag) tryFire(e); else if (!e.reload || w.shell) { e.reload = 0; zoom ||= 1; held = 1; unscope = 0; sound('dry'); } } return true; }
  input.trigger = false; e.shots = 0;
  if (held && e.next - now > .35) zoom = held = 0; // soltó con el cerrojo aún a medias: solo baja el arma
  else if (held && now >= e.next) { tryFire(e); held = 0; unscope = .12; }
  return true;
}
function animate(e, dt) {
  const b = e.body; b.shade.visible = b.g.visible && e.alive; if (!b.g.visible) return;
  if (e.alive) { let y = 0; for (const q of solids) if (q.y1 > y && q.y1 <= e.pos.y + .05 && e.pos.x > q.x0 && e.pos.x < q.x1 && e.pos.z > q.z0 && e.pos.z < q.z1) y = q.y1; b.blob.position.set(e.pos.x, y + .015, e.pos.z);
    if (b.cast.length) { // solo si el sol le da y está lo bastante cerca para notarse
      const L = sun.position, far = camera.position.distanceTo(e.pos) > (isTouch ? 14 : 45), lit = !far && sees(V(e.pos.x, e.pos.y + 1.1, e.pos.z), V(e.pos.x + L.x, e.pos.y + 1.1 + L.y, e.pos.z + L.z)); b.dark.opacity += ((lit ? night.on ? .42 : .56 : 0) - b.dark.opacity) * Math.min(1, dt * 9);
      const on = b.dark.opacity > .03 && !far, kx = L.x / L.y, kz = L.z / L.y, Y = y + .02; for (const q of b.cast) q.visible = on; b.flatten.set(1, -kx, 0, kx * Y, 0, 0, 0, Y, 0, -kz, 1, kz * Y, 0, 0, 0, 1);
    } }
  { const d = e.pos.y - (b.y ?? e.pos.y); b.y = e.pos.y; b.lift = e.alive && e.ground && Math.abs(d) > .04 && Math.abs(d) < .6 ? (b.lift || 0) - d : b.lift || 0; b.lift *= Math.exp(-dt * 13); } b.g.position.copy(e.pos); b.g.position.y += b.lift; // escalones sin saltos
  if (!e.alive) { const k = Math.min(1, e.deadT * 2.6); b.g.rotation.set(0, e.yaw, 0); b.g.rotateX(-k * k * 1.5 * e.fall); b.g.position.y = e.pos.y + k * .18; if (e.pos.y > 0 && !blocked(e.pos.x, e.pos.y - .1, e.pos.z, 1)) e.pos.y = Math.max(0, e.pos.y - dt * 6); return; }
  b.g.rotation.set(0, e.yaw, 0);
  const sn = Math.sin(e.yaw), cs = Math.cos(e.yaw), n = near(9, dt), to = (k, v, f = n) => b[k] = (b[k] || 0) + (v - (b[k] || 0)) * f, sp = to('sp', Math.hypot(e.vel.x, e.vel.z)), sw = Math.sin(e.stride / 2.1 * Math.PI) * Math.min(1, sp / 3); // todo llega poco a poco a su sitio: arrancar, frenar, ladearse
  const up = e.prone ? 0 : 1, lx = to('lx', (sn * e.vel.x + cs * e.vel.z) * .011 * up), lz = to('lz', (sn * e.vel.z - cs * e.vel.x) * .009 * up), step = Math.min(1, sp / 4) * up; e.foot = e.foot || 1; if (e.stride < e.lastS) e.foot *= -1; e.lastS = e.stride;
  const dk = (1.6 - e.eye) / .52;
  b.legs.forEach((l, i) => { l.rotation.x = (i ? 1 : -1) * (sw * .7 * e.foot + dk * .75); l.scale.y = 1 - dk * .4; l.position.y = .84 - dk * .36; });
  b.up.position.y = .82 - dk * .5 - sw * sw * .022 * step; b.up.rotation.set(lx, sw * e.foot * .05 * step, lz + sw * e.foot * .014 * step); b.arms.rotation.x = to('aim', e.pitch, near(22, dt)) - lx - to('rl', e.reload ? .5 : 0) + (e.toss > 0 ? (e.toss > .3 ? (.7 - e.toss) * 4 : e.toss * 5.3) : 0); b.head.rotation.x = b.aim * .7 - lx;
}

// ---------- Cámara y arma en mano ----------
let spin = 0;
function view(dt) {
  if (me) { // el corresponsal sigue con la cámara a J1, sin salirse de la grieta
    const w = clamp(Math.atan2(reporter.position.x - me.pos.x, reporter.position.z - me.pos.z), Math.PI / 2 - .8, Math.PI / 2 + .8);
    reporter.rotation.y += (w - reporter.rotation.y) * Math.min(1, dt * 2.5);
  }
  let fov = 75, spec = null;
  if (!playing && (phase === 'menu' || !me)) { spin += dt * .06; const [ox, oy, oz] = cur.orbit; camera.position.set(Math.sin(spin + 2.6) * ox, oy, Math.cos(spin + 2.6) * oz); camera.lookAt(innerWidth > 900 ? -5 * Math.cos(spin + 2.6) : 0, 1, innerWidth > 900 ? 5 * Math.sin(spin + 2.6) : 0); fov = 60; }
  else if (me.alive) { 
    { const d = me.pos.y - (vm.y ?? me.pos.y); vm.y = me.pos.y; if (me.ground && Math.abs(d) > .04 && Math.abs(d) < .6 && vm.fall > -4) vm.lift -= d; vm.lift *= Math.exp(-dt * 13); } // los escalones se suben sin saltos
    camera.position.set(me.pos.x, me.pos.y + me.eye + vm.lift, me.pos.z); camera.rotation.set(clamp(me.pitch + me.punch, -1.55, 1.55), me.yaw + me.punchY, 0); fov = fovNow(); }
  else {
    spec = me.deadT > 2 ? ents.find(e => e.alive && e.team === 0) : null; const f = spec || me, o = V(f.pos.x, f.pos.y + 1.7, f.pos.z), d = dirFrom(f.yaw, -.25).negate(), t = Math.min(3.4, rayWorld(o, d).t - .2);
    camera.position.copy(o).addScaledVector(d, Math.max(.3, t)); camera.rotation.set(-.25, f.yaw, 0);
  }
  const scoped = me?.alive && zoom && WEAPONS[me.weapon].scope;
  camera.fov += (fov - camera.fov) * Math.min(1, dt * (scoped ? 30 : 16)); camera.updateProjectionMatrix();
  const show = playing || (me && phase !== 'menu') ? me.alive && !scoped : false; vm.root.visible = show;
  if ($('scope').hidden === !!scoped) $('scope').hidden = !scoped; lens = !!scoped;
  if (!show) return;
  const w = WEAPONS[me.weapon], g = vm.guns[me.weapon]; for (const k in vm.guns) vm.guns[k].visible = k === me.weapon;
  vm.ads += ((zoom && !w.scope ? 1 : 0) - vm.ads) * Math.min(1, dt * 14); vm.kick *= Math.exp(-dt * 13); vm.swap = Math.max(0, vm.swap - dt * 2.6);
  vm.sway.x *= Math.exp(-dt * 9); vm.sway.y *= Math.exp(-dt * 9); vm.lag.lerp(vm.sway, near(20, dt)); // el arma llega un pelo después que la vista
  vm.sp += (Math.hypot(me.vel.x, me.vel.z) * (me.ground ? 1 : .15) - vm.sp) * near(9, dt); vm.ph += dt * (.6 + vm.sp * 1.55); vm.tilt += (clamp((me.vel.x * Math.cos(me.yaw) - me.vel.z * Math.sin(me.yaw)) / 5.4, -1, 1) - vm.tilt) * near(8, dt); // pasos, y ladeo al ir de costado
  if (me.ground && vm.fall < -4) vm.dipV -= Math.min(.5, -vm.fall * .045); vm.fall = me.ground ? 0 : me.vel.y; { const n = Math.ceil(dt / .012) || 1, h = dt / n; for (let i = 0; i < n; i++) { vm.dipV += (-vm.dip * 210 - vm.dipV * 21) * h; vm.dip += vm.dipV * h; } } // al caer, el arma baja y se recupera
  const sp = vm.sp, t = vm.ph, air = Math.sin(now * 1.7) * .0016 * (1 - vm.ads * .8), lift = soft(vm.swap), bob = Math.min(1, sp / 5) * (1 - vm.ads * .85), a = vm.ads;
  const H = sightOf(me.weapon), [hy, hz] = H ? H[me.weapon] : [w.sight, 0], still = H ? 1 - a * .95 : 1, x = w.hold[0] * (1 - a), y = w.hold[1] * (1 - a) - hy * a;
  let rl = 0, mg = 0; if (me.reload) { const q = 1 - me.reload / w.reload; rl = Math.sin(Math.min(1, q * 4) * 1.57) * Math.min(1, (1 - q) * 6); mg = q > .12 && q < .7 ? Math.sin((q - .12) / .58 * Math.PI) : 0; }
  if (w.shell) { vm.load = (vm.load || 0) + ((me.reload ? 1 : 0) - (vm.load || 0)) * Math.min(1, dt * 9); rl = vm.load * .8; mg = me.reload ? Math.max(0, 1 - (1 - me.reload / w.reload) * 1.6) : 0; } // se queda ladeada mientras entran los cartuchos
  vm.root.position.set(x + (Math.cos(t / 2) * .012 * bob + vm.lag.x) * still, y + (vm.lag.y + vm.dip + air - (.5 - .5 * Math.cos(t)) * .014 * bob) * still - lift * .28 - rl * .05, (H ? w.hold[2] * (1 - a) - (H.eye + hz) * a : w.hold[2] - a * .1) + vm.kick * (w.scope ? .1 : H ? .045 - a * (H.fov ? .0425 : .037) : .045));
  if (H) { const o = g.userData.optics.acog, on = H === SIGHTS.acog && a > .55; o.lens.visible = o.dot.visible = on; o.glass.visible = !on; }
  vm.root.rotation.set(vm.kick * (w.scope ? .12 : H ? .035 - a * .025 : .035) + rl * .45 - lift * .7 + vm.dip * 1.2 * still, .04 * (1 - a) + vm.lag.x * .5 * still, rl * -.5 - vm.tilt * .035 * (1 - a * .9));
  if (w.knife) { // tajos que se alternan; al sacarlo, la mariposa se abre girando y el karambit da una vuelta. Cada diez segundos, un truco
    const u = g.userData, R = vm.root, P = vm.pose, K = SWINGS[vm.dir > 0 ? 0 : 1], kar = me.weapon === 'karambit'; vm.cut += dt; vm.draw += dt; vm.idle += dt;
    if (vm.idle >= EVERY && vm.cut > .5 && vm.trick < 0) { vm.trick = 0; vm.idle = 0; vm.flair ^= 1; sound('flick'); } else if (vm.trick >= 0 && (vm.trick += dt) >= TRICK) vm.trick = -1;
    const q = vm.trick < 0 ? 0 : vm.trick / TRICK, e = soft(q / .17) * soft((1 - q) / .2), m = soft((q - .13) / .72), T = Math.PI * 2, roll = Math.sin(m * T) * e;
    for (let i = 0; i < 6; i++) P[i] += (swingAt(K, vm.cut, i + 1) + e * [-.055, kar ? .095 : .05, -.02, .1, -.2, kar ? .1 : -.12][i] + roll * [.012, .01, 0, .06, .12, kar ? .22 : .34][i] - P[i]) * near(34, dt);
    R.position.x += P[0]; R.position.y += P[1]; R.position.z += P[2]; R.rotation.x += P[3] - .12; R.rotation.y += P[4] + .22; R.rotation.z += P[5];
    const k = vm.cut < .45 ? 0 : soft(1 - vm.draw / .62), twice = (1 - Math.cos(m * T * 2)) / 2, once = (1 - Math.cos(m * T)) / 2;
    if (kar) { u.slide(Math.max(e, soft(k * 3))); u.spin(k + (vm.flair ? m * 3 : once * 2)); } else u.spin(k + (vm.flair ? twice : once) * .9, vm.flair ? m * 2 : m * 4); // dos trucos por cuchillo, alternados
    return;
  }
  g.userData.mag.position.set(0, -mg * (w.shell ? .14 : .3), mg * .06); if (w.shell) g.userData.mag.visible = mg > 0;
  if (g.userData.pump) { const q = w.rate - (me.next - now); g.userData.pump.position.z = q > .2 && q < .62 && !vm.swap ? Math.sin((q - .2) / .42 * Math.PI) * .1 : 0; } // bombeo
  if (g.userData.bolt) { const q = clamp(1 - (me.next - now) / w.rate, 0, 1); g.userData.bolt.position.z = .06 + (q < .16 && !vm.swap ? Math.sin(q / .16 * Math.PI) * .08 : 0); }
  if (flashT > 0) { flashT -= dt; g.add(flash); flash.position.copy(g.userData.muzzle); } else flash.visible = false;
}

// ---------- HUD ----------
const cache = {}, put = (id, v) => { if (cache[id] !== v) { cache[id] = v; $(id).textContent = v; } };
let hudT = 0, crossG = -1;
function hud() {
  if (!me) return; const w = WEAPONS[me.weapon], a = me.ammo[me.weapon];
  put('hp', String(me.hp)); $('bar').firstChild.style.width = me.hp + '%';
  put('mag', w.knife ? '∞' : me.reload && !w.shell ? '…' : String(a.mag)); put('res', w.knife || (me.reload && !w.shell) ? '' : `/${a.res}`); put('wname', me.reload ? 'Recarga' : w.tag || w.name); put('nA', String(score[0])); put('nB', String(score[1]));
  const t = Math.max(0, Math.ceil(phase === 'live' ? phaseT : phase === 'ready' ? ROUND : 0)); put('time', `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`);
  put('alive', [0, 1].map(k => ents.filter(e => e.team === k && e.alive).length).join(' vs '));
  [...$('slots').children].forEach((s, i) => s.classList.toggle('on', kit[i] === me.weapon));
}
const fade = (id, v) => { if (cache[id] !== v) { cache[id] = v; $(id).style.opacity = v; } };
function overlay(dt) {
  hurtA = Math.max(0, hurtA - dt * 1.8); hitA = Math.max(0, hitA - dt * 5); dirA = Math.max(0, dirA - dt * .8);
  fade('hurt', hurtA); fade('hit', hitA); fade('dir', dirA);
  if (dirA) $('dir').style.transform = `rotate(${angle(me.yaw - Math.atan2(me.pos.x - dirSrc.x, me.pos.z - dirSrc.z))}rad)`;
  const w = WEAPONS[me.weapon], c = $('cross'); c.hidden = !me.alive || (zoom > 0) || w.scope;
  if (!c.hidden) {
    const mv = Math.hypot(me.vel.x, me.vel.z) / 5.4, s = w.spread + w.move * mv * mv + (me.ground ? 0 : .09), g = Math.round(4 + s * innerHeight / (2 * Math.tan(.654)) * (me.prone ? .5 : me.duck ? .7 : 1));
    if (g !== crossG) (crossG = g, [[g, -1, 9, 2], [-g - 9, -1, 9, 2], [-1, g, 2, 9], [-1, -g - 9, 2, 9]].forEach(([x, y, W, H], i) => { c.children[i].style.cssText = `width:${W}px;height:${H}px;transform:translate(${x}px,${y}px)`; }));
  }
  if ((hudT -= dt) <= 0) { hudT = .08; hud(); }
}
function board(on) {
  $('board').hidden = !on; if (!on) return;
  $('board').innerHTML = [0, 1].map(t => `<table><tr><th class="t${t}">${TEAMS[t]} ${score[t]}</th><th>Bajas</th><th>Muertes</th></tr>${ents.filter(e => e.team === t).sort((a, b) => b.kills - a.kills).map(e => `<tr class="${e.alive ? '' : 'dead'}"><td>${e.name}</td><td>${e.kills}</td><td>${e.deaths}</td></tr>`).join('')}</table>`).join('<br>');
}

// ---------- Controles ----------
function readKeys() { input.x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0); input.z = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0); input.jump = !!keys.Space; }
// Agacharse: un toque agacha o levanta; mantener pulsado tira pecho tierra, también mientras se dispara
const HOLD = .18, lowBtn = () => { const b = document.querySelector('[data-k=crouch]'); b.classList.toggle('on', input.crouch > 0); b.textContent = input.crouch === 2 ? 'Tierra' : 'Agachar'; };
let wasLow = 0, lowAt = 0;
function crouch(down, at = performance.now()) { // at: hora real del dedo o la tecla, para que un toque corto cuente como toque aunque el equipo vaya lento
  if (down) { if (input.hold >= 0 || !me?.alive) return; wasLow = input.crouch; lowAt = at; input.hold = 0; if (!wasLow) input.crouch = 1; } // ya va bajando: así la caída es de un solo movimiento
  else { if (input.hold < 0) return; const tap = at - lowAt < HOLD * 1000; input.hold = -1; if (tap) input.crouch = wasLow === 1 ? 0 : 1; else if (me?.alive) input.crouch = 2; }
  lowBtn();
}
function stance() { // avanza la pulsación larga; saltar desde el suelo solo levanta
  if (input.hold >= 0 && performance.now() - lowAt >= HOLD * 1000 && input.crouch !== 2) { input.crouch = 2; lowBtn(); }
  if (input.jump && me.prone) { input.jump = false; input.crouch = 0; input.hold = -1; lowBtn(); }
}
const LOW = ['ShiftLeft', 'ShiftRight', 'KeyC'];
function look(dx, dy) {
  if (!me?.alive) return; const k = .0021 * cfg.sens * camera.fov / 75;
  me.yaw -= dx * k; me.pitch = clamp(me.pitch - dy * k, -1.54, 1.54); vm.sway.x = clamp(vm.sway.x - dx * .00012, -.03, .03); vm.sway.y = clamp(vm.sway.y + dy * .00012, -.03, .03);
}
function aim(down) {
  if (!me?.alive || me.reload) { if (!down) zoom = 0; return; }
  const w = WEAPONS[me.weapon]; if (w.knife) return; if (w.scope) { if (down) { zoom = held ? 3 - zoom : (zoom + 1) % 3; sound('dry'); } } else { zoom = down ? 1 : 0; held = 0; }
}
const cycle = d => me && setWeapon(kit[(kit.indexOf(me.weapon) + d + kit.length) % kit.length]);
addEventListener('keydown', e => {
  if (!playing) return; if (e.code !== 'Escape' && !e.metaKey) e.preventDefault(); if (e.repeat) return;
  keys[e.code] = true; readKeys(); if (LOW.includes(e.code)) crouch(true, e.timeStamp);
  if (e.code === 'KeyR') reload(me); if (e.code === 'KeyQ') kit.includes(vm.prev) && vm.prev !== me.weapon ? setWeapon(vm.prev) : cycle(1); if (e.code === 'Tab') board(true);
  const n = +e.code.replace('Digit', ''); if (n >= 1 && n <= kit.length) setWeapon(kit[n - 1]);
  if (e.code === 'Escape' && !locked) pause();
});
addEventListener('keyup', e => { keys[e.code] = false; if (LOW.includes(e.code)) crouch(false, e.timeStamp); if (!isTouch) readKeys(); if (e.code === 'Tab' && phase !== 'end') board(false); });
addEventListener('mousedown', e => {
  if (!playing || isTouch || e.target.closest('#touch, #pause')) return; e.preventDefault();
  if (!locked) { lock(); if (!dragLook) return; }
  if (e.button === 0) { input.fire = input.trigger = true; } if (e.button === 2) aim(true);
});
addEventListener('mouseup', e => { if (e.button === 0) input.fire = false; if (e.button === 2 && playing && me && !WEAPONS[me.weapon].scope) aim(false); });
let edge = 0;
addEventListener('mousemove', e => { edge = e.clientX < innerWidth * .06 ? -1 : e.clientX > innerWidth * .94 ? 1 : 0; if (playing && !isTouch && (locked || dragLook)) look(clamp(e.movementX, -300, 300), clamp(e.movementY, -300, 300)); });
addEventListener('wheel', e => { if (playing) cycle(Math.sign(e.deltaY)); }, { passive: true });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => { for (const k in keys) keys[k] = false; readKeys(); crouch(false); input.fire = false; if (playing) pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && playing) pause(); });
document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement === $('view'); if (locked && !l && playing) { locked = false; pause(); } locked = l; });
// Si el navegador niega el bloqueo del ratón, se juega con el cursor libre
document.addEventListener('pointerlockerror', () => { dragLook = true; });
function lock() { if (isTouch) return; try { const p = $('view').requestPointerLock(); p?.catch?.(() => { dragLook = true; }); } catch { dragLook = true; } }

if (isTouch) {
  document.body.classList.add('touch'); $('keys').hidden = true;
  let stick = null, eye = null, low = null; const T0 = $('touch'), S = $('stick');
  T0.addEventListener('pointerdown', e => {
    const k = e.target.dataset?.k; T0.setPointerCapture?.(e.pointerId);
    if (k) {
      if (k === 'fire') { input.fire = input.trigger = true; eye = { id: e.pointerId, x: e.clientX, y: e.clientY, fire: true }; }
      if (k === 'jump') { input.jump = true; setTimeout(() => { input.jump = false; }, 140); }
      if (k === 'crouch') { crouch(true, e.timeStamp); low = e.pointerId; }
      if (k === 'aim') WEAPONS[me.weapon].scope ? aim(true) : aim(!zoom);
      if (k === 'reload') reload(me); if (k === 'next') cycle(1); return;
    }
    if (e.clientX < innerWidth * .45 && !stick) { stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; S.hidden = false; S.style.left = e.clientX + 'px'; S.style.top = e.clientY + 'px'; S.firstElementChild.style.transform = ''; }
    else if (!eye) eye = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  T0.addEventListener('pointermove', e => {
    if (stick?.id === e.pointerId) { let x = e.clientX - stick.x, y = e.clientY - stick.y; const l = Math.max(1, Math.hypot(x, y) / 46); x /= l; y /= l; S.firstElementChild.style.transform = `translate(${x}px,${y}px)`; input.x = x / 46; input.z = y / 46; }
    else if (eye?.id === e.pointerId) { look((e.clientX - eye.x) * 2.6, (e.clientY - eye.y) * 2.6); eye.x = e.clientX; eye.y = e.clientY; }
  });
  const up = e => { if (low === e.pointerId) { low = null; crouch(false, e.timeStamp); } if (stick?.id === e.pointerId) { stick = null; S.hidden = true; input.x = input.z = 0; } if (eye?.id === e.pointerId) { if (eye.fire) input.fire = false; eye = null; } };
  T0.addEventListener('pointerup', up); T0.addEventListener('pointercancel', up);
}

// ---------- Portada ----------
// Escena propia sobre blanco: las letras caen, agrietan el piso y Picoporte cae tirado encima, apuntando con el Barrett
const home = { scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(26, 1, .1, 200), t: 0, on: true, end: 2.3 };
{
  const s = home.scene, W = 7.75; s.background = new THREE.Color(0xffffff);
  if (HD) s.environment = envFrom([[0, '#ffffff'], [.45, '#e8ebee'], [.52, '#b9babd'], [1, '#d5d5d8']]);
  s.add(new THREE.HemisphereLight(0xffffff, 0xd9d9dc, HD ? .9 : 2.3));
  const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(-6, 11, 8); key.castShadow = true; key.shadow.mapSize.setScalar(isTouch ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 8, bottom: -8, near: 1, far: 34 }); key.shadow.bias = -.0005; key.shadow.normalBias = .03; s.add(key);
  const floor = mesh(new THREE.PlaneGeometry(120, 120), new THREE.ShadowMaterial({ opacity: .3 }), 0, 0, 0, s, false); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  const poly = pts => { const q = new THREE.Shape(); pts.forEach(([x, y], i) => q[i ? 'lineTo' : 'moveTo'](x, y)); return q; };
  const GLYPHS = [
    [0, [[0, 2.6], [1.55, 2.6], [1.8, 2.35], [1.8, 1.3], [1.55, 1.05], [.58, 1.05], [.58, .55], [1.8, .55], [1.8, 0], [0, 0], [0, 1.35], [.25, 1.6], [1.22, 1.6], [1.22, 2.05], [0, 2.05]]],
    [2.03, [[0, 1.9], [.58, 1.9], [.85, .75], [1.12, 1.9], [1.7, 1.9], [1.15, 0], [.55, 0]]],
    [3.98, [[.2, 1.9], [1.5, 1.9], [1.5, 1.44], [.5, 1.44], [.5, 1.18], [1.3, 1.18], [1.5, .98], [1.5, .2], [1.3, 0], [0, 0], [0, .46], [1, .46], [1, .72], [.2, .72], [0, .92], [0, 1.7]]],
    [5.78, [[0, 2.6], [.56, 2.6], [.56, 1.35], [1.1, 1.35], [1.1, 2.6], [1.66, 2.6], [1.66, 1.35], [1.9, 1.35], [1.9, .85], [1.66, .85], [1.66, 0], [1.1, 0], [1.1, .85], [.2, .85], [0, 1.05]]],
  ];
  const stone = surf({ map: T.wall, color: 0xc4c4c8 }, { d: [.6, .2, .3, .2], bump: 2 }), SINK = -.14;
  home.letters = GLYPHS.map(([x, pts], i) => {
    const g = new THREE.ExtrudeGeometry(poly(pts), { depth: 1.1, bevelEnabled: true, bevelSize: .035, bevelThickness: .035, bevelSegments: 1 }), uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 3.7 + .1 + i * .23, uv.getY(k) / 3.7 + .12);
    const m = mesh(g.translate(0, 0, -.55), stone, x - W / 2, SINK, 0, s); m.rotation.z = [0, .035, 0, -.03][i]; return m;
  });
  // Piso roto: hueco oscuro, grietas que se afinan y se ramifican, y losas levantadas
  const pos = [], quad = (a, b, w0, w1) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, P = (q, w) => [q[0] + nx * w, 0, q[1] + nz * w], A = P(a, w0), B = P(a, -w0), C = P(b, w1), D = P(b, -w1); pos.push(...A, ...C, ...B, ...B, ...C, ...D); };
  const crack = (x, z, a, n, w) => { let v = a; for (let k = n; k > 0; k--) { v = a + rnd(-.75, .75); const l = rnd(.22, .6), q = [x + Math.cos(v) * l, z + Math.sin(v) * l], w1 = w * (k - 1) / k; quad([x, z], q, w, w1); if (k > 2 && Math.random() < .42) crack(q[0], q[1], a + pick([-1, 1]) * rnd(.5, 1.1), Math.ceil(k * .6), w1 * .7); [x, z] = q; w = w1; } };
  const edge = u => { const a = u * Math.PI * 2; return [clamp(Math.cos(a) * 5.2, -W / 2 - .3, W / 2 + .3), clamp(Math.sin(a) * 1.7, -.85, .85)]; }; // contorno del título
  for (let i = 0; i < 40; i++) { const [x, z] = edge((i + rnd(.8)) / 40); crack(x * .97, z * .8, Math.atan2(z * 2.6, x * .55 + rnd(-.6, .6)), 5 + Math.floor(rnd(6)), rnd(.035, .1)); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  home.cracks = mesh(cg, new THREE.MeshBasicMaterial({ color: 0x242427, side: THREE.DoubleSide, toneMapped: false }), 0, .004, 0, s, false);
  const pit = new THREE.Shape(); for (let i = 0; i < 46; i++) { const [x, z] = edge(i / 46), k = rnd(.98, 1.1); pit[i ? 'lineTo' : 'moveTo'](x * (1 + (k - 1) * .5), z * k); }
  home.pit = mesh(new THREE.ShapeGeometry(pit).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x37373b, side: THREE.DoubleSide, toneMapped: false }), 0, .006, 0, s, false);
  const slabM = new THREE.MeshLambertMaterial({ color: 0xffffff }); home.slabs = [];
  for (let i = 0; i < 34; i++) {
    const [x, z] = edge((i + rnd(-.25, .25)) / 34), n = 4 + Math.floor(rnd(3)), q = rnd(.22, .5), a0 = rnd(6), pts = Array.from({ length: n }, (_, k) => { const a = a0 + k / n * 6.283 + rnd(-.25, .25), d = q * rnd(.7, 1.15); return [Math.cos(a) * d * 1.25, Math.sin(a) * d]; });
    const g = new THREE.ExtrudeGeometry(poly(pts), { depth: .1, bevelEnabled: false }).rotateX(-Math.PI / 2), m = mesh(g, slabM, x * 1.03, 0, z * 1.12, s);
    home.slabs.push({ m, rx: (z > 0 ? -1 : 1) * rnd(.12, .42), rz: (x > 0 ? 1 : -1) * rnd(0, .22) * (Math.abs(x) > W / 2 ? 1.8 : 1), y: rnd(-.02, .07) });
  }
  // Picoporte pecho tierra sobre el título: piernas en el «2», pecho sobre sacos en la «s» y bípode del Barrett en el «4»
  const K = 2.9, KP = K / 1.15, LEAN = .9, duo = new THREE.Group(), gun = gunModel('sniper', true); s.add(duo);
  bake(gun, [], gunMat).castShadow = true; gun.scale.setScalar(K); gun.rotation.y = -Math.PI / 2; duo.add(gun);
  home.gunY = 2.6 + SINK + .035 + .243 * K; duo.position.set(GLYPHS[3][0] - W / 2 + .28 - .335 * K, home.gunY, 0);
  {
    const b = soldier(0, false, false, false, true), man = b.g; scene.remove(man); scene.remove(b.shade); b.arms.remove(b.gun); duo.add(man);
    man.scale.setScalar(KP); man.rotation.y = -Math.PI / 2; b.up.rotation.x = -LEAN; b.arms.position.y = .55; b.arms.rotation.x = LEAN; // tronco inclinado, brazos al frente
    b.head.position.set(.03, .635, .123); b.head.rotation.set(LEAN - .04, -1.08, -.05); // la cara, hacia quien mira la portada
    b.legs.forEach((l, k) => { l.rotation.set(-1.83, 0, (k ? 1 : -1) * .13); });
    man.position.set(-(.32 + .55 * Math.sin(LEAN)) * KP, (.02 - .82 - .55 * Math.cos(LEAN)) * KP, -.09 * KP); man.traverse(o => { if (o.isMesh) o.castShadow = true; });
  }
  for (const [x, y, z, l, a] of [[.42, 0, -.28, .86, .03], [1.14, 0, -.28, .8, -.04], [.4, 0, .28, .84, -.03], [1.13, 0, .28, .82, .05], [.58, 1, -.27, .9, .06], [.58, 1, .27, .9, -.05]]) { // van con la letra
    const q = mesh(bagGeo, M.cover, x, 1.9 + .035 + .2 + y * .37, z, home.letters[2]); q.scale.set(l, .46, .6); q.rotation.y = a; }
  home.pose = t => {
    const land = (d, l) => { const q = clamp((t - d) / l, 0, 1); return 1 - q * q; }; // caída: 1 arriba, 0 en su sitio
    home.letters.forEach((m, i) => { m.position.y = SINK + land(i * .13, .42) * 9; });
    const q = clamp((t - .42) / .75, 0, 1), k = 1 - (1 - q) ** 3; home.cracks.visible = home.pit.visible = k > 0; home.cracks.scale.set(.45 + k * .55, 1, .2 + k * .8); home.pit.scale.set(.9 + k * .1, 1, .6 + k * .4);
    for (const { m, rx, rz, y } of home.slabs) { m.visible = k > 0; m.rotation.x = rx * k; m.rotation.z = rz * k; m.position.y = -.1 + (y + .06) * k; }
    const f = land(1.05, .5), b = t > 1.55 ? Math.sin((t - 1.55) * 16) * Math.exp((1.55 - t) * 7) : 0; duo.position.y = home.gunY + f * 7 + Math.abs(b) * .14; duo.rotation.z = f * .3 + b * .03;
    home.shake = t > .4 && t < 1.2 ? Math.sin(t * 70) * .05 * (1.2 - t) : 0;
  };
  home.fit = () => { // el título ocupa el hueco que deja la tarjeta del mapa
    const w = innerWidth, h = innerHeight, side = w > h * 1.05, c = $('maps').getBoundingClientRect(), bw = side ? (c.left || w) : w, bh = side ? h : (c.top || h);
    const cam = home.cam; cam.aspect = w / h; cam.setViewOffset(w, h, (w - bw) / 2, (h - bh) / 2, w, h);
    const tan = Math.tan(cam.fov * Math.PI / 360), dist = Math.max(9.9 / 2 / tan / (bw / h), 5.6 / 2 / tan / (bh / h)); home.dist = dist + .6;
  };
  home.draw = () => {
    const d = home.dist, a = .3; home.cam.position.set(home.shake - d * .16, 1.55 + Math.sin(a) * d + home.shake, Math.cos(a) * d); home.cam.lookAt(home.shake, 1.55, 0);
    renderer.shadowMap.needsUpdate = true; renderer.clear(); renderer.render(s, home.cam);
  };
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) home.t = home.end;
}
let lens = false; // con la mira puesta solo se ve un círculo: lo demás queda bajo el negro de #scope y no se dibuja
// Personajes tapados: si un solo muro corta la vista hacia todas las esquinas de su caja, lo tapa entero y no hace falta dibujarlo
const hidden = [], veil = Array.from({ length: 16 }, () => V());
function walled(n) {
  const o = camera.position, e = .03;
  for (const b of cur.walls ||= cur.solids.filter(q => q.wall)) {
    let i = 0; for (; i < n; i++) { const p = veil[i]; let a = 0, z = 1; for (const k of AXES) { const lo = b[k + '0'] + e, hi = b[k + '1'] - e, d = p[k] - o[k]; if (Math.abs(d) < 1e-7) { if (o[k] <= lo || o[k] >= hi) { z = -1; break; } continue; } let u = (lo - o[k]) / d, v = (hi - o[k]) / d; if (u > v) { const t = u; u = v; v = t; } if (u > a) a = u; if (v < z) z = v; if (a >= z) break; } if (a >= z) break; }
    if (i === n) return true;
  } return false;
}
const AXES = ['x', 'y', 'z'];
function veilBox(x, y, z, w, h, at) { for (let i = 0; i < 8; i++) veil[at + i].set(x + (i & 1 ? w : -w), y + (i & 2 ? h : 0), z + (i & 4 ? w : -w)); }
const view3 = new THREE.Frustum(), view4 = new THREE.Matrix4(), shadeBall = new THREE.Sphere();
function shadeSeen(b, p) { // la silueta cae entre los pies y el largo de la sombra: si eso queda fuera de la pantalla, no se dibuja
  const L = sun.position, kx = L.x / L.y, kz = L.z / L.y, up = Math.max(0, p.y - b.blob.position.y) + 1; shadeBall.center.set(p.x - kx * up, b.blob.position.y, p.z - kz * up); shadeBall.radius = Math.hypot(kx, kz) * 1.1 + 2.2; return view3.intersectsSphere(shadeBall);
}
function hideWalled() {
  camera.updateMatrixWorld(); view3.setFromProjectionMatrix(view4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  for (const e of ents) { const b = e.body; if (b.shade.visible && !shadeSeen(b, e.pos)) { b.shade.visible = false; hidden.push(b.shade); } }
  for (const e of ents) {
    const b = e.body, p = e.pos; if (!b.g.visible) continue; const up = e.alive && !e.prone, w = up ? .8 : 2.3;
    veilBox(p.x, p.y - .15, p.z, w, up ? 2.55 : 1.6, 0); if (up) { const d = dirFrom(e.yaw, e.pitch); veilBox(p.x + d.x * 1.7, p.y + .75 + d.y * 1.7, p.z + d.z * 1.7, .4, 1.2, 8); } // cuerpo y punta del arma
    if (!walled(up ? 16 : 8)) continue; b.g.visible = false; hidden.push(b.g);
    if (b.shade.visible) { const n = up ? 16 : 8; for (let i = 0; i < n; i++) if (veil[i].y > p.y + .3) { if (b.cast.length) veil[i].applyMatrix4(b.flatten); else veil[i].y = p.y; } if (walled(n)) { b.shade.visible = false; hidden.push(b.shade); } }
  }
}
function drawMap(hand = false) { // hand: con el arma en mano
  hideWalled();
  if (!baked) { baked = true; renderer.shadowMap.needsUpdate = true; }
  if (lens) { const w = innerWidth, h = innerHeight, r = Math.ceil(Math.min(w, h) * .416) + 2; renderer.setScissor(w / 2 - r, h / 2 - r, r * 2, r * 2); renderer.setScissorTest(true); }
  renderer.clear();
  if (hand) { // el arma va primero, en la franja de profundidad más cercana: el mapa que tapa ya no se sombrea
    const gl = renderer.getContext(); if (renderer.shadowMap.needsUpdate) { renderer.render(scene, camera); renderer.clearDepth(); renderer.render(vmScene, vmCam); } // este cuadro rehace las sombras, que usan toda la profundidad
    else { gl.depthRange(0, .02); renderer.render(vmScene, vmCam); gl.depthRange(.02, 1); renderer.render(scene, camera); gl.depthRange(0, 1); }
  } else renderer.render(scene, camera);
  if (lens) renderer.setScissorTest(false);
  for (const q of hidden) q.visible = true; hidden.length = 0;
}
// Miniaturas de las tarjetas: fotos ya hechas de cada mapa; dibujarlas aquí obligaba a cargar los tres al abrir
for (const id of ['gaza', ...Object.keys(BUILD)]) fetch(`mini-${id}.jpg`).then(q => q.ok ? q.blob() : Promise.reject()).then(b => { $(id).querySelector('img').src = URL.createObjectURL(b); }).catch(() => {});

// ---------- Menú ----------
function screen(id) { // 'home' portada, 'setup' pantalla del mapa o pausa, 'kit' personalizar
  home.on = id === 'home'; $('home').hidden = !home.on; $('setup').hidden = home.on; $('card').hidden = id === 'kit'; $('kit').hidden = id !== 'kit'; $('menu').classList.toggle('white', home.on); $('menu').scrollTop = 0; dirty = 2;
  if (home.on) home.fit(); else if (id === 'kit') drawKit(); else drawAlly();
}
function mapScreen(id) {
  if (cur !== MAPS[id]) { useMap(id); holeI = holes.count = 0; puffs.length = 0; }
  $('title').textContent = cur.name; $('intro').textContent = INTRO; $('play').textContent = 'Jugar'; $('restart').hidden = true; $('back').textContent = 'Volver'; screen('setup'); }
const INTRO = $('intro').textContent;
for (const id of ['gaza', ...Object.keys(BUILD)]) $(id).onclick = () => {
  if (MAPS[id]) return mapScreen(id); const b = $(id).querySelector('b'), name = b.textContent; if (b.dataset.busy) return; b.dataset.busy = 1; b.textContent = 'Cargando…'; // se arma en el siguiente cuadro, ya con el aviso a la vista
  requestAnimationFrame(() => setTimeout(() => { mapScreen(id); b.textContent = name; delete b.dataset.busy; }, 0)); };
$('back').onclick = () => { // desde la pausa abandona la partida
  if (me) { clearGibs(); for (const e of ents) { scene.remove(e.body.g); scene.remove(e.body.shade); } ents = []; me = null; phase = 'menu'; setNight(false); $('hud').hidden = true; $('msg').hidden = false; }
  screen('home');
};
addEventListener('keydown', e => { if (e.code !== 'Escape' || playing || home.on) return; if (!$('kit').hidden) screen('setup'); else if (!me) screen('home'); });
function seg(id, get, set) { const b = [...$(id).children], draw = () => b.forEach((x, i) => x.setAttribute('aria-pressed', i === get())); b.forEach((x, i) => x.onclick = () => { set(i); save(); draw(); }); draw(); }
seg('diff', () => cfg.diff, i => { cfg.diff = i; });
const drawAlly = () => { // retrato de Picoporte con el arma de su especialidad
  if (!ally3d) {
    const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(19.5, 1, .1, 20), sun = new THREE.DirectionalLight(0xffffff, 3), body = soldier(0, false, false, false, true);
    s.background = new THREE.Color(0xd9d9d9); scene.remove(body.shade); s.environment = home.scene.environment; s.add(body.g, new THREE.HemisphereLight(0xffffff, 0x8a8a8a, HD ? 1.4 : 2.6), sun); sun.position.set(-2, 3, -4); body.g.rotation.y = -.42; body.arms.rotation.x = -.25; cam.position.set(0, 1.55, -2.75); cam.lookAt(0, 1.49, 0); ally3d = { s, cam, body };
  }
  const { s, cam, body } = ally3d, c = $('face'), r = renderer.domElement, k = c.width / c.height; body.gun.geometry = botGun(ROLES[cfg.role].gun);
  cam.aspect = r.width / r.height; cam.fov = cam.aspect > k ? 19.5 : 19.5 * k / cam.aspect; cam.updateProjectionMatrix(); renderer.clear(); renderer.render(s, cam);
  const h = Math.min(r.height, r.width / k), w = h * k; c.getContext('2d').drawImage(r, (r.width - w) / 2, (r.height - h) / 2, w, h, 0, 0, c.width, c.height); $('roleText').textContent = ROLES[cfg.role].text; dirty = 2;
};
let ally3d = null;
seg('role', () => cfg.role, i => { // en plena partida cambia de arma al momento
  cfg.role = i; const e = me && ents.find(e => e.main); if (e) { e.main = ROLES[i].gun; if (e.alive) { e.weapon = e.main; e.reload = 0; giveGun(e); } } drawAlly();
});
const drawCycle = () => { $('cycle').setAttribute('aria-pressed', cfg.cycle); $('cycleText').textContent = cfg.cycle ? 'Día y noche' : 'Solo día'; };
$('cycle').onclick = () => { cfg.cycle = !cfg.cycle; save(); drawCycle(); }; drawCycle();
// ---------- Personalizar: qué armas lleva J1 y si usan mira holográfica ----------
const OPTICS = ['', 'holo', 'acog'], shots = []; let shooting = false;
function shootKit() { // fotos de las armas para las fichas, una por cuadro; el modelo se tira al terminar
  const id = shots.shift(); shooting = !!id; if (!id || playing) { shots.length = 0; shooting = false; return; }
  const s = new THREE.Scene(), g = finish(gunModel(id), twin(gunMat)), sun = new THREE.DirectionalLight(0xffffff, 3.2), c = $('tile-' + id).querySelector('canvas'), r = renderer.domElement, k = c.width / c.height, knife = WEAPONS[id].knife, B = new THREE.Box3(), m = V(), z = V(); if (g.userData.optics) dress(g, id);
  s.background = new THREE.Color(0xe9e9e9); s.environment = home.scene.environment; s.add(g, new THREE.HemisphereLight(0xffffff, 0x9a9a9a, HD ? 1.7 : 2.8), sun); sun.position.set(knife ? -1 : 3, 3, knife ? 3 : 1); s.updateMatrixWorld(true); B.setFromObject(g); B.getCenter(m); B.getSize(z);
  const w = knife ? z.x : z.z, h = Math.min(r.height, r.width / k), H = Math.max(z.y, w / k) * .56 * r.height / h, W = H * r.width / r.height, cam = new THREE.OrthographicCamera(-W, W, H, -H, .01, 9); cam.position.copy(m).add(knife ? V(0, 0, 3) : V(3, 0, 0)); cam.lookAt(m);
  renderer.clear(); renderer.render(s, cam); c.getContext('2d').drawImage(r, (r.width - h * k) / 2, (r.height - h) / 2, h * k, h, 0, 0, c.width, c.height); dirty = 2;
  g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); c.dataset.ok = 1; requestAnimationFrame(shootKit);
}
const dress = (g, id) => { for (const k in SIGHTS) g.userData.optics[k].h.visible = cfg.optic[id] === k; g.userData.tip.visible = !sightOf(id); }; // pone la mira elegida
function drawKit(again) {
  for (const id of ORDER) { const on = kit.includes(id), t = $('tile-' + id); t.setAttribute('aria-pressed', on); if (id === again || !t.querySelector('canvas').dataset.ok) shots.includes(id) || shots.push(id); }
  for (const id of RAILS) { [...$('sight-' + id).children].forEach((b, i) => b.setAttribute('aria-pressed', (cfg.optic[id] || '') === OPTICS[i])); dress(vm.guns[id], id); }
  $('kitText').textContent = kit.length === 1 ? 'Tienes que llevar al menos un arma.' : 'Toca un arma para llevarla o dejarla. Con un cuchillo en la mano corres un 20 % más rápido.';
  $('slots').innerHTML = kit.map((id, i) => `<span>${i + 1} ${WEAPONS[id].name}</span>`).join('');
  if (!shooting && shots.length && !$('kit').hidden) { shooting = true; requestAnimationFrame(shootKit); }
}
for (const id of ORDER) $('tile-' + id).onclick = () => {
  if (kit.length === 1 && kit[0] === id) return; cfg.carry[id] = !kit.includes(id); pack(); save();
  if (me && !kit.includes(me.weapon)) { if (me.alive) setWeapon(kit[0]); else { me.weapon = kit[0]; giveGun(me); } } drawKit();
};
for (const id of RAILS) [...$('sight-' + id).children].forEach((b, i) => { b.onclick = () => { if (cfg.optic[id] === OPTICS[i]) return; cfg.optic[id] = OPTICS[i]; save(); drawKit(id); }; });
$('custom').onclick = () => screen('kit'); $('kitBack').onclick = () => screen('setup'); drawKit();
const drawAuto = () => { $('touch').classList.toggle('auto', cfg.auto); $('auto').setAttribute('aria-pressed', cfg.auto); $('autoText').textContent = cfg.auto ? 'Se apunta solo mientras disparas. Con el Barrett y la escopeta, mantén para apuntar y suelta para disparar.' : 'Apuntas tú con el clic derecho o el botón Apuntar.'; $('fireKey').textContent = cfg.auto ? 'disparar (Barrett y escopeta: mantén y suelta) / apuntar o cambiar aumento' : 'disparar / apuntar (la mira tiene 2 aumentos)'; };
$('auto').onclick = () => { cfg.auto = !cfg.auto; save(); drawAuto(); }; drawAuto();
for (const k of ['sens', 'vol']) { $(k).value = cfg[k]; $(k).oninput = e => { cfg[k] = +e.target.value; save(); if (out) out.gain.value = cfg.vol; }; }
function play(fresh) {
  audioOn(); playing = true; $('menu').hidden = true; $('hud').hidden = $('pause').hidden = false; $('touch').hidden = !isTouch; document.activeElement?.blur();
  if (fresh || !me) newMatch(); lock();
}
function pause() {
  playing = false; $('pause').hidden = true; dirty = 2; input.fire = input.trigger = false; input.hold = -1; zoom = held = 0; $('menu').hidden = false; $('touch').hidden = true; $('play').textContent = 'Continuar'; $('restart').hidden = false; $('title').textContent = 'En pausa'; $('back').textContent = 'Salir al inicio'; screen('setup');
  $('intro').textContent = `Aliados ${score[0]}, Enemigos ${score[1]}.`;
  if (document.pointerLockElement) document.exitPointerLock();
}
$('pause').onclick = pause; $('play').onclick = () => play(false); $('restart').onclick = () => play(true);

// Resolución adaptable: solo recorta el extra de las pantallas de alta densidad, nunca baja de un píxel
// real por píxel de página (ahí se vería borroso), y vuelve a subir cuando el equipo va sobrado
const RATIO = Math.min(devicePixelRatio, 2), FLOOR = Math.min(RATIO, Math.max(1, RATIO * .7));
let ratio = clamp(cfg.ratio || (isTouch ? 1.6 : 2), FLOOR, RATIO), // el teléfono empieza un poco abajo y sube si puede; luego, donde quedó la última vez
  slow = 0, frames = 0, bad = 0, good = 0, wait = 8, poor = 0;
function resize() { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = vmCam.aspect = innerWidth / innerHeight; vmCam.updateProjectionMatrix(); dirty = 2; if (home.on) home.fit(); }
addEventListener('resize', resize); screen('home'); resize(); document.fonts?.ready.then(() => { if (home.on) { home.fit(); dirty = 2; } });
function adapt(dt) {
  if (dt > .25) return; slow += dt; if (++frames < 45) return;
  const avg = slow / frames; slow = frames = 0;
  if (HD && avg > 1 / 26 && ratio <= FLOOR) { if (++poor >= 14) { cfg.lite2 = true; save(); poor = -1e9; } } else poor = Math.max(0, poor - 1); // no puede: la próxima vez, materiales ligeros
  if (FLOOR === RATIO) return;
  if (avg > 1 / 45) { good = 0; if (++bad >= 2 && ratio > FLOOR) { ratio = Math.max(FLOOR, ratio - clamp(ratio * (1 - Math.sqrt(1 / 50 / avg)), .2, .6)); cfg.ratio = ratio; save(); bad = 0; wait = Math.min(60, wait * 2); resize(); } }
  else { bad = 0; if (avg < 1 / 55 && ++good >= wait && ratio < RATIO) { ratio = Math.min(RATIO, ratio + .2); cfg.ratio = ratio; save(); good = 0; resize(); } }
}
let last = performance.now();
function frame(t) {
  requestAnimationFrame(frame);
  if (home.on && !playing) { // la portada solo se dibuja mientras cae el título o si algo cambia
    const dt = Math.min(.05, Math.max(0, (t - last) / 1000)); last = t; if (home.t >= home.end && !dirty) return;
    if (dirty) dirty--; home.t = Math.min(home.end, home.t + dt); home.pose(home.t); home.draw(); return;
  }
  const raw = (t - last) / 1000, idle = !playing && phase === 'menu';
  if (idle && raw < .03 && !dirty) return; // el fondo del menú va a 30 fps
  last = t; if (!playing && !idle && !dirty) return; // en pausa no se dibuja
  const dt = Math.min(.1, raw); if (dirty) dirty--;
  if (playing) { adapt(raw); const n = Math.max(1, Math.ceil(dt * 60 - .1)); for (let i = 0; i < n; i++) step(dt / n); if (unscope > 0 && (unscope -= dt) <= 0) zoom = 0; for (const e of ents) animate(e, dt); { const e = ents.find(q => q.bot && !q.body.chunks); if (e) chunksOf(e, 2); } overlay(dt); updateFx(dt); }
  flashLight.intensity *= Math.exp(-dt * 40); view(dt); moveNight(dt);
  drawMap(vm.root.visible);
}
requestAnimationFrame(frame);
window.cuatroVientos = { route, get map() { return cur; }, input, step, setWeapon, reload, aim, cfg, gibs, hurt, get me() { return me; }, get ents() { return ents; }, get phase() { return phase; }, get score() { return score; }, get zoom() { return zoom; }, get squad() { return squad; }, nade, night, setNight, get kit() { return kit; } }; // para pruebas
}
