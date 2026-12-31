'use strict';
// Reglas, jugador, combate, interfaz y bucle principal
const $ = i => document.getElementById(i);
const EQ = ['La Marea', 'La Guardia'];
const NOMBRES = [['Pelícano', 'Cangreja', 'Tramontana', 'Sardina', 'Coral'], ['Faro', 'Gaviota', 'Boya', 'Ancla', 'Timonel']];
const T_COMPRA = 9, T_RONDA = 105, T_SIFON = 38, T_PONER = 3.2;
const G = { act: [], fase: 'menu', t: 0, reloj: 0, ronda: 0, marca: [0, 0], racha: [0, 0], meta: 7, nivel: NIVELES.normal, sifon: { estado: 'nada' }, humos: [], tiros: [], suelo: [], veloz: false };
let yo = null, vista = null;
const AJ = Object.assign({ sens: 1, vol: .6, nivel: 'normal', meta: 7, eq: 0 }, (() => { try { return JSON.parse(localStorage.getItem('salmuera') || '{}'); } catch (e) { return {}; } })());
const guarda = () => { try { localStorage.setItem('salmuera', JSON.stringify(AJ)); } catch (e) { /* sin almacenamiento */ } };

// ---- Actores ----
class Actor {
  constructor(id, eq, nombre, bot) {
    Object.assign(this, { id, eq, nombre, bot, dinero: 800, bajas: 0, muertes: 0, premio: 0, arma1: null, arma2: 'gaviota', bal: {}, gran: {}, chaleco: 0, llave: false, x: 0, y: 0, z: 0, vivo: false });
    this.g = modeloPersona(eq, id); this.bal.gaviota = { c: 15, r: 60 };
  }
  arma() { return ARMAS[this.ranura === 1 && this.arma1 || this.ranura === 2 && this.arma2 || 'espatula']; }
  nace(p) {
    Object.assign(this, { x: p[0], z: p[1], y: 0, vx: 0, vy: 0, vz: 0, yaw: this.eq ? Math.PI / 2 : -Math.PI / 2, pitch: 0, ojo: 1.6, vida: 100, enSuelo: true, ciego: 0, retP: 0, retY: 0, calor: 0, cadT: 0, recT: 0, sacaT: 0, desactiva: 0, pone: 0, apunta: false, agacha: false, pasoT: 0, muerteT: 0, anim: 0 });
    if (!this.vivo) { this.arma1 = null; this.arma2 = 'gaviota'; this.bal = { gaviota: { c: 15, r: 60 } }; this.gran = {}; this.chaleco = 0; this.llave = false; }
    for (const k in this.bal) this.bal[k] = { c: ARMAS[k].carg, r: ARMAS[k].res };
    this.vivo = true; this.ranura = this.arma1 ? 1 : 2; this.mano = null; this.g.visible = true; this.g.userData.cuerpo.visible = true; this.g.rotation.set(0, this.yaw, 0);
  }
}
const zonaDe = a => { for (const k in ZONAS) { const q = ZONAS[k]; if (a.x > q.x0 && a.x < q.x1 && a.z > q.z0 && a.z < q.z1) return k; } return null; };
function cambia(a, r) {
  if (r === 1 && !a.arma1 || r === 2 && !a.arma2 || a.ranura === r && !a.mano) return; a.ranura = r; a.mano = null; a.recT = 0; a.sacaT = .35; a.apunta = false;
}
function recargar(a) { const w = a.arma(), b = a.bal[w.id]; if (!b || a.mano || a.recT > 0 || b.c >= w.carg || !b.r) return; a.recT = w.recarga; a.apunta = false; Audio3.pon('recarga', a === yo ? null : a, .7, 22); }
function comprar(a, id) {
  if (!puedeComprar(a)) return false;
  const paga = p => a.dinero >= p && ((a.dinero -= p), true);
  if (ARMAS[id]) { const w = ARMAS[id], k = w.ranura === 1 ? 'arma1' : 'arma2'; if (a[k] === id || !paga(w.precio)) return false; if (a[k]) { if (w.ranura === 1) soltar(a, a[k]); delete a.bal[a[k]]; } a[k] = id; a.bal[id] = { c: w.carg, r: w.res }; a.ranura = 0; cambia(a, w.ranura); }
  else if (GRANADAS[id]) { if (a.gran[id] || !paga(GRANADAS[id].precio)) return false; a.gran[id] = 1; }
  else if (id === 'chaleco') { if (a.chaleco >= 100 || !paga(650)) return false; a.chaleco = 100; }
  else if (id === 'llave') { if (a.eq !== 1 || a.llave || !paga(400)) return false; a.llave = true; }
  if (a === yo) Audio3.pon('compra'); return true;
}
const puedeComprar = a => a.vivo && (G.fase === 'compra' || G.fase === 'viva' && T_RONDA - G.reloj < 12 && G.sifon.estado !== 'puesto') && (a.eq ? a.x > 73 : a.x < 19) && a.z > 23 && a.z < 45;
function soltar(a, id) {
  const m = modeloArma(id); m.scale.setScalar(1.3); m.position.set(a.x, a.y + .12, a.z); m.rotation.set(0, Math.random() * 6, Math.PI / 2); escena.add(m);
  G.suelo.push({ id, m, x: a.x, y: a.y, z: a.z, bal: a.bal[id] || { c: ARMAS[id].carg, r: ARMAS[id].res } });
}
function recoger(a) {
  let j = -1, md = 1.7; G.suelo.forEach((s, i) => { const d = Math.hypot(s.x - a.x, s.z - a.z); if (d < md && Math.abs(s.y - a.y) < 1.5) { md = d; j = i; } }); if (j < 0) return false;
  const s = G.suelo.splice(j, 1)[0], w = ARMAS[s.id], k = w.ranura === 1 ? 'arma1' : 'arma2'; escena.remove(s.m);
  if (a[k]) { soltar(a, a[k]); delete a.bal[a[k]]; } a[k] = s.id; a.bal[s.id] = s.bal; a.ranura = 0; cambia(a, w.ranura); return true;
}

