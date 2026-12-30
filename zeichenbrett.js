// AckerOS Zeichenbrett (2D + 3D). Nach dem Haupt-<script> einbinden.
(() => {
const $ = s => document.querySelector(s);
const el = html => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; };
document.head.appendChild(el(`<style>
#win-board .window-body{padding:0;overflow:hidden}
.bd-bar{display:flex;flex-wrap:wrap;gap:4px;padding:6px;background:var(--bg);border-bottom:1px solid var(--green);align-items:center;user-select:none}
.bd-bar button,.bd-bar select{border:1px solid var(--green);background:var(--white);color:var(--text);border-radius:6px;padding:5px 8px;cursor:pointer;font-size:14px}
.bd-bar button:hover{background:var(--bg-dark)}
.bd-bar button.on{background:var(--green-accent);border-color:var(--green-deep);color:#fff}
.bd-bar input[type=color]{width:34px;height:30px;border:0;background:none}
.bd-bar input[type=range]{width:80px;accent-color:var(--green-accent)}
.bd-stage{flex:1;position:relative;min-height:0;overflow:hidden}
.bd-stage canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
.bd-stage textarea.bd-edit{position:absolute;margin:0;min-height:0;width:200px;height:90px;flex:none;z-index:6}
body.dark-windows .bd-bar{background:#333}
body.dark-windows .bd-bar button:not(.on),body.dark-windows .bd-bar select{background:#3a3a3a;color:#eee}
</style>`));

const TOOLS = [['select','↖️','Auswählen/Verschieben'],['pan','✋','Ansicht verschieben'],['pen','✏️','Stift'],['marker','🖍️','Textmarker'],['eraser','🧽','Radierer'],['rect','▭','Rechteck'],['ellipse','◯','Ellipse'],['line','╱','Linie'],['arrow','➜','Pfeil'],['text','🔤','Text'],['note','🗒️','Haftnotiz'],['rotate','🧊','3D drehen']];
const SOLIDS = {cube:'Würfel',pyramid:'Pyramide',sphere:'Kugel',cylinder:'Zylinder',cone:'Kegel',torus:'Torus'};
const btn = (a, icon, title) => `<button data-a="${a}" title="${title}">${icon}</button>`;
const win = el(`<div class="window hidden" id="win-board" style="top:50px;left:120px;width:860px;height:600px">
<div class="titlebar"><div class="title-left"><span class="title-icon">🎨</span><span>Zeichenbrett</span></div>
<div class="window-controls"><button class="btn-min" onclick="minimize('win-board')">─</button><button class="btn-max" onclick="maximize('win-board')">◻</button><button class="btn-close" onclick="closeWindow('win-board')">×</button></div></div>
<div class="window-body">
<div class="bd-bar">${TOOLS.map(t => `<button data-t="${t[0]}" title="${t[2]}">${t[1]}</button>`).join('')}
<select id="bdSolid" title="3D-Objekt einfügen"><option value="">＋ 3D</option>${Object.entries(SOLIDS).map(([k,v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
<div class="bd-bar">${['#2e7d32','#66bb6a','#000000','#ffffff','#e53935','#fb8c00','#fdd835','#1e88e5','#8e24aa','#ec407a'].map(c => `<button data-c="${c}" title="Farbe ${c}" style="background:${c};width:24px;height:24px;min-height:24px;padding:0;border-radius:50%"></button>`).join('')}<input type="color" id="bdColor" value="#2e7d32" title="Eigene Farbe"><input type="range" id="bdSize" min="1" max="24" value="4" title="Strichstärke">
${btn('img','🖼️','Bild')}${btn('undo','↶','Rückgängig')}${btn('redo','↷','Wiederholen')}${btn('dup','⧉','Duplizieren')}${btn('front','⤒','Nach vorne')}${btn('del','🗑️','Auswahl löschen')}${btn('fit','🎯','Ansicht zurücksetzen')}${btn('png','💾','Als PNG exportieren')}${btn('clear','🆕','Brett leeren')}
<input type="file" id="bdFile" accept="image/*" hidden></div>
<div class="bd-stage"><canvas></canvas></div></div>
<div class="resize-handle" onmousedown="startResize(event,'win-board')" ontouchstart="startResize(event,'win-board')"></div></div>`);
$('#desktopContainer').insertBefore(win, $('#startMenu'));
const bar = win.querySelector('.titlebar');
bar.addEventListener('mousedown', e => handleDragStart(e, bar));
bar.addEventListener('touchstart', e => handleDragStart(e, bar), {passive:false});
win.addEventListener('pointerdown', () => win.style.zIndex = ++zIndex);

const stage = win.querySelector('.bd-stage'), cv = stage.firstChild, ctx = cv.getContext('2d');
let items = [], view = {x:0,y:0,s:1}, tool = 'pen', sel = null, act = null, undo = [], redo = [], owner = null;
const pointers = new Map(), images = {};
const key = u => 'ackeros_board_' + u;
const color = () => $('#bdColor').value, size = () => +$('#bdSize').value;
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

function load() {
  const u = localStorage.getItem(STORAGE_CURRENT_USER);
  if (!u || u === owner) return;
  owner = u; items = safeJSON(key(u), []); undo = []; redo = []; sel = null;
}
function save() {
  if (!owner) return;
  try { localStorage.setItem(key(owner), JSON.stringify(items)); } catch { showToast('Speicherplatz voll!', 'error'); }
}
const snap = () => { undo.push(JSON.stringify(items)); if (undo.length > 30) undo.shift(); redo = []; };

// ---------- 3D ----------
function mesh(shape) {
  const v = [], f = [];
  const grid = (nu, nv, fn) => {
    const o = v.length;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) v.push(fn(i / nu, j / nv * 2 * Math.PI));
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = o + i * (nv + 1) + j, b = a + nv + 1; f.push([a, a+1, b+1, b]);
    }
  };
  if (shape === 'cube') {
    for (let i = 0; i < 8; i++) v.push([i&1?1:-1, i&2?1:-1, i&4?1:-1]);
    f.push([0,1,3,2],[4,5,7,6],[0,1,5,4],[2,3,7,6],[0,2,6,4],[1,3,7,5]);
  } else if (shape === 'pyramid') {
    v.push([-1,1,-1],[1,1,-1],[1,1,1],[-1,1,1],[0,-1.2,0]);
    f.push([0,1,2,3],[0,1,4],[1,2,4],[2,3,4],[3,0,4]);
  } else if (shape === 'sphere') grid(12, 20, (u,a) => [Math.sin(u*Math.PI)*Math.cos(a)*1.3, -Math.cos(u*Math.PI)*1.3, Math.sin(u*Math.PI)*Math.sin(a)*1.3]);
  else if (shape === 'torus') grid(28, 14, (u,a) => { const r = 1 + .45*Math.cos(a), p = u*2*Math.PI; return [r*Math.cos(p), .45*Math.sin(a), r*Math.sin(p)]; });
  else {
    const top = shape === 'cone' ? 0 : 1;
    [[0,-1.2],[top,-1.2],[1,1.2],[0,1.2]].reduce((p, q) => { grid(1, 24, (u,a) => { const r = p[0]+(q[0]-p[0])*u; return [r*Math.cos(a), p[1]+(q[1]-p[1])*u, r*Math.sin(a)]; }); return q; });
  }
  return {v, f};
}
const meshes = {};
function drawSolid(c, it) {
  const m = meshes[it.shape] || (meshes[it.shape] = mesh(it.shape));
  const k = Math.min(Math.abs(it.w), Math.abs(it.h)) / 3.6, cx = it.x + it.w/2, cy = it.y + it.h/2;
  const cX = Math.cos(it.rx), sX = Math.sin(it.rx), cY = Math.cos(it.ry), sY = Math.sin(it.ry);
  const p = m.v.map(([x,y,z]) => { const x1 = x*cY + z*sY, z1 = z*cY - x*sY; return [x1, y*cX - z1*sX, y*sX + z1*cX]; });
  const q = p.map(([x,y,z]) => { const s = k * 6 / (6 - z); return [cx + x*s, cy + y*s]; });
  m.f.map(f => ({f, z: f.reduce((a,i) => a + p[i][2], 0) / f.length})).sort((a,b) => a.z - b.z).forEach(({f}) => {
    const [a,b,d] = [p[f[0]], p[f[1]], p[f[f.length-1]]];
    const u = b.map((n,i) => n - a[i]), w = d.map((n,i) => n - a[i]);
    const n = [u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]];
    const light = Math.abs(n[2]*.8 + n[1]*.45 + n[0]*.25) / (Math.hypot(...n) || 1);
    c.beginPath(); f.forEach((i,j) => j ? c.lineTo(...q[i]) : c.moveTo(...q[i])); c.closePath();
    c.fillStyle = it.color; c.fill();
    c.fillStyle = `rgba(0,0,0,${Math.max(0, .6 - light*.6)})`; c.fill();
    c.strokeStyle = 'rgba(255,255,255,.3)'; c.lineWidth = 1; c.stroke();
  });
}

