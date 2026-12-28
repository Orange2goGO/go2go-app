// orange2go לעובד: נוכחות, סבב של היום, מכונות, מחסן. זה הכול.
var API = 'https://script.google.com/macros/s/AKfycbz2XgToCgu_mWmyUOduU6KxQF2RPe49ZoD9cv6BBLKoBlerskbwKGkOg_pnmf1khPOw/exec';
// המספרים של החישוב
var CUPS = 75, CRATE = 12.5, KG = 12, MAX_KG = 400, EXTRA = 1.1, TOMORROW = 8; // בראשון ובשלישי קונים גם למחר: פרטנר ועזריאלי חולון
var HOME = { 2: 7, 4: 8 }; // כמה משאירים בבית של יובל בשלישי ובחמישי, ביחד 15 לשישי ושבת
var CLEAN = 7;
var ORDER = ['Partner Rosh HaAyin', 'PT Bull Market', '__home', 'Holon Sayarim', 'Azrieli Holon', 'Azrieli Ramla']; // סדר קבוע

function $(i) { return document.getElementById(i); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
function get(k, d) { try { var v = JSON.parse(localStorage.getItem('w_' + k)); return v == null ? d : v; } catch (e) { return d; } }
function put(k, v) { try { localStorage.setItem('w_' + k, JSON.stringify(v)); return true; } catch (e) { return false; } }
function two(n) { return ('0' + n).slice(-2); }
function today() { var d = new Date(); return two(d.getDate()) + '/' + two(d.getMonth() + 1) + '/' + d.getFullYear(); }
function now() { var d = new Date(); return two(d.getHours()) + ':' + two(d.getMinutes()); }
function toast(t) { var x = $('toast'); x.textContent = String(t).replace(/^[^\u0590-\u05FF0-9]+/, ''); x.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(function () { x.style.display = 'none'; }, 3000); }
function ask(t, ok, fn) { var d = $('dlg'); d.innerHTML = '<div role="dialog" aria-modal="true">' + esc(t) + '<button class="big">' + ok + '</button><button class="big w">לא</button></div>'; d.style.display = 'flex'; var b = d.querySelectorAll('button'), end = function () { d.style.display = 'none'; }; b[0].onclick = function () { end(); fn(); }; b[1].onclick = end; }
var I = { att: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 4-7 8-7s8 2 8 7"/>', plan: '<path d="M5 17H3v-5l2-5h14l2 5v5h-2M9 17h6"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>', mac: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M9 6h6v5H9zM9 16h6"/>', inv: '<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>', net: '<path d="M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0M12 19.5v.01"/>', exp: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h3"/>', prev: '<path d="M9 5l7 7-7 7"/>', next: '<path d="M15 5l-7 7 7 7"/>', ok: '<path d="M4 12.5l5.5 5.5L20 7"/>' };
function ic(k) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + I[k] + '</svg>'; }