// ---- Movimiento ----
function mover(a, dt, wx, wz, salta) {
  const ac = Math.min(1, dt * (a.enSuelo ? 11 : 1.8)); a.vx += (wx - a.vx) * ac; a.vz += (wz - a.vz) * ac;
  if (salta && a.enSuelo) { a.vy = 6.1; a.enSuelo = false; }
  a.vy -= 16 * dt; const p = a.enSuelo ? .45 : .1;
  const nx = a.x + a.vx * dt, nz = a.z + a.vz * dt;
  if (choca(nx, a.z, a.y, p)) a.vx = 0; else a.x = nx; if (choca(a.x, nz, a.y, p)) a.vz = 0; else a.z = nz;
  const g = suelo(a.x, a.z, a.y, p), ny = a.y + a.vy * dt;
  if (ny <= g || a.enSuelo && a.vy <= 0 && a.y - g < .5) { if (a.vy < -11) herir(a, null, (-a.vy - 11) * 9, false, 'caída', 1); a.y = Math.max(g, -5); a.vy = 0; a.enSuelo = true; } else { a.y = ny; a.enSuelo = false; }
  const v = Math.hypot(a.vx, a.vz); a.anim += v * dt * 2.1;
  if (a.enSuelo && v > 3) { a.pasoT -= dt * v; if (a.pasoT < 0) { a.pasoT = 2.3; const w = enAgua(a); Audio3.pon(w ? 'chapoteo' : 'paso', a === vista ? null : a, a === vista ? .16 : .75, 26); if (w) FX.part(a.x, -.1, a.z, 5, 0xf7b4bd, 2, .05, .5, 1.5); Bots.oye(a.x, a.z, a.eq, w ? 17 : 11); } }
}

// ---- Combate ----
function dirDe(a, dp = 0, dy = 0) { const p = a.pitch + a.retP + dp, y = a.yaw + a.retY + dy, c = Math.cos(p); return [-Math.sin(y) * c, Math.sin(p), -Math.cos(y) * c]; }
function dispersa(a) { const w = a.arma(), v = Math.hypot(a.vx, a.vz); let s = w.disp || 0; if (w.mira && a.apunta) s = .0008; s += Math.max(0, v - 1.2) * (w.tipo === 'subfusil' ? .006 : .014) + (a.enSuelo ? 0 : .1) + Math.min(a.calor, 10) * .0011; return a.agacha ? s * .7 : s; }
function impacto(ox, oy, oz, d, max, yoNo) {
  let r = null;
  for (const e of G.act) {
    if (!e.vivo || e === yoNo) continue; const hc = e.ojo + .03, ex = ox - e.x, ez = oz - e.z;
    { const cy = oy - (e.y + hc), b = ex * d[0] + cy * d[1] + ez * d[2], c = ex * ex + cy * cy + ez * ez - .0361, q = b * b - c; if (q > 0) { const t = -b - Math.sqrt(q); if (t > 0 && t < max) { max = t; r = { e, t, parte: 'cabeza' }; } } }
    const A = d[0] * d[0] + d[2] * d[2]; if (A < 1e-6) continue; const B = ex * d[0] + ez * d[2], C = ex * ex + ez * ez - .1, q = B * B - A * C; if (q < 0) continue;
    const t = (-B - Math.sqrt(q)) / A, y = oy + d[1] * t - e.y; if (t > 0 && t < max && y > 0 && y < hc - .16) { max = t; r = { e, t, parte: y < hc * .45 ? 'pierna' : 'cuerpo' }; }
  }
  return r;
}
function boca(a) { if (a === vista && a === yo) { const d = dirDe(a), c = Math.cos(a.yaw), s = Math.sin(a.yaw); return { x: a.x + d[0] * .7 + c * .14, y: a.y + a.ojo - .12 + d[1] * .7, z: a.z + d[2] * .7 - s * .14 }; } const d = dirDe(a); return { x: a.x + d[0] * .85, y: a.y + a.ojo - .3, z: a.z + d[2] * .85 }; }
function disparar(a) {
  const w = a.arma(), ox = a.x, oy = a.y + a.ojo, oz = a.z; a.cadT = w.cad;
  if (w.tipo === 'cuerpo') {
    Audio3.pon('cuerpo', a === yo ? null : a, .6, 15); a.golpeT = .25; const d = dirDe(a), m = rayo(ox, oy, oz, ...d, 1.9), h = impacto(ox, oy, oz, d, m ? m.t : 1.9, a);
    if (h && h.e.eq !== a.eq) { const esp = Math.abs(dAng(h.e.yaw, a.yaw)) < .9; herir(h.e, a, esp ? 130 : w.dano, false, w.id, w.pen); FX.part(ox + d[0] * h.t, oy + d[1] * h.t, oz + d[2] * h.t, 6, 0xc23a4d, 2, .05, .4); } return;
  }
  a.bal[w.id].c--; Audio3.pon(w.tipo, a === yo ? null : a, a === yo ? .55 : .9, 95); Bots.oye(ox, oz, a.eq, 38); a.avistaT = G.t; const bo = boca(a); a.fogT = .045; if (Math.hypot(a.x - camara.position.x, a.z - camara.position.z) < 45) FX.fogonazo(bo);
  const s = dispersa(a), n = w.perd || 1;
  for (let k = 0; k < n; k++) {
    const r = Math.sqrt(Math.random()) * s, an = Math.random() * 6.283, d = dirDe(a, Math.sin(an) * r, Math.cos(an) * r), m = rayo(ox, oy, oz, ...d, 120), h = impacto(ox, oy, oz, d, m ? m.t : 120, a), t = h ? h.t : m ? m.t : 90, p = { x: ox + d[0] * t, y: oy + d[1] * t, z: oz + d[2] * t };
    if (!(a === yo && a.apunta)) FX.traza(bo, p);
    if (h) { FX.part(p.x, p.y, p.z, 5, 0xc23a4d, 2, .05, .4); if (h.e.eq !== a.eq) herir(h.e, a, w.dano * Math.pow(w.caida, t / 40) * (h.parte === 'cabeza' ? (w.perd ? 2 : 3.6) : h.parte === 'pierna' ? .75 : 1), h.parte === 'cabeza', w.id, w.pen); }
    else if (m) { FX.agujero(p.x, p.y, p.z, m); FX.part(p.x + m.nx * .05, p.y + m.ny * .05, p.z + m.nz * .05, 4, m.tipo === CAJA ? 0xc98b52 : 0xf6e9e0, 2, .05, .4); }
  }
  // Retroceso: sube al principio y después serpentea
  a.calor++; const c = a.calor, ag = a.agacha ? .75 : 1; a.retP += w.ret * ag * (c < 9 ? 1 : .35); a.retY += w.ret * ag * (c < 4 ? (Math.random() - .5) * .4 : Math.sin(c * .55) * .75);
  if (a === yo) { MIRA.tiron = Math.min(1, MIRA.tiron + .5); if (w.mira) a.apunta = false; }
}
function herir(e, a, dano, cabeza, con, pen) {
  if (!e.vivo || G.fase === 'compra' || G.fase === 'menu') return;
  if (e.chaleco > 0 && con !== 'caída') { const q = dano * pen; e.chaleco = Math.max(0, e.chaleco - (dano - q) * .9); dano = q; }
  dano = Math.max(1, Math.round(dano)); e.vida -= dano; e.vx *= .6; e.vz *= .6;
  if (a === yo && e !== yo) { MIRA.acierto = .16; MIRA.cab = cabeza; Audio3.pon(cabeza ? 'cabeza' : 'acierto'); }
  if (e === yo) { MIRA.dolor = Math.min(1, MIRA.dolor + dano / 45); if (a && a !== e) flechaDolor(a); }
  if (e.bot && e.b && a && a !== e && !e.b.obj) { e.b.oido = [a.x, a.z]; e.b.tOido = G.t; }
  if (e.vida > 0) return;
  e.vida = 0; e.vivo = false; e.muerteT = .001; e.muertes++; e.apunta = false; e.desactiva = e.pone = 0;
  if (a && a.eq !== e.eq) { a.bajas++; a.dinero = Math.min(16000, a.dinero + (ARMAS[con] ? ARMAS[con].premio : 300)); }
  aviso(a, e, con, cabeza); if (e.arma1) soltar(e, e.arma1); else if (e.arma2 !== 'gaviota') soltar(e, e.arma2);
  if (G.sifon.porta === e) soltarSifon(e);
  if (e === yo) { vista = null; siguienteVista(); cierraCompra(); }
}
function lanzar(a, id, yaw = a.yaw, pitch = a.pitch + .1) {
  if (!a.gran[id]) return; delete a.gran[id]; const c = Math.cos(pitch), m = modeloArma(id); escena.add(m); Audio3.pon('cuerpo', a === yo ? null : a, .5, 18);
  G.tiros.push({ id, a, m, x: a.x, y: a.y + a.ojo, z: a.z, vx: -Math.sin(yaw) * c * 17, vy: Math.sin(pitch) * 17 + 1, vz: -Math.cos(yaw) * c * 17, t: id === 'niebla' ? 1.8 : id === 'destello' ? 1.5 : 1.9 });
}
function detona(p) {
  escena.remove(p.m);
  if (p.id === 'petardo') { Audio3.pon('explosion', p, 1, 100); FX.fogonazo(p); FX.part(p.x, p.y + .2, p.z, 40, 0xffc27a, 9, .16, .6, 3); FX.part(p.x, p.y + .2, p.z, 30, 0x7c6a66, 5, .3, 1.1, 2); for (const e of [...G.act]) if (e.vivo && (e.eq !== p.a.eq || e === p.a)) { const d = Math.hypot(e.x - p.x, e.y + .9 - p.y, e.z - p.z); if (d < 7 && libre(p.x, p.y + .25, p.z, e.x, e.y + 1, e.z)) herir(e, p.a, 105 * (1 - d / 7.4), false, 'petardo', .65); } }
  else if (p.id === 'niebla') { Audio3.pon('niebla', p, .8, 45); G.humos.push({ x: p.x, y: p.y, z: p.z, t: 15, g: FX.nube(p.x, p.y, p.z) }); }
  else { Audio3.pon('destello', p, 1, 70); FX.fogonazo(p); FX.part(p.x, p.y, p.z, 14, 0xffffff, 6, .08, .3); for (const e of G.act) if (e.vivo) { const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz); if (d < 32 && libre(e.x, e.y + e.ojo, e.z, p.x, p.y + .15, p.z)) { const f = Math.abs(dAng(rumbo(dx, dz), e.yaw)); e.ciego = Math.max(e.ciego, (f < .9 ? 3.4 : f < 1.7 ? 1.7 : .5) * (1 - d / 40)); } } }
}
function enHumo(ax, ay, az, bx, by, bz) {
  for (const h of G.humos) { if (h.t > 14.4) continue; const dx = bx - ax, dy = by - ay, dz = bz - az, l = dx * dx + dy * dy + dz * dz || 1, t = Math.max(0, Math.min(1, ((h.x - ax) * dx + (h.y + 1.3 - ay) * dy + (h.z - az) * dz) / l)); if (Math.hypot(ax + dx * t - h.x, ay + dy * t - h.y - 1.3, az + dz * t - h.z) < 2.7) return true; } return false;
}