// ---------- Zeichnen ----------
function box(it) {
  if (it.type === 'path') {
    const xs = it.pts.map(p => p[0]), ys = it.pts.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys);
    return {x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y};
  }
  return {x: Math.min(it.x, it.x+it.w), y: Math.min(it.y, it.y+it.h), w: Math.abs(it.w), h: Math.abs(it.h)};
}
function lines(c, text, x, y, max) {
  text.split('\n').forEach(par => {
    let l = '';
    par.split(' ').forEach(word => {
      const t = l ? l + ' ' + word : word;
      if (l && c.measureText(t).width > max) { c.fillText(l, x, y); y += 22; l = word; } else l = t;
    });
    c.fillText(l, x, y); y += 22;
  });
}
function drawItem(c, it) {
  const {x,y,w,h} = it;
  c.save(); c.strokeStyle = c.fillStyle = it.color; c.lineWidth = it.lw; c.lineCap = c.lineJoin = 'round'; c.beginPath();
  if (it.type === 'path') {
    c.globalAlpha = it.alpha;
    it.pts.forEach((p,i) => i ? c.lineTo(...p) : c.moveTo(...p));
    if (it.pts.length === 1) c.lineTo(...it.pts[0]);
    c.stroke();
  } else if (it.type === 'rect') c.strokeRect(x,y,w,h);
  else if (it.type === 'ellipse') { c.ellipse(x+w/2, y+h/2, Math.abs(w/2), Math.abs(h/2), 0, 0, 7); c.stroke(); }
  else if (it.type === 'line' || it.type === 'arrow') {
    c.moveTo(x,y); c.lineTo(x+w,y+h);
    if (it.type === 'arrow') { const a = Math.atan2(h,w), l = 10 + it.lw*2; [-.5,.5].forEach(d => { c.moveTo(x+w,y+h); c.lineTo(x+w-l*Math.cos(a+d), y+h-l*Math.sin(a+d)); }); }
    c.stroke();
  } else if (it.type === 'solid') drawSolid(c, it);
  else if (it.type === 'img') {
    let im = images[it.src];
    if (!im) { im = images[it.src] = new Image(); im.onload = draw; im.src = it.src; }
    if (im.complete) c.drawImage(im, x,y,w,h);
  } else {
    if (it.type === 'note') { c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = 8; c.fillStyle = it.bg || '#fff59d'; c.fillRect(x,y,w,h); c.shadowBlur = 0; c.rect(x,y,w,h); c.clip(); const n = parseInt((it.bg || '#fff59d').slice(1), 16); c.fillStyle = (n >> 16) * .3 + (n >> 8 & 255) * .6 + (n & 255) * .1 > 140 ? '#1b3a1e' : '#fff'; }
    c.font = '18px "Segoe UI",system-ui,sans-serif'; c.textBaseline = 'top';
    lines(c, it.text, x+8, y+8, it.type === 'note' ? w-16 : 1e6);
  }
  c.restore();
}
function draw() {
  if (win.classList.contains('hidden')) return;
  load();
  const r = devicePixelRatio || 1, W = stage.clientWidth, H = stage.clientHeight;
  if (cv.width !== Math.round(W*r) || cv.height !== Math.round(H*r)) { cv.width = Math.round(W*r); cv.height = Math.round(H*r); }
  ctx.setTransform(r,0,0,r,0,0);
  ctx.clearRect(0,0,W,H);
  const step = 28 * view.s; ctx.fillStyle = css('--bg-darker');
  if (step > 8) for (let x = ((view.x % step) + step) % step; x < W; x += step) for (let y = ((view.y % step) + step) % step; y < H; y += step) ctx.fillRect(x,y,2,2);
  ctx.translate(view.x, view.y); ctx.scale(view.s, view.s);
  items.forEach(it => drawItem(ctx, it));
  if (sel && items.includes(sel)) {
    const b = box(sel), d = 10/view.s;
    ctx.strokeStyle = ctx.fillStyle = css('--green-accent'); ctx.lineWidth = 1.5/view.s;
    ctx.setLineDash([6/view.s, 4/view.s]); ctx.strokeRect(b.x,b.y,b.w,b.h); ctx.setLineDash([]);
    ctx.fillRect(b.x+b.w-d/2, b.y+b.h-d/2, d, d);
  }
}