var code = get('code', ''), data = get('data', null), st = get('st', null), cur = 'att', busy = {};
function call(q) {
  var c = new AbortController(), t = setTimeout(function () { c.abort(); }, q.file ? 180000 : 60000); q.code = code;
  var r = q.file ? fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(q), signal: c.signal }) // תמונה
    : fetch(API + '?' + Object.keys(q).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&'), { signal: c.signal });
  return r.then(function (r) { return r.json(); })
    .then(function (j) { clearTimeout(t); return j; }, function () { clearTimeout(t); return { net: true, error: 'אין קליטה' }; })
    .then(function (j) { if (j.badCode) { localStorage.removeItem('w_code'); location.reload(); } return j; });
}
// כל פעולה נשמרת קודם בטלפון, ונשלחת לפי הסדר. בלי קליטה היא מחכה
var sending = false;
function act(q) { q.rid = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); q.at = Date.now(); q.who = 'כספי'; if (!put('q', get('q', []).concat(q))) return false; flush(); return true; }
function flush() {
  var q = get('q', [])[0]; if (!q || sending || !code) return; sending = true;
  call(Object.assign({}, q)).then(function (j) {
    sending = false;
    if (j.net || /עסוקה/.test(j.error || '')) { toast('נשמר. יישלח כשתהיה קליטה'); return; }
    put('q', get('q', []).filter(function (x) { return x.rid !== q.rid; }));
    if (j.error || j.bad) toast(j.error || j.msg);
    if (q.file) { if (!j.error) toast('החשבונית נשלחה'); else if (!E.file) { E = { file: q.file, amt: q.amount, k: q.k }; if (cur === 'exp') draw(); } } // לא נקלטה: חוזרת למסך, לא הולכת לאיבוד
    if (j.status && !get('q', []).some(function (x) { return x.api === 'press'; })) setSt(j.status);
    if (j.data && j.data.machines && !get('q', []).length) setData(j.data);
    if (get('q', []).length) flush(); else if (j.error) load();
  });
}
function setSt(s) { st = s; put('st', s); if (cur === 'att') draw(); }
function setData(d) { data = d; put('data', d); if (cur !== 'att' && !(document.activeElement && document.activeElement.tagName === 'INPUT')) draw(); }
function load() {
  if (get('q', []).length) { flush(); return; }
  call({ api: 'status' }).then(function (j) { if (!j.error && !get('q', []).length) setSt(j); else if (!st) setSt({}); });
  call({ api: 'data' }).then(function (j) { if (j.machines && !get('q', []).length) setData(j); });
}

// ---------- נוכחות ----------
function attNow() { return st && st.date === today() ? st : { start: '', end: '' }; }
function press(k) {
  var a = attNow(), s = { date: today(), start: a.start || now(), end: k === 'out' ? now() : '' };
  act({ api: 'press', kind: k }); setSt(s);
}
function attGo() {
  var a = attNow(); if (!a.start) return press('in');
  var p = a.start.split(':'), d = new Date(), m = d.getHours() * 60 + d.getMinutes() - p[0] * 60 - p[1];
  if (a.end) ask('לעדכן את הסיום ל־' + now() + '?', 'כן', function () { press('out'); });
  else if (m < 30) ask('כבר סיימת?', 'סיימתי', function () { press('out'); }); // לחיצה כפולה בטעות
  else press('out');
}
function vAtt() {
  var a = attNow(), k = a.end ? 'end' : a.start ? 'out' : 'in';
  return '<button id="att" class="' + k + '" onclick="attGo()"' + (st ? '' : ' disabled') + '>' + (k === 'in' ? 'התחלתי' : k === 'out' ? 'סיימתי' : '<bdi>' + esc(a.start) + '</bdi> עד <bdi>' + esc(a.end) + '</bdi>') + '</button>';
}