// ---- Sifón (objetivo) ----
const mSifon = modeloSifon(); mSifon.visible = false; escena.add(mSifon);
function ponSifon(x, y, z) { mSifon.position.set(x, y, z); mSifon.visible = true; Object.assign(G.sifon, { x, y, z, porta: null }); }
function soltarSifon(a) { G.sifon.estado = 'suelo'; ponSifon(a.x, a.y, a.z); if (yo.eq === 0) mensaje('El sifón ha caído', 'Recógelo pasando por encima'); }
function usar(a, dt, m) {
  const s = G.sifon; if (G.fase !== 'viva') { a.pone = a.desactiva = 0; return; }
  if (s.estado === 'suelo' && a.eq === 0 && Math.hypot(a.x - s.x, a.z - s.z) < 1.1) { s.estado = 'lleva'; s.porta = a; mSifon.visible = false; if (a === yo) mensaje('Llevas el sifón', 'Instálalo en un tanque manteniendo E'); }
  if (m.usa && s.estado === 'lleva' && s.porta === a && a.enSuelo && zonaDe(a) && altoMov(a.x, a.z) < 1.3) {
    a.pone += dt; m.x = m.z = 0; m.dispara = false; if (a.pone >= T_PONER) { s.estado = 'puesto'; s.sitio = zonaDe(a); s.t = T_SIFON; s.pulso = 0; a.pone = 0; a.dinero = Math.min(16000, a.dinero + 300); ponSifon(a.x, a.y, a.z); G.act.forEach(o => { if (o.b) { o.b.cam = null; o.b.puesto = null; } }); mensaje('Sifón en marcha', `${ZONAS[s.sitio].nombre}: ${T_SIFON} segundos`); Audio3.pon('inicio'); }
  } else a.pone = 0;
  if (m.usa && s.estado === 'puesto' && a.eq === 1 && Math.hypot(a.x - s.x, a.z - s.z) < 1.6 && Math.abs(a.y - s.y) < 1) {
    a.desactiva += dt; m.x = m.z = 0; m.dispara = false; if (a.desactiva >= (a.llave ? 4 : 8)) { s.estado = 'cerrado'; a.desactiva = 0; a.dinero = Math.min(16000, a.dinero + 300); finRonda(1, 'Sifón desconectado'); }
  } else a.desactiva = 0;
}