// ---------- Bedienung ----------
function setTool(t) { tool = t; win.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === t)); cv.style.cursor = t === 'pan' || t === 'rotate' ? 'grab' : t === 'select' ? 'default' : 'crosshair'; }
const screen = e => { const r = cv.getBoundingClientRect(); return [(e.clientX-r.left) * cv.clientWidth/r.width, (e.clientY-r.top) * cv.clientHeight/r.height]; };
const world = ([x,y]) => [(x-view.x)/view.s, (y-view.y)/view.s];
const hit = ([x,y]) => [...items].reverse().find(it => { const b = box(it), d = 8/view.s; return x >= b.x-d && x <= b.x+b.w+d && y >= b.y-d && y <= b.y+b.h+d; });
function zoom(f, [x,y]) { const s = Math.min(5, Math.max(.2, view.s*f)); view.x = x - (x-view.x)*s/view.s; view.y = y - (y-view.y)*s/view.s; view.s = s; draw(); }
function erase(p) {
  const d = 10/view.s;
  const i = items.findLastIndex(it => it.type === 'path' ? it.pts.some(q => Math.hypot(q[0]-p[0], q[1]-p[1]) < d + it.lw/2) : hit(p) === it);
  if (i >= 0) items.splice(i,1);
}
function edit(it) {
  stage.querySelector('textarea')?.blur();
  const t = el('<textarea class="bd-edit" placeholder="Text eingeben …"></textarea>');
  t.value = it.text; t.style.left = Math.max(0, it.x*view.s+view.x) + 'px'; t.style.top = Math.max(0, it.y*view.s+view.y) + 'px';
  stage.appendChild(t); setTimeout(() => t.focus());
  t.onblur = () => { snap(); it.text = t.value; if (!it.text && it.type === 'text') items = items.filter(i => i !== it); else if (it.type === 'text') { it.w = Math.max(...it.text.split('\n').map(l => l.length))*10 + 16; it.h = it.text.split('\n').length*22 + 16; } t.remove(); save(); draw(); };
}
cv.addEventListener('pointerdown', e => {
  e.preventDefault(); stage.querySelector('textarea')?.blur(); cv.setPointerCapture(e.pointerId);
  const s = screen(e), p = world(s); pointers.set(e.pointerId, s);
  if (pointers.size > 1) { if (act?.type === 'new') items.pop(); act = null; return; }
  if (e.button === 1 || tool === 'pan') { act = {type:'pan', last:s}; return; }
  if (tool === 'select' || tool === 'rotate') {
    const b = sel && items.includes(sel) && box(sel);
    const corner = tool === 'select' && b && Math.hypot(p[0]-b.x-b.w, p[1]-b.y-b.h) < 14/view.s;
    if (!corner) sel = hit(p);
    if (sel) { snap(); act = {type: corner ? 'size' : tool === 'rotate' && sel.type === 'solid' ? 'rotate' : 'move', last:p}; }
    else act = {type:'pan', last:s};
  } else if (tool === 'eraser') { snap(); erase(p); act = {type:'erase'}; }
  else if (tool === 'text' || tool === 'note') {
    snap(); const it = {type:tool, x:p[0], y:p[1], w:tool === 'note' ? 180 : 100, h:tool === 'note' ? 140 : 40, text:'', color:color()};
    items.push(it); sel = it; setTool('select'); edit(it);
  } else {
    snap();
    const it = tool === 'pen' || tool === 'marker' ? {type:'path', pts:[p], color:color(), lw: tool === 'marker' ? size()*4 : size(), alpha: tool === 'marker' ? .35 : 1}
      : {type:tool, x:p[0], y:p[1], w:0, h:0, color:color(), lw:size()};
    items.push(it); sel = null; act = {type:'new', it};
  }
  draw();
});
cv.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) return;
  const s = screen(e), p = world(s);
  if (pointers.size === 2) {
    const other = [...pointers].find(([id]) => id !== e.pointerId)[1], old = pointers.get(e.pointerId);
    zoom(Math.hypot(s[0]-other[0], s[1]-other[1]) / (Math.hypot(old[0]-other[0], old[1]-other[1]) || 1), other);
    view.x += (s[0]-old[0])/2; view.y += (s[1]-old[1])/2;
  }
  pointers.set(e.pointerId, s);
  if (!act) return draw();
  const to = act.type === 'pan' ? s : p, dx = act.last ? to[0]-act.last[0] : 0, dy = act.last ? to[1]-act.last[1] : 0;
  act.last = to;
  if (act.type === 'pan') { view.x += dx; view.y += dy; }
  else if (act.type === 'move') { if (sel.pts) sel.pts = sel.pts.map(q => [q[0]+dx, q[1]+dy]); else { sel.x += dx; sel.y += dy; } }
  else if (act.type === 'rotate') { sel.ry += dx*.012; sel.rx -= dy*.012; }
  else if (act.type === 'size') {
    if (sel.pts) { const b = box(sel), fx = Math.max(10, b.w+dx)/(b.w||1), fy = Math.max(10, b.h+dy)/(b.h||1); sel.pts = sel.pts.map(q => [b.x+(q[0]-b.x)*fx, b.y+(q[1]-b.y)*fy]); }
    else { sel.w += dx; sel.h += dy; }
  } else if (act.type === 'erase') erase(p);
  else if (act.it.pts) act.it.pts.push(p);
  else { act.it.w = p[0]-act.it.x; act.it.h = p[1]-act.it.y; }
  draw();
});
['pointerup','pointercancel'].forEach(n => cv.addEventListener(n, e => { pointers.delete(e.pointerId); if (act) save(); act = null; }));
cv.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : .9, screen(e)); }, {passive:false});
cv.addEventListener('dblclick', e => { const it = hit(world(screen(e))); if (it && (it.type === 'text' || it.type === 'note')) edit(it); });

