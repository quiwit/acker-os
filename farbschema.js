// AckerOS: ein Farbschema für alle Apps. Nach zeichenbrett.js einbinden.
(() => {
const style = document.createElement('style');
style.textContent = `
/* Dunkle Fenster gelten für alle Apps, Taskleiste und Startmenü */
body.dark-windows .window, body.dark-windows #taskbar, body.dark-windows #startMenu, body.dark-windows #volumeSliderPanel {
  --bg:#353535; --bg-dark:#404040; --bg-darker:#4c4c4c; --white:#2b2b2b; --text:#eee; --green-deep:var(--green-accent); color:var(--text);
}
body.dark-windows #taskbar, body.dark-windows #startMenu, body.dark-windows #volumeSliderPanel { background:var(--white); }

/* Fest eingebaute Grüntöne folgen der Akzentfarbe */
#win-music .window-body { background:linear-gradient(135deg, color-mix(in srgb, var(--green-accent) 30%, #000), #0a0a0a); }
#win-music .titlebar { background:linear-gradient(90deg, color-mix(in srgb, var(--green-accent) 30%, #000), var(--green-accent)) !important; }
.music-progress-fill { background:var(--green-accent); }
.playlist-item.active { background:color-mix(in srgb, var(--green-accent) 25%, transparent); }
#snakeOverlay { background:color-mix(in srgb, color-mix(in srgb, var(--green-accent) 30%, #000) 85%, transparent) !important; }
#snakeCanvas { background:#111 !important; }
#win-terminal .window-body, #terminal-input, .terminal-ok, .terminal-logo { color:var(--green-accent); }
#terminal-input { caret-color:var(--green-accent); }
.loginBox p { color:var(--green-deep); }
.screensaver-clock { text-shadow:0 0 30px var(--green-accent); }
#musicVisualizerCanvas { filter:hue-rotate(var(--hue, 0deg)); }
`;
document.head.appendChild(style);

const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

// Snake zeichnet in der Akzentfarbe
snakeDraw = () => {
  const c = snakeCanvas.width / SNAKE_GRID, accent = css('--green-accent') || '#66bb6a';
  snakeCtx.fillStyle = '#111';
  snakeCtx.fillRect(0, 0, snakeCanvas.width, snakeCanvas.height);
  snakeCtx.fillStyle = '#ef5350';
  snakeCtx.beginPath();
  snakeCtx.arc((snakeFood.x + .5) * c, (snakeFood.y + .5) * c, c / 2 - 2, 0, Math.PI * 2);
  snakeCtx.fill();
  snakeCtx.fillStyle = accent;
  snake.forEach((s, i) => {
    snakeCtx.globalAlpha = i ? Math.max(.4, 1 - i * .03) : 1;
    snakeCtx.fillRect(s.x * c + 1, s.y * c + 1, c - 2, c - 2);
  });
  snakeCtx.globalAlpha = 1;
};

const HUE = { green:0, blue:84, orange:-87, purple:168, red:-122, teal:51 };
const oAccent = setAccent;
setAccent = (name, persist = true) => {
  oAccent(name, persist);
  if (!ACCENT_THEMES[name]) return;
  document.documentElement.style.setProperty('--hue', HUE[name] + 'deg');
  const pen = document.getElementById('bdColor'); // Stiftfarbe im Zeichenbrett
  if (pen) pen.value = ACCENT_THEMES[name].deep;
  if (snakeCanvas) snakeDraw();
};

// Hintergrund wählen stellt Akzentfarbe und Fenster-Thema passend ein
const MATCH = { green:'green', blue:'blue', orange:'orange', purple:'purple', pink:'red', dark:'teal' };
const oBackground = setBackground;
setBackground = (name, persist = true) => {
  oBackground(name, persist);
  if (!persist || !MATCH[name]) return;
  setAccent(MATCH[name]);
  setSetting('windowTheme', name === 'dark' ? 'dark' : 'light');
};
})();

// Schriftgröße für Apps, Fenster, Desktop, Menüs und Login
(() => {
const style = document.createElement('style');
style.textContent = `
body.font-small { --fz:.875; }
body.font-large { --fz:1.15; }
body.font-xlarge { --fz:1.3; }
/* Grundgrößen auf Standard setzen, die Skalierung übernimmt zoom */
body.font-small, body.font-large, body.font-xlarge { font-size:16px; }
body.font-small .window-body, body.font-large .window-body, body.font-xlarge .window-body { font-size:14px; }
body.font-small #win-terminal .window-body, body.font-large #win-terminal .window-body, body.font-xlarge #win-terminal .window-body { font-size:13px; }
.window-body, .title-left, #startMenu, #desktop .icon, #volumeSliderPanel, #toastContainer, .loginBox, .userMgmtBox { zoom:var(--fz, 1); }
/* Taskleiste hat eine feste Höhe, deshalb höchstens 1.15 */
#startBtn, .taskbar-app, #tray { zoom:min(var(--fz, 1), 1.15); }
`;
document.head.appendChild(style);
})();

// Hintergrund überall
(() => {
const style = document.createElement('style');
style.textContent = `
body:not(.high-contrast) .window-body, #startMenu, #taskbar, #volumeSliderPanel, .loginBox, .userMgmtBox, .toast { background:var(--bg-gradient); }
/* Dunkle Fenster: gleicher Hintergrund, abgedunkelt */
body.dark-windows:not(.high-contrast) .window-body, body.dark-windows #startMenu, body.dark-windows #taskbar, body.dark-windows #volumeSliderPanel {
  background:linear-gradient(rgba(0,0,0,.8), rgba(0,0,0,.8)), var(--bg-gradient);
}
/* Musik und Terminal haben helle Schrift und werden deshalb abgedunkelt */
body:not(.high-contrast) #win-music .window-body, body:not(.high-contrast) #win-terminal .window-body {
  background:linear-gradient(rgba(0,0,0,.75), rgba(0,0,0,.75)), var(--bg-gradient);
}
.books-reader:not(.theme-sepia):not(.theme-dark) { background:transparent; }
`;
document.head.appendChild(style);
})();