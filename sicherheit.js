// AckerOS: Sicherheit und Impressum-Links. Als LETZTES Skript einbinden.
(() => {
// 1) Nur verschlüsselt (sonst funktioniert auch die Passwortprüfung nicht) und nicht in fremden Rahmen
if (location.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(location.hostname)) location.replace(location.href.replace(/^http:/, 'https:'));
if (window.top !== window.self) { document.documentElement.style.display = 'none'; return; }

// 2) Auch Anführungszeichen maskieren (sonst Code-Einschleusung über Benutzer- oder Dateinamen)
escapeHTML = s => typeof s === 'string' ? s.replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c])) : s;

// 3) Standardkonten mit öffentlich bekannten Passwörtern entfernen
const DEFAULTS = ['8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918', 'aaac7fafa76910e7a042ae9f783c08cc516ea835ee3cffb7055421a25be67a21'];
saveUsersSafely(getUsers().filter(u => !DEFAULTS.includes(u.passwordHash)));

// 4) Passwörter gesalzen und absichtlich langsam hashen (PBKDF2)
const sha256 = hashPassword, bytes = t => new TextEncoder().encode(t);
let salt = localStorage.getItem('ackeros_salt');
if (!salt) {
  salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem('ackeros_salt', salt);
}
hashPassword = async password => {
  const k = await crypto.subtle.importKey('raw', bytes(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: 310000}, k, 256);
  return 'p2$' + Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
};
// Alte Konten beim nächsten Anmelden auf das neue Verfahren umstellen
const oLogin = attemptLogin;
attemptLogin = async e => {
  e.preventDefault();
  const name = $('#username').value.trim(), pw = $('#password').value;
  const users = getUsers(), user = users.find(u => u.username === name);
  if (user && (user.password === pw || user.passwordHash === await sha256(pw))) {
    user.passwordHash = await hashPassword(pw); delete user.password; saveUsersSafely(users);
  }
  return oLogin(e);
};

// 5) Eingaben prüfen: Namen und Passwortlänge
function $(s) { return document.querySelector(s); }
const badName = n => !/^[\p{L}\p{N} _.\-]{2,30}$/u.test(n) || n in {} || n === 'prototype';
const NAME_HINT = 'Name: 2 bis 30 Zeichen, nur Buchstaben, Zahlen, Leerzeichen, _ . -';
const fail = (el, text) => { el.textContent = '⚠ ' + text; el.style.color = '#c62828'; el.style.display = 'block'; };
const oCreate = createNewUser;
createNewUser = () => {
  const out = $('#newUserResult');
  if (badName($('#newUsername').value.trim())) return fail(out, NAME_HINT);
  if ($('#newPassword').value.length < 8) return fail(out, 'Passwort: mindestens 8 Zeichen.');
  return oCreate();
};
const oChange = changePassword;
changePassword = () => {
  if ($('#newPw1').value.length < 8) { const out = $('#pwResult'); out.className = 'error'; return fail(out, 'Passwort: mindestens 8 Zeichen.'); }
  return oChange();
};
$('#newPassword').placeholder = 'Mindestens 8 Zeichen';
$('#newPw1').placeholder = 'Mind. 8 Zeichen';
const oRename = changeUsername;
changeUsername = () => badName($('#newUsernameInput').value.trim()) ? showToast(NAME_HINT, 'error') : oRename();
const oSave = saveDocument;
saveDocument = () => $('#docNameInput').value.trim() in {} ? showToast('Dieser Dateiname ist nicht erlaubt', 'error') : oSave();

// 6) Rechnen ohne eval/Function, damit die Content-Security-Policy eval verbieten kann
function calculate(text) {
  const t = text.match(/\d*\.?\d+|\d+\.|\S/g) || []; let i = 0;
  const value = () => {
    const x = t[i++];
    if (x === '-') return -value();
    if (x === '+') return value();
    if (x === '(') { const v = sum(); if (t[i++] !== ')') throw Error(); return v; }
    if (!/^[\d.]+$/.test(x || '') || isNaN(+x)) throw Error();
    return +x;
  };
  const product = () => { let v = value(); while (t[i] === '*' || t[i] === '/') v = t[i++] === '*' ? v * value() : v / value(); return v; };
  const sum = () => { let v = product(); while (t[i] === '+' || t[i] === '-') v = t[i++] === '+' ? v + product() : v - product(); return v; };
  const result = sum();
  if (i < t.length || !isFinite(result)) throw Error();
  return parseFloat(result.toPrecision(12));
}
calcEquals = () => {
  try { const r = calculate(calcExpr); calcExpr = String(r); $('#calc-display').textContent = r; }
  catch { calcExpr = ''; $('#calc-display').textContent = 'Fehler'; }
};
const oExec = executeCommand;
executeCommand = input => {
  const m = input.trim().match(/^calc\s+(.+)$/i);
  if (!m) return oExec(input);
  termPrint($('#terminal-prompt').textContent + ' ' + input, 'terminal-cmd');
  try { termPrint('= ' + calculate(m[1]), 'terminal-ok'); } catch { termPrint('Fehler: ungültiger Ausdruck', 'terminal-err'); }
};

// 7) Impressum und Datenschutz: auf dem Login und im Startmenü erreichbar
const links = () => {
  const box = document.createElement('div');
  box.style.cssText = 'margin-top:12px;font-size:13px;text-align:center';
  [['Impressum', 'impressum'], ['Datenschutz', 'datenschutz']].forEach(([text, id], n) => {
    const a = document.createElement('a');
    a.href = 'impressum.html#' + id; a.target = '_blank'; a.rel = 'noopener'; a.textContent = text;
    a.style.color = 'var(--green-deep)';
    box.append(n ? ' · ' : '', a);
  });
  return box;
};
$('.loginBox').appendChild(links());
$('#startMenu').appendChild(links());
})();