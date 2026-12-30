#!/usr/bin/env python3
"""Wendet alle Bugfixes auf deine AckerOS-HTML-Datei an.
Nutzung:  python3 fix_ackeros.py deine_datei.html
Ergebnis: deine_datei_fixed.html (Original bleibt unverändert)
"""
import re, sys, subprocess, tempfile, os

if len(sys.argv) < 2:
    sys.exit("Nutzung: python3 fix_ackeros.py deine_datei.html")
src = sys.argv[1]
s = open(src, encoding="utf-8").read()

def rep(old, new):
    global s
    n = s.count(old)
    if n != 1:
        sys.exit(f"FEHLER: Textstelle {n}x gefunden (erwartet 1x): {old[:70]!r}")
    s = s.replace(old, new)

def rx(pat, new, flags=0):
    global s
    s, n = re.subn(pat, lambda m: new, s, count=1, flags=flags)
    if n != 1:
        sys.exit(f"FEHLER: Muster nicht gefunden: {pat[:70]!r}")

# 1. Syntaxfehler: halber load-Block in openWindow()
rx(r"window\.addEventListener\('load', \(\) => \{\s*initCalendarState\(\);.*?// \.\.\. \(Rest bleibt unverändert\)\s*", "", re.S)

# 2. Autologin nur mit existierendem Benutzer
rx(r"const currentUser = localStorage\.getItem\(STORAGE_CURRENT_USER\);\s*if \(currentUser\) \{",
   r"""let currentUser = localStorage.getItem(STORAGE_CURRENT_USER);
  if (currentUser && !getUsers().some(u => u.username === currentUser)) { localStorage.removeItem(STORAGE_CURRENT_USER); currentUser = null; }
  if (currentUser) {""")

# 3. Tasten in Eingabefeldern nicht blockieren
guard = r"""
  if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;"""
rep("function snakeHandleKey(e) {", "function snakeHandleKey(e) {" + guard)
rep("function g2048HandleKey(e) {", "function g2048HandleKey(e) {" + guard)

# 4. Terminal-calc validieren
old = """try { const result = Function('"use strict"; return (' + argStr + ')')(); termPrint("""
rep(old, r"""if (!/^[0-9+\-*/().\s]+$/.test(argStr)) { termPrint('Fehler: ungültiger Ausdruck', 'terminal-err'); break; }
      """ + old)

# 5. Passwörter
rep("user.passwordHash = await hashPassword(newPw1);", "user.passwordHash = await hashPassword(newPw1);\n  delete user.password;")
rep("(u.passwordHash === passHash || u.password === pass)", "(u.passwordHash ? u.passwordHash === passHash : u.password === pass)")
rep("if (validUser) {", """if (validUser) {
    if (validUser.password !== undefined) { validUser.passwordHash = passHash; delete validUser.password; saveUsersSafely(users); }""")

# 6. Musik
rep("const NOTE_FREQUENCIES = {", "MUSIC_SONGS.forEach(s => { s.duration = Math.ceil(s.notes.reduce((a, n) => a + n.d, 0)); });\nconst NOTE_FREQUENCIES = {")
rep("function musicStart() {", "function musicStart(startFrom = 0) {")
rx(r"musicCurrentTime = 0;\s*// Für hochgeladene Songs", "musicCurrentTime = startFrom;\n  // Für hochgeladene Songs")
rep("if (!musicAnalyser) { musicAnalyser = ctx.createAnalyser(); musicAnalyser.fftSize = 128; musicGainNode.connect(musicAnalyser); }", "")
rep("if (!musicGainNode) { musicGainNode = ctx.createGain(); musicGainNode.connect(ctx.destination); }",
    """if (!musicGainNode) {
    musicGainNode = ctx.createGain();
    musicGainNode.connect(ctx.destination);
    if (!musicAnalyser) { musicAnalyser = ctx.createAnalyser(); musicAnalyser.fftSize = 128; }
    musicGainNode.connect(musicAnalyser);
  }""")
rep("timeOffset += note.d;", "")
rx(r"let timeOffset = 0;\s*song\.notes\.forEach\(\(note, i\) => \{\s*const freq = NOTE_FREQUENCIES\[note\.n\];\s*if \(!freq\) return;\s*const t = ctx\.currentTime \+ timeOffset;",
   """let timeOffset = 0;
  song.notes.forEach((note) => {
    const noteStart = timeOffset;
    timeOffset += note.d;
    const freq = NOTE_FREQUENCIES[note.n];
    if (!freq || noteStart + note.d <= startFrom) return;
    const dur = note.d - Math.max(0, startFrom - noteStart);
    const t = ctx.currentTime + Math.max(0, noteStart - startFrom);""")