// ---------- מכונות וסבב ----------
function on(x) { return x.net ? x.net.on : x.state !== 'לא מחובר'; }
function cups(x) { var n = !on(x) ? (x.est ? x.est.n : NaN) : parseInt(x.cups, 10); return n >= 0 && n <= CUPS ? n : null; }
function crates(x) { var n = cups(x); return Math.ceil((CUPS - (n || 0)) / CRATE); } // בדיוק מה שחסר עד מכונה מלאה
function full(x, s) { return !!(s && (s.done || s.auto)) || !!(x.refill && x.refill.days === 0); }
function by(m) { return data.machines.filter(function (x) { return x.name === m; })[0]; }
function idx(m) { var i = ORDER.indexOf(m); return i < 0 ? 99 : i; }
function waze(a) { return '<a class="wz" target="_blank" rel="noopener" aria-label="וויז" href="https://waze.com/ul?q=' + encodeURIComponent(a) + '&navigate=yes">' + ic('plan') + '</a>'; }
function cupBar(x) { var n = cups(x); return '<div class="cup"><b>' + (n == null ? '?' : n) + '</b><div class="bar">' + (n ? '<i style="width:' + Math.round(n / CUPS * 100) + '%"></i>' : '') + '</div></div>'; }
function row(name, mid, side, addr) { return '<div class="row"><div class="n"><b>' + esc(name) + '</b>' + mid + '</div>' + side + waze(addr) + '</div>'; }
function cr(n) { return '<div class="cr"><b>' + n + '</b>' + (n === 1 ? 'ארגז' : 'ארגזים') + '</div>'; }
var off = 0, DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']; // off: כמה ימים קדימה מסתכלים
function plan() {
  var L = (data.route && data.route.days) || [], t = L[0], d = new Date(), key = d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  if (!t || t.day !== key) return null; // נתונים של אתמול: לא מציגים סבב ישן
  off = Math.max(0, Math.min(off, L.length - 1, 6)); t = L[off]; d.setDate(d.getDate() + off);
  if (t.type !== 'work') return { off: true, d: d };
  var S = t.stops.filter(function (s) { return by(s.m); }).sort(function (a, b) { return idx(a.m) - idx(b.m); }), need = 0, max = Math.floor(MAX_KG / KG);
  S.forEach(function (s) { var x = by(s.m); s.full = !off && full(x, s); s.n = off ? Math.ceil(CUPS / CRATE) : crates(x); if (!s.full) need += s.n; });
  var home = HOME[d.getDay()] || 0, leave = off ? home : Math.max(0, Math.min(home, max - need)); // קודם המכונות, ואז מה שמשאירים בבית של יובל
  var n = Math.min(max, Math.ceil(need * EXTRA) + leave + (d.getDay() === 0 || d.getDay() === 2 ? TOMORROW : 0));
  if (off) return { S: S, n: n, leave: leave, pack: !t.fromCar, d: d }; // יום אחר: עוד לא יודעים כמה יחסר, אז המקסימום
  var k = get('load', {}); if (k.day !== key || k.v !== 5) k = { v: 5, day: key, n: 0, leave: leave }; // אחרי שממלאים, המספר לקנייה לא יורד
  if (n > k.n) k.n = n; put('load', k);
  return { S: S, n: k.n, leave: k.leave, pack: !t.fromCar, d: d };
}
function dayBar(d) {
  return '<div class="day"><button aria-label="היום הקודם" onclick="setDay(-1)"' + (off ? '' : ' disabled') + '>' + ic('prev') + '</button><b>' + DAYS[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1) + '</b><button aria-label="היום הבא" onclick="setDay(1)"' + (off < 6 ? '' : ' disabled') + '>' + ic('next') + '</button></div>';
}
function setDay(k) { off += k; draw(); }
function vPlan() {
  var p = data && plan(); if (!p) return '<div class="none">טוען...</div>';
  if (p.off) return dayBar(p.d) + '<div class="none">אין סבב</div>';
  var R = data.route, h = dayBar(p.d) + '<div class="load"><span><b>' + p.n + '</b>ארגזים</span><span><b>' + p.n * KG + '</b>ק״ג</span></div>';
  if (p.pack && R.start) h += row('בית האריזה', '', '', R.start.addr);
  var home = p.leave && R.homeDrop ? row(R.homeDrop.he, '', cr(p.leave), R.homeDrop.addr) : '', put1 = false;
  p.S.forEach(function (s) {
    var x = by(s.m);
    if (!put1 && idx(s.m) > idx('__home')) { h += home; put1 = true; }
    h += row(x.he, off ? '' : cupBar(x), s.full ? '<div class="cr">' + ic('ok') + '</div>' : cr(s.n), x.addr || x.he);
  });
  return h + (put1 ? '' : home);
}
function vMac() {
  if (!data) return '<div class="none">טוען...</div>';
  var M = data.machines.slice().sort(function (a, b) { return idx(a.name) - idx(b.name); }), h = '', F = '', C = '';
  var on1 = M.filter(on).length, off1 = M.length - on1;
  h = '<div class="sum"><span class="net">' + ic('net') + on1 + ' מחוברות</span>' + (off1 ? '<span class="net off">' + ic('net') + off1 + (off1 === 1 ? ' מנותקת' : ' מנותקות') + '</span>' : '') + '</div>';
  var f = function (x, t, b) { F += '<div class="flt"><div><b>' + esc(x.he) + '</b>' + esc(t) + '</div>' + (b || '') + '</div>'; };
  (data.faults || []).forEach(function (y) { f(by(y.machine) || { he: y.he || y.machine }, y.text, '<button class="sm" onclick="clr(\'' + esc(y.id) + '\')">טופל</button>'); });
  M.forEach(function (x) { if (!on(x)) f(x, 'מנותקת'); });
  M.forEach(function (x) { if (x.cleanDays == null || x.cleanDays >= CLEAN) C += '<div class="flt dc"><div><b>' + esc(x.he) + '</b>' + (x.cleanDays == null ? '' : x.cleanDays + ' ימים') + '</div><button class="sm" onclick="cln(\'' + esc(x.name) + '\')">בוצע</button></div>'; });
  return h + M.map(function (x) { return row(x.he, cupBar(x), '<span class="net' + (on(x) ? '' : ' off') + '" role="img" aria-label="' + (on(x) ? 'מחובר' : 'מנותק') + '">' + ic('net') + '</span>', x.addr || x.he); }).join('') + (F ? '<h2>תקלות</h2>' + F : '') + (C ? '<h2>דיפ קלין</h2>' + C : '');
}
function clr(id) { ask('התקלה טופלה?', 'כן', function () { act({ api: 'clear', id: id }); data.faults = data.faults.filter(function (y) { return String(y.id) !== id; }); setData(data); }); }
function cln(m) { ask('נעשה דיפ קלין ב' + by(m).he + '?', 'כן', function () { act({ api: 'clean', m: m }); by(m).cleanDays = 0; setData(data); }); }

