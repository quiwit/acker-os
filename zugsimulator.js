// AckerOS: SRB Zugsimulator. Nach dem Haupt-<script> einbinden.
(() => {
const $ = s => document.querySelector(s);
const el = h => { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; };
document.head.appendChild(el(`<style>
#win-train .window-body{padding:0;overflow:hidden}
.tr-bar{display:flex;flex-wrap:wrap;gap:6px;padding:6px;background:var(--bg);border-bottom:1px solid var(--green)}
.tr-bar button{border:1px solid var(--green);background:var(--white);color:var(--text);border-radius:6px;padding:5px 10px;cursor:pointer}
.tr-bar button.on{background:var(--green-accent);color:#fff}
#win-train canvas{flex:1;min-height:0;width:100%;display:block}
</style>`));
const win = el(`<div class="window hidden" id="win-train" style="top:50px;left:140px;width:860px;height:560px">
<div class="titlebar"><div class="title-left"><span class="title-icon">🚆</span><span>SRB Zugsimulator</span></div>
<div class="window-controls"><button class="btn-min" onclick="minimize('win-train')">─</button><button class="btn-max" onclick="maximize('win-train')">◻</button><button class="btn-close" onclick="closeWindow('win-train')">×</button></div></div>
<div class="window-body"><div class="tr-bar">
<button data-a="up">▲ Gas</button><button data-a="down">▼ Bremse</button><button data-a="stop">⛔ Notbremse</button>
<button data-a="left">◀ Weiche</button><button data-a="right">Weiche ▶</button><button data-a="map">🗺️ Karte (M)</button><button data-a="radio">📻 Funk (R)</button><button data-a="auto">🤖 Autopilot (F)</button><button data-a="cam">🎥 Kamera (C)</button><button data-a="horn">📯 Horn (H)</button></div><canvas></canvas></div>
<div class="resize-handle" onmousedown="startResize(event,'win-train')" ontouchstart="startResize(event,'win-train')"></div></div>`);
$('#desktopContainer').insertBefore(win, $('#startMenu'));
const bar = win.querySelector('.titlebar');
bar.addEventListener('mousedown', e => handleDragStart(e, bar));
bar.addEventListener('touchstart', e => handleDragStart(e, bar), {passive:false});
win.addEventListener('pointerdown', () => win.style.zIndex = ++zIndex);

const cv = win.querySelector('canvas'), g = cv.getContext('2d');
const NAMES = ['Ackerstadt Hbf','Weizenfeld','Lindental','Mühlenbach','Sonnenhügel','Birkenau','Seeblick','Kornheim',
  'Eichenau','Steinbrück','Rosenfeld','Altenmarkt','Ziegelhausen','Falkenried','Haferkamp','Neuwiesen',
  'Kirchheide','Erlenfurt','Hopfental','Windmühlen','Silberbach','Tannenrode','Apfeldorf','SRB-Werke',
  'Grünberg','Ulmenweiler','Brombach','Kleefeld','Ottersheim','Fichtenau','Mohnheim','Drosselbruch',
  'Quellingen','Habichtstein','Lerchenfeld','Weidenau','Gerstenhausen','Nussbaumtal','Kranichsee','Heuweiler'];
// Start immer Ackerstadt Hbf, dann Ostbahnhof; alles Weitere bei jedem Start neu gemischt
const ORDER = ['Ackerstadt Hbf', 'Ackerstadt Ostbahnhof'];
const stationName = k => nodeOf(k).n;
const HALTS = ['Waldfrieden', 'Rehsprung', 'Fuchsbau', 'Tannengrund', 'Moosweiher', 'Jägerhof'];
const haltName = k => 'Haltepunkt ' + HALTS[Math.abs(k) % HALTS.length];
const halted = new Set(); let halting = false;
// Haltepunkt, den der Zug auf der Waldstrecke gerade anfährt
const haltAhead = () => { const k = sectionOf(pos); return k >= 0 && hasAlt(k) && choice['a' + k] === 28 && !halted.has(k) && pos < station(k) + 612 ? k : null; };
const GAP = 900, station = k => 500 + k * GAP, name = k => stationName(k);
let pos = -12, v = 0, lever = 0, auto = false, chase = true, next = 0, doors = 0, points = 0, msg = 'Fahre aus dem Depot und halte in Ackerstadt Hbf', last = 0;
let W, H, F, cam;
const others = [{s: 620, v: 24}, {s: 1150, v: 31}];

const X = s => 40 * Math.sin(s / 310) + 18 * Math.sin(s / 137);
const E = s => 3 * Math.sin(s / 260) + hillAt(s);
const rnd = n => { const x = Math.sin(n * 91.7) * 43758.5; return x - Math.floor(x); };
const P = (s, off, h = 0) => [X(s) + off, E(s) + h, s];
const view = ([x, y, z]) => { const dx = x - cam.x, dz = z - cam.z; return [dx * cam.c - dz * cam.s, y - cam.y, dx * cam.s + dz * cam.c]; };
const screen = ([u, y, d]) => [W / 2 + F * u / d, H * .42 - F * y / d];
// ---------- 3D-Renderer (WebGL mit Tiefenpuffer, Licht und Dunst) ----------
const glc = document.createElement('canvas');
const gl = glc.getContext('webgl', {antialias: true, preserveDrawingBuffer: true});
const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
const prog = gl.createProgram();
gl.attachShader(prog, shader(gl.VERTEX_SHADER, `
attribute vec3 p; attribute vec4 c; attribute vec2 t; uniform vec2 k; varying vec4 vc; varying vec2 vt; varying float d;
void main(){ d=p.z; vc=c; vt=t;
  gl_Position=vec4(p.x*k.x, p.y*k.y+.16*p.z, p.z*1.00134-1.2008, p.z); }`));
gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, `
precision mediump float; varying vec4 vc; varying vec2 vt; varying float d; uniform sampler2D tex; uniform float useTex;
void main(){ vec4 c=vc; if(useTex>.5){ c=texture2D(tex,vt); if(c.a<.4) discard; }
  c.rgb=mix(c.rgb, vec3(.87,.93,.98), clamp((d-170.)/260., 0., 1.));
  gl_FragColor=vec4(c.rgb*c.a, c.a); }`));