rep("noteGain.gain.exponentialRampToValueAtTime(0.001, t + note.d);", "noteGain.gain.exponentialRampToValueAtTime(0.001, t + dur);")
rep("osc.stop(t + note.d);", "osc.stop(t + dur);")
rep("osc2.stop(t + note.d);", "osc2.stop(t + dur);")
rx(r"musicPaused = true;\s*if \(window\._customAudio\) window\._customAudio\.pause\(\);",
   """musicPaused = true;
  { const sg = [...MUSIC_SONGS, ...customMusicSongs][musicCurrentSongIdx];
    if (sg && sg.custom) { if (window._customAudio) window._customAudio.pause(); }
    else if (musicGainNode) { try { musicGainNode.disconnect(); } catch (e) {} musicGainNode = null; } }""")
rx(r"if \(window\._customAudio\) window\._customAudio\.play\(\);\s*musicPaused = false;\s*musicUpdateUI\(\);",
   """const sg = [...MUSIC_SONGS, ...customMusicSongs][musicCurrentSongIdx];
    if (sg && sg.custom && window._customAudio) { musicPaused = false; window._customAudio.play(); musicUpdateUI(); }
    else musicStart(musicCurrentTime);""")
rx(r"\} else if \(musicPlaying\) \{\s*musicStop\(true\);\s*musicStart\(\);\s*\}",
   """} else if (musicPlaying && !musicPaused) {
    const t0 = musicCurrentTime;
    musicStop(true);
    musicStart(t0);
  }""")

# 7. Spiele
rep("document.querySelectorAll('.game-tab').forEach(t => t.classList.toggle('active', t.dataset.game === game));",
    """document.querySelectorAll('.game-tab').forEach(tb => {
    const on = tb.dataset.game === game;
    tb.classList.toggle('active', on);
    tb.style.background = on ? 'var(--white)' : 'transparent';
    tb.style.borderBottom = '3px solid ' + (on ? 'var(--green-accent)' : 'transparent');
    tb.style.color = on ? 'var(--green-deep)' : '';
  });""")
rep("document.querySelectorAll('.ttt-diff-btn').forEach(b => b.classList.toggle('active', b.dataset.diff === diff));",
    "document.querySelectorAll('.ttt-diff-btn').forEach(b => { const on = b.dataset.diff === diff; b.classList.toggle('active', on); b.style.background = on ? 'var(--green-accent)' : 'transparent'; b.style.color = on ? 'white' : ''; });")
rx(r"function tttAIMove\(\) \{\s*if \(tttGameOver\) return;", "function tttAIMove() {\n  if (tttGameOver || tttCurrentPlayer !== 'O') return;")
rx(r"if \(cell\.revealed \|\| cell\.flagged\) return;\s*if \(!mineStartTime\) \{",
   "if (cell.revealed || cell.flagged) return;\n  if (mineRevealed === 0 && cell.mine) mineMoveMine(r, c);\n  if (!mineStartTime) {")
rep("// === 2048 (NEU!) ===", """function mineMoveMine(r, c) {
  mineBoard[r][c].mine = false;
  outer: for (let i = 0; i < mineRows; i++) for (let j = 0; j < mineCols; j++) {
    if (!mineBoard[i][j].mine && !(i === r && j === c)) { mineBoard[i][j].mine = true; break outer; }
  }
  for (let i = 0; i < mineRows; i++) for (let j = 0; j < mineCols; j++) {
    if (mineBoard[i][j].mine) continue;
    let n = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const a = i + dr, b = j + dc;
      if (a >= 0 && a < mineRows && b >= 0 && b < mineCols && mineBoard[a][b].mine) n++;
    }
    mineBoard[i][j].count = n;
  }
}
// === 2048 (NEU!) ===""")
rep("let gameScores = getGameScores();", """let gameScores = getGameScores();
Object.entries({ snake:{highscore:0}, tictactoe:{player:0,ai:0,draw:0}, memory:{bestMoves:null,bestTime:null}, minesweeper:{bestTime:null}, game2048:{bestScore:0} })
  .forEach(([k, v]) => { if (!gameScores[k] || typeof gameScores[k] !== 'object') gameScores[k] = v; });""")