// ---------- מחסן של העובד ----------
function items() { return ((data && data.inv && data.inv.items) || []); }
function isPart(x) { return x.per > 0; } // חלק של דיפ קלין
function canClean() { var n = null; items().filter(isPart).forEach(function (x) { var k = Math.floor((+x.wk || 0) / x.per); n = n == null ? k : Math.min(n, k); }); return n || 0; }
function invRow(x) {
  var i = esc(x.id);
  return '<div class="row">' + (x.img ? '<img class="pic" alt="" src="' + esc(x.img) + '">' : '') + '<div class="n"><b>' + esc(x.name) + '</b></div><div class="q"><button aria-label="פחות" onclick="step(\'' + i + '\',-1)">−</button><input id="i-' + i + '" type="number" inputmode="decimal" min="0" aria-label="' + esc(x.name) + '" value="' + (+x.wk || 0) + '" onchange="setQ(\'' + i + '\')"><button aria-label="יותר" onclick="step(\'' + i + '\',1)">+</button></div></div>';
}
function vInv() {
  if (!data) return '<div class="none">טוען...</div>';
  var P = items().filter(isPart), dirty = P.some(function (x) { return x.dwk > 0; });
  return ['oranges', 'cups', 'lids'].map(function (k) { return items().filter(function (x) { return x.id === k; })[0]; }).filter(Boolean).map(invRow).join('') +
    (P.length ? '<div class="load cat"><span>דיפ קלין<br>אפשר לעשות</span><b id="can">' + canClean() + '</b>' + (dirty ? '<button class="sm w" onclick="wash()">שטפתי</button>' : '') + '</div>' + P.map(invRow).join('') : '');
}
function wash() { items().filter(isPart).forEach(function (x) { x.wk = (+x.wk || 0) + (+x.dwk || 0); x.dwk = 0; }); act({ api: 'inv', id: 'all', act: 'wash', loc: 'wk' }); setData(data); } // החלקים שנשטפו חוזרים להיות מוכנים
function step(id, k) { var e = $('i-' + id); e.value = Math.max(0, Math.round(((+e.value || 0) + k) * 10) / 10); setQ(id); }
function setQ(id) { // נשמר שנייה אחרי הלחיצה האחרונה
  var x = items().filter(function (y) { return y.id === id; })[0], v = $('i-' + id).value;
  if (v === '' || !(+v >= 0)) { $('i-' + id).value = +x.wk || 0; return; }
  x.wk = +v; put('data', data); if ($('can')) $('can').textContent = canClean(); clearTimeout(busy[id]);
  busy[id] = setTimeout(function () { delete busy[id]; act({ api: 'inv', id: id, act: 'set', loc: 'wk', n: x.wk, d: +x.dwk || 0 }); }, 1000);
}