// ---- Partida y rondas ----
function nuevaPartida() {
  for (const a of G.act) escena.remove(a.g); G.act = []; Object.assign(G, { marca: [0, 0], racha: [0, 0], ronda: 0, meta: +AJ.meta, nivel: NIVELES[AJ.nivel], miEq: +AJ.eq });
  for (let i = 0; i < 10; i++) { const eq = i < 5 ? 0 : 1, mio = i % 5 === 0 && eq === G.miEq, a = new Actor(i, eq, mio ? 'Tú' : NOMBRES[eq][i % 5], !mio); G.act.push(a); if (mio) yo = a; }
  $('feed').innerHTML = ''; nuevaRonda();
}
function cambioLado() {
  G.marca.reverse(); G.racha = [0, 0];
  for (const a of G.act) { a.eq = 1 - a.eq; escena.remove(a.g); a.g = modeloPersona(a.eq, a.id); a.dinero = 800; a.vivo = false; }
}
function nuevaRonda() {
  const mitad = G.ronda === G.meta - 1; if (mitad) cambioLado(); G.ronda++;
  G.humos.forEach(h => escena.remove(h.g)); G.tiros.forEach(p => escena.remove(p.m)); G.suelo.forEach(s => escena.remove(s.m)); G.humos = []; G.tiros = []; G.suelo = []; FX.limpia();
  const k = [0, 0]; for (const a of G.act) a.nace(NACE[a.eq][k[a.eq]++]);
  G.fase = 'compra'; G.reloj = T_COMPRA; G.veloz = false; mSifon.visible = false; vista = yo; Bots.ronda();
  G.sifon = { estado: 'lleva', porta: elige(G.act.filter(a => a.eq === 0)) }; for (const a of G.act) if (a.bot) Bots.compra(a);
  const lleva = G.sifon.porta === yo;
  mensaje(mitad ? 'Cambio de bando' : `Ronda ${G.ronda}`, yo.eq === 0 ? (lleva ? 'Llevas el sifón. ' : '') + `Plan del equipo: ${ZONAS[Bots.plan.sitio].nombre}` : 'Defiende los dos tanques'); Audio3.pon('inicio');
  if (!prueba) abreCompra();
}
function finRonda(eq, motivo) {
  if (G.fase !== 'viva') return; G.fase = 'fin'; G.reloj = 5; G.marca[eq]++; G.racha[eq] = 0; G.racha[1 - eq]++;
  for (const a of G.act) a.dinero = Math.min(16000, a.dinero + (a.eq === eq ? 3100 : 1400 + Math.min(4, G.racha[a.eq]) * 450));
  mensaje(eq === yo.eq ? 'Ronda ganada' : 'Ronda perdida', motivo, 4.5); Audio3.pon(eq === yo.eq ? 'gana' : 'pierde');
}
function finPartida() {
  G.fase = 'final'; const g = G.marca[yo.eq], p = G.marca[1 - yo.eq]; document.exitPointerLock && document.exitPointerLock();
  $('finT').textContent = g > p ? 'Victoria' : 'Derrota'; $('finS').textContent = `${g} a ${p}. Conseguiste ${yo.bajas} bajas y caíste ${yo.muertes} veces.`; pintaTabla($('finTabla')); $('fin').hidden = false;
}
function reglas(dt) {
  G.reloj -= dt; const s = G.sifon;
  if (G.fase === 'compra' && G.reloj <= 0) { G.fase = 'viva'; G.reloj = T_RONDA; mensaje('¡En marcha!', '', 1.2); }
  else if (G.fase === 'viva') {
    const v = [0, 0]; for (const a of G.act) if (a.vivo) v[a.eq]++;
    if (s.estado === 'puesto') {
      s.t -= dt; s.pulso -= dt; if (s.pulso < 0) { s.pulso = Math.max(.12, s.t / T_SIFON); Audio3.pon('pulso', s, .8, 60); s.luz = .08; } s.luz -= dt; mSifon.userData.luz.visible = s.luz > 0; mSifon.children[3].rotation.z += dt * 6;
      if (s.t <= 0) { s.estado = 'vaciado'; mSifon.visible = false; Audio3.pon('explosion'); FX.part(s.x, s.y + .5, s.z, 180, 0xf08a9c, 14, .4, 2.4, 14); FX.part(s.x, s.y + .5, s.z, 60, 0xfff2ea, 10, .25, 2, 12); MIRA.tiron = 3; finRonda(0, `${ZONAS[s.sitio].nombre} vaciado`); for (const a of [...G.act]) { const d = Math.hypot(a.x - s.x, a.z - s.z); if (d < 15) herir(a, null, 260 * (1 - d / 15), false, 'sifón', .8); } }
      else if (!v[1]) finRonda(0, 'La Guardia ha caído');
    } else if (!v[0]) finRonda(1, 'La Marea ha caído'); else if (!v[1]) finRonda(0, 'La Guardia ha caído'); else if (G.reloj <= 0) finRonda(1, 'Se acabó el tiempo');
  } else if (G.fase === 'fin' && G.reloj <= 0) { if (Math.max(...G.marca) >= G.meta || G.ronda >= G.meta * 2 - 1) finPartida(); else nuevaRonda(); }
}

// ---- Entrada ----
const K = {}, E = { dispara: false, dx: 0, dy: 0, jx: 0, jz: 0, tx: {} };
let prueba = false, pausa = false, tactil = matchMedia('(pointer: coarse)').matches, arrastre = false, ultGran = null;
const jugando = () => G.fase !== 'menu' && G.fase !== 'final' && !pausa;
const atrapado = () => document.pointerLockElement === lienzo;
function atrapa() { Audio3.abre(); if (tactil || atrapado()) return; try { const p = lienzo.requestPointerLock && lienzo.requestPointerLock(); if (p && p.catch) p.catch(() => { arrastre = true; }); } catch (e) { arrastre = true; } }
document.addEventListener('pointerlockerror', () => { arrastre = true; });
document.addEventListener('pointerlockchange', () => { if (atrapado()) arrastre = false; else { E.dispara = false; if (jugando() && $('compra').hidden) ponPausa(true); } });
document.addEventListener('mousemove', e => { if (!yo || !jugando()) return; if (atrapado() || arrastre && e.buttons) gira(e.movementX * .0022, e.movementY * .0022); });
function gira(dx, dy) { if (!yo.vivo) return; const z = yo.apunta ? .28 : 1; yo.yaw -= dx * AJ.sens * z; yo.pitch = Math.max(-1.5, Math.min(1.5, yo.pitch - dy * AJ.sens * z)); }
lienzo.addEventListener('mousedown', e => { if (!jugando() || tactil) return; if (!atrapado() && !arrastre) { atrapa(); return; } if (!yo.vivo) { siguienteVista(); return; } if (e.button === 0) E.dispara = true; if (e.button === 2) mirilla(); });
addEventListener('mouseup', e => { if (e.button === 0) E.dispara = false; }); addEventListener('contextmenu', e => { if (jugando()) e.preventDefault(); });
const mirilla = () => { if (yo.vivo && yo.arma().mira && !yo.mano && yo.recT <= 0) yo.apunta = !yo.apunta; };
addEventListener('wheel', e => { if (!jugando() || !yo.vivo || !$('compra').hidden) return; const l = [1, 2, 3].filter(r => r === 3 || yo['arma' + r]); cambia(yo, l[(Math.max(0, l.indexOf(yo.ranura)) + (e.deltaY > 0 ? 1 : l.length - 1)) % l.length]); }, { passive: true });
function granada() { const l = Object.keys(GRANADAS).filter(k => yo.gran[k]); if (!l.length) return; yo.mano = l[(l.indexOf(yo.mano) + 1) % l.length]; yo.apunta = false; yo.recT = 0; yo.sacaT = .3; }
function tecla(c) {
  if (c === 'KeyB') { $('compra').hidden ? abreCompra() : cierraCompra(true); return; }
  if (!yo.vivo) { if (c === 'KeyF') G.veloz = !G.veloz; if (c === 'Space') siguienteVista(); return; }
  if (c === 'KeyR') recargar(yo); else if (c === 'Digit1') cambia(yo, 1); else if (c === 'Digit2') cambia(yo, 2); else if (c === 'Digit3') cambia(yo, 3); else if (c === 'Digit4' || c === 'KeyG') granada(); else if (c === 'KeyE') recoger(yo); else if (c === 'KeyQ') mirilla();
}
addEventListener('keydown', e => { if (G.fase === 'menu' || G.fase === 'final' || e.target.matches && e.target.matches('input,select')) return; if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); if (e.code === 'Escape' && !$('compra').hidden) { cierraCompra(true); return; } if (pausa) { if (e.code === 'KeyP') ponPausa(false); return; } if (e.code === 'KeyP') { ponPausa(true); return; } if (!e.repeat) { K[e.code] = 1; tecla(e.code); } });
addEventListener('keyup', e => { K[e.code] = 0; }); addEventListener('blur', () => { for (const k in K) K[k] = 0; E.dispara = false; });
function ponPausa(v) { if (G.fase === 'menu' || G.fase === 'final') return; pausa = v; $('pausa').hidden = !v; if (v) { E.dispara = false; for (const k in K) K[k] = 0; if (atrapado()) document.exitPointerLock(); } else atrapa(); }
document.addEventListener('visibilitychange', () => { if (document.hidden && jugando()) ponPausa(true); });