gl.linkProgram(prog); gl.useProgram(prog);
const attr = ['p', 'c', 't'].map(n => gl.getAttribLocation(prog, n));
const uK = gl.getUniformLocation(prog, 'k'), uTex = gl.getUniformLocation(prog, 'useTex');
const buffer = gl.createBuffer();
let solid = [], glass = [], texts = [];
const colors = {}, textures = {};
function rgba(c) {
  if (colors[c]) return colors[c];
  if (c[0] !== '#') { const n = c.match(/[\d.]+/g).map(Number); return colors[c] = [n[0]/255, n[1]/255, n[2]/255, n[3] ?? 1]; }
  const h = c.length === 4 ? c.replace(/\w/g, '$&$&') : c, n = parseInt(h.slice(1), 16);
  return colors[c] = [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, 1];
}
const SUN = [-.45, .78, -.43];
// Konvexes Vieleck in Weltkoordinaten. Kleine Flächen (Fenster, Streifen) liegen minimal vor großen.
function poly(pts, color) {
  const [a, b] = pts, c = pts[pts.length - 1];
  const ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2], vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
  let nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  if (nx*(cam.x-a[0]) + ny*(cam.y-a[1]) + nz*(cam.z-a[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const light = .55 + .5 * Math.max(0, (nx*SUN[0] + ny*SUN[1] + nz*SUN[2]) / len);
  const [r, gr, bl, al] = rgba(color), lift = 1 - .004 / (1 + len * .3);
  const q = pts.map(p => view(p).map(n => n * lift)), out = al < 1 ? glass : solid;
  for (let i = 1; i < q.length - 1; i++) for (const p of [q[0], q[i], q[i+1]]) out.push(p[0], p[1], p[2], r*light, gr*light, bl*light, al, 0, 0);
}
function line(p, q, color, width) { // Band, das sich zur Kamera dreht
  const a = view(p), b = view(q), d = [b[0]-a[0], b[1]-a[1], b[2]-a[2]];
  const s = [d[1]*a[2] - d[2]*a[1], d[2]*a[0] - d[0]*a[2], d[0]*a[1] - d[1]*a[0]];
  const f = width / 2 / (Math.hypot(...s) || 1), [r, gr, bl] = rgba(color);
  const v = (o, k) => [o[0] + s[0]*f*k, o[1] + s[1]*f*k, o[2] + s[2]*f*k, r, gr, bl, 1, 0, 0];
  solid.push(...v(a,1), ...v(a,-1), ...v(b,1), ...v(b,1), ...v(a,-1), ...v(b,-1));
}
function texture(text, color) {
  const key = text + color;
  if (textures[key]) return textures[key];
  const c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = 512; c.height = 128; x.font = 'bold 96px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const w = Math.min(500, x.measureText(text).width);
  x.fillStyle = color; x.fillText(text, 256, 68, 500);
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return textures[key] = {t, u: (w || 500) / 1024};
}
// Schrift auf einer Fläche: Ecken oben links, oben rechts, unten rechts, unten links
function textQuad(corners, text, color) {
  const tx = texture(text, color), q = corners.map(p => view(p).map(n => n * .996));
  const uv = [[.5-tx.u, .08], [.5+tx.u, .08], [.5+tx.u, .94], [.5-tx.u, .94]];
  texts.push({t: tx.t, data: [0,1,2,0,2,3].flatMap(i => [...q[i], 1, 1, 1, 1, ...uv[i]])});
}
function label([x, y, z], text, size, color, max) {
  const back2 = cam.c < 0 ? -1 : 1; // von der Rückseite gelesen nicht spiegeln
  if (back2 < 0) z += .5;
  let w = size * .25 * Math.max(1.6, [...text].length);
  if (max && 2 * w > max) { size *= max / (2 * w); w = max / 2; }
  const d = w * back2, z2 = z - .03 * back2;
  textQuad([[x-d, y+size*.85, z2], [x+d, y+size*.85, z2], [x+d, y-size*.2, z2], [x-d, y-size*.2, z2]], text, color);
}
function draw(data) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
  [[3,0],[4,12],[2,28]].forEach(([n, o], i) => { gl.enableVertexAttribArray(attr[i]); gl.vertexAttribPointer(attr[i], n, gl.FLOAT, false, 36, o); });
  gl.drawArrays(gl.TRIANGLES, 0, data.length / 9);
}
function flush() {
  const r = Math.min(2, window.devicePixelRatio || 1);
  if (glc.width !== Math.round(W*r) || glc.height !== Math.round(H*r)) { glc.width = Math.round(W*r); glc.height = Math.round(H*r); }
  gl.viewport(0, 0, glc.width, glc.height);
  gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform2f(uK, 2*F/W, 2*F/H); gl.uniform1f(uTex, 0); draw(solid);
  gl.uniform1f(uTex, 1); texts.forEach(o => { gl.bindTexture(gl.TEXTURE_2D, o.t); draw(o.data); });
  gl.uniform1f(uTex, 0); gl.depthMask(false); if (glass.length) draw(glass);
  solid = []; glass = []; texts = [];
  g.drawImage(glc, 0, 0, W, H);
}
// ---------- Körper ----------
function box(s0, s1, l, r, lo, hi, color) {
  wall(s0, s1, l, lo, hi, color); wall(s0, s1, r, lo, hi, color);
  face(s0, l, r, lo, hi, color); face(s1, l, r, lo, hi, color); strip(s0, s1, l, r, hi, color);
}
function cyl(s, off, rad, lo, hi, color, top = rad, n = 8) {
  const at = (i, r, h) => P(s + r * Math.sin(i / n * 6.283), off + r * Math.cos(i / n * 6.283), h);
  for (let i = 0; i < n; i++) poly(top ? [at(i,rad,lo), at(i+1,rad,lo), at(i+1,top,hi), at(i,top,hi)] : [at(i,rad,lo), at(i+1,rad,lo), P(s, off, hi)], color);
}
function tree(s, off, h, r) {
  cyl(s, off, .22, -.3, 1.6, '#6d4c34', .16, 5);
  if (r < .6) { // Tanne
    const c = r < .3 ? '#2b5f32' : '#37713a';
    cyl(s, off, 2.1, 1.1, h * .75 + 1, c, 0, 7); cyl(s, off, 1.5, h * .45 + 1, h + 2, c, 0, 7);
  } else { // Laubbaum
    const c = r < .8 ? '#5a8f35' : '#74a33d', m = 1.4 + h * .4;
    cyl(s, off, .9, 1.3, m, c, 2, 7); cyl(s, off, 2, m, m + 1.5, c, 1.3, 7); cyl(s, off, 1.3, m + 1.5, m + 2.4, c, 0, 7);
  }
}
// SRB-Triebwagen: gerundeter Querschnitt, entlang der Länge zu aerodynamischen Nasen verjüngt
const PROFILE = [[1.18,.8],[1.4,1.15],[1.43,1.55],[1.43,1.8],[1.43,2.15],[1.42,3.05],[1.28,3.45],[.85,3.72],[0,3.82]];
const BANDS = ['#3b3f44','#c62828','#fafafa','#c62828','#c62828','#a91d1d','#a91d1d','#8e1b1b'];
const NOSE = [[0,.62,.34],[.35,.8,.45],[1.1,.9,.55],[2.2,.97,.8],[3.4,1,1]];
function car(a, off, oncoming, route = () => 0, dwell = 0) {
  const b = a + 24, x0 = X(a) + route(a), x1 = X(b) + route(b);
  const Q = (s, o, h) => { const t = (s - a) / 24; return [x0 + (x1 - x0) * t + o, E(a) + (E(b) - E(a)) * t + h, s]; };
  const rings = [...NOSE.map(([d, w, t]) => [a + d, w, t]), ...NOSE.slice().reverse().map(([d, w, t]) => [b - d, w, t])];
  const pt = ([s, w, t], i, side) => Q(s, off + side * PROFILE[i][0] * w, .8 + (PROFILE[i][1] - .8) * t);
  for (let n = 0; n < rings.length - 1; n++) {
    const p = rings[n], q = rings[n+1], screenGlass = n === 2 || n === 6;
    for (const side of [-1, 1]) BANDS.forEach((c, i) => poly([pt(p,i,side), pt(q,i,side), pt(q,i+1,side), pt(p,i+1,side)], screenGlass && i >= 4 ? '#162a36' : c));
  }
  [[rings[0], oncoming ? '#fffde7' : '#ff3d3d'], [rings[rings.length-1], oncoming ? '#ff3d3d' : '#fffde7']].forEach(([ring, lamp], end) => {
    const d = end ? .02 : -.02;
    poly([...PROFILE.map((_, i) => pt(ring,i,-1)), ...PROFILE.map((_, i) => pt(ring,i,1)).reverse()], '#b32020');
    [-.62, .38].forEach(x => poly([Q(ring[0]+d,off+x,1.05), Q(ring[0]+d,off+x+.24,1.05), Q(ring[0]+d,off+x+.24,1.22), Q(ring[0]+d,off+x,1.22)], lamp));
  });
  label(Q(cam.c < 0 ? b - .5 : a, off, 1.28), 'SRB', .34, '#ffffff'); // am Ende, das zur Kamera zeigt
  const left2 = route === lane ? doors : dwell, total = route === lane ? 5 : 6;
  const open = left2 > 0 ? Math.max(0, Math.min(1, (total - left2) * 1.5, left2 * 1.5)) : 0;
  for (const side of [-1, 1]) {
    const x = off + side * 1.45, quad = (s0, s1, lo, hi, c, out = 0) => poly([Q(s0,x+side*out,lo), Q(s1,x+side*out,lo), Q(s1,x+side*out,hi), Q(s0,x+side*out,hi)], c);
    [[3.9, 5.6], [8.4, 9.4], [14.6, 15.6], [18.4, 20.1]].forEach(([s0, s1]) => { quad(a+s0, a+s1, 2.1, 3.08, '#1d1d1f'); quad(a+s0+.1, a+s1-.1, 2.18, 3, '#24485c', .006); });
    [a + 6.1, a + 16.1].forEach(s => {
      if (open) quad(s, s + 1.8, .9, 3.15, '#ffe9a8', .004);
      [s - .9 * open, s + .9 + .9 * open].forEach(d => { quad(d + .03, d + .87, .9, 3.15, '#7f1212', .012); quad(d + .17, d + .73, 1.95, 2.95, '#9fd0ee', .018); });
    });
    quad(a + 9.7, a + 14.3, 1.05, 2.75, '#ffffff', .014);
    quad(a + 10, a + 14, 1.18, 1.34, '#c62828', .02);
    const front = side < 0 ? [a + 14, a + 10] : [a + 10, a + 14];
    textQuad([Q(front[0],x+side*.04,2.65), Q(front[1],x+side*.04,2.65), Q(front[1],x+side*.04,1.45), Q(front[0],x+side*.04,1.45)], 'SRB', '#c62828');
  }
  // Dachaufbauten und Stromabnehmer
  const roof = (s0, s1, w, h0, h1, c) => {
    for (const x of [-w, w]) poly([Q(s0,off+x,h0), Q(s1,off+x,h0), Q(s1,off+x,h1), Q(s0,off+x,h1)], c);
    for (const s of [s0, s1]) poly([Q(s,off-w,h0), Q(s,off+w,h0), Q(s,off+w,h1), Q(s,off-w,h1)], c);
    poly([Q(s0,off-w,h1), Q(s0,off+w,h1), Q(s1,off+w,h1), Q(s1,off-w,h1)], c);
  };
  if (route === lane && defect && performance.now() % 700 < 400) roof(a + 11, a + 12, .4, 3.8, 4.35, '#ffb300');
  roof(a + 5, a + 10, .8, 3.7, 4.05, '#8a9096'); roof(a + 13, a + 15.5, .7, 3.7, 4, '#6f757b');
  line(Q(b-8, off, 3.8), Q(b-6.8, off, 4.6), '#2b2b2b', .12); line(Q(b-6.8, off, 4.6), Q(b-8, off, 5.45), '#2b2b2b', .1);
  line(Q(b-8, off-.8, 5.47), Q(b-8, off+.8, 5.47), '#2b2b2b', .1);
  // Drehgestelle mit Rädern auf beiden Schienen
  [a + 2.6, b - 6.6].forEach(s => {
    roof(s, s + 4, .66, .55, .95, '#222428');
    for (const x of [-.74, .78]) [s + .8, s + 3.2].forEach(w => {
      const disc = (rad, c, out) => poly([...Array(12).keys()].map(n => Q(w + rad * Math.cos(n / 12 * 6.283), off + x + Math.sign(x) * out, .6 + rad * Math.sin(n / 12 * 6.283))), c);
      disc(.43, '#18191b', 0); disc(.27, '#575b60', .05); disc(.08, '#b0b4b8', .09);
    });
  });
  roof(a + 8, b - 8, 1.05, .45, .82, '#2f3338');
}
const strip = (a, b, l, r, h, color) => poly([P(a,l,h), P(a,r,h), P(b,r,h), P(b,l,h)], color);
const wall = (a, b, off, lo, hi, color) => poly([P(a,off,lo), P(b,off,lo), P(b,off,hi), P(a,off,hi)], color);
const face = (s, l, r, lo, hi, color) => poly([P(s,l,lo), P(s,r,lo), P(s,r,hi), P(s,l,hi)], color);

// Besondere Gebäude: Kirche, Wasserturm, Fabrik, Supermarkt, Windmühle
function special(a, side, kind) {
  const o = side * 31, x = o + side * 9, l = Math.min(o, x), r = Math.max(o, x), m = (l + r) / 2;
  if (kind === 0) {
    house(a + 5, 12, l, r, 6, '#eeeeee', '#7b3f30'); house(a, 5, m - 2, m + 2, 14, '#e0e0e0', '#37474f', true);
    poly([P(a, m - 2, 14), P(a, m + 2, 14), P(a, m, 22)], '#37474f'); label(P(a, m, 11), '🕒', 1.8, '#fff');
  } else if (kind === 1) {
    [-2, 2].forEach(d => line(P(a, m + d, -.3), P(a, m + d / 2, 10), '#607d8b', .4));
    cyl(a, m, 3, 10, 14, '#90a4ae', 3, 12); cyl(a, m, 3.2, 14, 16, '#546e7a', 0, 12); label(P(a, m, 11.5), 'SRB', 1.2, '#c62828');
  } else if (kind === 2) {
    house(a, 16, l, r, 7, '#b0785c', '#455a64', true);
    [m - 2, m + 2].forEach(c => { cyl(a + 8, c, .75, 7, 17, '#8d4b3b', .55, 10); cyl(a + 8, c, .62, 16, 17, '#eeeeee', .6, 10); label(P(a + 8, c + 1, 19), '●', 3, 'rgba(230,230,230,.7)'); });
  } else if (kind === 3) {
    house(a, 14, l, r, 4.5, '#fafafa', '#9e9e9e', true); face(a - .6, l, r, 3, 4.5, '#2e7d32'); label(P(a - .65, m, 3.4), 'MARKT', 1.2, '#fff');
  } else {
    cyl(a + 2.4, m, 2.6, -.3, 9, '#d7ccc8', 1.8, 10); cyl(a + 2.4, m, 2.1, 9, 12, '#5d4037', 0, 10);
    [0, 1, 2, 3].forEach(n => { const w = performance.now() / 1500 + n * Math.PI / 2; line(P(a, m, 9), P(a, m + 6 * Math.cos(w), 9 + 6 * Math.sin(w)), '#6d4c41', .6); });
  }
}
// Stahlfachwerk (Fluss) oder Steinbrüstung (Bach)
function bridge(i, a, b, river) {
  strip(a, b, -7.2, 2.6, -.12, river ? '#4b4f52' : '#8f877a');
  [-6.9, 2.2].forEach(o => {
    if (!river) return wall(a, b, o, -.1, .8, '#a89f91');
    line(P(a, o, 0), P(a, o, 3.2), '#8e2a22', .25); line(P(a, o, 3.2), P(b, o, 3.2), '#8e2a22', .3);
    line(P(a, o, i % 2 ? 0 : 3.2), P(b, o, i % 2 ? 3.2 : 0), '#8e2a22', .18);
  });
}
// Autos auf der Straßenbrücke, je Fahrspur eine Richtung
function traffic(a) {
  const h = o => Math.abs(o) <= 40 ? 9.6 : 9.6 - (Math.abs(o) - 40) * 9.9 / 40;
  [[a + 3.8, -1], [a + 1.2, 1]].forEach(([s, dir]) => [0, 1, 2].forEach(n => {
    const o = dir * (((performance.now() / 90 + n * 55 + (dir > 0 ? 20 : 0)) % 160) - 80);
    const box = (l, r, lo, hi, c) => poly([P(s, o+l, h(o+l)+lo), P(s, o+r, h(o+r)+lo), P(s, o+r, h(o+r)+hi), P(s, o+l, h(o+l)+hi)], c);
    box(-2, 2, .35, 1.3, ['#1565c0','#fbc02d','#eeeeee','#2e7d32','#6a1b9a'][(n * 2 + (dir > 0 ? 1 : 0)) % 5]);
    box(-1.1, 1.1, 1.3, 2.1, '#263845');
    box(-1.6, -.8, 0, .6, '#111'); box(.8, 1.6, 0, .6, '#111');
  }));
}
// Straßenbrücke über die Strecke
function overpass(a) {
  [-12, 8].forEach(o => box(a + .5, a + 4.5, o, o + 1.4, -.3, 8.8, '#9e9e9e'));
  strip(a, a + 5, -40, 40, 8.8, '#616161'); [a, a + 5].forEach(z => face(z, -40, 40, 8.8, 9.6, '#bdbdbd')); strip(a, a + 5, -40, 40, 9.6, '#616161');
  [-1, 1].forEach(d => { // Rampen bis zum Boden
    box(a, a + 5, d * 39, d * 40.4, -.3, 8.8, '#9e9e9e');
    [a, a + 5].forEach(z => poly([P(z, d * 40, -.3), P(z, d * 40, 9.6), P(z, d * 80, -.3)], '#a1a1a1'));
    poly([P(a, d * 40, 9.6), P(a + 5, d * 40, 9.6), P(a + 5, d * 80, -.3), P(a, d * 80, -.3)], '#616161');
  });
  traffic(a);
  for (let o = -38; o < 40; o += 3) line(P(a, o, 9.6), P(a, o, 10.6), '#455a64', .12);
  line(P(a, -40, 10.6), P(a, 40, 10.6), '#455a64', .15);
}
function platform(i, a, b, k, type) {
  const st = station(k);
  if (i === Math.floor((st - 40) / 6)) { // Bahnhofsgebäude
    if (type === 0) house(st - 40, 14, 13, 19, 4, '#d7a86e', '#6d4c41');
    if (type === 1) { house(st - 40, 18, 13, 20, 6, '#a94f3d', '#37474f'); house(st - 30, 5, 12.9, 17, 12, '#b85c48', '#37474f'); label(P(st - 30, 15, 10), '🕒', 2, '#fff'); }
    if (type === 3) house(st - 45, 28, 13, 21, 10, '#b3cde0', '#455a64', true);
  }
  if (a < st - 60 || a >= st) return;
  [[a < st - 54, a], [a + 6 >= st, a + 6.1]].forEach(([end, z]) => {
    if (end) { face(z, 2.3, 7.5, -.3, .9, '#8a8f93'); face(z, -11.9, -6.9, -.3, .9, '#8a8f93'); }
  });
  wall(a, b, -6.9, -.3, .9, '#8a8f93'); wall(a, b, -11.9, -.3, .9, '#8a8f93'); strip(a, b, -11.9, -6.9, .9, '#c9ccce'); strip(a, b, -7.3, -6.9, .92, '#ffd54f');
  if (i % 4 === 0) nameBoard(a, -9.4, name(k), '#263238');
  wall(a, b, 2.3, -.3, .9, '#8a8f93'); wall(a, b, 7.5, -.3, .9, '#8a8f93'); strip(a, b, 2.3, 7.5, .9, type === 2 ? '#bcae98' : '#c9ccce'); strip(a, b, 2.3, 2.7, .92, '#ffd54f');
  if (type === 0 && i % 3 === 0) { face(a, 5.8, 6, .9, 4, '#555'); }
  if (type === 0) strip(a, b, 4, 7.5, 4, '#b71c1c');
  if (type === 1) { if (i % 3 === 0) face(a, 5.4, 5.7, .9, 4.4, '#2e4a3a'); strip(a, b, 3.2, 5.5, 4.2, '#37474f'); strip(a, b, 5.5, 7.8, 4.6, '#546e7a'); }
  if (type === 2 && i % 10 === 0) house(a, 4, 5, 7, 3.2, '#8d6e63', '#4e342e');
  if (type === 3) { // Glashalle
    if (i % 2 === 0) { line(P(a,7.5,.9), P(a,7,5), '#eceff1', .2); line(P(a,7,5), P(a,4.5,6.4), '#eceff1', .2); line(P(a,4.5,6.4), P(a,2.5,6), '#eceff1', .2); }
    strip(a, b, 2.5, 7, 6, 'rgba(150,200,230,.4)');
  }
  if (i % 4 === 0) nameBoard(a, 4.6, name(k), ['#c62828','#1a237e','#2e7d32','#263238'][type]);
}
// Einzelner Triebwagen mit schrägen Enden
// Logo liegt perspektivisch auf der Seitenwand
// Waldboden oder Feld, je Seite und Abschnitt
function ground(i, a, b, side, forest, inTown) {
  if (depotZone(a) && depotSide(sectionOf(a)) === side) return strip(a, b, side < 0 ? -250 : 2.3, side < 0 ? -7 : 250, -.3, '#73875a');
  const near = side < 0 ? -7 : 2.3, zone = Math.floor(a / 240);
  const plowed = rnd(zone * 3 + side) < .35;
  strip(a, b, ...(side < 0 ? [-250, near] : [near, 250]), -.3, inTown ? '#6da544' : forest ? '#4d4a2a' : plowed ? '#8a6540' : '#cdae4f');
  if (inTown) return;
  if (forest) { // Laub, Moos und Bäume
    for (let n = 0; n < 9; n++) {
      const r = rnd(i * 13 + n + side), o = side * (8 + rnd(i + n * 17 + side) * 40), t = a + r * 5;
      strip(t, t + .6 + r, o, o + .5 + r, -.28, ['#6b4f2a','#3f5a24','#7a6232','#35401f'][n % 4]);
    }
    for (let n = 3; n >= 0; n--) {
      const r = rnd(i * 11 + n * 5 + side), o = side * (11 + n * 11 + r * 9), h = 4 + r * 4;
      if (paths(a).some(at => Math.abs(at(a) - o) < 5 || Math.abs(at(a + 6) - o) < 5)) continue;
      if (!(feat(sectionOf(a)).tunnel && a - station(sectionOf(a)) > 290 && a - station(sectionOf(a)) < 546) && !nearCrossing(a, 14, 9) && !(side > 0 && o > 25 && o < 40 && hasAlt(sectionOf(a)) && a - station(sectionOf(a)) > 530 && a - station(sectionOf(a)) < 605)) tree(a + r * 4, o, h, rnd(i + n * 31 + side));
    }
  } else for (let o = 10; o < 70; o += 4) // Furchen längs zum Gleis
    strip(a, b, side * o, side * o + 1.2, -.28, plowed ? '#6f4e2f' : '#b8953a');
}
// ---------- Fahrwege ----------
const choice = {'d-1': 18};
const hasSiding = k => k >= 0 && !!nodeOf(k).siding, hasAlt = k => k >= 0 && !!feat(k).forest && !feat(k).tunnel;
const LABEL = {18:'Depot', '-18':'Depot', '-4.6':'Gegengleis', 0:'geradeaus', 9.5:'Überholgleis', 28:'Waldstrecke'};
// ---------- Depots: abwechselnd rechts und links, Gleise vorne und hinten angeschlossen ----------
const hasDepot = k => k === -1 || (k >= 0 && !!nodeOf(k).depot);
const depotSide = k => k < 0 ? 1 : nodeOf(k).depot || 1;
const sectionOf = s => Math.floor((s - station(0)) / GAP);
const depotZone = (a, from = 100, to = 610) => { const k = sectionOf(a), m = a - station(k); return hasDepot(k) && m > from && m < to; };
const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
// Gleis i = 0, 1, 2: Weiche ab Hauptgleis, Auffächern, Halle, wieder zusammenführen
function depotTrack(k, i, s) {
  const m = s - station(k);
  return depotSide(k) * (12 * smooth(Math.min((m - 150) / 80, (560 - m) / 80)) + 6 * i * smooth(Math.min((m - 225) / 45, (485 - m) / 45)));
}
let defect = null, repair = 0, nextFault = 1100;
const FAULTS = ['Türsteuerung', 'Klimaanlage', 'Stromabnehmer', 'Bremssensor', 'Scheinwerfer'];
const inDepot = () => { const j = around(pos).find(j => j.depot && pos >= j.from && pos <= j.to); return j && choice[j.id] ? j : null; };
function depot(i, a) {
  const k = sectionOf(a), side = depotSide(k), st = station(k), m = a - st;
  if (m >= 260 && m < 450) strip(a, a + 6, side * 8, side * 34, -.2, '#9a9c9e'); // Betonvorfeld
  if (i % 6 === 0 && m > 230 && m < 500) { line(P(a, side * 31, -.3), P(a, side * 31, 9), '#59636b', .25); label(P(a, side * 31, 8.6), '●', 1.5, '#fff3b0'); }
  if (m > 200 && m < 520) { line(P(a, side * 33, 1.2), P(a + 6, side * 33, 1.2), '#59636b', .1); line(P(a, side * 33, -.3), P(a, side * 33, 1.4), '#59636b', .12); }
  const at = d => i === Math.floor((st + d) / 6);
  // Lokschuppen: jedes Stück gehört zu seinem Streckenabschnitt und bleibt so auch beim Durchfahren sichtbar
  const l = Math.min(side * 8, side * 29), r = l + 21, s0 = st + 330, s1 = st + 400;
  for (let z = s0; z < s1; z += 7) if (i === Math.floor(z / 6)) {
    [l, r].forEach(o => {
      wall(z, z + 7, o, -.3, 6.5, '#a5523c'); wall(z + 1.5, z + 5.5, o + (o === l ? .05 : -.05), 2, 4.6, '#9fc4dd'); wall(z + 1.5, z + 5.5, o + (o === l ? -.05 : .05), 2, 4.6, '#9fc4dd');
      line(P(z, o, -.3), P(z, o, 6.5), '#4a545d', .25);
    });
    line(P(z, l, 6.4), P(z, r, 6.4), '#4a545d', .2);
    box(z + 2.6, z + 3.4, side * 15.2, side * 15.7, 5.6, 5.8, '#fff3b0'); // Hallenlicht
    poly([P(z, l - .5, 6.5), P(z + 7, l - .5, 8.6), P(z + 7, r + .5, 8.6), P(z, r + .5, 6.5)], '#46525c'); // Sägezahndach
    poly([P(z + 7, l - .5, 8.6), P(z + 7, r + .5, 8.6), P(z + 7, r + .5, 6.5), P(z + 7, l - .5, 6.5)], '#8fc1e0');
  }
  [s0, s1].forEach(z => {
    if (i !== Math.floor(z / 6)) return;
    face(z, l, r, 5.9, 7.6, '#a5523c');
    [9, 14.8, 20.8, 27].forEach((o, n) => { const w = n === 0 || n === 3 ? 1 : .45; face(z, side * o - w, side * o + w, -.3, 5.9, '#a5523c'); });
    if (z === s0) label(P(s0 - .4, side * 17.8, 6.3), 'SRB Betriebswerk', .9, '#ffffff');
  });
  if (at(280)) { house(st + 280, 14, side > 0 ? 36 : -45, side > 0 ? 45 : -36, 7, '#d9cdb8', '#5b6770', true); }
  if (at(430)) { cyl(st + 430, side * 37, 3, 9, 13, '#90a4ae', 3, 12); cyl(st + 430, side * 37, 3.2, 13, 15, '#546e7a', 0, 12); [-2, 2].forEach(d => line(P(st + 430, side * 37 + d, -.3), P(st + 430, side * 37 + d / 2, 9), '#59636b', .4)); }
  if (at(450)) { cyl(st + 450, side * 29, 1.4, -.3, 3.4, '#e0e0e0', 1.4, 12); cyl(st + 456, side * 29, 1.4, -.3, 3.4, '#e0e0e0', 1.4, 12); }
  [[285, 0], [295, 2], [408, 2]].forEach(([d, t]) => { if (at(d)) car(st + d, depotTrack(k, t, st + d + 12), false); }); // abgestellte Züge
}
function junctions(k) {
  const dj = hasDepot(k) ? [{id: 'd' + k, depot: k, from: station(k) + 150, to: station(k) + 560, options: depotSide(k) > 0 ? [0, 18] : [-18, 0]}] : [];
  if (k < 0) return dj;
  const st = station(k), list = [{id:'s' + k, from: st - 150, to: st + 84, options: hasSiding(k) ? [-4.6, 0, 9.5] : [-4.6, 0]}];
  if (hasAlt(k)) list.push({id:'a' + k, from: st + 240, to: st + 700, options: [0, 28]});
  if (k === route.length - 1) list.push({id: 'f' + k, fork: true, from: st + FORK, to: st + FORK, options: options(route).map(o => o.n)});
  return [...list, ...dj].sort((a, b) => a.from - b.from);
}
const around = s => { const k = Math.round((s - station(0)) / GAP); return [k - 1, k, k + 1].filter(n => n >= -1).flatMap(junctions); };
function ramp(j, off, s) { // weicher Übergang an beiden Weichen
  const len = Math.abs(off) > 20 ? 90 : 40, t = Math.max(0, Math.min(1, (s - j.from) / len, (j.to - s) / len));
  return off * t * t * (3 - 2 * t);
}
const lane = s => { const j = around(s).find(j => s >= j.from && s <= j.to); return j && choice[j.id] ? (j.depot !== undefined ? depotTrack(j.depot, 1, s) : ramp(j, choice[j.id], s)) : 0; };
const ahead = () => around(pos).find(j => j.from > pos);
const occupied = j => others.some(o => o.s < j.to + 25 && o.s + 24 > j.from);
const faults = {}; // je Signal einmal ausgewürfelt
let radio = null;
function signals(k) {
  const st = station(k), j = junctions(k)[0], c = choice[j.id] || 0;
  return [{at: st - 170, color: c === -4.6 && occupied(j) ? 'red' : c ? 'yellow' : 'lime'},
          {at: st + 8, color: doors > 0 && next === k ? 'red' : 'lime'},
          ...(hasDepot(k) ? [120, 600] : [120, 300, 600]).map(d => ({at: st + d, color: 'lime'}))].map(x => {
    if (!(x.at in faults)) faults[x.at] = Math.random() < .2;
    return faults[x.at] ? {at: x.at, color: 'off'} : x;
  });
}
const signalsAhead = () => [next - 1, next].filter(k => k >= 0).flatMap(signals).filter(x => x.at >= pos - .5).sort((a, b) => a.at - b.at);
function signal(a, color) {
  line(P(a, -2.3, -.3), P(a, -2.3, 4.6), '#444', .18);
  face(a, -2.75, -1.85, 3.9, 5.3, '#111'); label(P(a, -2.3, 4.2), '●', 1.4, color === 'off' ? '#2c2c2c' : color);
}
// Alle Zusatzgleise im Abschnitt: Weichenwege und Betriebswerk
function paths(a) {
  const list = stubs(a);
  around(a).forEach(j => { if (a + 6 > j.from && a < j.to) if (j.fork) return; if (j.depot !== undefined) return [0, 1, 2].forEach(n => list.push(s => depotTrack(j.depot, n, s))); j.options.filter(o => o).forEach(o => list.push(s => ramp(j, o, s))); });
  const k = Math.floor((a - station(0)) / GAP);
  return list;
}
function bed(a, at, water) { // Gleisbett bzw. Brückendeck und Schwellen, liegt unter allen Schienen
  const e = a + 6.1, o = at(a), q = at(a + 6);
  poly([P(a, o - 2.4, -.11), P(a, o + 2.4, -.11), P(e, q + 2.4, -.11), P(e, q - 2.4, -.11)], water ? '#4b4f52' : '#8d8378');
  for (let s = a; s < a + 6; s += 1.5) { const x = at(s); strip(s, s + .5, x - 1.6, x + 1.6, .01, '#5d4534'); }
}
function track(a, at, water) { // Schienen und Brückengeländer
  [-.8, .72].forEach(r => line(P(a, at(a) + r, .17), P(a + 6, at(a + 6) + r, .17), '#d5d9dc', .12));
  if (water && Math.abs(at(a)) > 9) [-2.4, 2.4].forEach(d => {
    line(P(a, at(a) + d, 0), P(a, at(a) + d, 2.6), '#8e2a22', .22);
    line(P(a, at(a) + d, 2.6), P(a + 6, at(a + 6) + d, 2.6), '#8e2a22', .25);
    line(P(a, at(a) + d, 0), P(a + 6, at(a + 6) + d, 2.6), '#8e2a22', .15);
  });
}
const i6 = (a, s) => a <= s && a + 6 > s;
function branches(a) {
  const fk = sectionOf(a), fi = fk >= 0 && forkInfo(fk);
  if (fi && i6(a, station(fk) + FORK - 14)) nameBoard(a, 9.5, 'Nach ' + NODES[fi.chosen].n, '#8a6d00');
  around(a).forEach(j => {
    if (!j.fork && a <= j.from && a + 6 > j.from) {
      face(a, 1.7, 2.1, -.1, .8, '#222'); face(a, 1.3, 2.5, .8, 1.7, '#ffd54f');
      label(P(a, 1.9, 1.05), {18:'D', '-18':'D', '-4.6':'↖', 0:'↑', 9.5:'↗', 28:'↗'}[choice[j.id] || 0], .8, '#000');
    }
  });
}
// Betriebswerk mit Abstellgleisen und Lokschuppen
// ---------- Bahnübergänge ----------
const CROSSINGS = [180, 510]; // Meter hinter jedem Abschnittsbeginn
const phase = a => ((a - station(0)) % GAP + GAP) % GAP;
const nearCrossing = (a, before, after) => CROSSINGS.some(x => phase(a) > x - before && phase(a) < x + after);
const roadCars = {};
function crossing(c) {
  // 0 = geschlossen, 1 = offen; maßgeblich ist der nächste Zug auf dem jeweiligen Gleis
  const k = Math.floor((c - station(0)) / GAP), alt = k >= 0 && hasAlt(k) && c > station(k) + 240 && c < station(k) + 700;
  const onAlt = alt && (choice['a' + k] || 0) === 28;
  const mine = pos < c + 8 ? Math.max(0, c - pos) : pos - 24 > c + 8 ? 1e9 : 0;
  const openFor = d => limit((d - 120) / 30, 0, 1);
  const open = openFor(Math.min(onAlt ? 1e9 : mine, ...others.map(o => o.s > c - 8 ? Math.max(0, o.s - c) : o.s + 24 > c - 8 ? 0 : 1e9)));
  const gates = [{lo: -9.5, hi: 6, open}];
  if (alt) gates.push({lo: 22.5, hi: 33.5, open: openFor(onAlt ? mine : 1e9)});
  strip(c - 3.5, c + 3.5, -60, 60, .1, '#4a4d52');
  for (let o = -58; o < 58; o += 4) if (o < -9 || o > 7) strip(c - .08, c + .08, o, o + 2, .12, '#eeeeee');
  strip(c - 3.5, c + 3.5, -6.6, 2.1, .11, '#6b6e73'); // Gummiplatten zwischen den Schienen
  const state = roadCars[c] || (roadCars[c] = {t: performance.now(), list: [-45, -25, 30, 50].map((o, n) => ({o, dir: n < 2 ? 1 : -1, color: ['#1565c0','#fbc02d','#eeeeee','#2e7d32'][n]}))});
  const now = performance.now(), dt = Math.min(.1, (now - state.t) / 1000); state.t = now;
  state.list.forEach(car => {
    const front = car.o * car.dir + 2, ahead3 = front + 9 * dt;
    const held = gates.some(gt => { const line2 = car.dir > 0 ? gt.lo - 2 : -(gt.hi + 2); return gt.open < 1 && front <= line2 && ahead3 > line2; });
    const queued = state.list.some(q => q !== car && q.dir === car.dir && (q.o - car.o) * car.dir > 0 && (q.o - car.o) * car.dir < 6);
    if (!held && !queued) car.o += car.dir * 9 * dt;
    if (car.o * car.dir > 60) car.o = -60 * car.dir;
    const z = c + car.dir * 1.7;
    box(z - .9, z + .9, car.o - 2, car.o + 2, .5, 1.2, car.color);
    box(z - .82, z + .82, car.o - 1.1, car.o + 1, 1.2, 1.9, '#2b4050');
    [-1.3, 1.3].forEach(w => box(z - 1, z + 1, car.o + w - .35, car.o + w + .35, .12, .65, '#141414'));
  });
  // Schranken, Andreaskreuze und Blinklichter auf beiden Seiten
  gates.flatMap(gt => [[gt.lo, c - 4.2, 1, gt.open], [gt.hi, c + 4.2, -1, gt.open]]).forEach(([o, z, dir, open]) => {
    const angle = open * 1.45, at = t => P(z + dir * 8.2 * t * Math.cos(angle), o, 1.1 + 8.2 * t * Math.sin(angle));
    box(z - .35, z + .35, o - .35, o + .35, 0, 1.4, '#d0d3d6');
    for (let n = 0; n < 8; n++) line(at(n / 8), at((n + 1) / 8), n % 2 ? '#ffffff' : '#d32f2f', .24);
    const k = dir > 0 ? o - 1.2 : o + 1.2;
    line(P(z, k, 0), P(z, k, 3.6), '#777777', .16);
    [[-.8, .8], [.8, -.8]].forEach(([l, r]) => line(P(z, k + l, 2.9), P(z, k + r, 3.9), '#f5f5f5', .22));
    const lit = open < 1 && Math.floor(now / 500) % 2 === 0;
    label(P(z, k, 2.1), '●', 1.3, lit ? '#ff1f1f' : '#4a1010');
  });
}
function halt(i, a) {
  const k = sectionOf(a), m = a - station(k);
  if (k < 0 || !hasAlt(k) || m < 540 || m >= 600) return;
  wall(a, a + 6, 29.8, -.3, .9, '#7d6a55'); wall(a, a + 6, 35, -.3, .9, '#7d6a55');
  strip(a, a + 6, 29.8, 35, .9, '#b9a98c'); strip(a, a + 6, 29.8, 30.2, .93, '#ffd54f');
  if (m < 546) face(a, 29.8, 35, -.3, .9, '#7d6a55');
  if (m >= 594) face(a + 6, 29.8, 35, -.3, .9, '#7d6a55');
  if (m >= 564 && m < 570) house(a, 6, 32.5, 35, 3.2, '#8d6e63', '#3e5c34');
  if (m >= 576 && m < 582) {
    [31, 34].forEach(o => line(P(a, o, .9), P(a, o, 2.3), '#5d4037', .14));
    face(a, 30.6, 34.4, 2.2, 3.2, '#2e5d34'); label(P(a - .25, 32.5, 2.5), haltName(k).slice(11), .42, '#ffffff', 3.6);
  }
}
// Haus: die Tür liegt an der Seite "front" (zur Straße), Fenster lassen sie frei
function house(s, len, o1, o2, h, color, roof, flat, front) {
  const e = s + len, mid = (o1 + o2) / 2, near = cam.off < mid ? o1 : o2;
  front ??= Math.abs(o1) < Math.abs(o2) ? o1 : o2;
  box(s, e, o1, o2, -.3, h, color);
  const door = s + len / 2, out = front === o1 ? -1 : 1;
  for (const o of new Set([front, near])) {
    const x = o + (o === o1 ? -.04 : .04);
    for (let y = 1; y < h - 1.4; y += 2.8) for (let w = s + .9; w < e - 1.7; w += 2.5) {
      if (o === front && y < 2.2 && w < door + 1.1 && w + 1.2 > door - 1.1) continue;
      wall(w - .12, w + 1.32, x, y - .12, y + 1.52, '#f5f5f5'); wall(w, w + 1.2, x + (o === o1 ? -.02 : .02), y, y + 1.4, '#3d5a73');
    }
  }
  for (let y = 1; y < h - 1.4; y += 2.8) for (let x = o1 + 1; x < o2 - 1.3; x += 2.5) { face(s - .04, x, x + 1.1, y, y + 1.4, '#3d5a73'); face(e + .04, x, x + 1.1, y, y + 1.4, '#3d5a73'); }
  // Haustür mit Rahmen, Griff, Vordach und Stufe
  wall(door - .78, door + .78, front + out * .05, -.3, 2.3, '#efebe0'); wall(door - .6, door + .6, front + out * .09, -.3, 2.15, '#6d3f2a');
  wall(door + .25, door + .4, front + out * .12, .95, 1.1, '#e0c060');
  strip(door - 1, door + 1, front, front + out * .8, 2.45, roof); strip(door - .9, door + .9, front, front + out * .7, -.12, '#bdb7ab');
  if (flat) { strip(s, e, o1 - .2, o2 + .2, h + .05, roof); box(s + len * .3, s + len * .5, mid - 1, mid + 1, h, h + 1, '#90a4ae'); return; }
  const top = h + 2.4, a = s - .4, b = e + .4;
  [s, e].forEach(z => poly([P(z,o1,h), P(z,o2,h), P(z,mid,top)], color));
  [o1 - .4, o2 + .4].forEach(o => poly([P(a,o,h-.2), P(b,o,h-.2), P(b,mid,top+.15), P(a,mid,top+.15)], roof));
  box(s + len * .65, s + len * .65 + .8, mid + .7, mid + 1.5, h, top + .5, '#8d5548');
}
function person(s, o, n, base = -.15) {
  const c = ['#1565c0','#c62828','#2e7d32','#f9a825','#6a1b9a','#37474f'][Math.floor(rnd(n) * 6)];
  [-.14, .14].forEach(d => line(P(s, o + d, base), P(s, o + d, base + .8), '#2b2b33', .2));
  cyl(s, o, .3, base + .75, base + 1.5, c, .22, 5); cyl(s, o, .2, base + 1.52, base + 1.9, '#e8b995', .14, 6);
}
function fence(a, o) {
  for (let s = a; s < a + 6; s += 1.5) line(P(s, o, -.3), P(s, o, .95), '#6b5a45', .1);
  [.45, .85].forEach(y => line(P(a, o, y), P(a + 6, o, y), '#8a7458', .08));
}
// 0 Dorf, 1 Kleinstadt, 2 Bauerndorf, 3 Großstadt, 4 Altstadt, 5 Industrie
// Stadtgebäude und Plätze (16 m lang, hinter der Straße). a = Beginn, side = Gleisseite
const BIG = ['Rathaus', 'Hotel', 'Spielplatz', 'Krankenhaus', 'Park', 'Schule', 'Kino', 'Café', 'Feuerwehr', 'Parkplatz', 'Bibliothek', 'Polizei', 'Post', 'Kirche', 'Markt'];
const SMALL = ['Spielplatz', 'Kirche', 'Bäckerei', 'Feuerwehr', 'Park', 'Schule', 'Markt', 'Gasthof'];
function landmark(a, side, kind) {
  const l = Math.min(side * 13.6, side * 22.6), r = l + 9, mid = l + 4.5, e = a + 16;
  const sign = (text, y, color) => { face(a - 1.1, mid - 3.6, mid + 3.6, y, y + 1.15, color); label(P(a - 1.16, mid, y + .26), text, .66, '#ffffff', 6.8); };
  const ground = color => strip(a, e, l, r, -.19, color);
  const vehicle = (s, o, color) => { box(s - 1, s + 1, o - 2.2, o + 2.2, .2, 1.3, color); box(s - .9, s + .9, o - 1.1, o + 1.2, 1.3, 2, '#2b4050'); [-1.4, 1.4].forEach(w => box(s - 1.1, s + 1.1, o + w - .35, o + w + .35, -.15, .5, '#141414')); };
  if (kind === 'Kirche') {
    house(a + 5, 11, l, r, 6, '#eeeeee', '#7b3f30'); box(a, a + 5, mid - 2.2, mid + 2.2, -.3, 14, '#e0e0e0'); cyl(a + 2.5, mid, 3.3, 14, 23, '#37474f', 0, 4);
    return label(P(a - .1, mid, 10.5), '🕒', 2, '#ffffff');
  }
  if (kind === 'Markt') { // Marktplatz mit Ständen
    ground('#b9b0a0');
    [[3, -3], [3, 3], [10, -3], [10, 3]].forEach(([d, o], n) => {
      box(a + d, a + d + 3, mid + o - 1.5, mid + o + 1.5, -.2, .9, '#8d6e63');
      [0, 3].forEach(z => line(P(a + d + z, mid + o, .9), P(a + d + z, mid + o, 2.5), '#555555', .12));
      strip(a + d - .3, a + d + 3.3, mid + o - 1.8, mid + o + 1.8, 2.5, ['#d32f2f', '#2e7d32', '#1565c0', '#f9a825'][n]);
      person(a + d + 1.5, mid + o * .35, n + d);
    });
    return;
  }
  if (kind === 'Spielplatz') {
    ground('#e3cd8f');
    [a + 2, a + 7].forEach(s => { [-1.2, 1.2].forEach(d => line(P(s, mid - 3 + d, -.2), P(s, mid - 3, 2.8), '#c62828', .16)); });
    line(P(a + 2, mid - 3, 2.8), P(a + 7, mid - 3, 2.8), '#c62828', .18); // Schaukel
    [a + 3.5, a + 5.5].forEach(s => { line(P(s, mid - 3, 2.8), P(s, mid - 3, .7), '#333333', .05); box(s - .3, s + .3, mid - 3.3, mid - 2.7, .65, .75, '#1565c0'); });
    box(a + 9, a + 10.5, mid + 1.5, mid + 3, 1.6, 1.8, '#2e7d32'); // Rutsche
    [[9, 1.6], [10.5, 1.6], [9, 2.9], [10.5, 2.9]].forEach(([d, o]) => line(P(a + d, mid + o, -.2), P(a + d, mid + o, 1.7), '#555555', .12));
    poly([P(a + 9.2, mid + 1.5, 1.8), P(a + 10.3, mid + 1.5, 1.8), P(a + 10.3, mid - 1.2, .1), P(a + 9.2, mid - 1.2, .1)], '#fbc02d');
    box(a + 12.5, a + 15, mid - 4, mid - 1.5, -.2, .15, '#8d6e63');
    [[4.5, 0], [12, -1.5], [13, 2]].forEach(([d, o], n) => person(a + d, mid + o, n * 7 + 2));
    return sign('Spielplatz', 2.6, '#ef6c00');
  }
  if (kind === 'Park') {
    ground('#4f8c36'); strip(a, e, mid - .9, mid + .9, -.17, '#d7c7a0');
    cyl(a + 8, mid, 2.6, -.2, .5, '#b0bec5', 2.6, 12); cyl(a + 8, mid, 2.2, .5, .55, '#4fc3f7', 0, 12); cyl(a + 8, mid, .3, .5, 2.2, '#cfd8dc', .15, 8); label(P(a + 8, mid, 2.1), '●', 1.1, '#b3e5fc');
    [[2, -4], [3, 4], [13, -4], [14, 3.5]].forEach(([d, o], n) => tree(a + d, mid + o, 4 + n % 2, .55 + n * .1));
    [5, 11].forEach(d => box(a + d, a + d + 1.8, mid + 2, mid + 2.6, -.2, .35, '#6d4c41'));
    person(a + 6, mid - 1, 3); person(a + 12, mid + 1, 8);
    return;
  }
  if (kind === 'Parkplatz') {
    ground('#55585d');
    for (let n = 0; n < 5; n++) { strip(a + 1 + n * 3.2, a + 1.15 + n * 3.2, l + 1, r - 1, -.17, '#eeeeee'); if (n < 4 && rnd(a + n) < .8) vehicle(a + 2.6 + n * 3.2, mid + (n % 2 ? 2.5 : -2.5), ['#1565c0', '#eeeeee', '#c62828', '#424242'][n]); }
    return sign('P', 2.4, '#1565c0');
  }
  const [h, color, roof, flat] = { Rathaus: [9, '#e8d9b0', '#7b3f30'], Hotel: [19, '#f3e2c8', '#8d2f2f', true], Krankenhaus: [13, '#fafafa', '#90a4ae', true],
    Schule: [8, '#f6c86b', '#a5422f'], Kino: [9, '#4a2f63', '#2b1c3a', true], 'Café': [4, '#f8bbd0', '#6d4c41'], 'Bäckerei': [4.5, '#ffe0b2', '#8d5524'], Gasthof: [6, '#fff3d6', '#5d4037'],
    Feuerwehr: [7, '#c62828', '#424242', true], Bibliothek: [8, '#cfc6b8', '#546e7a', true], Polizei: [9, '#b0c4de', '#37474f', true], Post: [6, '#fdd835', '#5d4037'] }[kind];
  house(a, 16, l, r, h, color, roof, flat);
  if (kind === 'Rathaus') {
    box(a + 5.5, a + 10.5, mid - 2.5, mid + 2.5, h, 17, color); cyl(a + 8, mid, 3.7, 17, 22, '#4e8a73', 0, 4); label(P(a + 5.4, mid, 13.5), '🕒', 2.2, '#ffffff');
    line(P(a + 8, mid, 22), P(a + 8, mid, 25), '#555555', .15); face(a + 8, mid, mid + 2, 23.6, 25, '#d32f2f');
  }
  if (kind === 'Hotel') for (let y = 3.4; y < h - 2; y += 2.8) { strip(a - .9, a, l + .5, r - .5, y, '#8d6e63'); line(P(a - .9, l + .5, y + .9), P(a - .9, r - .5, y + .9), '#3c4248', .1); }
  if (kind === 'Krankenhaus') { face(a - .12, mid - .5, mid + .5, 8, 11.4, '#d32f2f'); face(a - .14, mid - 1.7, mid + 1.7, 9.2, 10.2, '#d32f2f'); vehicle(a - 3, mid, '#ffffff'); }
  if (kind === 'Feuerwehr') { [-3.4, 0, 3.4].forEach(o => face(a - .08, mid + o - 1.4, mid + o + 1.4, -.2, 3.4, '#eceff1')); vehicle(a - 2.6, mid, '#d50000'); }
  if (kind === 'Polizei') vehicle(a - 2.6, mid, '#1a48a0');
  if (kind === 'Bibliothek') [-4, -1.4, 1.4, 4].forEach(o => cyl(a - 1, mid + o, .4, -.2, 5.5, '#eeeeee', .4, 8));
  if (kind === 'Café' || kind === 'Gasthof') [-3, 2.5].forEach((o, n) => { cyl(a - 2.5, mid + o, .7, .5, .65, '#ffffff', .7, 8); line(P(a - 2.5, mid + o, -.2), P(a - 2.5, mid + o, 2.3), '#666666', .1); cyl(a - 2.5, mid + o, 1.7, 2, 2.9, n ? '#2e7d32' : '#d32f2f', 0, 8); person(a - 2.5, mid + o + 1.2, n + 4); });
  sign(kind, Math.min(h - 1.4, 5.6), kind === 'Hotel' ? '#7b1f1f' : kind === 'Post' ? '#5d4037' : '#263238');
}
function town(i, a, type, k) {
  const m = a - station(k), access = m >= -12 && m < -6, now = performance.now() / 1000, used = paths(a);
  const free = (o, r) => !used.some(at => Math.abs(at(a) - o) < r || Math.abs(at(a + 6) - o) < r);
  const j = sectionOf(a), byAlt = j >= 0 && hasAlt(j) && a - station(j) > 225 && a - station(j) < 715;
  [1, -1].forEach(side => {
    const shift = side > 0 && byAlt ? 18 : 0, street = side * 26 + shift;
    // Straße mit Gehwegen und Mittellinie
    strip(a, a + 6, street - 3.6, street + 3.6, -.22, '#c4beb2'); strip(a, a + 6, street - 2.4, street + 2.4, -.2, '#4d5055');
    if (i % 2) strip(a + 1, a + 4, street - .08, street + .08, -.18, '#eeeeee');
    if (i % 4 === 0 && free(street, 6)) { // Laterne
      const o = street - side * 3.2;
      line(P(a, o, -.3), P(a, o, 4.6), '#3c4248', .16); line(P(a, o, 4.6), P(a, o + side * 1.1, 4.7), '#3c4248', .1);
      box(a - .22, a + .22, o + side * 1.1 - .25, o + side * 1.1 + .25, 4.35, 4.65, '#fff1a8');
    }
    const r = rnd(i * 5 + side);
    if (i % 3 === 0 && free(street, 5)) person(a + 3 + 2.6 * Math.sin(now * .45 + r * 9), street + (r < .5 ? -2.9 : 2.9), i + side);
    // Zaun zur Bahn, beim Bahnhofszugang offen
    const f = side > 0 ? 12.4 : -12.5;
    if (!access && !nearCrossing(a, 6, 6) && free(f, 2.6)) fence(a, f);
    // Häuserzeilen beiderseits der Straße, Türen immer zur Straße
    const big = type === 1 || type === 3 || type === 4, z = Math.floor(i / 6), special4 = rnd(z * 7 + side) < (big ? .75 : .4);
    const block = Math.floor(a / 36); // Sondergebäude wechseln der Reihe nach, damit sich nichts doppelt
    if (special4 && i % 6 === 0 && !(i * 6 - station(k) > -46 && i * 6 - station(k) < 2) && free(side * 18, 6)) {
      const list = big ? BIG : SMALL;
      landmark(a, side, list[Math.abs(block + k * 3 + (side > 0 ? 0 : 7)) % list.length]);
    }
    if (big && i % 4 === 0 && free(side * 50 + shift, 6)) { // dritte Häuserreihe in größeren Städten
      const q = rnd(i + side * 9);
      house(a, 11, side > 0 ? 47 + shift : -55, side > 0 ? 55 + shift : -47, 9 + q * 12, ['#d7ccc8', '#bcaaa4', '#b0bec5', '#ffccbc'][Math.floor(q * 4)], '#546e7a', true);
    }
    if (i % 2) return;
    [0, 1].forEach(row => {
      if (row === 0 && special4 && i % 6 < 4) return;
      if (row === 0 && m > -24 && m < 2) return; // Platz für den Zugang
      const q = rnd(i * 5 + row + side), lo = row ? 30.6 + shift : 14, o1 = side > 0 ? lo : -lo - 7, o2 = o1 + 7;
      if (!free((o1 + o2) / 2, 6)) return;
      const h = [3.4 + q, 6 + q * 4, 3.4 + q, 11 + q * 14, 7 + q * 3, 5 + q * 2][type];
      const color = [['#f3e5ab','#eceff1','#ffccbc'], ['#bc6c4f','#d7ccc8','#ffe0b2'], ['#a1887f','#efebe9','#8d6e63'], ['#90a4ae','#b3cde0','#cfd8dc'], ['#ef9a9a','#fff59d','#a5d6a7'], ['#9e9e9e','#b0785c','#78909c']][type][Math.floor(q * 3)];
      const flat = type === 3 || type === 5;
      house(a, 9, o1, o2, big && !row ? Math.min(h, 7 + q * 4) : h, color, flat ? '#546e7a' : type === 2 ? '#6d4c41' : '#a5422f', flat, row ? (side > 0 ? o1 : o2) : (side > 0 ? o2 : o1));
      if (row === 0 && type < 3) { cyl(a + 10.5, side * 18, .9, -.3, .9, '#4c8c3a', .6, 6); } // Gartenbusch
    });
  });
}
// Zugang mit Treppen und Überdachung am Gegengleis
function stationExtras(i, a, k) {
  const m = a - station(k);
  if (m >= -12 && m < -6) (hasSiding(k) ? [[-11.9, -1, -23]] : [[7.5, 1, 23], [-11.9, -1, -23]]).forEach(([edge, dir, end]) => {
    strip(a + 1, a + 5, edge, end, -.17, '#b9b2a4');
    for (let n = 0; n < 4; n++) box(a + 1.2, a + 4.8, edge + dir * n * .55, edge + dir * (n + 1) * .55, -.2, .9 - n * .28, '#a9a39a');
    [a + 1.2, a + 4.8].forEach(s => { line(P(s, edge, 1.9), P(s, edge + dir * 2.3, .8), '#37474f', .1); line(P(s, edge + dir * 2.3, -.2), P(s, edge + dir * 2.3, .8), '#37474f', .1); });
    box(a + .6, a + .8, edge + dir * 2.6, edge + dir * 3.4, -.2, 2.6, '#1f4e8c'); label(P(a + .6, edge + dir * 3, 1.9), 'Bahn', .3, '#ffffff');
  });
  if (hasSiding(k) && m >= -12 && m < -6) { // Steg hoch über Oberleitungshöhe
    box(a + 2, a + 4.4, 5, 15, 5.9, 6.2, '#78909c');
    [2, 4.4].forEach(d => line(P(a + d, 5, 7.2), P(a + d, 15, 7.2), '#37474f', .1));
    [5.4, 14.4].forEach(o => line(P(a + 3.2, o, o < 8 ? .9 : -.2), P(a + 3.2, o, 5.9), '#546e7a', .35));
    [[5, 6.6, .9], [13.4, 15, -.2]].forEach(([o1, o2, ground]) => {
      for (let n = 0; n < 10; n++) box(a - 7 + n * .9, a - 6.1 + n * .9, o1, o2, ground + n * (6.2 - ground) / 10 - .15, ground + (n + 1) * (6.2 - ground) / 10, '#a9a39a');
    });
    strip(a + 1, a + 5, 15, 23, -.17, '#b9b2a4'); box(a + .6, a + .8, 16, 16.8, -.2, 2.6, '#1f4e8c'); label(P(a + .5, 16.4, 1.9), 'Bahn', .3, '#ffffff');
  }
  if (m >= -48 && m < -12) {
    if (i % 2 === 0) line(P(a, -10.8, .9), P(a, -10.8, 4.2), '#455a64', .18);
    strip(a, a + 6, -11.7, -8, 4.25, ['#b71c1c','#37474f','#4e342e','#607d8b'][k % 4]); wall(a, a + 6, -8, 4, 4.3, '#eceff1');
  }
  if (m >= -54 && m < -6 && i % 2) { person(a + 2, 5.6 + rnd(i) * 1.2, i, .92); if (rnd(i + 4) < .5) person(a + 4, -9.6, i + 9, .92); }
}
function nameBoard(s, o, text, color) {
  const rows = text.length > 13 && text.includes(' ') ? text.split(' ') : [text];
  const width = limit(Math.max(...rows.map(t => t.length)) * .24 + .6, 2.6, 4.4), top = rows.length > 1 ? 3.7 : 3.15;
  [-width * .35, width * .35].forEach(d => line(P(s, o + d, .9), P(s, o + d, 2.25), '#555555', .12));
  face(s, o - width / 2, o + width / 2, 2.2, top, color);
  rows.forEach((t, n) => label(P(s - .25, o, 2.45 + (rows.length - 1 - n) * .62), t, .5, '#ffffff', width - .25));
}
const isTown = a => { const k = Math.max(0, Math.round((a - station(0) + 30) / GAP)); return Math.abs(a - station(k) + 30) < (k <= 1 ? 460 : 200); };
const townNear = (a, d) => isTown(a - d) || isTown(a + d) || isTown(a - d / 2) || isTown(a + d / 2);
function outskirts(a) {
  const j = sectionOf(a), byAlt = j >= 0 && hasAlt(j) && a - station(j) > 225 && a - station(j) < 715;
  [1, -1].forEach(side => {
    const street = side * 26 + (side > 0 && byAlt ? 18 : 0);
    if (depotZone(a) && depotSide(j) === side) return;
    if (townNear(a, 36)) {
      strip(a, a + 6, street - 3.6, street + 3.6, -.22, '#c4beb2'); strip(a, a + 6, street - 2.4, street + 2.4, -.2, '#4d5055');
      if (!townNear(a - 6, 36) || !townNear(a + 6, 36)) { cyl(a + 3, street, 5.4, -.23, -.19, '#c4beb2', 0, 14); cyl(a + 3, street, 4.2, -.18, -.14, '#4d5055', 0, 14); }
    }
  });
}
// ---------- Streckennetz und Karte (Koordinaten 0..100 x 0..64) ----------
const N = (n, x, y, t, extra) => ({n, x, y, t, ...extra});
const NODES = [N('Ackerstadt Hbf',20,34,3,{siding:1}), N('Ackerstadt Ostbahnhof',28,34,4), N('Weizenfeld',34,22,2,{depot:-1}), N('Lindental',36,46,0,{siding:1}),
  N('Mühlenbach',46,32,1,{siding:1}), N('Steinbrück',46,14,4), N('Rosenfeld',22,56,0,{depot:1}), N('Seeblick',42,58,0), N('Birkenau',58,46,1,{depot:1}),
  N('Tannenrode',60,22,0), N('Silberbach',72,34,1,{siding:1}), N('Hochalm',78,8,0), N('Kornheim',74,56,2,{depot:-1}), N('SRB-Werke',90,44,5,{depot:1}),
  N('Falkenried',94,22,4), N('Altenmarkt',10,16,1,{siding:1}),
  N('Altwasser',112,10,0), N('Eisenberg',114,32,5,{depot:1}), N('Lerchenfeld',106,60,2), N('Grünberg',128,50,1,{siding:1}),
  N('Tannhof',18,76,0), N('Weidenau',44,78,4), N('Brombach',70,76,0,{depot:-1}), N('Kranichsee',94,80,1,{siding:1}), N('Neuhafen',130,80,3,{siding:1}), N('Quellingen',134,18,4)];
const EDGES = '0-1 1-2 1-3 1-4 0-15 15-2 0-6 2-5 5-9 4-5 4-9 4-8 3-7 6-7 7-8 3-4 8-10 9-10 9-11 11-14 10-13 10-14 8-12 12-13 13-14 14-16 16-25 14-17 13-17 17-25 13-18 17-19 18-19 25-19 6-20 20-21 7-21 21-22 8-22 22-12 22-23 12-23 18-23 23-24 19-24'.split(' ').map(e => e.split('-').map(Number));
const RIVERS = {Welfin: [[54,0],[52,12],[54,28],[50,38],[52,52],[62,64]], Seidel: [[0,44],[14,47],[30,52],[34,64],[30,92]], Revel: [[120,0],[119,22],[122,42],[115,66],[118,92]]};
const PEAKS = [[70,9,8],[84,28,7],[66,4,6],[105,19,7],[8,70,8]], HILLS = [[30,12,9],[14,50,8],[66,52,8],[42,40,6],[58,68,8],[122,70,7]], WOODS = [[32,60,9],[63,31,7],[82,52,9],[14,24,7],[31,80,9],[101,68,8],[126,34,7]];
const segDist = (p, a, b) => { const dx = b[0]-a[0], dy = b[1]-a[1], t = Math.max(0, Math.min(1, ((p[0]-a[0])*dx + (p[1]-a[1])*dy) / (dx*dx + dy*dy))); return Math.hypot(a[0]+t*dx-p[0], a[1]+t*dy-p[1]); };
const turn2 = (a, b, c) => (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
const crosses = (a, b, c, d) => turn2(a,b,c) * turn2(a,b,d) < 0 && turn2(c,d,a) * turn2(c,d,b) < 0;
function edgeInfo(i, j) {
  const a = [NODES[i].x, NODES[i].y], b = [NODES[j].x, NODES[j].y], near = (list, f) => list.some(c => segDist(c, a, b) < c[2] * f);
  const river = Object.keys(RIVERS).find(n => RIVERS[n].slice(1).some((q, m) => crosses(a, b, RIVERS[n][m], q))) || null;
  const tunnel = !river && near(PEAKS, 1);
  return {river, tunnel, mountain: near(PEAKS, 2.2), hill: !river && !tunnel && near(HILLS, 1), forest: near(WOODS, 1)};
}
const route = [0, 1]; // feststehender Fahrweg; weiter vorne wird erst kurz vorher festgelegt
let pickId = null, showMap = false;
const cache = new Map();
function options(r) { // Nachbarorte, von links nach rechts
  const last = r[r.length-1], prev = r[r.length-2], L = NODES[last], P0 = NODES[prev];
  let list = EDGES.filter(e => e.includes(last)).map(e => e[0] === last ? e[1] : e[0]).filter(n => n !== prev);
  if (!list.length) list = [prev];
  const head = Math.atan2(L.y - P0.y, L.x - P0.x);
  const angle = n => { const d = Math.atan2(NODES[n].y - L.y, NODES[n].x - L.x) - head; return Math.atan2(Math.sin(d), Math.cos(d)); };
  return list.sort((a, b) => angle(a) - angle(b)).map(n => ({n, angle: angle(n)}));
}
const straight = o => o.reduce((a, b) => Math.abs(b.angle) < Math.abs(a.angle) ? b : a).n;
function nextNode(r) { const o = options(r); return r.length === route.length && o.some(x => x.n === pickId) ? pickId : straight(o); }
function nodeAt(k) {
  if (k < route.length) return route[Math.max(0, k)];
  let n = cache.get('n' + k); // zwischenspeichern, das wird sehr oft gebraucht
  if (n === undefined) { const r = route.slice(); while (r.length <= k && r.length < route.length + 6) r.push(nextNode(r)); cache.set('n' + k, n = r[r.length-1]); }
  return n;
}
const nodeOf = k => NODES[nodeAt(k)];
function feat(k) {
  let f = cache.get(k);
  if (!f) { f = k < 0 ? {} : edgeInfo(nodeAt(k), nodeAt(k + 1)); if (k >= 0 && NODES[nodeAt(k)].depot) f = {mountain: f.mountain, forest: false}; cache.set(k, f); }
  return f;
}
function lockRoute() { while (pos > station(route.length - 1) + FORK) { const k = route.length - 1; forks[k] = forkInfo(k); route.push(forks[k].chosen); pickId = null; cache.clear(); } }
function choose(n) { pickId = n; cache.clear(); msg = `Weiche gestellt: Richtung ${NODES[n].n}`; }
const forks = {}; // gestellte Richtungsweichen, je Bahnhof
const FORK = 100; // Meter hinter dem Bahnhof
const forkInfo = k => forks[k] || (k === route.length - 1 ? {options: options(route).map(o => o.n), chosen: nextNode(route)} : null);
// Abzweigende Gleise der nicht gewählten Richtungen
function stubs(a) {
  const k = sectionOf(a), f = k >= 0 && forkInfo(k), from = station(k) + FORK;
  if (!f || a + 6 <= from || a >= from + 290) return [];
  const at = f.options.indexOf(f.chosen);
  return f.options.map((n, i) => i - at).filter(d => d && !(hasDepot(k) && Math.sign(d) === depotSide(k)))
    .map(d => s => Math.sign(d) * (55 + 30 * Math.abs(d)) * limit((s - from) / 290, 0, 1) ** 2);
}
const hillAt = s => { const k = Math.floor((s - 500) / 900), m = s - 500 - k * 900; return m > 150 && m < 750 && feat(k).hill ? 9 * Math.sin(Math.PI * (m - 150) / 600) ** 2 : 0; };
const inTunnel = s => { const k = sectionOf(s), m = s - station(k); return feat(k).tunnel && m > 285 && m < 570; };
// Tunnel, Berge, Windräder und Burgruine entlang der Strecke
function landscape(i, a) {
  const k = sectionOf(a), m = a - station(k), f = feat(k), rock = '#6f7d5c';
  if (f.tunnel && m >= 300 && m < 540) {
    [-8, 4.6].forEach(o => wall(a, a + 6, o, -.3, 7.6, '#6b6660'));
    strip(a, a + 6, -8, 4.6, 7.6, '#4c4945'); strip(a, a + 6, -8, 4.6, -.18, '#5a554e');
    if (i % 3 === 0) box(a, a + .8, -2.6, -2, 7.3, 7.55, '#ffe9a0');
    const shape = [[-70,-.3],[-30,13],[-8,17],[5,16],[30,11],[66,-.3]];
    shape.slice(1).forEach(([o, h], n) => { const [o0, h0] = shape[n]; poly([P(a,o0,h0), P(a+6,o0,h0), P(a+6,o,h), P(a,o,h)], n % 2 ? rock : '#7b8a64'); });
    [[m < 306, a], [m >= 534, a + 6]].forEach(([end, z]) => { if (!end) return;
      poly([P(z,-70,-.3), P(z,-30,13), P(z,-8,17), P(z,-8,-.3)], '#8b857b'); poly([P(z,4.6,-.3), P(z,4.6,16), P(z,30,11), P(z,66,-.3)], '#8b857b');
      face(z, -8, 4.6, 7.6, 16, '#8b857b'); face(z + (z === a ? -.05 : .05), -8.6, 5.2, 7.4, 8.3, '#d5cfc2');
    });
  }
  if (f.mountain && m > 60 && m < 840 && i % 8 === 0) [-1, 1].forEach(side => {
    const r = rnd(i + side * 5), o = side * (110 + r * 60), h = 30 + r * 30;
    cyl(a, o, 55, -1, h, '#7d8678', 0, 7); cyl(a, o, 55 * .3, h * .7 - .3, h + .4, '#f4f7fa', 0, 7);
  });
  if (f.hill && i % 22 === 0) { const o = (i % 44 ? 1 : -1) * 55, spin = performance.now() / 900;
    cyl(a, o, .9, -.3, 24, '#eceff1', .45, 6);
    [0, 1, 2].forEach(n => line(P(a - .6, o, 24), P(a - .6, o + 10 * Math.cos(spin + n * 2.09), 24 + 10 * Math.sin(spin + n * 2.09)), '#fafafa', .7));
  }
  if (f.hill && i === Math.floor((station(k) + 450) / 6)) { [0, 9].forEach(d => cyl(a + d, -40, 3, -.3, 13 - d / 3, '#9a9186', 3, 8)); box(a, a + 9, -41, -39, -.3, 7, '#8d8478'); }
}
// Karte: klein in der Ecke, mit M groß
function drawMap() {
  const big = showMap, w = big ? Math.min(W * .94, (H * .92) * 140 / 92) : Math.min(250, W * .32), h = w * 92 / 140;
  const x0 = big ? (W - w) / 2 : W - w - 10, y0 = big ? (H - h) / 2 : H - h - 10, u = w / 140;
  const X0 = x => x0 + x * u, Y0 = y => y0 + y * u;
  const blob = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(X0(x), Y0(y), r * u, r * u * .75, 0, 0, 7); g.fill(); };
  const path = (pts, c, width, dash = []) => { g.strokeStyle = c; g.lineWidth = width; g.setLineDash(dash); g.beginPath(); pts.forEach(([x, y], n) => n ? g.lineTo(X0(x), Y0(y)) : g.moveTo(X0(x), Y0(y))); g.stroke(); g.setLineDash([]); };
  const text = (t, x, y, size, c = '#1b2a1e') => { g.font = `bold ${size}px system-ui`; g.textAlign = 'center'; g.fillStyle = c; g.fillText(t, x, y); g.textAlign = 'left'; };
  g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
  g.fillStyle = '#e6edd2'; g.fillRect(x0, y0, w, h);
  HILLS.forEach(([x, y, r]) => { blob(x, y, r, '#d9d3a6'); blob(x, y, r * .55, '#cbbf8c'); });
  WOODS.forEach(([x, y, r]) => blob(x, y, r, 'rgba(60,130,60,.45)'));
  blob(49, 57, 5, '#7ec3e8'); blob(108, 87, 6, '#7ec3e8');
  Object.entries(RIVERS).forEach(([n, pts]) => { path(pts, '#4ba3d8', u * 1.2); if (big) text(n, X0(pts[1][0] + 3), Y0(pts[1][1]), u * 2, '#1f6f9f'); });
  PEAKS.forEach(([x, y, r]) => [[1, '#9a9488'], [.35, '#ffffff']].forEach(([f, c]) => { g.fillStyle = c; g.beginPath(); g.moveTo(X0(x - r * f), Y0(y - r * .7 + r * 1.3 * f)); g.lineTo(X0(x), Y0(y - r * .7)); g.lineTo(X0(x + r * f), Y0(y - r * .7 + r * 1.3 * f)); g.fill(); }));
  const pt = n => [NODES[n].x, NODES[n].y];
  EDGES.forEach(([a, b]) => { const f = edgeInfo(a, b); path([pt(a), pt(b)], f.tunnel ? '#222' : '#777', big ? u * .6 : 1.2, f.tunnel ? [u, u * .7] : []); });
  const k = Math.max(0, sectionOf(pos)), t = limit((pos - station(k)) / GAP, 0, 1), a = pt(nodeAt(k)), b = pt(nodeAt(k + 1));
  path([a, b, pt(nodeAt(k + 2))], '#d32f2f', big ? u * .9 : 2);
  const fork = options(route);
  NODES.forEach((n, id) => {
    g.fillStyle = n.depot ? '#37474f' : '#fff'; g.strokeStyle = '#222'; g.lineWidth = 1.5;
    const r = big ? u * (n.t === 3 ? 1.5 : 1) : 2.5;
    g.beginPath(); n.depot ? g.rect(X0(n.x) - r, Y0(n.y) - r, 2 * r, 2 * r) : g.arc(X0(n.x), Y0(n.y), r, 0, 7); g.fill(); g.stroke();
    if (fork.some(o => o.n === id)) { g.strokeStyle = id === nextNode(route) ? '#d32f2f' : '#f9a825'; g.lineWidth = 2.5; g.beginPath(); g.arc(X0(n.x), Y0(n.y), r + 4, 0, 7); g.stroke(); }
    if (big) text(n.n, X0(n.x), id === 0 ? Y0(n.y) + r + u * 2.2 : Y0(n.y) - r - u * .8, u * 1.7);
  });
  blob(a[0] + (b[0] - a[0]) * (pos < station(0) ? 0 : t), a[1] + (b[1] - a[1]) * (pos < station(0) ? 0 : t), big ? 1.3 : 2.4, '#d32f2f');
  if (big) {
    text('N', X0(5), Y0(8), u * 2.8); path([[5, 15], [5, 10], [4, 12]], '#222', 2);
    text('⚫ Bahnhof   ■ Depot   ▲ Berge   ┅ Tunnel   ～ Fluss   grün Wald   braun Anhöhe', X0(70), Y0(90), u * 2);
    text('SRB Streckennetz · Ziele stellst du an der Weiche (M schließt)', X0(70), Y0(3.4), u * 2.4);
  }
  g.restore();
  g.strokeStyle = '#263238'; g.lineWidth = 2; g.strokeRect(x0, y0, w, h);
}
function scenery() {
  const first = Math.floor(cam.z / 6) - (front && chase ? 68 : 6);
  if (chase) car(pos - 24, 0, false, lane);
  others.forEach(o => { if (Math.abs(o.s - cam.z) < 420) car(o.s, -4.6, true, undefined, o.wait); });
  for (let i = first + 70; i >= first - 1; i--) {
    const a = i * 6, b = a + 6.1;
    const k = Math.max(0, Math.round((a - station(0) + 30) / GAP)), type = k % 4;
    const inTown = Math.abs(a - station(k) + 30) < (k <= 1 ? 460 : 200);
    const m = ((a - station(0)) % GAP + GAP) % GAP, river = k % 2 === 0;
    const rf = feat(sectionOf(a)).river, wide = rf === 'Aller';
    const water = !!rf && m >= 430 && m < (wide ? 466 : 442);
    if (water) strip(a, b, -250, 250, -.3, i % 3 ? '#3f8fc4' : '#4a9bd0');
    else strip(a, b, -7.2, 2.5, -.3, '#7d7468');
    const woods = side => rnd(Math.floor(a / 240) * 2 + (side > 0 ? 1 : 0) + 4) < .5;
    if (!water) [-1, 1].forEach(side => ground(i, a, b, side, woods(side), inTown || townNear(a, 60)));
    else bridge(i, a, b, wide); // Brücke nur über Wasser
    if (!inTown && !water) outskirts(a);
    const extra = paths(a);
    extra.forEach(at => bed(a, at, water));
    strip(a, b, -7, 2.3, -.1, '#8d8378');
    [0, -4.6].forEach(t => {
      for (let s = a; s < a + 6; s += 1.5) strip(s, s + .5, t - 1.6, t + 1.6, 0, '#5d4534');
      [-.8, .72].forEach(o => strip(a, b, t + o, t + o + .12, .15, '#d5d9dc'));
    });
    if (inTown && !water && !nearCrossing(a, 28, 8) && !depotZone(a, 100, 580)) town(i, a, k <= 1 ? (Math.floor(a / 48) % 3 ? 3 : 4) : nodeOf(k).t, k);
    if (m >= 342 && m < 348 && !hasDepot(sectionOf(a)) && !feat(sectionOf(a)).mountain) overpass(a);
    const dk = Math.floor((a - station(0)) / GAP);
    if (hasDepot(dk)) depot(i, a);
    extra.forEach(at => track(a, at, water));
    branches(a);
    CROSSINGS.forEach(x => { if (!hasDepot(sectionOf(a)) && !inTunnel(a) && phase(a) >= x && phase(a) < x + 6) crossing(a + 3); });
    halt(i, a);
    stationExtras(i, a, k);
    landscape(i, a);
    platform(i, a, b, k, nodeOf(k).t === 3 ? 3 : nodeOf(k).t % 4);
    [k - 1, k].filter(n => n >= 0).flatMap(signals).forEach(g2 => { if (a <= g2.at && a + 6 > g2.at) signal(a, g2.color); });
    // Oberleitung: Fahrdrähte und Masten
    [0, -4.6].forEach(t => line(P(a, t, 5.5), P(a + 6, t, 5.5), '#37474f', .04));
    if (i % 5 === 0 && !nearCrossing(a, 6, 6) && !(depotZone(a, 145, 565) && depotSide(sectionOf(a)) < 0)) {
      line(P(a, -7.3, -.3), P(a, -7.3, 7), '#607d8b', .28);
      line(P(a, -7.3, 6.2), P(a, .4, 6.2), '#607d8b', .1);
      line(P(a, -7.3, 7), P(a, -2, 6.2), '#607d8b', .06);
      [0, -4.6].forEach(t => line(P(a, t, 6.2), P(a, t, 5.5), '#455a64', .05));
    }
  }
  flush();
}
function update(dt) {
  const hk = haltAhead(), target = hk === null ? station(next) - 4 : station(hk) + 596, dist = target - pos;
  if (auto) lever = doors > 0 ? -1 : Math.max(-1, Math.min(1, (Math.min(30, Math.sqrt(Math.max(0, dist) * 1.1)) + .2 - v) * .8));
  v = Math.max(0, Math.min(44, v + (lever * (lever > 0 ? 1.1 : 1.6) - .002 * v) * dt));
  if (radio && (radio.t -= dt) <= 0) { faults[radio.at] = false; radio = null; msg = 'Funk: Störung behoben, Signal ist wieder an'; }
  const ahead2 = signalsAhead();
  lockRoute();
  if (doors <= 0) v = Math.max(0, v - (E(pos + 10) - E(pos - 10)) / 20 * 3 * dt); // Steigung und Gefälle
  win.querySelector('[data-a="radio"]').classList.toggle('on', ahead2.some(x => x.color === 'off' && x.at - pos < 400));
  const dj = inDepot(), dk = dj && dj.depot, rel = dj ? pos - station(dk) : 0;
  if (!defect && !dj && pos > nextFault) { defect = FAULTS[Math.floor(Math.random() * FAULTS.length)]; playTone(440, .3); playTone(330, .4, .3); }
  if (defect && !dj) msg = `${defect} defekt: ${ahead() && ahead().depot !== undefined ? 'jetzt Depot wählen!' : 'nächstes Depot anfahren'}`;
  if (dj && defect && rel < 399) {
    ahead2.push({at: station(dk) + 396, color: 'depot'}); ahead2.sort((a, b) => a.at - b.at);
    if (rel >= 340 && v < .5) {
      repair = repair || 7; repair -= dt; v = 0; msg = `Werkstatt repariert ${defect} … ${Math.ceil(repair)} s`;
      if (repair <= 0) { defect = null; repair = 0; nextFault = pos + 1500 + Math.random() * 1500; msg = 'Repariert! Fahre hinten aus der Halle heraus'; playSound('success'); }
      return;
    }
  }
  // vor dem linken Depot: erst kreuzen, wenn das Gegengleis frei ist
  const cross = around(pos).find(j => j.depot !== undefined && choice[j.id] < 0 && j.from - 10 >= pos - .5);
  if (cross && occupied(cross)) { ahead2.push({at: cross.from - 10, color: 'red'}); ahead2.sort((a, b) => a.at - b.at); }
  const stop = !(doors > 0) && ahead2.find(x => ['red', 'off', 'depot'].includes(x.color));
  if (stop) {
    const limitV = Math.sqrt(Math.max(0, (stop.color === 'depot' ? 2 : 4.4) * (stop.at - pos - 2)));
    if (v >= limitV) {
      v = limitV; lever = Math.min(lever, 0);
      msg = stop.color === 'depot' ? 'In der Halle anhalten' : stop.color === 'red' ? 'Signal rot: Gegengleis belegt, bitte warten' : radio ? 'Funk läuft …' : 'Signal gestört! Funk (R) drücken';
    }
  }
  if (doors > 0) {
    v = 0; doors -= dt;
    if (doors <= 0) { if (halting) halting = false; else next++; msg = 'Abfahrt! Nächster Halt: ' + name(next); if (!auto) lever = 0; }
    return;
  }
  pos += v * dt;
  if (v < .4 && dist < 16 && dist > -9) {
    const p = Math.max(10, Math.round(100 - Math.abs(dist) * 6));
    points += p; doors = 5; v = 0; lever = 0; if (hk !== null) { halted.add(hk); halting = true; } msg = `${hk === null ? name(next) : haltName(hk)}: Türen offen, +${p} Punkte`; playTone(880, .15); playTone(660, .25, .18);
  } else if (dist < -9) { if (hk === null) { msg = name(next) + ' verpasst!'; next++; } else { msg = haltName(hk) + ' verpasst!'; halted.add(hk); } }
}
// Kamera: ziehen zum Umschauen, Mausrad für den Abstand, Doppelklick setzt zurück
const home = () => ({x: 0, y: 8, dist: 46, yaw: 0});
let look = home(), grab = null, front = false, cut = false;
const soft = {rel: -7, high: 8, turn: 0, back: 46};
const limit = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
cv.style.touchAction = 'none'; cv.style.cursor = 'grab';
cv.addEventListener('pointerdown', e => { grab = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', e => {
  if (!grab) return;
  const dx = e.clientX - grab[0], dy = e.clientY - grab[1]; grab = [e.clientX, e.clientY];
  if (chase) { look.x = limit(look.x - dx * .06, -13, 20); look.y = limit(look.y + dy * .05, 4, 18); }
  else look.yaw = limit(look.yaw - dx * .003, -.6, .6);
});
['pointerup', 'pointercancel'].forEach(n => cv.addEventListener(n, () => grab = null));
cv.addEventListener('wheel', e => { e.preventDefault(); look.dist = limit(look.dist + Math.sign(e.deltaY) * 3, 32, 75); }, {passive: false});
cv.addEventListener('dblclick', () => look = home());
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (t - last) / 1000 || 0); last = t;
  if (win.classList.contains('hidden')) return;
  update(dt);
  others.forEach((o, n) => {
    o.cur ??= o.v;
    let k = Math.floor((o.s - station(0) + 43) / GAP);
    if (k === o.served) k--;
    let dist = k >= 0 ? o.s - (station(k) - 42) : 1e9;
    if (o.wait > 0) { o.wait -= dt; o.cur = 0; }
    else {
      if (dist < 1) { o.wait = 6; o.served = k; o.cur = 0; }
      around(o.s).forEach(j => { // warten, solange unser Zug auf das Gegengleis fährt
        if (choice[j.id] < 0 && pos > j.from - 19 && pos - 24 < j.to && o.s >= j.to + 25) dist = Math.min(dist, o.s - j.to - 26);
      });
      others.forEach(q => { if (q !== o && q.s < o.s) dist = Math.min(dist, o.s - q.s - 34); });
      if (!(o.wait > 0)) {
        o.cur = Math.min(o.cur + 1.2 * dt, o.v, dist > .5 ? Math.sqrt(1.6 * dist) + .4 : 0);
        o.s -= o.cur * dt;
      }
    }
    if (o.s < pos - 120) Object.assign(o, {s: pos + 450 + Math.random() * 600 + n * 250, served: null, wait: 0, cur: o.v});
  });
  W = cv.clientWidth; H = cv.clientHeight; F = Math.max(W, H) * .75;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const dj = inDepot(), inHall = inTunnel(pos) || (dj && pos > station(dj.depot) + 300 && pos < station(dj.depot) + 432);
  soft.back += ((inHall ? 33 : look.dist) - soft.back) * Math.min(1, dt * 2);
  const ahead4 = chase && front, back = chase ? soft.back : -.5, z = ahead4 ? pos + back * .65 : pos - back;
  const onSiding = lane(pos) > 4 && lane(pos) < 12; // zwischen Bahnsteig und Bahnhofsgebäude ist wenig Platz
  const away = onSiding ? 1.5 : lane(pos) < -2 ? 7 : -7; // auf dem Überholgleis weg vom Bahnsteig
  const rel = chase && !inHall ? (onSiding ? limit(away + look.x, -1, 2.5) : away + look.x + Math.sin(t / 3700) * .8) : 0, high = !chase ? 3 : inHall ? 4.9 : look.y + Math.sin(t / 5100) * .3;
  const turn = Math.atan((X(z + 40) + lane(z + 40) - X(z) - lane(z)) / 40) + look.yaw + (ahead4 ? Math.PI + Math.atan(rel / (back * .65)) * .8 : chase ? Math.atan(-rel / back) * .6 : 0);
  if (cut) { soft.rel = rel; soft.high = high; soft.turn = turn; cut = false; } // beim Umschalten hart schneiden
  const ease = Math.min(1, dt * 2.5);
  soft.rel += (rel - soft.rel) * ease; soft.high += (high - soft.high) * ease; soft.turn += (turn - soft.turn) * ease * 1.6;
  const m = ((z - station(0)) % GAP + GAP) % GAP;
  if (chase && m > 300 && m < 356) soft.high += (Math.min(soft.high, 6) - soft.high) * Math.min(1, dt * 6); // unter Brücken abtauchen
  const x = X(z) + lane(z) + soft.rel;
  cam = {x, y: E(z) + soft.high, z, off: x - X(z), c: Math.cos(soft.turn), s: Math.sin(soft.turn)};
  const sky = g.createLinearGradient(0, 0, 0, H * .45);
  sky.addColorStop(0, '#6fb1e8'); sky.addColorStop(1, '#e3f2fd');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  g.fillStyle = '#679d40'; g.fillRect(0, H * .42, W, H);
  scenery();
  if (!chase) { // Führerstand
    g.fillStyle = '#b71c1c'; g.fillRect(0, H - 50, W, 50); g.fillRect(0, 0, 14, H); g.fillRect(W - 14, 0, 14, H);
    g.fillStyle = '#fff'; g.font = 'bold 26px system-ui'; g.fillText('SRB', W / 2 - 26, H - 16);
  }
  g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(10, 10, Math.min(W - 20, 420), 100);
  g.fillStyle = '#fff'; g.font = 'bold 22px system-ui'; g.fillText(Math.round(v * 3.6) + ' km/h', 20, 36);
  g.font = '13px system-ui';
  g.fillText(`Hebel ${Math.round(lever * 100)} % · Punkte ${points}${auto ? ' · Autopilot' : ''}`, 20, 55);
  const hh = haltAhead();
  g.fillText(`Nächster Halt: ${hh === null ? name(next) : haltName(hh)} in ${Math.max(0, Math.round((hh === null ? station(next) - 4 : station(hh) + 596) - pos))} m`, 20, 71);
  g.fillText(msg, 20, 87);
  const lastN = route[route.length-1], f = feat(Math.max(0, sectionOf(pos)));
  g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(10, 112, Math.min(W - 20, 420), 40); g.fillStyle = '#fff';
  g.fillText(`Richtungsweiche hinter ${NODES[lastN].n}: ${NODES[nextNode(route)].n}`, 18, 128, 400);
  g.fillText(['Abschnitt:', f.tunnel && 'Tunnel', f.mountain && 'Gebirge', f.hill && 'Anhöhe', f.river && `Fluss ${f.river}`, f.forest && 'Wald', !f.tunnel && !f.mountain && !f.hill && !f.river && !f.forest && 'Flachland'].filter(Boolean).join(' '), 18, 145);
  const blink = defect && performance.now() % 700 < 450;
  g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(W / 2 + 20, 10, 150, 34);
  g.beginPath(); g.arc(W / 2 + 40, 27, 10, 0, 7); g.fillStyle = blink ? '#ff2a1f' : defect ? '#7a1b16' : '#3a3f44'; g.fill();
  g.fillStyle = '#fff'; g.fillText(defect ? 'DEFEKT' : 'Zug in Ordnung', W / 2 + 58, 32);
  const j = ahead();
  if (j) g.fillText(`Weiche in ${Math.round(j.from - pos)} m: ` + j.options.map(o => { const t = j.fork ? NODES[o].n : LABEL[o]; return o === (j.fork ? nextNode(route) : choice[j.id] || 0) ? `[${t}]` : t; }).join(' · '), 20, 103);
  drawMap(); // ganz zum Schluss, damit die Karte über allen Anzeigen liegt
}
requestAnimationFrame(frame);

