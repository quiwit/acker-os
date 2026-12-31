// AckerOS: Silvesterlook (aktiv vom 27. Dezember bis 6. Januar)
(() => {
const now = new Date(), month = now.getMonth(), day = now.getDate();
if (!((month === 11 && day >= 27) || (month === 0 && day <= 6))) return;
const year = month === 11 ? now.getFullYear() + 1 : now.getFullYear();
const midnight = new Date(year, 0, 1);

const style = document.createElement('style');
style.textContent = `
body.silvester { background:linear-gradient(180deg,#080c24 0%,#1b1f4d 65%,#3a2a5c 100%) !important; }
#sv-sky { position:fixed; inset:0; width:100%; height:100%; pointer-events:none; z-index:0; }
#sv-banner { position:fixed; top:10px; left:50%; transform:translateX(-50%); z-index:50; display:flex; gap:10px; align-items:center; white-space:nowrap;
  padding:6px 8px 6px 16px; border-radius:30px; background:rgba(8,12,36,.85); color:#ffd76a; border:1px solid #ffd76a; font-weight:600; font-size:14px; font-variant-numeric:tabular-nums; }
#sv-banner button { border:0; border-radius:20px; padding:4px 10px; min-height:0; cursor:pointer; background:#ffd76a; color:#1b1f4d; font-weight:700; }
body.taskbar-top #sv-banner { top:66px; }
body.silvester .hint { color:#666; }
`;
document.head.appendChild(style);

const sky = document.createElement('canvas'), banner = document.createElement('div');
const text = document.createElement('span'), toggle = document.createElement('button');
sky.id = 'sv-sky'; banner.id = 'sv-banner';
banner.append(text, toggle);
document.body.prepend(sky);
document.body.append(banner);

let on = localStorage.getItem('ackeros_silvester') !== 'aus';
const apply = () => { document.body.classList.toggle('silvester', on); toggle.textContent = on ? 'Aus' : 'An'; };
toggle.onclick = () => { on = !on; localStorage.setItem('ackeros_silvester', on ? 'an' : 'aus'); apply(); };
apply();

const tick = () => {
  const s = Math.ceil((midnight - Date.now()) / 1000), two = n => String(n).padStart(2, '0');
  const days = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24;
  text.textContent = s > 0
    ? `🎆 Noch ${days ? days + ' T ' : ''}${two(h)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)} bis ${year}`
    : `🥂 Frohes neues Jahr ${year}!`;
  const login = document.getElementById('loginScreen');
  banner.style.zIndex = login && login.style.display !== 'none' ? 5001 : 50; // auf dem Login anklickbar
};
tick(); setInterval(tick, 1000);

// Feuerwerk hinter allen Fenstern
const g = sky.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)');
let rockets = [], sparks = [], next = 0;
function frame(t) {
  requestAnimationFrame(frame);
  if (sky.width !== innerWidth || sky.height !== innerHeight) { sky.width = innerWidth; sky.height = innerHeight; }
  if (!on || calm.matches || document.body.classList.contains('reduce-motion')) { g.clearRect(0, 0, sky.width, sky.height); rockets = []; sparks = []; return; }
  g.globalCompositeOperation = 'destination-out'; // alte Spuren ausblenden
  g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 0, sky.width, sky.height);
  g.globalCompositeOperation = 'lighter';
  if (t > next) {
    rockets.push({x: sky.width * (.1 + Math.random() * .8), y: sky.height, top: sky.height * (.1 + Math.random() * .35), hue: Math.random() * 360});
    next = t + (Date.now() >= midnight ? 250 : 900) + Math.random() * 600;
  }
  rockets = rockets.filter(r => {
    r.y -= 9; g.fillStyle = '#ffe9a8'; g.fillRect(r.x, r.y, 2, 8);
    if (r.y > r.top) return true;
    for (let i = 0; i < 70; i++) { const a = Math.random() * 6.283, v = 1 + Math.random() * 4; sparks.push({x: r.x, y: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, hue: r.hue + Math.random() * 30}); }
    return false;
  });
  sparks = sparks.filter(p => {
    p.x += p.vx; p.y += p.vy; p.vx *= .98; p.vy = p.vy * .98 + .05; p.life -= .014;
    g.fillStyle = `hsla(${p.hue},100%,65%,${Math.max(0, p.life)})`; g.fillRect(p.x, p.y, 2.5, 2.5);
    return p.life > 0;
  });
}
requestAnimationFrame(frame);
})();