rx(r"snakeCtx = snakeCanvas\.getContext\('2d'\);\s*snakeReset\(\); snakeDraw\(\);",
   """snakeCtx = snakeCanvas.getContext('2d');
  snakeReset(); snakeDraw();
  const dpad = document.querySelector('.snake-dpad');
  if (dpad && (isMobile || isSmallScreen())) dpad.style.display = 'grid';
  let sx = null, sy = null;
  snakeCanvas.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  snakeCanvas.addEventListener('touchend', e => {
    if (sx === null) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 25) return;
    snakeChangeDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  }, { passive: true });""")

# 8. Kleinere Fehler
rx(r"setTimeout\(\(\) => \{ status\.innerHTML = '🔄 Starte AckerOS neu\.\.\.'.*?\}, 600\);", "")
rep("""resultEl.textContent = '✅ Benutzer "' + escapeHTML(username) + '" erfolgreich erstellt!';""",
    """resultEl.textContent = '✅ Benutzer "' + username + '" erfolgreich erstellt!';""")
rep("· ${escapeHTML(book.title)}`;", "· ${book.title}`;")
rep("let html = md;", "let html = md.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');")
rep("html.replace(/^> (.+)$/gm", "html.replace(/^&gt; (.+)$/gm")
rep(r"html = html.split('\n\n').map(p => {",
    r"""html = html.replace(/(?:^- .+(?:\n|$))+/gm, m => '<ul>' + m.trim().split('\n').map(l => '<li>' + l.replace(/^- /, '') + '</li>').join('') + '</ul>\n');
  html = html.split('\n\n').map(p => {""")
rep("p.startsWith('<blockquote>')", "p.startsWith('<blockquote>') || p.startsWith('<ul>')")
rep(".books-content code {", ".books-content ul { margin: 0 0 1em 1.4em; }\n  .books-content code {")
rep("let screensaverActive = false;", "let screensaverActive = false;\nlet screensaverStartedAt = 0;")
rx(r"document\.addEventListener\('mousemove', exitScreensaver, \{ once: true \}\);.*?'touchstart', exitScreensaver, \{ once: true \}\);",
   "screensaverStartedAt = Date.now();\n  ['mousemove', 'mousedown', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, exitScreensaver));", re.S)
rx(r"function exitScreensaver\(\) \{\s*if \(!screensaverActive\) return;",
   """function exitScreensaver() {
  if (!screensaverActive) return;
  if (Date.now() - screensaverStartedAt < 600) return;
  ['mousemove', 'mousedown', 'keydown', 'touchstart'].forEach(ev => document.removeEventListener(ev, exitScreensaver));""")
rx(r"document\.querySelectorAll\('\.icon\[data-win\]'\)\.forEach\(icon => \{\s*icon\.addEventListener\('dblclick'.*?\n\}\);\n", "", re.S)
rep("getISOWeek(refDate)", "getISOWeek(firstDay === 'sunday' ? new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate() + 1) : refDate)")
rep("else { document.getElementById('calc-display').textContent = result; calcExpr = String(result); }",
    "else { const r = parseFloat(result.toPrecision(12)); document.getElementById('calc-display').textContent = r; calcExpr = String(r); }")
rep("localStorage.setItem(STORAGE_CURRENT_USER, newName);", """const bms = safeJSON(STORAGE_BOOKMARKS_KEY, {});
  if (bms[oldName]) { bms[newName] = bms[oldName]; delete bms[oldName]; localStorage.setItem(STORAGE_BOOKMARKS_KEY, JSON.stringify(bms)); }
  localStorage.setItem(STORAGE_CURRENT_USER, newName);""")
rep("} else if (e.key === 'ArrowUp') {", """} else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault(); document.getElementById('terminal-output').innerHTML = '';
    } else if (e.key === 'ArrowUp') {""")

out = os.path.splitext(src)[0] + "_fixed.html"
open(out, "w", encoding="utf-8").write(s)
print("Fertig:", out)

# Syntaxprüfung (nur wenn Node.js installiert ist)
m = re.search(r"<script>(.*)</script>", s, re.S)
try:
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
        f.write(m.group(1)); tmp = f.name
    r = subprocess.run(["node", "--check", tmp], capture_output=True, text=True)
    print("Syntaxprüfung:", "OK" if r.returncode == 0 else r.stderr)
except FileNotFoundError:
    print("Node.js nicht gefunden – Syntaxprüfung übersprungen.")