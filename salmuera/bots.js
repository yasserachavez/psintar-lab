'use strict';
// Inteligencia de los bots
const NIVELES = {
  facil: { reac: .75, error: .085, giro: 5, ajuste: 1.6, vista: 38 },
  normal: { reac: .45, error: .05, giro: 8, ajuste: 2.6, vista: 55 },
  dificil: { reac: .26, error: .03, giro: 12, ajuste: 4, vista: 75 }
};
const dAng = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const rnd = (a, b) => a + Math.random() * (b - a), elige = l => l[Math.floor(Math.random() * l.length)];
const rumbo = (dx, dz) => Math.atan2(-dx, -dz);

const Bots = {
  plan: { sitio: 'A' }, info: [null, null],
  ronda() {
    this.plan.sitio = Math.random() < .5 ? 'A' : 'B'; this.info = [null, null];
    const partir = Math.random() < .4; let d = 0; const reparto = elige([['A', 'B', 'A', 'B', 'C'], ['A', 'B', 'A', 'B', 'B'], ['B', 'A', 'B', 'A', 'A'], ['A', 'B', 'C', 'A', 'B']]);
    const ruta = Math.floor(Math.random() * 3);
    for (const a of G.act) {
      const b = a.b = { via: [], cam: null, paso: 0, obj: null, r: 0, err: [0, 0], fuego: 0, pausa: 0, lado: 1, tLado: 0, piensa: Math.random() * .2, atasco: 0, ux: a.x, uz: a.z, miraY: a.yaw, puesto: null, tPuesto: 0, destino: null, ultimo: null, espera: a.eq === 0 ? rnd(0, 4.5) : 0, tiraT: rnd(6, 20) };
      if (a.eq === 0) { const r = partir ? (ruta + (a.id % 2)) % 3 : ruta; b.via = RUTAS[this.plan.sitio][r].map(p => [p[0] + rnd(-.8, .8), p[1] + rnd(-.8, .8)]); }
      else { b.sitio = reparto[d++ % 5]; }
    }
  },
  compra(a) {
    const p = a.arma1, din = () => a.dinero;
    if (!p || p === 'avispa' || p === 'cuna') {
      const op = din() > 5800 && Math.random() < .25 ? 'albatros' : din() >= 3700 ? elige(['brava', 'faro']) : din() >= 2900 && G.ronda > 2 ? 'faro' : din() >= 1900 && din() < 2900 && Math.random() < .6 ? elige(['avispa', 'cuna']) : null;
      if (op) comprar(a, op);
    }
    if (din() >= 650) comprar(a, 'chaleco'); if (a.eq === 1 && din() >= 500) comprar(a, 'llave');
    for (const g of ['petardo', 'niebla', 'destello']) if (din() > 700 && Math.random() < .5) comprar(a, g);
  },
  ve(a, e, fov = true) {
    const ox = a.x, oy = a.y + a.ojo, oz = a.z, dx = e.x - ox, dz = e.z - oz, d = Math.hypot(dx, dz), n = G.nivel;
    if (d > n.vista) return 0; if (fov && Math.abs(dAng(rumbo(dx, dz), a.yaw)) > 1.05 && d > 2.2) return 0;
    if (enHumo(ox, oy, oz, e.x, e.y + 1.2, e.z)) return 0;
    if (libre(ox, oy, oz, e.x, e.y + e.ojo + .02, e.z)) return 2; return libre(ox, oy, oz, e.x, e.y + e.ojo * .62, e.z) ? 1 : 0;
  },
  oye(x, z, eq, alcance) { for (const a of G.act) if (a.vivo && a.eq !== eq && a.bot && a.b && !a.b.obj && Math.hypot(a.x - x, a.z - z) < alcance) { a.b.oido = [x + rnd(-1.5, 1.5), z + rnd(-1.5, 1.5)]; a.b.tOido = G.t; } },
  ir(a, x, z) {
    const b = a.b; if (b.destino && Math.hypot(b.destino[0] - x, b.destino[1] - z) < .6 && b.cam) return;
    b.destino = [x, z]; b.cam = camino(a.x, a.z, x, z); b.paso = 0;
  },
  decide(a) {
    const b = a.b, s = G.sifon, enSitio = k => { const q = ZONAS[k]; return a.x > q.x0 - 9 && a.x < q.x1 + 6 && a.z > q.z0 - 6 && a.z < q.z1 + 8; };
    b.usa = false; b.mira = null; b.agacha = false;
    const cerca = (x, z, r = 1) => Math.hypot(a.x - x, a.z - z) < r;
    const puesto = k => {
      if (!b.puesto || b.kPuesto !== k || G.t > b.tPuesto) {
        const lib = PUESTOS[k].filter(p => !G.act.some(o => o !== a && o.vivo && o.eq === a.eq && o.b && o.b.puesto === p));
        b.puesto = elige(lib.length ? lib : PUESTOS[k]); b.kPuesto = k; b.tPuesto = G.t + rnd(14, 28);
      }
      const p = b.puesto; if (!cerca(p[0], p[1], .8)) this.ir(a, p[0], p[1]); else { b.cam = null; b.mira = rumbo(p[2] - a.x, p[3] - a.z) + Math.sin(G.t * .6 + a.id) * .35; b.agacha = a.id % 3 === 0; }
    };
    if (s.estado === 'puesto') {
      if (a.eq === 1) {
        const otro = G.act.find(o => o !== a && o.vivo && o.eq === 1 && (o.desactiva > 0 || (o.bot && Math.hypot(o.x - s.x, o.z - s.z) + 1 < Math.hypot(a.x - s.x, a.z - s.z))));
        if (cerca(s.x, s.z, 1.3) && !(otro && otro.desactiva > 0)) { b.cam = null; b.usa = true; b.agacha = true; b.mira = rumbo(s.x - a.x, s.z - a.z); }
        else if (G.sifon.t > 21 && !cerca(s.x, s.z, 9) && cerca(s.x, s.z, 24) && G.act.some(o => o !== a && o.vivo && o.eq === 1 && o.bot && Math.hypot(o.x - s.x, o.z - s.z) > 25)) { b.cam = null; b.destino = null; b.mira = rumbo(s.x - a.x, s.z - a.z); }
        else if (otro && cerca(s.x, s.z, 6)) { b.cam = null; b.mira = a.yaw + .5; } else this.ir(a, s.x, s.z);
      } else puesto(s.sitio);
      return;
    }
    if (a.eq === 0) {
      if (s.estado === 'suelo') { const m = G.act.filter(o => o.vivo && o.eq === 0 && o.bot).sort((p, q) => Math.hypot(p.x - s.x, p.z - s.z) - Math.hypot(q.x - s.x, q.z - s.z))[0]; if (m === a) { this.ir(a, s.x, s.z); return; } }
      if (b.espera > 0) return;
      while (b.via.length && cerca(b.via[0][0], b.via[0][1], 2.4)) b.via.shift();
      if (G.reloj < 45 && b.via.length > 1) b.via = b.via.slice(-1);
      if (b.via.length) { this.ir(a, b.via[0][0], b.via[0][1]); return; }
      if (s.porta === a) {
        if (!b.planta) { const q = ZONAS[this.plan.sitio]; do b.planta = [rnd(q.x0 + 1, q.x1 - 1), rnd(q.z0 + 1, q.z1 - 1)]; while (!pisable(celda(...b.planta))); b.planta = b.planta.map(v => Math.floor(v) + .5); }
        if (cerca(b.planta[0], b.planta[1], .7) && zonaDe(a)) { b.cam = null; b.usa = true; b.agacha = true; } else this.ir(a, ...b.planta);
      } else puesto(this.plan.sitio);
    } else {
      const inf = this.info[1];
      if (inf && G.t - inf.t < 12 && G.t > (b.rota || 0) && G.t - inf.t0 > .8) { const k = inf.z < 26 ? 'A' : inf.z > 43 ? 'B' : null; if (k && k !== b.sitio) { b.rota = G.t + 9; if (b.sitio === 'C' || Math.random() < .85) b.sitio = k; } }
      puesto(b.sitio);
    }
  },
  tick(a, dt) {
    const b = a.b, n = G.nivel, m = { x: 0, z: 0, salta: false, agacha: false, sigilo: false, dispara: false, usa: false };
    b.piensa -= dt; b.espera -= dt;
    const ciego = a.ciego > .35;
    if (b.piensa <= 0) {
      b.piensa = rnd(.1, .18); let mejor = null, md = 1e9, ver = 0;
      if (!ciego) for (const e of G.act) if (e.vivo && e.eq !== a.eq) { const v = this.ve(a, e, e !== b.obj); if (v) { const d = Math.hypot(e.x - a.x, e.z - a.z) * (e === b.obj ? .7 : 1); if (d < md) { md = d; mejor = e; ver = v; } } }
      if (mejor) {
        if (mejor !== b.obj) { const listo = a.eq === 1 && !b.cam && G.sifon.estado !== 'puesto' ? .4 : 1; b.r = (n.reac * rnd(.7, 1.35) + md * .004) * listo; const k = n.error * rnd(.8, 1.6) * listo; b.err = [rnd(-k, k) * 1.6, rnd(-k, k)]; }
        b.ver = ver; b.ultimo = { x: mejor.x, z: mejor.z, t: G.t }; const i = this.info[a.eq]; this.info[a.eq] = { x: mejor.x, z: mejor.z, t: G.t, t0: i && G.t - i.t < 8 ? i.t0 : G.t };
      }
      b.obj = mejor; this.decide(a);
    }
    const e = b.obj, arma = a.arma(); let yaw = b.miraY, pitch = 0;
    if (e && e.vivo) {
      const d = Math.hypot(e.x - a.x, e.z - a.z), cab = b.ver === 2 && (d < 14 || n.reac < .4);
      const k = Math.exp(-n.ajuste * dt); b.err[0] *= k; b.err[1] *= k; b.r -= dt;
      const tem = n.error * .16; yaw = rumbo(e.x - a.x, e.z - a.z) + b.err[0] + Math.sin(G.t * 3.1 + a.id) * tem; pitch = Math.atan2(e.y + (cab ? e.ojo : e.ojo * .72) - a.y - a.ojo, d) + b.err[1] + Math.cos(G.t * 2.3 + a.id) * tem - a.retP * .7;
      a.apunta = arma.mira && d > 9;
      if (a.ranura === 3 && (a.arma1 || a.arma2)) cambia(a, a.arma1 && a.bal[a.arma1].c + a.bal[a.arma1].r > 0 ? 1 : 2);
      if (b.r <= 0 && Math.abs(dAng(yaw, a.yaw)) < .09 + .5 / Math.max(2, d)) {
        b.fuego -= dt; if (b.fuego < -b.pausa) { b.fuego = arma.auto ? (d > 24 ? .22 : d > 12 ? .4 : 1) : .05; b.pausa = arma.auto ? rnd(.18, .4) : rnd(.1, .25); } m.dispara = b.fuego > 0;
      }
      b.tLado -= dt; if (b.tLado < 0) { b.tLado = rnd(.35, 1); b.lado = elige([-1, 0, 1]); }
      const urge = b.usa && G.sifon.estado === 'puesto' && a.eq === 1 && G.sifon.t < 9;
      if (urge) { m.usa = true; m.dispara = false; }
      else if (d > 1.4 && !m.dispara || d < 9) { const v = d < 9 ? .75 : .5, s = a.yaw; m.x = Math.cos(s) * b.lado * v; m.z = -Math.sin(s) * b.lado * v; if (arma.id === 'cuna' || arma.id === 'espatula') { m.x -= Math.sin(s); m.z -= Math.cos(s); } }
      if (!m.dispara && d > 22) m.agacha = a.id % 2 === 0;
    } else {
      a.apunta = false; b.fuego = 0;
      if (b.cam && b.paso < b.cam.length) {
        // avanza por el tramo recto más largo que esté despejado
        let p = b.cam[b.paso]; if (Math.hypot(p[0] - a.x, p[1] - a.z) < .5) { b.paso++; p = b.cam[b.paso] || p; }
        const dx = p[0] - a.x, dz = p[1] - a.z, l = Math.hypot(dx, dz) || 1; m.x = dx / l; m.z = dz / l;
        const q = b.cam[Math.min(b.cam.length - 1, b.paso + 6)]; yaw = Math.hypot(q[0] - a.x, q[1] - a.z) > 1 ? rumbo(q[0] - a.x, q[1] - a.z) : yaw;
        b.atasco += dt; if (b.atasco > .8) { if (Math.hypot(a.x - b.ux, a.z - b.uz) < .5) { if (Math.random() < .5) m.salta = true; b.cam = null; b.destino = null; } b.ux = a.x; b.uz = a.z; b.atasco = 0; }
      } else { b.atasco = 0; if (b.mira !== null && b.mira !== undefined) yaw = b.mira; m.usa = b.usa; }
      if (b.ultimo && G.t - b.ultimo.t < 2.2) yaw = rumbo(b.ultimo.x - a.x, b.ultimo.z - a.z);
      else if (b.oido && G.t - b.tOido < 1.6 && !b.usa) yaw = rumbo(b.oido[0] - a.x, b.oido[1] - a.z);
      m.agacha = !!b.agacha && !b.cam;
      const B = a.bal[arma.id]; if (B && B.c < arma.carg * .5 && (!b.ultimo || G.t - b.ultimo.t > 1.5)) recargar(a);
      if (B && !B.c && !B.r) cambia(a, a.ranura === 1 && a.arma2 ? 2 : 3); else if (a.ranura !== 1 && a.arma1 && a.bal[a.arma1].c + a.bal[a.arma1].r > 0) cambia(a, 1);
      // granada hacia el último enemigo visto
      if (b.ultimo && G.t - b.ultimo.t > .6 && G.t - b.ultimo.t < 2 && G.t > b.tiraT && a.gran.petardo) { const d = Math.hypot(b.ultimo.x - a.x, b.ultimo.z - a.z); if (d > 8 && d < 24) { b.tiraT = G.t + 12; lanzar(a, 'petardo', yaw, .5 * Math.asin(Math.min(1, 14 * d / 289))); } }
    }
    b.miraY = yaw; if (ciego) { m.dispara = false; m.x = m.z = 0; }
    const g = n.giro * dt, dy = dAng(yaw, a.yaw); a.yaw += Math.max(-g, Math.min(g, dy * Math.min(1, dt * 14))); a.pitch += (pitch - a.pitch) * Math.min(1, dt * 12);
    // separarse de los compañeros
    for (const o of G.act) if (o !== a && o.vivo && o.eq === a.eq) { const dx = a.x - o.x, dz = a.z - o.z, d = Math.hypot(dx, dz); if (d < .8 && d > .01) { m.x += dx / d * .5; m.z += dz / d * .5; } }
    if (G.fase === 'compra') { m.x = m.z = 0; m.dispara = false; m.usa = false; }
    return m;
  }
};