function action(a) {
  if (a === 'up' || a === 'down') { auto = false; lever = Math.max(-1, Math.min(1, lever + (a === 'up' ? .25 : -.25))); }
  else if (a === 'stop') { auto = false; lever = -1; }
  else if (a === 'left' || a === 'right') {
    const j = ahead();
    if (j && j.fork) { const n = j.options.indexOf(nextNode(route)) + (a === 'left' ? -1 : 1); choose(j.options[limit(n, 0, j.options.length - 1)]); }
    else if (j) { const n = j.options.indexOf(choice[j.id] || 0) + (a === 'left' ? -1 : 1); choice[j.id] = j.options[Math.max(0, Math.min(j.options.length - 1, n))]; }
  }
  else if (a === 'radio') {
    const off = signalsAhead().find(x => x.color === 'off' && x.at - pos < 400);
    if (off) { radio = {at: off.at, t: 2}; msg = 'Funk läuft …'; playTone(1200, .08); playTone(900, .08, .15); }
    else msg = 'Funk: kein gestörtes Signal voraus';
  }
  else if (a === 'map') showMap = !showMap;
  else if (a === 'auto') auto = !auto;
  else if (a === 'cam') { // Außen hinten → Führerstand → Außen von vorne
    if (!chase) { chase = true; front = true; } else if (front) front = false; else chase = false;
    look = home(); cut = true; msg = 'Kamera: ' + (!chase ? 'Führerstand' : front ? 'von vorne' : 'von hinten');
  }
  else if (a === 'horn') { playTone(311, .9); playTone(370, .9); }
  win.querySelector('[data-a="auto"]').classList.toggle('on', auto);
}
win.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { action(b.dataset.a); b.blur(); });
document.addEventListener('keydown', e => {
  if (win.classList.contains('hidden') || +win.style.zIndex !== zIndex || e.ctrlKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const a = {arrowup:'up', w:'up', arrowdown:'down', s:'down', ' ':'stop', f:'auto', c:'cam', h:'horn', r:'radio', m:'map', arrowleft:'left', a:'left', arrowright:'right', d:'right'}[e.key.toLowerCase()];
  if (a) { e.preventDefault(); action(a); }
});

// ---------- Einbindung ----------
const icon = el(`<div class="icon" data-win="win-train" onclick="handleIconClick(event,'win-train')"><span class="emoji">🚆</span><span class="label">SRB Zugsimulator</span></div>`);
$('#desktop').insertBefore(icon, $('#desktop [data-win="win-music"]'));
const item = el(`<div class="menu-item" onclick="openWindow('win-train'); toggleStartMenu()"><span class="emoji">🚆</span> <span>SRB Zugsimulator</span></div>`);
const place = () => $('#startMenu').insertBefore(item, $('#startMenu').querySelectorAll('h3')[1]);
place();
const tb = el(`<div class="taskbar-app" id="tb-train" title="SRB Zugsimulator" onclick="toggleWindow('win-train')">🚆</div>`);
$('#taskbar').insertBefore(tb, $('#tb-music'));
const oLang = applyLanguage;
applyLanguage = () => { item.remove(); oLang(); place(); };
const oBar = updateTaskbar;
updateTaskbar = () => { oBar(); tb.classList.toggle('open', !win.classList.contains('hidden')); };
const oDesk = showDesktop;
showDesktop = () => { oDesk(); if (!win.classList.contains('hidden')) minimize('win-train'); };
})();