// Táctil: palanca a la izquierda, mirada a la derecha
(function () {
  lienzo.addEventListener('touchstart', e => { if (!jugando()) return; e.preventDefault(); tactil = true; document.body.classList.add('tactil'); Audio3.abre(); if (!yo.vivo) { siguienteVista(); return; } for (const t of e.changedTouches) { const iz = t.clientX < innerWidth * .42; E.tx[t.identifier] = { iz, x: t.clientX, y: t.clientY, ux: t.clientX, uy: t.clientY }; if (iz) { $('palanca').style.cssText = `left:${t.clientX - 55}px;top:${t.clientY - 55}px;opacity:1`; } } }, { passive: false });
  lienzo.addEventListener('touchmove', e => { if (!jugando()) return; e.preventDefault(); for (const t of e.changedTouches) { const p = E.tx[t.identifier]; if (!p) continue; if (p.iz) { const dx = t.clientX - p.x, dy = t.clientY - p.y, l = Math.max(48, Math.hypot(dx, dy)); E.jx = dx / l; E.jz = dy / l; $('perilla').style.transform = `translate(${E.jx * 36}px,${E.jz * 36}px)`; } else { gira((t.clientX - p.ux) * .006, (t.clientY - p.uy) * .006); p.ux = t.clientX; p.uy = t.clientY; } } }, { passive: false });
  const fin = e => { for (const t of e.changedTouches) { const p = E.tx[t.identifier]; if (p && p.iz) { E.jx = E.jz = 0; $('palanca').style.opacity = 0; } delete E.tx[t.identifier]; } }; lienzo.addEventListener('touchend', fin); lienzo.addEventListener('touchcancel', fin);
  for (const b of document.querySelectorAll('#botones button')) { const k = b.dataset.k; b.addEventListener('pointerdown', e => { e.preventDefault(); if (!jugando()) return; if (k === 'tiro') { E.dispara = true; if (!yo.vivo) siguienteVista(); } else if (k === 'arma') cambia(yo, yo.mano ? yo.ranura : yo.ranura === 1 ? 2 : yo.ranura === 2 ? 3 : yo.arma1 ? 1 : 2); else if (k === 'KeyC') K.KeyC = K.KeyC ? 0 : 1; else { K[k] = 1; tecla(k); } }); const f = () => { if (k === 'tiro') E.dispara = false; else if (k !== 'KeyC') K[k] = 0; }; b.addEventListener('pointerup', f); b.addEventListener('pointerleave', f); b.addEventListener('pointercancel', f); }
  if (tactil) document.body.classList.add('tactil');
})();
function ordenes() {
  let f = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0) - E.jz, l = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0) + E.jx; const n = Math.hypot(f, l); if (n > 1) { f /= n; l /= n; }
  const s = Math.sin(yo.yaw), c = Math.cos(yo.yaw), q = G.fase === 'compra';
  return { x: q ? 0 : -s * f + c * l, z: q ? 0 : -c * f - s * l, salta: K.Space && !q, agacha: K.KeyC || K.ControlLeft, sigilo: K.ShiftLeft, dispara: E.dispara && !q, usa: K.KeyE };
}