// ---------- חשבונית ----------
var KIND = [['תפוזים', 'תפוזים', 'פז פרי הזהב'], ['דלק', 'דלק ונסיעות', 'תחנת דלק'], ['אחר', 'אחר', 'לא צוין']]; // כפתור, קטגוריה, ספק
var E = { file: '', amt: '', k: 0 };
function vExp() {
  if (!E.file) return '<button id="att" class="out" onclick="$(\'cam\').click()">לצלם<br>חשבונית</button>';
  return '<button class="shot" aria-label="לצלם שוב" onclick="$(\'cam\').click()"><img alt="" src="' + E.file + '"></button>' +
    '<div class="kind">' + KIND.map(function (x, i) { return '<button class="' + (i === +E.k ? 'on' : '') + '" onclick="E.k=' + i + ';draw()">' + x[0] + '</button>'; }).join('') + '</div>' +
    '<input id="amt" type="number" inputmode="decimal" min="0" placeholder="סכום ₪" aria-label="סכום בשקלים" value="' + esc(E.amt) + '" oninput="E.amt=this.value"><button class="big" onclick="expSend()">שליחה</button>';
}
function pick(inp) {
  var f = inp.files && inp.files[0]; inp.value = ''; if (!f) return;
  var img = new Image(), u = URL.createObjectURL(f);
  img.onload = function () {
    var s = Math.min(1, 1500 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    E.file = c.toDataURL('image/jpeg', 0.7); URL.revokeObjectURL(u); draw();
  };
  img.onerror = function () { URL.revokeObjectURL(u); toast('התמונה לא נפתחה, לצלם שוב'); };
  img.src = u;
}
function expSend() {
  if (!(+E.amt > 0)) { toast('חסר סכום'); $('amt').focus(); return; }
  var k = KIND[E.k];
  if (!act({ api: 'exp', amount: E.amt, vendor: k[2], cat: k[1], k: E.k, file: E.file })) { toast('אין מקום בטלפון. לשלוח כשתהיה קליטה'); return; }
  E = { file: '', amt: '', k: 0 }; toast('שולח...'); draw(); scrollTo(0, 0);
}

// ---------- מסך ----------
var T = { att: ['נוכחות', vAtt], plan: ['סבב', vPlan], mac: ['מכונות', vMac], inv: ['מחסן', vInv], exp: ['חשבונית', vExp] };
function draw() {
  $('ttl').textContent = T[cur][0]; $('m').innerHTML = T[cur][1]();
  $('nav').innerHTML = Object.keys(T).map(function (k) { return '<button class="' + (k === cur ? 'on' : '') + '" onclick="go(\'' + k + '\')">' + ic(k) + T[k][0] + '</button>'; }).join('');
}
function go(k) { cur = k; off = 0; draw(); scrollTo(0, 0); }
function start() { $('login').hidden = true; $('app').hidden = false; draw(); load(); }
$('login').onsubmit = function (e) {
  e.preventDefault(); var p = $('ph').value.replace(/\D/g, ''), w = $('pw').value.replace(/\D/g, ''); if (!p || !w) return;
  $('lgo').disabled = true; $('lgo').textContent = 'רגע...'; code = p + '-' + w;
  fetch(API + '?api=login&code=' + encodeURIComponent(code)).then(function (r) { return r.json(); }).then(function (j) { if (j.role === 'worker') { put('code', code); start(); } else { code = ''; toast('הטלפון או הסיסמה לא נכונים'); } }, function () { code = ''; toast('אין קליטה'); })
    .then(function () { $('lgo').disabled = false; $('lgo').textContent = 'כניסה'; });
};
if (code) start(); else $('login').hidden = false;
setInterval(function () { if (code && document.visibilityState === 'visible') load(); }, 60000);
document.addEventListener('visibilitychange', function () { if (code && document.visibilityState === 'visible') { off = 0; draw(); load(); } });
addEventListener('online', flush);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