function add(it) {
  snap(); const [x,y] = world([cv.clientWidth/2, cv.clientHeight/2]);
  it.x = x - it.w/2; it.y = y - it.h/2; items.push(it); sel = it; save(); draw();
}
$('#bdSolid').onchange = e => { if (!e.target.value) return; add({type:'solid', shape:e.target.value, w:220, h:220, rx:-.5, ry:.6, color:color()}); e.target.value = ''; setTool('rotate'); };
function paint(c) {
  $('#bdColor').value = c;
  if (!sel || !items.includes(sel) || sel.type === 'img') return;
  snap(); sel[sel.type === 'note' ? 'bg' : 'color'] = c; save(); draw();
}
$('#bdColor').onchange = () => paint(color());
win.querySelectorAll('[data-c]').forEach(b => b.onclick = () => paint(b.dataset.c));
$('#bdFile').onchange = e => {
  const file = e.target.files[0]; if (!file) return;
  const url = URL.createObjectURL(file), im = new Image();
  im.onload = () => {
    const f = Math.min(1, 800/Math.max(im.width, im.height)), c = document.createElement('canvas');
    c.width = im.width*f; c.height = im.height*f; c.getContext('2d').drawImage(im,0,0,c.width,c.height);
    URL.revokeObjectURL(url); add({type:'img', src:c.toDataURL('image/webp', .8), w:c.width/2, h:c.height/2}); setTool('select');
  };
  im.src = url; e.target.value = '';
};
function exportPNG() {
  if (!items.length) return showToast('Das Brett ist noch leer', 'info');
  const bs = items.map(box), x = Math.min(...bs.map(b => b.x))-30, y = Math.min(...bs.map(b => b.y))-30;
  const c = document.createElement('canvas');
  c.width = Math.min(4000, Math.max(...bs.map(b => b.x+b.w))+30-x); c.height = Math.min(4000, Math.max(...bs.map(b => b.y+b.h))+30-y);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0,0,c.width,c.height); g.translate(-x,-y); items.forEach(it => drawItem(g, it));
  const a = document.createElement('a'); a.href = c.toDataURL(); a.download = 'zeichenbrett.png'; a.click();
}
function action(a) {
  if (a === 'undo' && undo.length) { redo.push(JSON.stringify(items)); items = JSON.parse(undo.pop()); sel = null; }
  else if (a === 'redo' && redo.length) { undo.push(JSON.stringify(items)); items = JSON.parse(redo.pop()); sel = null; }
  else if (a === 'del' && sel) { snap(); items = items.filter(i => i !== sel); sel = null; }
  else if (a === 'dup' && sel) { snap(); const n = JSON.parse(JSON.stringify(sel)); if (n.pts) n.pts = n.pts.map(p => [p[0]+20, p[1]+20]); else { n.x += 20; n.y += 20; } items.push(n); sel = n; }
  else if (a === 'front' && sel) { snap(); items = [...items.filter(i => i !== sel), sel]; }
  else if (a === 'clear' && items.length && confirm('Brett wirklich leeren?')) { snap(); items = []; sel = null; }
  else if (a === 'fit') view = {x:0,y:0,s:1};
  else if (a === 'img') return $('#bdFile').click();
  else if (a === 'png') return exportPNG();
  save(); draw();
}
win.querySelectorAll('[data-t]').forEach(b => b.onclick = () => setTool(b.dataset.t));
win.querySelectorAll('[data-a]').forEach(b => b.onclick = () => action(b.dataset.a));
document.addEventListener('keydown', e => {
  if (win.classList.contains('hidden') || +win.style.zIndex !== zIndex || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const k = e.key.toLowerCase();
  const a = k === 'delete' || k === 'backspace' ? 'del' : e.ctrlKey && !e.altKey ? {z:'undo', y:'redo', d:'dup'}[k] : null;
  if (a) { e.preventDefault(); action(a); }
});
new ResizeObserver(draw).observe(stage);
const themeWatch = new MutationObserver(draw);
themeWatch.observe(document.body, {attributes:true, attributeFilter:['class']});
themeWatch.observe(document.documentElement, {attributes:true, attributeFilter:['style']});
setTool('pen');

// ---------- Einbindung in AckerOS ----------
const icon = el(`<div class="icon" data-win="win-board" onclick="handleIconClick(event,'win-board')"><span class="emoji">🎨</span><span class="label">Zeichenbrett</span></div>`);
$('#desktop').insertBefore(icon, $('#desktop [data-win="win-calc"]'));
const item = el(`<div class="menu-item" onclick="openWindow('win-board'); toggleStartMenu()"><span class="emoji">🎨</span> <span>Zeichenbrett</span></div>`);
const place = () => $('#startMenu').insertBefore(item, $('#startMenu').querySelectorAll('h3')[1]);
place();
const tb = el(`<div class="taskbar-app" id="tb-board" title="Zeichenbrett" onclick="toggleWindow('win-board')">🎨</div>`);
$('#taskbar').insertBefore(tb, $('#tb-calc'));

const NAMES = {de:'Zeichenbrett',en:'Drawing board',fr:'Tableau blanc',es:'Pizarra',it:'Lavagna',pt:'Quadro branco',ru:'Доска',zh:'画板',ja:'ホワイトボード',nl:'Tekenbord'};
const oLang = applyLanguage;
applyLanguage = () => {
  item.remove(); oLang(); place(); // Startmenü wird per Reihenfolge übersetzt
  const n = NAMES[getSetting('language')] || NAMES.en;
  icon.querySelector('.label').textContent = item.lastElementChild.textContent = win.querySelector('.title-left span:last-child').textContent = tb.title = n;
};
const oBar = updateTaskbar;
updateTaskbar = () => { oBar(); tb.classList.toggle('open', !win.classList.contains('hidden')); };
const oDesk = showDesktop;
showDesktop = () => { oDesk(); if (!win.classList.contains('hidden')) minimize('win-board'); };
const oRename = changeUsername;
changeUsername = () => {
  const from = localStorage.getItem(STORAGE_CURRENT_USER); oRename();
  const to = localStorage.getItem(STORAGE_CURRENT_USER), data = localStorage.getItem(key(from));
  if (from !== to) { if (data) { localStorage.setItem(key(to), data); localStorage.removeItem(key(from)); } owner = to; }
};
const oDelete = deleteUser;
deleteUser = async u => { await oDelete(u); if (!getUsers().some(x => x.username === u)) localStorage.removeItem(key(u)); };
})();