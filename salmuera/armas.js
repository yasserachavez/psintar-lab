'use strict';
// Armas originales. dano por bala, cad = segundos entre disparos, disp = dispersión (radianes)
const ARMAS = {
  espatula: { nombre: 'Espátula', tipo: 'cuerpo', ranura: 3, dano: 45, cad: .5, vel: 5.7, pen: .85, premio: 900 },
  gaviota: { nombre: 'Gaviota 9', tipo: 'pistola', ranura: 2, precio: 200, dano: 27, cad: .15, carg: 15, res: 60, recarga: 1.8, disp: .006, ret: .012, vel: 5.5, pen: .55, caida: .55, premio: 300, nota: 'Barata y precisa' },
  mazo: { nombre: 'Mazo .44', tipo: 'pistola', ranura: 2, precio: 700, dano: 56, cad: .32, carg: 6, res: 30, recarga: 2.3, disp: .008, ret: .045, vel: 5.4, pen: .85, caida: .7, premio: 300, nota: 'Pocas balas, mucho golpe' },
  avispa: { nombre: 'Avispa', tipo: 'subfusil', ranura: 1, precio: 1300, dano: 23, cad: .07, carg: 30, res: 120, recarga: 2.1, disp: .014, ret: .009, vel: 5.5, pen: .55, caida: .5, auto: 1, premio: 600, nota: 'Ligera, ideal en pasillos' },
  cuna: { nombre: 'Cuña', tipo: 'escopeta', ranura: 1, precio: 1500, dano: 15, perd: 9, cad: .85, carg: 7, res: 28, recarga: 2.9, disp: .05, ret: .05, vel: 5.2, pen: .5, caida: .2, premio: 900, nota: 'Demoledora a dos pasos' },
  faro: { nombre: 'Faro F5', tipo: 'fusil', ranura: 1, precio: 2700, dano: 29, cad: .085, carg: 30, res: 90, recarga: 2.6, disp: .004, ret: .012, vel: 5.1, pen: .72, caida: .85, auto: 1, premio: 300, nota: 'Estable y fácil de controlar' },
  brava: { nombre: 'Brava 7', tipo: 'fusil', ranura: 1, precio: 3000, dano: 36, cad: .1, carg: 28, res: 84, recarga: 2.5, disp: .005, ret: .017, vel: 5, pen: .8, caida: .85, auto: 1, premio: 300, nota: 'Patea fuerte; a la cabeza, letal' },
  albatros: { nombre: 'Albatros', tipo: 'precisión', ranura: 1, precio: 4600, dano: 112, cad: 1.35, carg: 5, res: 20, recarga: 3.3, disp: .07, ret: .06, vel: 4.6, pen: .95, caida: .98, mira: 1, premio: 150, nota: 'Con mirilla (clic derecho)' }
};
const GRANADAS = {
  petardo: { nombre: 'Petardo', precio: 300, nota: 'Explota y daña en área' },
  niebla: { nombre: 'Niebla', precio: 300, nota: 'Nube que tapa la vista' },
  destello: { nombre: 'Destello', precio: 200, nota: 'Ciega a quien lo mire' }
};
for (const k in ARMAS) ARMAS[k].id = k;

// ---- Sonido sintetizado ----
const Audio3 = (() => {
  let c, master, ruido, vol = .6;
  const oido = { x: 0, z: 0, yaw: 0 };
  function abre() {
    if (c) { c.resume(); return; }
    try {
      c = new (window.AudioContext || window.webkitAudioContext)();
      master = c.createGain(); master.gain.value = vol;
      const lim = c.createDynamicsCompressor(); master.connect(lim); lim.connect(c.destination);
      ruido = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = ruido.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { c = null; }
  }
  function salida(x, z, g, alcance) {
    let pan = 0;
    if (x !== undefined) {
      const dx = x - oido.x, dz = z - oido.z, d = Math.hypot(dx, dz);
      g *= Math.pow(Math.max(0, 1 - d / alcance), 2); if (g < .004) return null;
      if (d > .5) pan = (dx * Math.cos(oido.yaw) - dz * Math.sin(oido.yaw)) / d * .8;
    }
    const n = c.createGain(); n.gain.value = g;
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; n.connect(p); p.connect(master); } else n.connect(master);
    return n;
  }
  function golpe(out, dur, f0, f1, g = 1, tipo = 'lowpass') {
    const t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), v = c.createGain();
    s.buffer = ruido; f.type = tipo; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(f); f.connect(v); v.connect(out); s.start(t, Math.random() * .5, dur);
  }
  function tono(out, dur, f0, f1, g = 1, forma = 'sine', en = 0) {
    const t = c.currentTime + en, o = c.createOscillator(), v = c.createGain();
    o.type = forma; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(v); v.connect(out); o.start(t); o.stop(t + dur);
  }
  const S = {
    pistola: o => { golpe(o, .16, 5000, 500, .8); tono(o, .1, 260, 70, .6); },
    subfusil: o => { golpe(o, .11, 6500, 900, .7); tono(o, .07, 320, 110, .4); },
    fusil: o => { golpe(o, .24, 4800, 300, 1); tono(o, .13, 190, 48, .9); },
    escopeta: o => { golpe(o, .4, 3200, 160, 1.2); tono(o, .22, 130, 35, 1); },
    precisión: o => { golpe(o, .75, 5200, 140, 1.4); tono(o, .3, 150, 30, 1.2); },
    cuerpo: o => golpe(o, .14, 900, 3200, .35, 'bandpass'),
    recarga: o => { golpe(o, .05, 3000, 1500, .4, 'highpass'); tono(o, .04, 900, 500, .12, 'square', .18); },
    vacio: o => tono(o, .03, 1300, 900, .15, 'square'),
    paso: o => golpe(o, .08, 700, 180, .5),
    chapoteo: o => golpe(o, .2, 1800, 500, .5, 'bandpass'),
    acierto: o => tono(o, .06, 900, 500, .3, 'triangle'),
    cabeza: o => { tono(o, .16, 1900, 1200, .35, 'triangle'); },
    explosion: o => { golpe(o, 1.1, 2200, 60, 2); tono(o, .6, 95, 22, 1.6); },
    destello: o => { golpe(o, .3, 9000, 2500, 1.2, 'highpass'); tono(o, 1.1, 3100, 2900, .12); },
    niebla: o => golpe(o, 1.4, 4500, 900, .45, 'highpass'),
    rebote: o => tono(o, .05, 620, 380, .3, 'triangle'),
    pulso: o => { tono(o, .09, 520, 700, .5, 'triangle'); },
    compra: o => { tono(o, .07, 440, 440, .2, 'triangle'); tono(o, .1, 660, 660, .2, 'triangle', .07); },
    gana: o => [392, 494, 587, 784].forEach((f, i) => tono(o, .35, f, f, .25, 'triangle', i * .11)),
    pierde: o => [392, 349, 294].forEach((f, i) => tono(o, .45, f, f * .98, .25, 'triangle', i * .17)),
    inicio: o => [294, 440].forEach((f, i) => tono(o, .3, f, f, .25, 'triangle', i * .14))
  };
  return {
    abre, oido, volumen(v) { vol = v; if (master) master.gain.value = v; },
    pon(n, p, g = 1, alcance = 70) { if (!c || c.state !== 'running') return; const o = p ? salida(p.x, p.z, g, alcance) : salida(undefined, 0, g); if (o) S[n](o); }
  };
})();