// ---- Simulación ----
function actua(a, dt) {
  const m = a.bot ? Bots.tick(a, dt) : ordenes(); usar(a, dt, m); a.agacha = m.agacha || a.pone > 0 || a.desactiva > 0;
  a.ojo += ((a.agacha ? 1.12 : 1.6) - a.ojo) * Math.min(1, dt * 12); const w = a.arma(), v = (a.mano ? 5.5 : w.vel) * (a.agacha ? .42 : m.sigilo ? .5 : 1) * (a.apunta ? .5 : 1) * (enAgua(a) ? .62 : 1);
  mover(a, dt, m.x * v, m.z * v, m.salta); if (!a.vivo) return;
  a.cadT -= dt; a.sacaT -= dt; a.ciego = Math.max(0, a.ciego - dt); a.golpeT = (a.golpeT || 0) - dt; a.fogT = (a.fogT || 0) - dt;
  if (a.cadT < -.08) a.calor = Math.max(0, a.calor - dt * 14); const k = Math.exp(-dt * (a.cadT > -.05 ? 2.5 : 9)); a.retP *= k; a.retY *= k;
  if (a.recT > 0 && (a.recT -= dt) <= 0) { const b = a.bal[w.id], n = Math.min(w.carg - b.c, b.r); b.c += n; b.r -= n; }
  if (!m.dispara) { a.gatillo = false; return; } if (G.fase === 'compra' || a.cadT > 0 || a.sacaT > 0) return;
  if (a.mano) { if (!a.gatillo) { lanzar(a, a.mano); a.mano = null; a.sacaT = .45; a.gatillo = true; } return; }
  if (a.recT > 0 || a.gatillo && !w.auto && w.tipo !== 'cuerpo') return; a.gatillo = true;
  if (w.carg && a.bal[w.id].c <= 0) { if (a === yo) Audio3.pon('vacio'); a.cadT = .25; recargar(a); return; } disparar(a);
}
function simula(dt) {
  G.t += dt; reglas(dt); if (G.fase === 'final') return; for (const a of G.act) if (a.vivo) actua(a, dt); else if (a.muerteT) a.muerteT += dt;
  for (const p of [...G.tiros]) {
    p.t -= dt; p.vy -= 14 * dt; const x = p.x + p.vx * dt, z = p.z + p.vz * dt, y = p.y + p.vy * dt, al = (u, v) => { const i = celda(u, v); return i < 0 ? 99 : H[i]; }; let r = false;
    if (al(x, p.z) > p.y) { p.vx *= -.45; r = true; } else p.x = x; if (al(p.x, z) > p.y) { p.vz *= -.45; r = true; } else p.z = z; const g = al(p.x, p.z) + .06; if (y < g) { if (p.vy < -2) r = true; p.y = g; p.vy *= -.4; p.vx *= .7; p.vz *= .7; } else p.y = y;
    if (r && Math.hypot(p.vx, p.vy, p.vz) > 1.5) Audio3.pon('rebote', p, .4, 25); p.m.position.set(p.x, p.y, p.z); p.m.rotation.x += dt * 8; if (p.t <= 0) { G.tiros.splice(G.tiros.indexOf(p), 1); detona(p); }
  }
  for (const h of [...G.humos]) { h.t -= dt; const e = Math.min(1, (15 - h.t) * 1.6); h.g.scale.setScalar(.2 + .8 * e); if (h.t < 2) h.g.children.forEach(s => { s.material.opacity = h.t * .45; }); if (h.t <= 0) { escena.remove(h.g); G.humos.splice(G.humos.indexOf(h), 1); } }
}

// ---- Dibujo ----
const MIRA = { tiron: 0, acierto: 0, dolor: 0, cab: false, y: 1.6, fov: 74, bx: 0, by: 0 };
const armaV = new THREE.Group(); escArma.add(armaV);
const chispa = new THREE.Mesh(new THREE.OctahedronGeometry(.05), new THREE.MeshBasicMaterial({ color: 0xffe7ae })); escArma.add(chispa); chispa.visible = false;
const manga = [new THREE.Group(), new THREE.Group()]; manga.forEach((g, e) => { const m = e ? M.teal : M.coral; const b = caja(.09, .09, .42, m, .06, -.13, .24); b.rotation.set(.35, .2, 0); const h = caja(.07, .075, .08, M.piel[0], .01, -.06, .04); const b2 = caja(.09, .09, .5, m, -.13, -.13, -.06); b2.rotation.set(.3, -.55, 0); const h2 = caja(.075, .06, .09, M.piel[0], 0, -.035, -.27); g.add(b, h, b2, h2); escArma.add(g); });
let idV = '';
function siguienteVista() { const l = G.act.filter(a => a.vivo && a.eq === yo.eq); if (!l.length) { vista = yo; return; } vista = l[(l.indexOf(vista) + 1) % l.length]; }
function dibuja(dt) {
  for (const a of G.act) {
    const u = a.g.userData; a.g.position.set(a.x, a.y, a.z); a.g.visible = !(a === yo && a.vivo);
    if (!a.vivo) { const t = Math.min(1, a.muerteT * 3); a.g.rotation.set(-t * 1.5, a.yaw, 0, 'YXZ'); u.sombra.visible = false; a.g.position.y += t * .14; continue; }
    a.g.rotation.set(0, a.yaw, 0, 'YXZ'); u.sombra.visible = a.enSuelo; const v = Math.min(1, Math.hypot(a.vx, a.vz) / 4), s = Math.sin(a.anim) * .75 * v, q = (1.6 - a.ojo) / .48; u.pi.rotation.x = s + q * .9; u.pd.rotation.x = -s - q * .5; u.pi.position.y = u.pd.position.y = .82 - q * .34; u.cuerpo.position.y = -q * .48; u.cab.rotation.x = a.pitch * .7; u.br.rotation.x = a.pitch + a.retP;
    const id = a.mano || a.arma().id; if (u.arma !== id) { u.mano.clear(); u.mano.add(modeloArma(id)); u.arma = id; }
  }
  for (const s of G.suelo) s.m.position.y = s.y + .12;
  MIRA.tiron *= Math.exp(-dt * 9); const v = vista;
  if (G.fase === 'menu') { const t = performance.now() / 1000 * .035 + .9; camara.position.set(44 + Math.cos(t) * 39, 19 + Math.sin(t * 2) * 3, 34 + Math.sin(t) * 31); camara.lookAt(44, 2, 34); camara.fov = 62; }
  else if (v) {
    const primera = v === yo && v.vivo; const ty = v.y + v.ojo; MIRA.y += (ty - MIRA.y) * Math.min(1, Math.abs(ty - MIRA.y) > 1.5 ? 1 : dt * 22);
    camara.rotation.set(v.pitch + v.retP + (Math.random() - .5) * .012 * MIRA.tiron, v.yaw + v.retY, 0);
    if (primera) camara.position.set(v.x, MIRA.y, v.z); else { const d = dirDe(v).map(q => -q); d[1] += .25; const r = rayo(v.x, MIRA.y, v.z, ...d, 2.8), l = Math.max(.1, (r ? r.t : 2.8) - .2); camara.position.set(v.x + d[0] * l, MIRA.y + d[1] * l, v.z + d[2] * l); }
    MIRA.fov += ((primera && v.apunta ? 18 : 74) - MIRA.fov) * Math.min(1, dt * 16); camara.fov = MIRA.fov; Object.assign(Audio3.oido, { x: v.x, z: v.z, yaw: v.yaw });
  }
  camara.updateProjectionMatrix(); FX.paso(dt); render.clear(); render.render(escena, camara);
  if (v === yo && yo && yo.vivo && G.fase !== 'menu' && G.fase !== 'final' && !yo.apunta) {
    const id = yo.mano || yo.arma().id; if (id !== idV) { armaV.clear(); armaV.add(modeloArma(id)); idV = id; }
    const vel = Math.hypot(yo.vx, yo.vz) / 5, saca = Math.max(0, yo.sacaT) * .8, rec = yo.recT > 0 ? Math.sin(Math.min(1, yo.recT / yo.arma().recarga) * Math.PI) : 0, gl = Math.max(0, yo.golpeT || 0) * 3.5;
    MIRA.bx = Math.sin(yo.anim * .9) * .011 * vel; MIRA.by = Math.abs(Math.cos(yo.anim * .9)) * .011 * vel;
    armaV.position.set(.21 + MIRA.bx - gl * .12, -.235 - MIRA.by - saca - rec * .1, -.66 + Math.min(.07, MIRA.tiron * .05) - gl * .2); armaV.rotation.set(MIRA.tiron * .06 - rec * .55 - saca, .05 + gl * .5, rec * .5);
    manga.forEach((g, e) => { g.visible = e === yo.eq; g.position.copy(armaV.position); g.rotation.copy(armaV.rotation); const dos = yo.ranura === 1 && !yo.mano; g.children[2].visible = g.children[3].visible = dos; });
    chispa.visible = yo.fogT > 0 && !!yo.arma().carg; if (chispa.visible) { chispa.position.set(armaV.position.x, armaV.position.y + .05, armaV.position.z + armaV.children[0].userData.boca - .04); chispa.scale.setScalar(.7 + Math.random()); chispa.rotation.z = Math.random() * 3; }
    render.clearDepth(); render.render(escArma, camArma);
  }
}

// ---- Interfaz ----
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let tMsg = 0;
function mensaje(t, s = '', d = 3) { $('msgT').textContent = t; $('msgS').textContent = s; $('msg').classList.add('ve'); tMsg = d; }
function aviso(a, e, con, cab) { const li = document.createElement('li'), n = ARMAS[con] ? ARMAS[con].nombre : GRANADAS[con] ? GRANADAS[con].nombre : con; li.innerHTML = `${a && a !== e ? `<b class="e${a.eq}">${esc(a.nombre)}</b>` : ''}<span>${esc(n)}${cab ? ' a la cabeza' : ''}</span><b class="e${e.eq}">${esc(e.nombre)}</b>`; if (a === yo || e === yo) li.className = 'mio'; $('feed').append(li); while ($('feed').children.length > 5) $('feed').firstChild.remove(); setTimeout(() => li.remove(), 6500); }
function flechaDolor(a) { const d = document.createElement('i'); d.style.transform = `rotate(${dAng(yo.yaw, rumbo(a.x - yo.x, a.z - yo.z))}rad) translateY(-120px)`; $('dolorDir').append(d); setTimeout(() => d.remove(), 900); }
function pintaTabla(el) { el.innerHTML = [yo.eq, 1 - yo.eq].map(q => `<table class="t${q}"><thead><tr><th>${EQ[q]}, ${G.marca[q]}</th><th>Bajas</th><th>Muertes</th><th>Dinero</th></tr></thead><tbody>${G.act.filter(a => a.eq === q).sort((a, b) => b.bajas - a.bajas).map(a => `<tr class="${a.vivo ? '' : 'ko'}${a === yo ? ' yo' : ''}"><td>${esc(a.nombre)}${G.sifon.porta === a && q === yo.eq ? ' (sifón)' : ''}</td><td>${a.bajas}</td><td>${a.muertes}</td><td>${q === yo.eq ? '$' + a.dinero : ''}</td></tr>`).join('')}</tbody></table>`).join(''); }
function abreCompra() { if (!puedeComprar(yo)) { if (jugando()) mensaje('Tienda cerrada', 'Solo al inicio de la ronda y en tu base', 1.6); return; } $('compra').hidden = false; pintaCompra(); if (atrapado()) document.exitPointerLock(); }
function cierraCompra(v) { if ($('compra').hidden) return; $('compra').hidden = true; if (v) atrapa(); }
function pintaCompra() {
  const f = (id, n, p, nota, tiene) => `<button data-c="${id}" ${tiene || yo.dinero < p ? 'disabled' : ''}><b>${n}</b><span>${tiene ? 'Lo llevas' : '$' + p}</span><small>${nota}</small></button>`;
  const w = Object.values(ARMAS).filter(a => a.precio), ar = a => f(a.id, a.nombre, a.precio, a.nota, yo['arma' + a.ranura] === a.id);
  $('cDin').textContent = '$' + yo.dinero;
  $('cLista').innerHTML = `<div><h3>Pistolas</h3>${w.filter(a => a.ranura === 2).map(ar).join('')}<h3>Equipo</h3>${f('chaleco', 'Chaleco', 650, 'Absorbe parte del daño', yo.chaleco >= 100)}${yo.eq ? f('llave', 'Llave de paso', 400, 'Desconecta el doble de rápido', yo.llave) : ''}</div><div><h3>Armas largas</h3>${w.filter(a => a.ranura === 1).map(ar).join('')}</div><div><h3>Granadas</h3>${Object.entries(GRANADAS).map(([k, g]) => f(k, g.nombre, g.precio, g.nota, yo.gran[k])).join('')}</div>`;
}
$('cLista').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) { comprar(yo, b.dataset.c); pintaCompra(); } });
$('cCierra').onclick = () => cierraCompra(true);

const radar = $('radar'), rg = radar.getContext('2d'), plano = document.createElement('canvas'); plano.width = W * 4; plano.height = D * 4;
{ const g = plano.getContext('2d'); for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) { const i = z * W + x, h = H[i]; if (T[i] !== MAR && h > 3) continue; g.fillStyle = T[i] === MAR || T[i] === SALMUERA ? '#ee8f9f' : h > 1.3 || T[i] === CAJA ? '#a8764f' : h > .2 ? '#fff6ef' : '#d8c8bf'; g.fillRect(x * 4, z * 4, 4, 4); } g.font = '900 34px Arial'; g.textAlign = 'center'; g.fillStyle = '#1f747a'; g.fillText('A', 54 * 4, 11 * 4); g.fillStyle = '#cf5640'; g.fillText('B', 54 * 4, 58 * 4); }
function pintaRadar() {
  const v = vista, n = radar.width, e = 3.1; rg.setTransform(1, 0, 0, 1, 0, 0); rg.clearRect(0, 0, n, n); rg.save(); rg.beginPath(); rg.arc(n / 2, n / 2, n / 2, 0, 7); rg.clip(); rg.fillStyle = 'rgba(16,52,58,.78)'; rg.fillRect(0, 0, n, n);
  rg.translate(n / 2, n / 2); rg.rotate(v.yaw); rg.scale(e, e); rg.translate(-v.x, -v.z); rg.globalAlpha = .9; rg.drawImage(plano, 0, 0, W, D); rg.globalAlpha = 1;
  const pt = (x, z, c, r) => { rg.fillStyle = c; rg.strokeStyle = '#10343a'; rg.lineWidth = .5; rg.beginPath(); rg.arc(x, z, r, 0, 7); rg.fill(); rg.stroke(); };
  for (const a of G.act) if (a.vivo && a !== v) { if (a.eq === yo.eq) pt(a.x, a.z, G.sifon.porta === a ? '#f0b64a' : '#2f8f94', 1.7); else if (G.t - (a.avistaT || -9) < 1 || G.act.some(o => o.vivo && o.eq === yo.eq && o.b && o.b.obj === a)) pt(a.x, a.z, '#d6263f', 1.8); }
  const s = G.sifon; if (s.estado === 'puesto' || s.estado === 'suelo' && yo.eq === 0) pt(s.x, s.z, '#f0b64a', 2.2); rg.restore();
  rg.fillStyle = '#fff'; rg.strokeStyle = '#10343a'; rg.lineWidth = 2; rg.beginPath(); rg.moveTo(n / 2, n / 2 - 9); rg.lineTo(n / 2 + 6, n / 2 + 7); rg.lineTo(n / 2 - 6, n / 2 + 7); rg.closePath(); rg.stroke(); rg.fill();
}
function hud(dt) {
  const s = G.sifon, w = yo.arma(), b = yo.bal[w.id], t = Math.max(0, Math.ceil(G.reloj)), v = [0, 0]; G.act.forEach(a => { if (a.vivo) v[a.eq]++; });
  $('vida').textContent = yo.vida; $('chal').textContent = Math.round(yo.chaleco); $('din').textContent = '$' + yo.dinero; $('vidaB').style.width = yo.vida + '%'; $('chalB').style.width = yo.chaleco + '%';
  $('armaN').textContent = yo.mano ? GRANADAS[yo.mano].nombre : w.nombre; $('bala').textContent = b && !yo.mano ? b.c : ''; $('balaR').textContent = yo.recT > 0 ? 'recargando' : b && !yo.mano ? '/ ' + b.r : ''; $('grans').textContent = Object.keys(GRANADAS).filter(k => yo.gran[k]).map(k => GRANADAS[k].nombre).join(', ');
  $('reloj').textContent = s.estado === 'puesto' && G.fase === 'viva' ? 'Sifón ' + Math.ceil(s.t) : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; $('reloj').className = s.estado === 'puesto' || G.fase === 'viva' && t < 15 ? 'urge' : '';
  for (const q of [0, 1]) { $('m' + q).textContent = G.marca[q]; $('v' + q).textContent = v[q] + (v[q] === 1 ? ' en pie' : ' en pie'); } $('lugar').textContent = lugar(vista.x, vista.z);
  let av = '', pr = 0; if (yo.vivo && G.fase === 'viva') {
    if (yo.pone) { av = 'Instalando el sifón'; pr = yo.pone / T_PONER; } else if (yo.desactiva) { av = 'Desconectando'; pr = yo.desactiva / (yo.llave ? 4 : 8); }
    else if (s.porta === yo && zonaDe(yo)) av = `Mantén ${tactil ? 'Usar' : 'E'} para instalar el sifón`; else if (s.estado === 'puesto' && yo.eq === 1 && Math.hypot(yo.x - s.x, yo.z - s.z) < 1.6) av = `Mantén ${tactil ? 'Usar' : 'E'} para desconectar`; else { const q = G.suelo.find(o => Math.hypot(o.x - yo.x, o.z - yo.z) < 1.5); if (q) av = (tactil ? 'Usar' : 'E') + ': recoger ' + ARMAS[q.id].nombre; else if (s.porta === yo) av = 'Llevas el sifón: ve al tanque A o B'; }
  } else if (!yo.vivo) av = `Sigues a ${vista.nombre}. ${tactil ? 'Toca para cambiar' : 'Clic: cambiar. F: acelerar' + (G.veloz ? ' (×3)' : '')}`;
  $('ayuda').textContent = av; $('ayuda').hidden = !av; $('prog').hidden = !pr; $('progB').style.width = pr * 100 + '%';
  const m = yo.vivo && vista === yo, sn = m && yo.apunta; $('mirilla').hidden = !sn; $('cruz').hidden = !m || sn || !!w.mira; $('cruz').style.setProperty('--g', Math.min(70, 4 + dispersa(yo) * innerHeight * .62) + 'px');
  MIRA.acierto -= dt; $('acierto').className = MIRA.acierto > 0 ? 've' + (MIRA.cab ? ' cab' : '') : ''; MIRA.dolor = Math.max(0, MIRA.dolor - dt * 1.4); $('dolor').style.opacity = MIRA.dolor; $('ciego').style.opacity = yo.vivo ? Math.min(1, yo.ciego / 1.3) : 0;
  $('humo').style.opacity = G.humos.some(h => h.t < 14.4 && Math.hypot(vista.x - h.x, vista.z - h.z) < 2.6) ? .93 : 0;
  if (tMsg > 0 && (tMsg -= dt) <= 0) $('msg').classList.remove('ve'); const tb = !!K.Tab; if (tb) pintaTabla($('tabla')); $('tabla').hidden = !tb; if (!$('compra').hidden && !puedeComprar(yo)) cierraCompra(); $('pista').hidden = !puedeComprar(yo) || !$('compra').hidden; pintaRadar();
}

// ---- Arranque ----
function tam() { const w = innerWidth, h = innerHeight; render.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5)); render.setSize(w, h, false); camara.aspect = camArma.aspect = w / h; camArma.updateProjectionMatrix(); }
addEventListener('resize', tam); tam();
for (const k of ['eq', 'nivel', 'meta']) { document.querySelectorAll(`[name=${k}]`).forEach(r => { r.checked = String(AJ[k]) === r.value; r.addEventListener('change', () => { AJ[k] = r.value; guarda(); }); }); }
for (const el of document.querySelectorAll('[data-aj]')) { const k = el.dataset.aj; el.value = AJ[k]; el.addEventListener('input', () => { AJ[k] = +el.value; document.querySelectorAll(`[data-aj=${k}]`).forEach(o => { o.value = AJ[k]; }); Audio3.volumen(AJ.vol); guarda(); }); } Audio3.volumen(AJ.vol);
const pantalla = n => { $('menu').hidden = n !== 'menu'; $('hud').hidden = n !== 'juego'; $('fin').hidden = n !== 'fin'; $('pausa').hidden = true; pausa = false; };
$('jugar').onclick = () => { Audio3.abre(); pantalla('juego'); nuevaPartida(); lienzo.focus(); }; $('otra').onclick = $('jugar').onclick; $('sigue').onclick = () => ponPausa(false);
$('sale').onclick = $('alMenu').onclick = () => { G.fase = 'menu'; G.act.forEach(a => { a.g.visible = false; }); $('compra').hidden = true; pantalla('menu'); };
let ant = 0, acum = 0; const PASO = 1 / 60;
function cuadro(t) {
  requestAnimationFrame(cuadro); if (prueba) return; const dt = Math.min(.1, (t - ant) / 1000 || 0); ant = t; const act = G.fase !== 'menu' && G.fase !== 'final' && !pausa;
  if (act) { acum += dt * (G.veloz && !yo.vivo ? 3 : 1); while (acum >= PASO) { acum -= PASO; simula(PASO); if (G.fase === 'final') break; } }
  dibuja(pausa ? 0 : dt); if (act && G.fase !== 'final') hud(dt);
}
$('carga').remove(); requestAnimationFrame(cuadro);
