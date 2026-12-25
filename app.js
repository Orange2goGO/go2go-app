// go2go – האפליקציה בטלפון. הנתונים מגיעים מהסקריפט של גוגל.
var API = 'https://script.google.com/macros/s/AKfycbz2XgToCgu_mWmyUOduU6KxQF2RPe49ZoD9cv6BBLKoBlerskbwKGkOg_pnmf1khPOw/exec';
var FULL = 5, WASTE = 1.2; // ארגזים למכונה מלאה, ותוספת בלאי לסך הכול
var code = localStorage.getItem('go2go_code') || '';
var role = localStorage.getItem('go2go_role') || '';
var cur = '', data = null;
var pendingTake = new URLSearchParams(location.search).get('take'); // מדבקת סריקה: ?take=מזהה

function $(id) { return document.getElementById(id); }
function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; }
function toast(t) { var x = $('toast'); x.textContent = t; x.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(function () { x.style.display = 'none'; }, 4000); }
function api(params) {
  params.code = code;
  var qs = Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
  return fetch(API + '?' + qs).then(function (r) { return r.json(); }).then(function (j) {
    if (j.badCode) { logout(); throw new Error('קוד שגוי'); }
    if (j.error && !j.machines) throw new Error(j.error); // בנתוני מכונות, error הוא רק אזהרה על עדכון שנכשל
    return j;
  });
}
function cfg(key, val) {
  if (!('caches' in window)) return Promise.resolve();
  return caches.open('go2go-cfg').then(function (c) { return c.put('/cfg/' + key, new Response(String(val))); });
}

// ---------- כניסה ----------
function doLogin() {
  var c = $('code').value.trim();
  if (!c) return;
  $('lmsg').textContent = 'בודק...';
  fetch(API + '?api=login&code=' + encodeURIComponent(c)).then(function (r) { return r.json(); }).then(function (j) {
    if (!j.role) { $('lmsg').textContent = 'הקוד לא נכון. נסה שוב.'; return; }
    code = c; role = j.role; if (j.me) localStorage.setItem('go2go_name', j.me);
    localStorage.setItem('go2go_code', code); localStorage.setItem('go2go_role', role);
    cfg('code', code);
    start();
  }).catch(function () { $('lmsg').textContent = 'אין חיבור לאינטרנט. נסה שוב.'; });
}
function logout() {
  localStorage.removeItem('go2go_code'); localStorage.removeItem('go2go_role');
  code = ''; role = '';
  $('app').style.display = 'none'; $('login').style.display = 'block';
}

// צפייה בלבד (השרת חוסם פעולות; כאן רק מסתירים את הכפתורים)
function viewOnly() { return role === 'admin' && (localStorage.getItem('go2go_name') || '') === 'אבא'; }
function partner() { return role === 'admin' && !viewOnly(); }

// קישור להוספת יום העבודה ליומן גוגל (אירוע של יום שלם)
function calBtn(x) {
  var d = x.day.replace(/-/g, ''), n = new Date(x.day + 'T12:00:00'); n.setDate(n.getDate() + 1);
  var d2 = n.getFullYear() + ('0' + (n.getMonth() + 1)).slice(-2) + ('0' + n.getDate()).slice(-2);
  var what = x.stops.map(function (s) { return s.he + ' – ' + s.crates + ' ארגזים'; }).join('\n');
  var url = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('go2go – מילוי מכונות') +
    '&dates=' + d + '/' + d2 + '&details=' + encodeURIComponent(what + (x.load ? '\nלהעמיס ' + x.load + ' ארגזים' : ''));
  return '<a class="btn grey" style="display:block;text-align:center;text-decoration:none;margin-top:8px" target="_blank" rel="noopener" href="' + url + '">📅 הוספה ליומן גוגל</a>';
}

// ---------- לשוניות ----------
function tab(t) {
  if (t === 'att') t = 'plan'; // הנוכחות עברה למסך היום
  ['att', 'mac', 'plan', 'inv', 'sales', 'lead', 'alerts'].forEach(function (x) {
    $('t-' + x).className = 'tab' + (x === t ? ' on' : '');
    var nb = $('n-' + x); if (nb) nb.classList.toggle('on', x === t);
  });
  cur = t;
  $('title').textContent = { att: 'שעון נוכחות', mac: 'מכונות', plan: 'היום', inv: 'מלאי', sales: 'כספים', lead: 'לידים', alerts: 'התראות' }[t];
  localStorage.setItem('go2go_tab', t);
  window.scrollTo(0, 0);
  refresh();
}
function refresh() {
  if (cur === 'plan') { loadStatus(); loadData(); } else if (cur === 'lead') { loadTpl(); loadData(); } else loadData();
}

// ---------- נוכחות ----------
function show(st) {
  $('adate').textContent = 'היום ' + st.date;
  $('s').textContent = st.start || '-'; $('e').textContent = st.end || '-';
}
function busy(b) { $('in').disabled = b; $('out').disabled = b; }
function say(t, bad) { var m = $('amsg'); m.textContent = t; m.style.color = bad ? 'var(--red)' : 'var(--green)'; }
function loadStatus() {
  var c = cacheGet('status'); if (c) { try { show(c); } catch (e) {} }
  api({ api: 'status' }).then(function (j) { cacheSet('status', j); show(j); }).catch(function (e) { say(e.message, true); });
}
function go(k) {
  busy(true);
  // כרגע בלי בדיקת מיקום: לחיצה = רישום
  say('רושם...');
  api({ api: 'press', kind: k })
    .then(function (r) { busy(false); say(r.msg, r.bad); show(r.status); })
    .catch(function (e) { busy(false); say('שגיאה: ' + e.message, true); });
}

// ---------- מכונות, מכירות, התראות ----------
function cls(st) { return st === 'תקין' ? 'ok' : st === 'תקלה' ? 'bad' : st === 'לא מחובר' ? 'off' : ''; }
function crates(c) {
  var m = String(c || '').match(/([0-9]+)[^0-9]+([0-9]+)/);
  if (!m || !+m[2] || +m[1] > +m[2]) return null; // מלאי מעל הקיבולת = לא תקין, לא סופרים
  return Math.max(0, (+m[2] - +m[1]) / +m[2] * FULL);
}
function badStock(c) { var m = String(c || '').match(/([0-9]+)[^0-9]+([0-9]+)/); return !!(m && +m[2] && +m[1] > +m[2]); }
function pendLine(x) { return x.rebootPending == null ? '' : '<div class="state" style="color:var(--green);font-weight:bold">⏳ ריבוט ממתין (נשלח לפני ' + x.rebootPending + ' דק׳) – יתבצע כשהתוכנה הסינית פתוחה במכונה</div>'; }
function money(n) { return Math.round(n).toLocaleString('en-US'); }
// זיכרון מקומי: מציגים מיד את הנתונים האחרונים, ומעדכנים ברקע
function cacheGet(k) { try { var c = JSON.parse(localStorage.getItem('go2go_c_' + k + '_' + role) || 'null'); return c && c.code === code ? c.v : null; } catch (e) { return null; } }
function cacheSet(k, v) { try { localStorage.setItem('go2go_c_' + k + '_' + role, JSON.stringify({ code: code, v: v })); } catch (e) {} }
function loadData() {
  if (!data) { var c = cacheGet('data'); if (c) { try { draw(c); } catch (e) {} } }
  return api({ api: 'data' }).then(function (j) { cacheSet('data', j); draw(j); }).catch(function (e) { toast('שגיאה בטעינה: ' + e.message); });
}
// ---------- ימים: לכל מכונה הימים שבהם מגיעים אליה ----------
var DAYS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
function myLine() { var l = localStorage.getItem('go2go_line'); if (role === 'worker') return ''; return l === 'today' ? l : ''; } // לעובד: ברירת מחדל = המכונות של היום
function pickLine(l) { localStorage.setItem('go2go_line', l); if (data) draw(data); }
function daysTxt(x) { return (x.days || []).map(function (d) { return d + '׳'; }).join(' '); }
function inLine(x) { return myLine() !== 'today' || (x.days || []).indexOf(data.today) >= 0; }
function chips(d) {
  if (role === 'worker') { var wm = wMode(); $('chips').innerHTML = [['all', 'כל המכונות (' + d.machines.length + ')'], ['pick', 'לבחור מכונות' + (picked().length ? ' (' + picked().length + ')' : '')]].map(function (c) { return '<button class="chip' + (c[0] === wm ? ' on' : '') + '" onclick="setWMode(\'' + c[0] + '\')">' + c[1] + '</button>'; }).join(''); return; }
  var l = myLine(), n = d.machines.filter(function (m) { return (m.days || []).indexOf(d.today) >= 0; }).length;
  $('chips').innerHTML = [['today', 'היום (' + n + ')'], ['', 'כל המכונות (' + d.machines.length + ')']].map(function (c) {
    return '<button class="chip' + (c[0] === l ? ' on' : '') + '" onclick="pickLine(\'' + c[0] + '\')">' + esc(c[1]) + '</button>';
  }).join('');
}
function wMode() { return localStorage.getItem('go2go_wmode') === 'pick' ? 'pick' : 'all'; }
function setWMode(m) { localStorage.setItem('go2go_wmode', m); draw(data); }
function picked() { try { return JSON.parse(localStorage.getItem('go2go_pick') || '[]'); } catch (e) { return []; } }
function togglePick(i, ev) { if (ev) ev.stopPropagation(); var name = data.machines[i].name, p = picked(), j = p.indexOf(name); if (j >= 0) p.splice(j, 1); else p.push(name); localStorage.setItem('go2go_pick', JSON.stringify(p)); draw(data); }
var editing = '';
function editM(name) { editing = editing === name ? '' : name; draw(data); }
function saveM(i) {
  var m = data.machines[i];
  var he = $('e-he').value, line = [].slice.call(document.querySelectorAll('.e-ln:checked')).map(function (c) { return c.value; }).join(','), addr = $('e-addr').value, notes = $('e-notes').value;
  var open = [].slice.call(document.querySelectorAll('.e-op:checked')).map(function (c) { return c.value; }).join(','), hours = ($('e-hf').value || '') + '-' + ($('e-ht').value || '');
  toast('שומר...');
  api({ api: 'setm', m: m.name, he: he, line: line, addr: addr, notes: notes, open: open, hours: hours === '-' ? '' : hours }).then(function (r) { editing = ''; toast('✅ נשמר'); draw(r.data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); });
}
function editBox(m, i) {
  var mine = m.days || [];
  var opts = '<div class="dayck">' + DAYS.map(function (l) {
    return '<label><input type="checkbox" class="e-ln" value="' + l + '"' + (mine.indexOf(l) >= 0 ? ' checked' : '') + '><span>' + l + '׳</span></label>';
  }).join('') + '</div>';
  return '<div class="edit"><div class="small">שם במערכת: ' + esc(m.name) + '</div>' +
    '<label>שם בעברית</label><input id="e-he" value="' + esc(m.he === m.name ? '' : m.he) + '" placeholder="למשל: חולון סיירים">' +
    '<label>באילו ימים מגיעים למכונה</label>' + opts +
    '<label>כתובת (לוויז)</label><input id="e-addr" value="' + esc(m.addr || '') + '" placeholder="למשל: הסיירים 5, חולון">' +
    '<label>הערות למקום</label><textarea id="e-notes" rows="4" placeholder="למשל: מפתח אצל השומר. חניה בכניסה האחורית.">' + esc(m.notes || '') + '</textarea>' +
    '<label>ימי פעילות של המקום (בימים האלה בודקים אם המכונה תקועה)</label><div class="dayck">' + DAYS.map(function (l) {
      var op = m.open && m.open.length ? m.open : DAYS;
      return '<label><input type="checkbox" class="e-op" value="' + l + '"' + (op.indexOf(l) >= 0 ? ' checked' : '') + '><span>' + l + '׳</span></label>';
    }).join('') + '</div>' +
    '<label>שעות פעילות</label><div class="row2"><div style="flex:1"><input id="e-hf" type="time" value="' + esc((m.hours || '').split('-')[0] || '') + '"></div><div style="flex:1"><input id="e-ht" type="time" value="' + esc((m.hours || '').split('-')[1] || '') + '"></div></div>' +
    '<button class="btn" onclick="saveM(' + i + ')">שמירה</button></div>';
}
function addContact(i) {
  overlay('<div class="ovt">👤 איש קשר חדש</div><div class="ovn">' + esc(data.machines[i].he || data.machines[i].name) + '</div>' +
    '<label>שם</label><input id="c-name" placeholder="למשל: רונית">' +
    '<label>טלפון</label><input id="c-phone" type="tel" inputmode="tel" placeholder="05X-XXXXXXX">' +
    '<label>איפה עובד / תפקיד</label><input id="c-role" placeholder="למשל: קבלה בלובי, אחזקה, קומה 2">' +
    '<button class="btn" onclick="saveContact(' + i + ')">שמירה</button><button class="btn grey" onclick="overlay(\'\')">ביטול</button>');
}
function saveContact(i) {
  var m = data.machines[i], q = { api: 'contact', m: m.name, name: $('c-name').value.trim(), role: $('c-role').value.trim(), phone: $('c-phone').value.trim() };
  if (!q.name || !q.phone) { toast('צריך שם וטלפון'); return; }
  overlay(''); toast('שומר...');
  api(q).then(function (r) { toast(r.msg); draw(r.data); }).catch(function (e) { toast('שגיאה: ' + e.message); });
}
function delContact(name, row) {
  if (!confirm('למחוק את איש הקשר?')) return;
  api({ api: 'contact', m: name, del: row }).then(function (r) { toast('נמחק'); draw(r.data); }).catch(function (e) { toast('שגיאה: ' + e.message); });
}
function waNum(p) { p = String(p).replace(/[^0-9]/g, ''); return p.charAt(0) === '0' ? '972' + p.slice(1) : p; }
function contactsLine(x) {
  if (!x.contacts || !x.contacts.length) return '';
  return '<div class="contacts">' + x.contacts.map(function (c) {
    return '<div class="crow">👤 <b>' + esc(c.name) + '</b>' + (c.role ? ' · ' + esc(c.role) : '') + ' · <span class="small">' + esc(c.phone) + '</span>' +
      ' <a class="cbtn" href="tel:' + esc(c.phone) + '">📞</a><a class="cbtn" href="https://api.whatsapp.com/send?phone=' + waNum(c.phone) + '" target="_blank">💬</a>' +
      ' <button class="eb" onclick="delContact(\'' + esc(x.name) + '\',\'' + esc(c.row) + '\')">🗑️</button></div>';
  }).join('') + '</div>';
}
function placeBox(x, i) {
  return '<div class="notes" style="border-right-color:var(--green)">🗑️ <b>זבל:</b> ' + (x.trash ? esc(x.trash) : '<span class="small">לא נכתב</span>') + '<br>🚰 <b>מים / ברז:</b> ' + (x.water ? esc(x.water) : '<span class="small">לא נכתב</span>') + '</div>' +
    '<button class="btn grey" onclick="placeEdit(' + i + ')">✏️ עריכה</button>';
}
function placeEdit(i) {
  var x = data.machines[i];
  overlay('<div class="ovt">🗑️ זבל ו־🚰 מים</div><div class="ovn">' + esc(x.he || x.name) + '</div>' +
    '<label>איפה זורקים זבל</label><textarea id="p-trash" rows="2" placeholder="למשל: פח ירוק ליד החניה, מאחורי הבניין">' + esc(x.trash || '') + '</textarea>' +
    '<label>איפה ממלאים מים / ברז</label><textarea id="p-water" rows="2" placeholder="למשל: ברז במטבחון בקומה 1">' + esc(x.water || '') + '</textarea>' +
    '<button class="btn" onclick="placeSave(' + i + ')">שמירה</button><button class="btn grey" onclick="overlay(\'\')">ביטול</button>');
}
function placeSave(i) {
  var x = data.machines[i]; overlay(''); toast('שומר...');
  api({ api: 'place', m: x.name, trash: $('p-trash').value.trim(), water: $('p-water').value.trim() }).then(function (r) { toast(r.msg); draw(r.data); }).catch(function (e) { toast('שגיאה: ' + e.message); });
}
function refillLine(x) {
  if (!x.refill) return '';
  var dd = x.refill.days;
  return '<div class="refill">📦 מילוי אחרון: ' + (dd === 0 ? 'היום' : dd === 1 ? 'אתמול' : 'לפני ' + dd + ' ימים') +
    ' · ' + esc(String(x.refill.at).split(' ')[1] || '') + ' · נוספו ' + esc(x.refill.added) + ' כוסות' +
    (x.refill.who ? ' · ' + esc(x.refill.who) :
      ' · לא סומן מי מילא') + '</div>';
}
function claimRefill(b) {
  var who = prompt('השם שלך:', localStorage.getItem('go2go_name') || '');
  if (who == null) return;
  who = who.trim(); if (!who) { toast('צריך לכתוב שם'); return; }
  localStorage.setItem('go2go_name', who);
  b.disabled = true;
  api({ api: 'refillwho', m: b.getAttribute('data-m'), who: who }).then(function (r) { toast(r.msg); draw(r.data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); b.disabled = false; });
}
// ---------- דף מכונה ----------
function wazeUrl(x) { return 'https://waze.com/ul?q=' + encodeURIComponent(x.addr || x.he || x.name) + '&navigate=yes'; }
function infoLines(x, d) {
  var off = x.state === 'לא מחובר';
  var n = off ? NaN : parseInt(x.cups, 10), low = !isNaN(n) && n <= 10, k = off ? null : crates(x.cups);
  var bad = !off && badStock(x.cups);
  return '<div class="cups' + (low || bad ? ' low' : '') + '">' + (x.cups && !off ? '🥤 ' + esc(x.cups) + ' כוסות' : 'כוסות: לא ידוע') + (bad ? ' · ⚠️ מלאי לא תקין – לעדכן במכונה' : low ? ' · מעט כוסות!' : '') + '</div>' + pendLine(x) +
    (off ? '<div class="state" style="color:var(--red);font-weight:bold">🔴 לא מחוברת' + (x.detail ? ' · ' + esc(x.detail) : '') + '</div>' : '') +
    refillLine(x) + cleanLine(x, d.cleanDays || 7);
}
var curM = null; // השם במערכת של המכונה שפתוחה בדף נפרד
function showM(i) {
  curM = data.machines[i].name; editing = '';
  history.pushState({ m: curM }, '');
  drawM(); window.scrollTo(0, 0);
}
function closeM() { if (history.state && history.state.m) history.back(); else { curM = null; drawM(); } }
window.addEventListener('popstate', function () { curM = null; editing = ''; drawM(); });
function drawM() {
  var box = $('mdetail');
  if (!box) { box = document.createElement('div'); box.id = 'mdetail'; document.body.appendChild(box); }
  var i = -1;
  if (curM && data) data.machines.forEach(function (m, j) { if (m.name === curM) i = j; });
  if (i < 0) { box.style.display = 'none'; curM = null; return; }
  var x = data.machines[i], he = esc(x.he || x.name), mx = data.cleanDays || 7;
  var faults = data.faults.filter(function (f) { return f.machine === x.name; });
  var off = x.state === 'לא מחובר', n = off ? NaN : parseInt(x.cups, 10), k = off ? null : crates(x.cups);
  var pill = off ? ['🔴 מנותקת', 'p-red'] : faults.length ? ['⚠️ יש תקלה', 'p-red'] : ['✅ תקינה', 'p-green'];
  var dd = x.cleanDays, cleanLate = dd == null || dd >= mx;
  var cleanTxt = dd == null ? 'עוד לא נרשם' : dd === 0 ? 'היום' : dd === 1 ? 'אתמול' : 'לפני ' + dd + ' ימים';
  var rf = x.refill, rfTxt = !rf ? 'עוד לא זוהה' : (rf.days === 0 ? 'היום' : rf.days === 1 ? 'אתמול' : 'לפני ' + rf.days + ' ימים') + (rf.who ? ' · ' + esc(rf.who) : '');
  var fText = faults.map(function (f) { return f.text; }).join(', ');
  var sec = function (title, body) { return '<div class="sec"><div class="sect">' + title + '</div>' + body + '</div>'; };
  var h = '<div class="mhead"><button class="back" onclick="closeM()">→</button><b>' + he + '</b>' +
    (role === 'admin' ? '<button class="hb" onclick="editM(\'' + esc(x.name) + '\');drawM()">✏️ עריכה</button>' : '<span style="width:40px"></span>') + '</div>' +
    '<div class="mbody">' +
    // כותרת: מצב + כתובת + וויז
    '<div class="hero"><span class="pill ' + pill[1] + '">' + pill[0] + '</span>' +
    (x.addr ? '<div class="addr">📍 ' + esc(x.addr) + '</div>' : '') +
    (off && x.detail ? '<div class="addr">' + esc(x.detail) + '</div>' : '') +
    '<a class="btn wzb" href="' + wazeUrl(x) + '" target="_blank">🚗 ניווט בוויז</a></div>' +
    (editing === x.name ? editBox(x, i) : '') +
    // שלוש קוביות מספרים
    '<div class="tiles">' +
    '<div class="tile"><b>' + (isNaN(n) ? '?' : n) + '</b><span>כוסות מתוך 75</span></div>' +
    '<div class="tile"><b>' + (k == null ? '?' : Math.round(k * 10) / 10) + '</b><span>ארגזים חסרים</span></div></div>' +
    (!off && badStock(x.cups) ? '<div class="state" style="color:var(--red);font-weight:bold;text-align:center">⚠️ מלאי לא תקין: כתוב ' + n + ', המכונה מחזיקה 75. לעדכן את המלאי במכונה.</div>' : '') + pendLine(x) +
    // מצב עבודה
    '<div class="rows">' +
    (cleanLate || dd >= mx - 1 ? '<div class="r"><span>🧽 דיפ קלין</span><b class="' + (cleanLate ? 'red' : '') + '">' + cleanTxt + (cleanLate ? ' · צריך לנקות' : '') + '</b></div>' : '') +
    '<div class="r"><span>📦 מילוי אחרון</span><b>' + rfTxt + '</b></div></div>' +
    // תקלות
    sec('⚠️ תקלות במכונה', faults.map(function (f) {
      return '<div class="fault"><div><b>' + esc(f.text) + '</b><div class="small">' + (f.since ? 'מאז ' + esc(f.since) : '') + '</div></div>' +
        '<button class="sbtn" data-id="' + esc(f.id) + '" data-m="' + he + '" onclick="clr(this)">ניקוי תקלה</button></div>';
    }).join('') || '<div class="okbox">✅ אין תקלות פעילות כרגע</div>') +
    sec('💳 תקלות בנאייקס', '<div class="okbox grey">עוד לא מחובר. יעבוד אחרי שנכניס את המפתח של נאייקס.</div>') +
    // כפתורי פעולה גדולים
    sec('מה עשית במכונה?', '<div class="grid">' +
      '<button class="act" data-m="' + esc(x.name) + '" data-he="' + he + '" onclick="doClean(this)"><i>🧽</i>עשיתי דיפ קלין</button>' +
      (rf && !rf.who ? '<button class="act" data-m="' + esc(x.name) + '" onclick="claimRefill(this)"><i>📦</i>אני מילאתי</button>' : '') +
      '</div>') +
    // הערות
    sec('📝 הערות למקום', x.notes ? '<div class="notes">' + esc(x.notes).replace(/\n/g, '<br>') + '</div>'
      : '<div class="none">' + (role === 'admin' ? 'אין עדיין. אפשר לכתוב דרך "עריכה" למעלה.' : 'אין הערות.') + '</div>') +
    // אנשי קשר
    sec('🗑️ זבל ומים', placeBox(x, i)) +
    sec('👤 אנשי קשר', (contactsLine(x) || '<div class="none">אין עדיין.</div>') + '<button class="btn grey" onclick="addContact(' + i + ')">➕ איש קשר</button>') +
    (x.zid ? sec('🔄 המכונה תקועה?', '<div class="small" style="text-align:center">ריבוט עובד רק כשהמכונה מחוברת והתוכנה הסינית פתוחה על המסך. לוקח כדקה.</div>' + (x.rebootLock
      ? '<button class="btn rb" disabled>🔄 ריבוט נעול עוד ' + x.rebootLock + ' דקות</button>' +
        '<div class="small" style="text-align:center">הרגע נעשה ריבוט. מחכים שהמכונה תעלה.</div>'
      : '<button class="btn rb" onclick="reboot(\'' + esc(x.zid) + '\',\'' + he + '\')">🔄 ריבוט למכונה</button>' +
        '<div class="small" style="text-align:center">המערכת עושה ריבוט לבד בתקלה. ידני רק אם הגיעה הודעה שלא הסתדר.</div>')) : '') +
    '</div>';
  box.innerHTML = h; box.style.display = 'block';
}

function draw(d) {
  if (role === 'sales' || d.role === 'sales') { data = d; drawLeads(d); return; }
  data = d;
  if (curM) setTimeout(drawM, 0);
  chips(d);
  $('last').textContent = d.last ? 'עודכן לאחרונה: ' + d.last : 'עוד אין נתונים';
  var w = '';
  if (d.stale) w += '<div class="warn">' + (d.ageMin == null ? 'עוד אין נתונים מהמערכת.' : 'אין עדכון כבר ' + d.ageMin + ' דקות. ייתכן שהנתונים לא עדכניים.') + '</div>';
  if (d.error) w += '<div class="warn">העדכון האחרון נכשל: ' + esc(d.error) + '</div>';
  $('warn').innerHTML = w;
  var total = 0;
  var shown = d.machines.map(function (x, i) { return [x, i]; }).filter(function (p) { return inLine(p[0]); });
  $('machines').innerHTML = shown.map(function (p) {
    var x = p[0], i = p[1];
    var off = x.state === 'לא מחובר'; // מכונה לא מחוברת: המלאי שלה לא עדכני, לא מציגים ולא סופרים
    var n = off ? NaN : parseInt(x.cups, 10), low = !isNaN(n) && n <= 10, k = off ? null : crates(x.cups);
    var wp = role === 'worker' && wMode() === 'pick', pk = wp && picked().indexOf(x.name) >= 0;
    if (k != null && (!wp || pk)) total += k;
    var nf = d.faults.filter(function (f) { return f.machine === x.name; }).length;
    return '<div class="card tap ' + cls(x.state) + '" onclick="showM(' + i + ')">' +
      '<div class="row"><div class="name">' + esc(x.he || x.name) + '</div>' +
      '<a class="wz" href="' + wazeUrl(x) + '" target="_blank" onclick="event.stopPropagation()">🚗 וויז</a></div>' +
      ((x.days || []).length && role !== 'worker' ? '<span class="line">ימים ' + esc(daysTxt(x)) + '</span>' : '') +
      infoLines(x, d) +
      (nf ? '<div class="state" style="color:var(--red);font-weight:bold">⚠️ ' + nf + ' תקלות פתוחות</div>' : '') +
      (wp ? '<button class="lb" style="width:100%;margin-top:8px;' + (pk ? 'background:var(--green);color:#fff' : '') + '" onclick="togglePick(' + i + ', event)">' + (pk ? '✔ עובר כאן' : 'לסמן: עובר כאן') + (pk && k != null ? ' · ' + (Math.round(k * 10) / 10) + ' ארגזים' : '') + '</button>' : '') +
      '<div class="go">לפרטים ופעולות ›</div>' +
      '</div>';
  }).join('') || '<div class="sub">אין מכונות היום.</div>';
  var ln = myLine() === 'today' ? ' היום' : '';
  if (role === 'worker' && wMode() === 'pick') $('buy').innerHTML = picked().length ? '<div class="buybox">🍊 סה״כ להביא ל-' + picked().length + ' מכונות: <b>' + Math.ceil(total * WASTE) + ' ארגזים</b></div>' : '<div class="buybox">סמן מכונות כדי לראות כמה ארגזים להביא</div>';
  else $('buy').innerHTML = shown.length ? '<div class="buybox">🍊 סה״כ להביא' + ln + ': <b>' + Math.ceil(total * WASTE) + ' ארגזים</b></div>' : '';
  $('faults').innerHTML = d.faults.filter(inLine).map(function (x) {
    return '<div class="card bad"><div class="name">' + esc(x.he || x.machine) + '</div><div class="state">' + esc(x.text) + '</div>' +
      '<div class="small">' + (x.since ? 'מאז ' + esc(x.since) : '') + '</div>' +
      '<button class="btn" data-id="' + esc(x.id) + '" data-m="' + esc(x.he || x.machine) + '" onclick="clr(this)">ניקוי תקלה</button></div>';
  }).join('') || '<div class="okbox">✅ אין תקלות פעילות כרגע</div>';
  if (d.sales) {
    var c = 0, a = 0;
    var lines = d.sales.map(function (s) {
      c += s.cups; a += s.amount;
      return '<div class="row"><span>' + esc(s.he) + '</span><b>' + s.cups + ' כוסות | ' + money(s.amount) + ' ₪</b></div>';
    }).join('');
    $('sales').innerHTML = '<div class="sub">' + esc(d.salesDate) + (d.salesAt ? ' | נכון ל-' + esc(d.salesAt) : '') + '</div>' + lines +
      '<div class="row tot"><span>סה״כ היום</span><span>' + c + ' כוסות | ' + money(a) + ' ₪</span></div>';
  }
  $('alerts').innerHTML = (d.alerts || []).map(function (a) {
    return '<div class="alert"><b>' + esc(a.title) + '</b>' + esc(a.body) + '<div class="small">' + esc(a.at) + '</div></div>';
  }).join('') || '<div class="sub">עוד אין התראות.</div>';
  drawInv(d); drawShifts(d); drawPlan(d); drawFin(d); drawLeads(d);
  if (d.alerts && d.alerts.length) cfg('seen', d.alerts[0].id);
}
// ---------- דיפ קלין (חובה פעם בשבוע) ----------
function cleanLine(x, max) {
  var dd = x.cleanDays, late = dd == null || dd >= max;
  if (!late && dd < max - 1) return ''; // ברשימה: מופיע רק כשמתקרב מועד הניקוי
  var txt = dd == null ? 'עוד לא נרשם דיפ קלין'
    : 'דיפ קלין אחרון: ' + (dd === 0 ? 'היום' : dd === 1 ? 'אתמול' : 'לפני ' + dd + ' ימים') + ' · ' + esc(x.cleanWho);
  return '<div class="clean' + (late ? ' late' : '') + '">🧽 ' + txt + (late ? ' · צריך לנקות!' : '') + '</div>';
}
function doClean(b) {
  var who = localStorage.getItem('go2go_name') || '';
  who = prompt('מי ניקה את ' + b.getAttribute('data-he') + '?\nכתוב את השם שלך:', who);
  if (who == null) return;
  who = who.trim();
  if (!who) { toast('צריך לכתוב שם'); return; }
  localStorage.setItem('go2go_name', who);
  var old = b.innerHTML; b.disabled = true; b.innerHTML = 'רושם...';
  api({ api: 'clean', m: b.getAttribute('data-m'), who: who }).then(function (r) { toast(r.msg); draw(r.data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); b.disabled = false; b.innerHTML = old; });
}
function clr(b) {
  if (!confirm('לנקות את התקלה ב' + b.getAttribute('data-m') + '?')) return;
  b.disabled = true; b.textContent = 'מנקה...';
  api({ api: 'clear', id: b.getAttribute('data-id') }).then(function (r) { toast(r.msg); draw(r.data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); b.disabled = false; b.textContent = 'ניקוי תקלה'; });
}
function reboot(id, name) {
  if (!confirm('לעשות ריבוט למכונה ' + name + '?\nהריבוט לוקח כדקה, ומתבצע רק כשהתוכנה הסינית פתוחה במכונה.')) return;
  toast('שולח פקודת ריבוט...');
  api({ api: 'reboot', m: id }).then(function (r) { toast(r.msg); }).catch(function (e) { toast(e.message); });
}

// ---------- התראות לטלפון ----------
function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent); }
function standalone() { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }
function pushBar() {
  var bar = $('pushbar');
  if (!('serviceWorker' in navigator)) { bar.innerHTML = ''; return; }
  if (isIOS() && !standalone()) {
    bar.innerHTML = '<div class="warn">📲 כדי לקבל התראות באייפון: לוחצים על כפתור השיתוף ⬆️, בוחרים "הוסף למסך הבית", ופותחים את go2go מהאייקון.</div>';
    return;
  }
  if (!('PushManager' in window) || !('Notification' in window)) { bar.innerHTML = ''; return; }
  if (Notification.permission === 'granted' && localStorage.getItem('go2go_push') === code) { bar.innerHTML = ''; return; }
  if (Notification.permission === 'denied') {
    bar.innerHTML = '<div class="warn">ההתראות חסומות. אפשר להפעיל אותן בהגדרות הטלפון, תחת go2go.</div>';
    return;
  }
  bar.innerHTML = '<button class="btn blue" onclick="enablePush()">🔔 הפעלת התראות בטלפון</button>';
}
function b64(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
  return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); });
}
function enablePush() {
  Notification.requestPermission().then(function (p) {
    if (p !== 'granted') { pushBar(); return; }
    return Promise.all([navigator.serviceWorker.ready, api({ api: 'vapid' })]).then(function (r) {
      return r[0].pushManager.getSubscription().then(function (old) {
        return old || r[0].pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(r[1].key) });
      });
    }).then(function (sub) {
      return api({ api: 'sub', sub: JSON.stringify(sub) });
    }).then(function () {
      localStorage.setItem('go2go_push', code);
      cfg('code', code);
      if (data && data.alerts && data.alerts.length) cfg('last', data.alerts[0].id);
      toast('✅ ההתראות הופעלו');
      pushBar();
    });
  }).catch(function (e) { toast('לא הצלחתי להפעיל התראות: ' + e.message); });
}

// ---------- הפעלה ----------
function start() {
  $('login').style.display = 'none'; $('app').style.display = 'block';
  $('n-sales').style.display = role === 'admin' ? '' : 'none';
  $('n-lead').style.display = role === 'admin' || role === 'sales' ? '' : 'none';
  $('l-out').style.display = role === 'sales' ? '' : 'none';
  ['mac', 'plan', 'inv', 'alerts'].forEach(function (x) { $('n-' + x).style.display = role === 'sales' || (role === 'worker' && x === 'inv') ? 'none' : ''; });
  var q = new URLSearchParams(location.search).get('tab');
  var t = pendingTake ? 'inv' : q || localStorage.getItem('go2go_tab') || 'plan';
  if ((t === 'sales' || t === 'lead') && role !== 'admin') t = 'mac';
  if (role === 'sales') t = 'lead';
  if (role === 'worker' && t === 'inv') t = 'mac';
  $('clock').style.display = viewOnly() ? 'none' : '';
  tab(t);
  if (role !== 'sales') pushBar();
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js');
  navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.tab) tab(e.data.tab); });
}
setInterval(function () { if (code && document.visibilityState === 'visible' && cur !== 'att') loadData(); }, 60000);
document.addEventListener('visibilitychange', function () { if (code && document.visibilityState === 'visible') refresh(); });
$('code').addEventListener('keydown', function (e) { if (e.key === 'Enter') doLogin(); });
if (code) { cfg('code', code); start(); } else { $('login').style.display = 'block'; }

// ---------- שליחת פרטים ללקוח (רק מנהל) ----------
var tpls = null;
function loadTpl() {
  if (tpls) return;
  $('l-prev').textContent = 'טוען נוסחים...';
  api({ api: 'tpl' }).then(function (r) {
    tpls = r.list || [];
    var last = localStorage.getItem('go2go_ltype');
    $('l-type').innerHTML = tpls.map(function (t) {
      return '<option' + (t.type === last ? ' selected' : '') + '>' + esc(t.type) + '</option>';
    }).join('');
    lfiles = r.files || [];
    $('l-files').textContent = lfiles.length ? '📎 יצורפו למייל: ' + lfiles.map(function (f) { return f.name || f; }).join(', ') + '. בוואטסאפ יישלחו כקישור.' : 'אין קבצים לצירוף בתיקייה.';
    preview();
  }).catch(function (e) { $('l-prev').textContent = 'שגיאה: ' + e.message; });
}
var lfiles = [];
function curTpl() {
  var v = $('l-type').value;
  return (tpls || []).filter(function (t) { return t.type === v; })[0];
}
function fillT(s) {
  var n = $('l-name').value.trim(), p = $('l-place').value.trim();
  s = String(s || '');
  if (!n) s = s.replace(/היי \[שם\],?/g, 'היי,');
  return s.split('[שם]').join(n).split('[מקום]').join(p || '[מקום]');
}
function preview() {
  var t = curTpl();
  if (!t) return;
  localStorage.setItem('go2go_ltype', t.type);
  $('l-who').textContent = t.who ? 'פונים אל: ' + t.who : '';
  $('l-prev').innerHTML = '<b>' + esc(fillT(t.subject)) + '</b>' + esc(fillT(t.body));
}
function leadQ() {
  return { type: $('l-type').value, name: $('l-name').value.trim(), place: $('l-place').value.trim(),
    email: $('l-email').value.trim(), phone: $('l-phone').value.trim() };
}
function sendMail() {
  var q = leadQ();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(q.email)) { toast('צריך מייל תקין'); return; }
  if (!q.place) { toast('צריך שם מקום'); return; }
  if (!confirm('לשלוח עכשיו מייל ל' + (q.name || q.email) + '?\n' + q.email)) return;
  var b = $('l-mail'); b.disabled = true; b.textContent = 'שולח...';
  q.api = 'lead'; q.lid = curLead; q.who = myName();
  api(q).then(function (r) { toast(r.msg); $('l-name').value = ''; $('l-place').value = ''; $('l-email').value = ''; $('l-phone').value = ''; curLead = ''; $('l-cur').textContent = ''; preview(); loadData(); })
    .catch(function (e) { toast('המייל לא נשלח: ' + e.message); })
    .then(function () { b.disabled = false; b.textContent = '📧 שליחת מייל עכשיו'; });
}
function sendWa() {
  var t = curTpl(), q = leadQ();
  if (!t) return;
  var d = q.phone.replace(/[^0-9]/g, '');
  if (d.charAt(0) === '0') d = '972' + d.slice(1);
  var txt = fillT(t.body);
  (lfiles || []).forEach(function (f) {
    if (f.url) txt += '\n\n' + (f.video ? '🎬 סרטון קצר של המכונה:' : '📷 תמונה של המכונה:') + '\n' + f.url;
  });
  // api.whatsapp.com שומר על האימוג'ים (wa.me הופך אותם לסימני שאלה)
  var url = 'https://api.whatsapp.com/send?phone=' + d + '&text=' + encodeURIComponent(txt);
  q.api = 'leadlog'; q.lid = curLead; q.who = myName();
  toast('פותח וואטסאפ...');
  api(q).catch(function () {}).then(function () { window.location.href = url; });
  return;
  window.location.href = url;
}

// ---------- מלאי ----------
// מחסן, אצל העובד וסה"כ. לקיחה מהמחסן: חלקי ניקוי עוברים לעובד, תפוזים וכוסות יוצאים לשימוש.
function apiPost(params) {
  params.code = code;
  return fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(params) })
    .then(function (r) { return r.json(); }).then(function (j) {
      if (j.badCode) { logout(); throw new Error('קוד שגוי'); }
      if (j.error) throw new Error(j.error);
      return j;
    });
}
function num(n) { return Math.round((+n || 0) * 10) / 10; }
function invItem(id) { return ((data && data.inv && data.inv.items) || []).filter(function (x) { return x.id === id; })[0]; }
function drawInv(d) {
  var box = $('inv'); if (!box) return;
  var v = d.inv;
  if (!v || v.error) { box.innerHTML = '<div class="warn">המלאי לא נטען' + (v && v.error ? ': ' + esc(v.error) : '') + '</div>'; return; }
  var c = v.cleans;
  var h = '<div class="hero"><div class="sect" style="margin:0">🧽 דיפ קלינים שהעובד יכול לעשות</div>' +
    '<div class="bignum">' + (c == null ? '—' : c === -1 ? '∞' : c) + '</div>' +
    (c == null ? '<div class="small">עוד לא הוגדר כמה צריך מכל חלק לניקוי אחד.</div>'
      : v.missing.length ? '<div class="small red">חסר אצל העובד: ' + v.missing.map(esc).join(', ') + '</div>' : '<div class="small">לפי החלק שהכי חסר אצל העובד.</div>') + '</div>';
  v.groups.forEach(function (g) {
    var items = v.items.filter(function (x) { return x.group === g; });
    h += '<div class="sec"><div class="sect">' + esc(g) + '</div>' + (items.map(function (x) {
      var tot = num(x.wh + x.wk), low = x.low != null && tot <= x.low, part = g === 'חלקי דיפ קלין';
      return '<div class="inv' + (low ? ' low' : '') + '">' +
        '<div class="invtop">' + (x.img ? '<img src="' + x.img + '" alt="">' : '<span class="noimg">📦</span>') +
        '<div><b>' + esc(x.name) + '</b>' + (part && x.per ? '<div class="small">לניקוי אחד: ' + num(x.per) + (x.reuse ? ' · רב-פעמי' : '') + '</div>' : '') +
        (low ? '<div class="small red">עומד להיגמר!</div>' : '') + '</div>' +
        (role === 'admin' ? '<button class="ib" onclick="invEditBox(\'' + esc(x.id) + '\')">✏️</button>' : '') + '</div>' +
        '<div class="invnums"><div><b>' + num(x.wh) + '</b><span>מחסן</span></div>' +
        (part ? '<div><b>' + num(x.wk) + '</b><span>אצל העובד</span></div>' : '') +
        '<div><b>' + tot + '</b><span>סה״כ ' + esc(x.unit) + '</span></div></div>' +
        '<div class="invbtns"><button onclick="invQty(\'' + esc(x.id) + '\',\'take\')">לקחתי מהמחסן</button>' +
        (part ? '<button onclick="invQty(\'' + esc(x.id) + '\',\'back\')">החזרתי</button><button onclick="invQty(\'' + esc(x.id) + '\',\'broke\')">נשבר</button>' : '') +
        (role === 'admin' ? '<button class="add" onclick="invQty(\'' + esc(x.id) + '\',\'add\')">+ למחסן</button>' : '') + '</div></div>';
    }).join('') || '<div class="none">אין פריטים.</div>') + '</div>';
  });
  if (role === 'admin') h += '<button class="btn" onclick="invEditBox(\'\')">+ פריט חדש</button>';
  box.innerHTML = h;
  if (pendingTake) { var id = pendingTake; pendingTake = null; if (invItem(id)) invQty(id, 'take'); else toast('המדבקה לא מחוברת לפריט קיים'); }
}
var INV_ACT = { take: 'לקחתי מהמחסן', back: 'החזרתי למחסן', broke: 'נשבר / נזרק', add: 'הוספה למחסן' };
function overlay(html) {
  var o = $('ovl');
  if (!o) { o = document.createElement('div'); o.id = 'ovl'; document.body.appendChild(o); }
  o.innerHTML = '<div class="ovbox">' + html + '</div>'; o.style.display = html ? 'flex' : 'none';
}
function invQty(id, act) {
  var x = invItem(id); if (!x) return;
  var nm = localStorage.getItem('go2go_name') || '';
  overlay('<div class="ovt">' + esc(INV_ACT[act]) + '</div><div class="ovn">' + esc(x.name) + '</div>' +
    '<div class="qty"><button onclick="qAdd(-1)">−</button><input id="q-n" type="number" inputmode="decimal" value="1"><button onclick="qAdd(1)">+</button></div>' +
    '<div class="small" style="text-align:center">' + esc(x.unit) + ' · במחסן ' + num(x.wh) + (x.group === 'חלקי דיפ קלין' ? ' · אצל העובד ' + num(x.wk) : '') + '</div>' +
    (nm ? '' : '<input id="q-who" placeholder="השם שלך" style="margin-top:10px">') +
    '<button class="btn" id="q-ok" onclick="invGo(\'' + esc(id) + '\',\'' + act + '\')">אישור</button>' +
    '<button class="btn grey" onclick="overlay(\'\')">ביטול</button>');
}
function qAdd(k) { var i = $('q-n'); i.value = Math.max(0, num(+i.value + k)); }
function invGo(id, act) {
  var n = num($('q-n').value); if (!(n > 0)) { toast('צריך כמות'); return; }
  var w = $('q-who'), who = w ? w.value.trim() : localStorage.getItem('go2go_name');
  if (w && !who) { toast('צריך לכתוב שם'); return; }
  if (w) localStorage.setItem('go2go_name', who);
  $('q-ok').disabled = true; $('q-ok').textContent = 'שומר...';
  api({ api: 'inv', id: id, act: act, n: n, who: who }).then(function (r) { overlay(''); toast(r.msg); draw(r.data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); $('q-ok').disabled = false; $('q-ok').textContent = 'אישור'; });
}
var invImg = '';
function invEditBox(id) {
  var x = invItem(id) || { id: '', name: '', group: 'חלקי דיפ קלין', unit: 'יחידות', per: 1, reuse: false, low: null, img: '', wh: 0, wk: 0 };
  invImg = '';
  var link = location.origin + location.pathname + '?take=' + encodeURIComponent(x.id);
  overlay('<div class="ovt">' + (x.id ? 'עריכת פריט' : 'פריט חדש') + '</div><div class="edit" style="margin:0">' +
    '<label>שם</label><input id="v-name" value="' + esc(x.name) + '" placeholder="למשל: ספוג">' +
    '<label>קבוצה</label><select id="v-group">' + data.inv.groups.map(function (g) { return '<option' + (g === x.group ? ' selected' : '') + '>' + esc(g) + '</option>'; }).join('') + '</select>' +
    '<label>יחידה</label><input id="v-unit" value="' + esc(x.unit) + '">' +
    '<label>כמה צריך לדיפ קלין אחד (רק לחלקי ניקוי)</label><input id="v-per" type="number" inputmode="decimal" value="' + num(x.per) + '">' +
    '<label class="lnck"><input type="checkbox" id="v-reuse"' + (x.reuse ? ' checked' : '') + '> רב-פעמי (לא יורד בניקוי)</label>' +
    '<label>להתריע כשהסה״כ יורד ל־ (ריק = בלי התראה)</label><input id="v-low" type="number" inputmode="decimal" value="' + (x.low == null ? '' : num(x.low)) + '">' +
    '<label>תמונה</label>' + (x.img ? '<img src="' + x.img + '" class="vimg">' : '') + '<input id="v-img" type="file" accept="image/*" onchange="invPic(this)">' +
    '<button class="btn" id="v-ok" onclick="invSaveItem(\'' + esc(x.id) + '\')">שמירה</button>' +
    (x.id ? '<label style="margin-top:16px">תיקון ספירה</label><div class="row2"><input id="v-wh" type="number" inputmode="decimal" value="' + num(x.wh) + '" placeholder="מחסן">' +
      '<input id="v-wk" type="number" inputmode="decimal" value="' + num(x.wk) + '" placeholder="אצל העובד"></div><div class="small">מימין מחסן, משמאל אצל העובד</div>' +
      '<button class="btn grey" onclick="invSet(\'' + esc(x.id) + '\')">שמירת ספירה</button>' +
      '<label style="margin-top:16px">קישור למדבקת סריקה</label><input readonly value="' + esc(link) + '" onclick="this.select()">' +
      '<div class="small">כותבים את הקישור על מדבקת NFC. מצמידים טלפון ומגיעים ישר למסך הלקיחה.</div>' +
      '<button class="btn grey" onclick="invDel(\'' + esc(x.id) + '\')">🗑️ מחיקת פריט</button>' : '') +
    '</div><button class="btn grey" onclick="overlay(\'\')">סגירה</button>');
}
function invPic(inp) {
  var f = inp.files && inp.files[0]; if (!f) return;
  var img = new Image();
  img.onload = function () {
    var s = Math.min(1, 240 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    invImg = c.toDataURL('image/jpeg', 0.7); URL.revokeObjectURL(img.src); toast('✅ התמונה מוכנה. לוחצים שמירה.');
  };
  img.onerror = function () { toast('לא הצלחתי לקרוא את התמונה'); };
  img.src = URL.createObjectURL(f);
}
function invSaveItem(id) {
  var q = { api: 'invedit', id: id, name: $('v-name').value, group: $('v-group').value, unit: $('v-unit').value,
    per: $('v-per').value, reuse: $('v-reuse').checked ? 'כן' : 'לא', low: $('v-low').value };
  if (invImg) q.img = invImg;
  $('v-ok').disabled = true; $('v-ok').textContent = 'שומר...';
  apiPost(q).then(function (r) { overlay(''); toast(r.msg); draw(r.data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); $('v-ok').disabled = false; $('v-ok').textContent = 'שמירה'; });
}
function invSet(id) {
  api({ api: 'inv', id: id, act: 'set', wh: $('v-wh').value, wk: $('v-wk').value }).then(function (r) { overlay(''); toast(r.msg); draw(r.data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); });
}
function invDel(id) {
  if (!confirm('למחוק את הפריט?')) return;
  api({ api: 'invdel', id: id }).then(function (r) { overlay(''); toast(r.msg); draw(r.data); }).catch(function (e) { toast('שגיאה: ' + e.message); });
}

// ---------- סידור עבודה + מלאי תפוזים בבית ----------
function stopsTxt(x) { return x.stops.map(function (s) { return esc(s.he) + ' <b>' + s.crates + '</b>'; }).join(' · '); }
function whoBadge(x) {
  if (x.type === 'off') return '<span class="pbadge grey">אין סבב</span>';
  if (x.type === 'work') return '<span class="pbadge blue">🚚 העובד</span>';
  if (x.who) return '<span class="pbadge green">👤 ' + esc(x.who) + '</span>';
  return role === 'admin' ? '<span class="pbadge red">❓ מי יוצא?</span>' : '<span class="pbadge red">❓ עוד לא נקבע</span>';
}
function drawPlan(d) {
  var box = $('plan'); if (!box) return;
  var R = d.route;
  if (!R || R.error || !R.days) { box.innerHTML = '<div class="warn">הסידור לא נטען' + (R && R.error ? ': ' + esc(R.error) : '') + '</div>'; return; }
  var C = R.cfg, t = R.days[0], h = R.home, me = localStorage.getItem('go2go_name') || '';
  var nextWork = R.days.filter(function (x) { return x.type === 'work' && !x.today; })[0];
  var html = '';
  // --- היום ---
  html += '<div class="phero"><div class="ptitle">היום · יום ' + esc(t.he) + ' ' + esc(t.date) + '</div>' + whoBadge(t);
  if (t.type === 'off') html += '<div class="small">אין היום מכונות לטפל בהן.</div>';
  t.stops.forEach(function (s) {
    var canDo = t.type === 'owner' && partner();
    html += '<div class="pstop' + (s.done ? ' done' : '') + '"><div><b>' + esc(s.he) + '</b><div class="small">בערך ' + s.cups + ' כוסות</div></div>' +
      '<div class="pcr"><b>' + s.crates + '</b><span>ארגזים</span></div>' +
      (s.done ? '<span class="pdone">✔ ' + esc(s.done) + '</span>' : canDo ? '<button class="sbtn go2" onclick="homeUse(\'' + esc(s.m) + '\',\'' + t.day + '\',' + s.crates + ',\'' + esc(s.he) + '\')">מילאתי</button>' : '') + '</div>';
  });
  if (t.type === 'work') html += loadBox(t, C, true);
  if (t.type === 'work' && role === 'worker') html += calBtn(t);
  if (t.type === 'owner' && partner()) {
    if (!t.who) html += '<button class="btn" onclick="shiftGo(\'' + t.day + '\',0)">🚗 אני יוצא היום</button>';
    else if (me && t.who === me) html += '<button class="btn grey" onclick="shiftGo(\'' + t.day + '\',1)">ביטול – אני לא יוצא</button>';
    if (me && t.who === me) html += calBtn(t);
  }
  html += '</div>';
  // --- מלאי בבית ---
  var need = R.homeNeed, ok = h.crates >= need;
  html += '<div class="phome"><div class="ptitle">🏠 תפוזים בבית</div>' +
    '<div class="hnums"><div><b>' + num(h.crates) + '</b><span>ארגזים יש</span></div><div><b class="' + (ok ? 'green' : 'red') + '">' + need + '</b><span>צריך עד הסבב הבא</span></div><div><b>' + Math.round(h.crates * C.kg) + '</b><span>ק״ג בערך</span></div></div>' +
    (need ? '<div class="small ' + (ok ? 'green' : 'red') + '" style="text-align:center">' + (ok ? '✅ מספיק עד שהעובד חוזר' : '⚠️ חסרים ' + num(need - h.crates) + ' ארגזים' + (nextWork ? ' – העובד ישאיר ביום ' + esc(nextWork.he) : '')) + '</div>' : '') +
    (h.at ? '<div class="small" style="text-align:center">עדכון אחרון: ' + esc(h.at) + ' · ' + esc(h.act) + ' · ' + esc(h.who) + '</div>' : '<div class="small" style="text-align:center">עוד לא נספר. לוחצים "ספרתי" וכותבים כמה ארגזים יש.</div>') +
    (viewOnly() ? '' : '<div class="invbtns"><button onclick="homeBox(\'set\')">🔢 ספרתי</button>' +
    (role === 'worker' ? '<button class="add" onclick="homeBox(\'add\',' + (t.type === 'work' ? t.leave : nextWork ? nextWork.leave : 0) + ')">🏠 השארתי בבית</button>'
      : '<button class="add" onclick="homeBox(\'add\')">➕ הגיע לבית</button><button onclick="homeBox(\'use\')">➖ לקחתי</button>') + '</div>') + '</div>';
  // --- השבוע: תצוגה מקוצרת, הסידור המלא בעמוד נפרד ---
  html += weekStrip(R);
  box.innerHTML = html;
  if (wkOpen) drawWeek();
}
// ---------- סידור השבוע: פס ימים קצר במסך היום, ועמוד מלא נפרד ----------
var wkI = 1, wkOpen = false;
function wkWho(x) { if (x.type === 'work') return x.who ? esc(String(x.who).split(' ')[0]) : 'עובד'; if (x.type === 'owner') return x.who ? esc(String(x.who).split(' ')[0]) : '?'; return '–'; }
function wkDays(R, sel, fn) {
  return '<div class="wstrip">' + R.days.map(function (x, i) {
    return '<button class="wd ' + x.type + (x.today ? ' today' : '') + (i === sel ? ' sel' : '') + '" onclick="event.stopPropagation();' + fn + '(' + i + ')">' +
      '<span>' + esc(String(x.he).replace('׳', '')) + '</span><b>' + esc(String(x.date).split('/')[0]) + '</b><i>' + wkWho(x) + '</i></button>';
  }).join('') + '</div>';
}
function weekStrip(R) {
  return '<div class="wcard" onclick="openWeek(1)"><div class="row"><div class="ptitle" style="margin:0">📅 סידור השבוע</div><span class="wlink">לסידור המלא ›</span></div>' +
    wkDays(R, -1, 'openWeek') + '</div>';
}
function openWeek(i) { wkI = i; if (!wkOpen) history.pushState({ wk: 1 }, ''); drawWeek(); window.scrollTo(0, 0); }
function closeWeek() { if (history.state && history.state.wk) history.back(); else hideWeek(); }
function hideWeek() { wkOpen = false; var b = $('wkpage'); if (b) b.style.display = 'none'; }
window.addEventListener('popstate', function () { if (!history.state || !history.state.wk) hideWeek(); });
function wkSel(i) { wkI = i; drawWeek(); }
function drawWeek() {
  var R = data && data.route; if (!R || !R.days) return;
  var box = $('wkpage');
  if (!box) { box = document.createElement('div'); box.id = 'wkpage'; document.body.appendChild(box); }
  wkOpen = true; box.style.display = 'block';
  var C = R.cfg, x = R.days[wkI] || R.days[0], me = localStorage.getItem('go2go_name') || '';
  var h = '<div class="mhead"><button class="back" onclick="closeWeek()">→</button><b>סידור עבודה</b><span style="width:40px"></span></div><div class="mbody">' +
    wkDays(R, wkI, 'wkSel');
  // היום שנבחר
  h += '<div class="phero" style="margin-top:12px"><div class="row"><div class="ptitle" style="margin:0">' + (x.today ? 'היום · ' : '') + 'יום ' + esc(x.he) + ' ' + esc(x.date) + '</div>' + whoBadge(x) + '</div>' +
    '<div class="wsay">' + (x.type === 'work' ? '🚚 העובד עושה סבב בכל המכונות' : x.type === 'owner' ? '👤 ' + (x.who ? esc(x.who) + ' ממלא מהבית' : 'מילוי מהבית – עוד לא נקבע מי יוצא') : 'אין סבב ביום הזה') + '</div>';
  x.stops.forEach(function (s) {
    h += '<div class="pstop' + (s.done ? ' done' : '') + '"><div><b>' + esc(s.he) + '</b><div class="small">בערך ' + s.cups + ' כוסות</div></div>' +
      '<div class="pcr"><b>' + s.crates + '</b><span>ארגזים</span></div>' + (s.done ? '<span class="pdone">✔ ' + esc(s.done) + '</span>' : '') + '</div>';
  });
  if (x.type === 'work') h += loadBox(x, C, true);
  if (x.type === 'owner') h += '<div class="pload">סה״כ <b>' + x.crates + ' ארגזים</b> מהבית</div>';
  if (x.type === 'owner' && partner()) {
    if (!x.who) h += '<button class="btn" onclick="shiftGo(\'' + x.day + '\',0)">🚗 אני יוצא ביום הזה</button>';
    else if (me && x.who === me) h += '<button class="btn grey" onclick="shiftGo(\'' + x.day + '\',1)">ביטול – אני לא יוצא</button>';
    if (me && x.who === me) h += calBtn(x);
  }
  h += '</div>';
  // כל השבוע במבט אחד
  h += '<div class="sect" style="margin-top:18px">כל השבוע</div><div class="wlist">' + R.days.map(function (y, i) {
    return '<button class="wrow' + (i === wkI ? ' sel' : '') + '" onclick="wkSel(' + i + ');window.scrollTo(0,0)"><span><b>יום ' + esc(y.he) + '</b> <span class="small">' + esc(y.date) + '</span></span>' +
      '<span class="wr2">' + (y.stops.length ? y.stops.length + ' מכונות · ' + y.crates + ' ארגזים' : 'אין סבב') + '</span>' + whoBadge(y) + '</button>';
  }).join('') + '</div>';
  if (role === 'admin') {
    var w = R.week;
    h += '<div class="pweek"><b>עלות העובד לשבוע:</b> ' + money(w.cost) + ' ₪ (' + w.workDays + ' ימים, ' + w.hours + ' שעות) · בחודש בערך ' + money(w.cost * 4.33) + ' ₪' +
      '<div class="small">מילוי מהבית: ' + w.ownerDays + ' ימים, ' + w.ownerStops + ' מילויים, ' + w.ownerCrates + ' ארגזים מהבית בשבוע</div></div>';
    h += calcList(data);
  }
  h += '<details class="phelp"><summary>איך זה מחושב?</summary><div>' +
    '• לכל מכונה המערכת יודעת כמה כוסות היא מוכרת בכל יום בשבוע (מהמכירות של 4 השבועות האחרונים, או מהערכה במחשבון).<br>' +
    '• בימי העובד הוא עובר בכל המכונות. בימים שביניהם מגיעים למכונה רק אם היא תיגמר באותו יום.<br>' +
    '• ממלאים כל מכונה במה שנמכר מאז הביקור הקודם. ארגז = ' + C.crateCups + ' כוסות (' + C.kg + ' ק״ג), ועוד ' + Math.round((C.waste - 1) * 100) + '% בלאי.<br>' +
    '• לפני סבב, העובד יודע כמה להשאיר בבית לימי המילוי מהבית, לפי מה שכבר יש בבית.<br>' +
    '• אם מכונה מוכרת יותר מהרגיל ועלולה להיגמר לפני הביקור הבא – מגיעה התראה.</div></details></div>';
  box.innerHTML = h;
}
function loadBox(x, C, big) {
  return '<div class="pload' + (big ? ' pbig' : '') + '">🚚 לטעון: <b>' + x.load + ' ארגזים</b> (בערך ' + x.kg + ' ק״ג)' +
    '<div class="small">' + x.crates + ' לסבב' + (x.leave ? ' + <b>' + x.leave + ' להשאיר בבית</b>' : x.homeNeed ? ' · בבית כבר יש מספיק' : '') +
    (role === 'admin' ? ' · כ-' + x.hours + ' שעות, ' + money(x.cost) + ' ₪' : '') + '</div></div>';
}
var HOME_ACT = { set: '🔢 כמה ארגזים יש בבית?', add: '➕ כמה ארגזים נוספו לבית?', use: '➖ כמה ארגזים לקחת?' };
function homeBox(act, def, m, day, he) {
  var h = data.route.home;
  overlay('<div class="ovt">' + HOME_ACT[act] + '</div>' + (he ? '<div class="ovn">' + esc(he) + '</div>' : '<div class="ovn">תפוזים בבית</div>') +
    '<div class="qty"><button onclick="qAdd(-1)">−</button><input id="q-n" type="number" inputmode="decimal" value="' + (def != null ? def : act === 'set' ? num(h.crates) : 1) + '"><button onclick="qAdd(1)">+</button></div>' +
    '<div class="small" style="text-align:center">ארגזים · בבית עכשיו ' + num(h.crates) + '</div>' +
    '<button class="btn" id="q-ok" onclick="homeGo(\'' + act + '\',\'' + (m || '') + '\',\'' + (day || '') + '\')">אישור</button><button class="btn grey" onclick="overlay(\'\')">ביטול</button>');
}
function homeUse(m, day, crates, he) { homeBox('use', crates, m, day, he + ' – מילאתי'); }
function homeGo(act, m, day) {
  var n = num($('q-n').value);
  if (!(n >= 0) || (act !== 'set' && !(n > 0))) { toast('צריך כמות'); return; }
  var who = myName(true); if (!who) return;
  $('q-ok').disabled = true; $('q-ok').textContent = 'שומר...';
  api({ api: 'home', act: act, n: n, who: who, m: m, day: day }).then(function (r) { overlay(''); toast(r.msg); draw(r.data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); $('q-ok').disabled = false; $('q-ok').textContent = 'אישור'; });
}
// ---------- מחשבון מכונות (שותפים) ----------
var SRC_HE = { sales: 'לפי המכירות', est: 'לפי הערכה', few: 'מעט נתונים', none: 'אין נתונים' };
function calcList(d) {
  var rs = d.rates || []; if (!rs.length) return '';
  return '<div class="sect" style="margin-top:18px">🧮 מחשבון מכונות</div><div class="small" style="margin-bottom:6px">לוחצים על מכונה כדי לשנות הערכה או ימים. מכונה חדשה נכנסת לסידור לבד.</div>' +
    rs.map(function (r, i) {
      return '<div class="card tap" onclick="calcBox(' + i + ')"><div class="row"><b>' + esc(r.he) + '</b><span class="pbadge ' + (r.src === 'sales' ? 'green' : r.src === 'est' ? 'blue' : 'red') + '">' + SRC_HE[r.src] + '</span></div>' +
        '<div class="small">' + (r.avg ? 'בערך <b>' + r.avg + '</b> כוסות ביום · מלאה מחזיקה ' + r.lasts + ' ימים' : 'צריך להכניס הערכה') + '</div>' +
        '<div class="small">מגיעים: ' + r.visit.map(function (x) { return x + '׳'; }).join(' ') + (r.auto ? ' (אוטומטי)' : ' (ימים קבועים)') + '</div></div>';
    }).join('');
}
function calcBox(i) {
  var r = data.rates[i], C = data.route.cfg, D = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'], mx = Math.max.apply(null, r.by.concat([1]));
  overlay('<div class="ovt">🧮 מחשבון</div><div class="ovn">' + esc(r.he) + '</div>' +
    '<div class="bars">' + r.by.map(function (v, j) { return '<div><i style="height:' + Math.round(v / mx * 60) + 'px"></i><b>' + v + '</b><span>' + D[j] + '׳</span></div>'; }).join('') + '</div>' +
    '<div class="small" style="text-align:center">כוסות ביום, ' + (r.src === 'est' ? 'לפי ההערכה' : 'ממוצע של ' + r.days + ' ימי מכירות') + '</div>' +
    '<label>הערכה: כמה כוסות ביום (ריק = לפי המכירות)</label><input id="k-est" type="number" inputmode="numeric" value="' + (r.est || '') + '" placeholder="למשל 40" oninput="calcPrev()">' +
    '<div class="small">טוב למכונה חדשה, או כשהמכונה הייתה מנותקת והמכירות האמיתיות בנייאקס. ההערכה נשארת עד שיש שבועיים של מכירות.' + (r.estAt ? ' הוזנה: ' + esc(r.estAt) : '') + '</div>' +
    '<div id="k-prev" class="pload"></div>' +
    '<label class="lnck"><input type="checkbox" id="k-auto"' + (r.auto ? ' checked' : '') + ' onchange="$(\'k-days\').style.display=this.checked?\'none\':\'flex\'"> ימים אוטומטיים (מומלץ)</label>' +
    '<div class="dayck" id="k-days" style="display:' + (r.auto ? 'none' : 'flex') + '">' + D.map(function (l) { return '<label><input type="checkbox" class="k-d" value="' + l + '"' + (r.visit.indexOf(l) >= 0 ? ' checked' : '') + '><span>' + l + '׳</span></label>'; }).join('') + '</div>' +
    '<button class="btn" id="k-ok" onclick="calcSave(' + i + ')">שמירה ועדכון הסידור</button><button class="btn grey" onclick="overlay(\'\')">סגירה</button>');
  calcPrev();
}
function calcPrev() {
  var C = data.route.cfg, v = +$('k-est').value, b = $('k-prev'); if (!b) return;
  if (!(v > 0)) { b.style.display = 'none'; return; }
  b.style.display = 'block';
  var lasts = C.cap / v, full = Math.ceil(C.cap * C.waste / C.crateCups);
  b.innerHTML = 'ב-' + v + ' כוסות ביום: מכונה מלאה מחזיקה <b>' + (Math.round(lasts * 10) / 10) + ' ימים</b>.<div class="small">' +
    (lasts < 1.2 ? 'צריך לבוא כל יום, ולפעמים פעמיים.' : lasts < 2 ? 'צריך לבוא כל יום.' : lasts < 3 ? 'בערך כל יומיים.' : 'מספיק בימי העובד.') +
    ' מילוי של יום = ' + Math.ceil(v * C.waste / C.crateCups) + ' ארגזים · מילוי מלא = ' + full + ' ארגזים.</div>';
}
function calcSave(i) {
  var r = data.rates[i], auto = $('k-auto').checked;
  var days = [].slice.call(document.querySelectorAll('.k-d:checked')).map(function (c) { return c.value; }).join(',');
  if (!auto && !days) { toast('צריך לבחור ימים'); return; }
  $('k-ok').disabled = true; $('k-ok').textContent = 'שומר...';
  api({ api: 'rate', m: r.m, est: $('k-est').value, auto: auto ? 'כן' : 'לא', days: days }).then(function (x) { overlay(''); toast(x.msg); draw(x.data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); $('k-ok').disabled = false; $('k-ok').textContent = 'שמירה ועדכון הסידור'; });
}

// ---------- משמרות ותגבור (בדף המכונות: שורה קצרה שמפנה לסידור) ----------
function drawShifts(d) {
  var box = $('shifts'); if (!box) return;
  var R = d.route;
  if (R && R.days && !R.error) {
    var t = R.days[0];
    box.innerHTML = '<div class="card tap" style="border-right-color:var(--orange)" onclick="tab(\'plan\')"><div class="row"><b>📅 היום: ' + (t.type === 'off' ? 'אין סבב' : t.type === 'work' ? 'העובד בסבב' : t.who ? esc(t.who) + ' ממלא' : 'מילוי שלכם – מי יוצא?') + '</b><span class="go" style="margin:0">לסידור ›</span></div>' +
      (t.stops.length ? '<div class="small">' + stopsTxt(t) + ' ארגזים</div>' : '') + '</div>';
    return;
  }
  var s = d.shifts || [];
  if (!s.length || role === 'worker') { box.innerHTML = ''; return; }
  box.innerHTML = '<div class="sect">📅 השבוע</div><div class="rows">' + s.map(function (x) {
    var what, act = '';
    if (x.type === 'work') what = '<b>העובד</b><div class="small">' + esc((x.machines || []).join(', ')) + '</div>';
    else if (x.type === 'extra') {
      what = (x.who ? '<b>✅ ' + esc(x.who) + '</b>' : '<b class="red">תגבור – מי יוצא?</b>') + '<div class="small">' + esc((x.machines || []).join(', ')) + '</div>';
      if (role === 'admin') {
        var me = localStorage.getItem('go2go_name') || '';
        if (!x.who) act = '<button class="sbtn go2" onclick="shiftGo(\'' + x.day + '\',0)">אני יוצא</button>';
        else if (me && x.who === me) act = '<button class="sbtn grey2" onclick="shiftGo(\'' + x.day + '\',1)">ביטול</button>';
      }
    } else what = '<span class="small">אין סבב</span>';
    return '<div class="r' + (x.today ? ' today' : '') + '"><span>' + (x.today ? 'היום' : 'יום ' + esc(x.he)) + ' <span class="small">' + esc(x.date) + '</span></span><div class="rv">' + what + '</div>' + act + '</div>';
  }).join('') + '</div>';
}
function shiftGo(day, drop) {
  var who = localStorage.getItem('go2go_name') || '';
  if (!drop && !who) { who = (prompt('מה השם שלך?', '') || '').trim(); if (!who) return; localStorage.setItem('go2go_name', who); }
  if (drop && !confirm('לבטל? התגבור יחזור להיות פנוי.')) return;
  toast('שומר...');
  api({ api: 'shift', day: day, who: who, drop: drop ? '1' : '' }).then(function (r) { toast(r.msg); draw(r.data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); });
}

// ---------- כספים: הכנסות, הוצאות, חשבוניות ----------
var finMonth = '', finCache = null;
function nis(n) { return Math.round(n || 0).toLocaleString('en-US') + ' ₪'; }
function monthHe(ym) {
  var M = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  return M[+ym.slice(5) - 1] + ' ' + ym.slice(0, 4);
}
function drawFin(d) {
  var box = $('fin'); if (!box || role !== 'admin') return;
  if (d.fin && !d.fin.error && (!finMonth || d.fin.month === finMonth)) finCache = d.fin;
  var f = finCache;
  if (!f) { box.innerHTML = d.fin && d.fin.error ? '<div class="warn">' + esc(d.fin.error) + '</div>' : ''; return; }
  var cur = new Date().toISOString().slice(0, 7);
  var h = '<div class="finhead"><div class="mnav"><button onclick="finGo(-1)">›</button><span>' + monthHe(f.month) + '</span>' +
    (f.month < cur ? '<button onclick="finGo(1)">‹</button>' : '<span style="width:44px"></span>') + '</div>' +
    '<div class="small" style="margin-top:8px">רווח החודש</div><div class="bignum ' + (f.profit < 0 ? 'red' : 'green') + '">' + nis(f.profit) + '</div>' +
    '<div class="finnums"><div><b>' + nis(f.income) + '</b><span>הכנסות</span></div><div><b>' + nis(f.expenses) + '</b><span>הוצאות</span></div></div>' +
    '<div class="small" style="margin-top:6px">הכנסות לפי הממשק הסיני, ' + f.days + ' ימים עם נתונים</div></div>' +
    '<button class="btn" onclick="expBox()">📷 הוספת הוצאה / חשבונית</button>';
  var rows = f.machines.filter(function (m) { return m.income || m.exp; });
  if (rows.length) h += '<div class="sect">🍊 לפי מכונה</div><table class="ftab"><tr><th>מכונה</th><th>הכנסות</th><th>הוצאות</th><th>רווח</th></tr>' +
    rows.map(function (m) {
      return '<tr><td>' + esc(m.name) + '</td><td>' + nis(m.income) + '</td><td>' + nis(m.exp) + '</td><td class="' + (m.income - m.exp < 0 ? 'red' : '') + '"><b>' + nis(m.income - m.exp) + '</b></td></tr>';
    }).join('') + '</table>';
  h += '<div class="sect">🧾 הוצאות החודש (' + f.items.length + ')</div>' + (f.items.map(function (x) {
    return '<div class="exp"><div><b>' + nis(x.amount) + '</b> · ' + esc(x.vendor) +
      '<div class="small">' + esc(x.date.split('-').reverse().slice(0, 2).join('/')) + ' · ' + esc(x.cat) + ' · ' + esc(x.machine) + (x.note ? ' · ' + esc(x.note) : '') + '</div></div>' +
      (x.url ? '<a href="' + esc(x.url) + '" target="_blank">📄</a>' : '<span class="small">אין קובץ</span>') +
      '<button onclick="expDel(\'' + esc(x.id) + '\')">🗑️</button></div>';
  }).join('') || '<div class="none">אין הוצאות בחודש הזה.</div>');
  h += '<div class="grid" style="margin-top:12px">' + (f.folder ? '<a class="btn" style="background:var(--white);color:var(--green);border:2px solid var(--line);text-align:center;text-decoration:none" href="' + esc(f.folder) + '" target="_blank">📁 תיקיית החשבוניות</a>' : '') +
    '<button class="btn" style="background:var(--white);color:var(--green);border:2px solid var(--line)" onclick="cpaBox()">📨 סיכום לרואה החשבון</button></div>';
  box.innerHTML = h;
}
function finGo(step) {
  var f = finCache; if (!f) return;
  var y = +f.month.slice(0, 4), m = +f.month.slice(5) + step;
  if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
  finMonth = y + '-' + ('0' + m).slice(-2);
  toast('טוען...');
  api({ api: 'fin', month: finMonth }).then(function (r) { finCache = r.data.fin; draw(r.data); }).catch(function (e) { toast('שגיאה: ' + e.message); });
}
var expFile = '';
function expBox() {
  var f = finCache; expFile = '';
  overlay('<div class="ovn">הוצאה חדשה</div>' +
    '<label class="btn" style="display:block;text-align:center">📷 צילום או קובץ של החשבונית<input type="file" accept="image/*,application/pdf" style="display:none" onchange="expPick(this)"></label>' +
    '<div id="x-prev" class="small" style="text-align:center;margin:6px 0">עוד לא נבחר קובץ (אפשר גם בלי)</div>' +
    '<label>סכום ₪</label><input id="x-amt" type="number" inputmode="decimal" placeholder="למשל 350">' +
    '<label>ספק</label><input id="x-ven" placeholder="למשל: פרדס כהן">' +
    '<div class="row2"><div style="flex:1"><label>תאריך</label><input id="x-date" type="date" value="' + new Date().toISOString().slice(0, 10) + '"></div>' +
    '<div style="flex:1"><label>קטגוריה</label><select id="x-cat">' + f.catList.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('') + '</select></div></div>' +
    '<label>מכונה</label><select id="x-m"><option value="">כללי (כל העסק)</option>' + f.names.map(function (n) { return '<option>' + esc(n) + '</option>'; }).join('') + '</select>' +
    '<label>הערה</label><input id="x-note" placeholder="לא חובה">' +
    '<button class="btn" id="x-save" onclick="expSave()">שמירה</button><button class="btn grey" onclick="overlay(\'\')">ביטול</button>');
}
function expPick(inp) {
  var f = inp.files && inp.files[0]; if (!f) return;
  var show = function (t) { $('x-prev').textContent = t; };
  if (f.type === 'application/pdf') {
    if (f.size > 8e6) { show('הקובץ גדול מדי (עד 8MB)'); return; }
    var r = new FileReader(); r.onload = function () { expFile = r.result; show('✅ ' + f.name); }; r.readAsDataURL(f); return;
  }
  var img = new Image();
  img.onload = function () {
    var s = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    expFile = c.toDataURL('image/jpeg', 0.75); URL.revokeObjectURL(img.src);
    $('x-prev').innerHTML = '<img src="' + expFile + '" style="max-height:120px;border-radius:10px">';
  };
  img.onerror = function () { show('לא הצלחתי לקרוא את התמונה'); };
  img.src = URL.createObjectURL(f);
}
function expSave() {
  var p = { api: 'exp', amount: $('x-amt').value, vendor: $('x-ven').value.trim(), date: $('x-date').value, cat: $('x-cat').value, machine: $('x-m').value, note: $('x-note').value, file: expFile, month: ($('x-date').value || '').slice(0, 7) };
  if (!(parseFloat(p.amount) > 0)) { toast('צריך סכום'); return; }
  if (!p.vendor) { toast('צריך ספק'); return; }
  $('x-save').disabled = true; toast('שומר...');
  apiPost(p).then(function (r) { finMonth = p.month; finCache = r.data.fin; overlay(''); toast(r.msg); draw(r.data); })
    .catch(function (e) { $('x-save').disabled = false; toast('שגיאה: ' + e.message); });
}
function expDel(id) {
  if (!confirm('למחוק את ההוצאה? גם הקובץ שלה יימחק.')) return;
  toast('מוחק...');
  api({ api: 'expdel', id: id, month: finCache.month }).then(function (r) { finCache = r.data.fin; toast(r.msg); draw(r.data); }).catch(function (e) { toast('שגיאה: ' + e.message); });
}
function cpaBox() {
  var f = finCache, cats = Object.keys(f.cats);
  var t = 'שלום,\nמצורף סיכום הוצאות go2go לחודש ' + monthHe(f.month) + '.\n\n' +
    'סה״כ הוצאות: ' + nis(f.expenses) + ' (' + f.items.length + ' חשבוניות)\n' +
    cats.map(function (c) { return '• ' + c + ': ' + nis(f.cats[c]); }).join('\n') +
    '\n\nכל החשבוניות בתיקייה:\n' + (f.folder || '') + '\n\nתודה';
  overlay('<div class="ovn">סיכום לרואה החשבון</div><div class="small" style="text-align:center;margin-bottom:6px">לא נשלח לבד. מעתיקים ושולחים בוואטסאפ או במייל. צריך לשתף איתו את התיקייה בדרייב.</div>' +
    '<textarea id="cpa" rows="12" style="width:100%;box-sizing:border-box;font-size:15px;border-radius:10px;padding:10px">' + esc(t) + '</textarea>' +
    '<button class="btn" onclick="navigator.clipboard.writeText($(\'cpa\').value).then(function(){toast(\'✅ הועתק\')})">📋 העתקה</button>' +
    '<button class="btn grey" onclick="overlay(\'\')">סגירה</button>');
}

// ---------- רשימת לידים לשיחות ----------
var curLead = '', leadF = 'הכל', leadQs = '', leadPg = 0, LEAD_PAGE = 10;
var LEAD_ST = ['חדש', 'לא ענה', 'לחזור', 'נשלחו פרטים', 'מעוניין', 'לא רלוונטי'];
var LEAD_CLR = { 'חדש': '#F4F1ED', 'לא ענה': '#FFF6D9', 'לחזור': '#FFE3CC', 'נשלחו פרטים': '#EDF3EF', 'פגישה': '#D9E8DF', 'מעוניין': '#BFDCCB', 'לא רלוונטי': '#FDECEC' };
var LEAD_TPL = {}; // סוג הליד = סוג הנוסח
function myName(ask) {
  if (data && data.me) { localStorage.setItem('go2go_name', data.me); return data.me; }
  var n = localStorage.getItem('go2go_name') || '';
  if (!n && ask) { n = (prompt('מה השם שלך? (כדי שיראו מי טיפל)', '') || '').trim(); if (n) localStorage.setItem('go2go_name', n); }
  return n;
}
function leadFilter(f) { leadF = f; leadPg = 0; localStorage.setItem('go2go_leadf', f); drawLeads(data); }
function leadSearch(v) { leadQs = v; leadPg = 0; drawLeads(data, true); }
var LEAD_WHO = { 'בית חולים / מרכז רפואי': 'מנהל התפעול או הרכש', 'אוניברסיטה / מכללה': 'אגף נכסים או דיקנאט הסטודנטים', 'בניין משרדים': 'חברת הניהול של הבניין', 'קניון / מרכז מסחרי': 'מנהל הקניון או מנהל השיווק', 'חברה': 'מנהל רווחה, משאבי אנוש או אדמיניסטרציה', 'בריכה / קאנטרי': 'מנהל המקום', 'חדר כושר / מרכז ספורט': 'בעל המקום או המנהל' };
var LEAD_TODO = ['חדש', 'לא ענה', 'לחזור', 'נשלחו פרטים', 'פגישה'];
function ymd(dt) { return dt.getFullYear() + '-' + ('0' + (dt.getMonth() + 1)).slice(-2) + '-' + ('0' + dt.getDate()).slice(-2); }
function dueTxt(x) {
  if (!x.due) return '';
  var today = ymd(new Date()), d = x.due.slice(0, 10), t = x.due.slice(11);
  var dd = d === today ? 'היום' : d === ymd(new Date(Date.now() + 864e5)) ? 'מחר' : d.slice(8) + '/' + d.slice(5, 7);
  var late = d < today;
  var what = x.status === 'פגישה' ? '🤝 פגישה' : x.status === 'נשלחו פרטים' ? '⏳ מחכים לתשובה – לבדוק' : '📅 לחזור';
  return '<div class="ldue' + (late ? ' late' : d === today ? ' now' : '') + '">' + what + ' ' + dd + (t ? ' ב-' + t : '') + (late ? ' (באיחור)' : '') + '</div>';
}
function callReport() {
  overlay('<div class="ovt">📊 דוח שיחות</div><div class="none">טוען...</div>');
  api({ api: 'callstats' }).then(function (r) {
    var per = [['today', 'היום'], ['week', '7 ימים אחרונים'], ['all', 'מההתחלה']];
    var ST = ['לא ענה', 'לחזור', 'נשלחו פרטים', 'פגישה', 'מעוניין', 'לא רלוונטי'];
    var h = '<div class="ovt">📊 דוח שיחות</div>';
    per.forEach(function (p) {
      var o = r.periods[p[0]] || {}, ppl = Object.keys(o);
      h += '<div class="ovn" style="font-size:18px;text-align:right">' + p[1] + '</div>';
      if (!ppl.length) { h += '<div class="small">אין שיחות.</div>'; return; }
      ppl.forEach(function (w) {
        var x = o[w];
        h += '<div class="card"><div class="row"><div class="name">' + esc(w) + '</div><b>' + x.total + ' שיחות</b></div><div class="lbtns">' +
          ST.filter(function (s) { return x.by[s]; }).map(function (s) { return '<span class="lst" style="background:' + LEAD_CLR[s] + '">' + s + ': ' + x.by[s] + '</span>'; }).join(' ') + '</div></div>';
      });
    });
    h += '<div class="ovn" style="font-size:18px;text-align:right">🤝 פגישות שנקבעו</div>' + (r.meets.length ? r.meets.map(function (m) {
      return '<div class="card"><b>' + esc(m.name) + '</b> · ' + esc(m.due) + '<div class="small">קבע: ' + esc(m.who) + ' (' + esc(m.when) + ')' + (m.note ? ' · ' + esc(m.note) : '') + '</div></div>';
    }).join('') : '<div class="small">עדיין אין.</div>');
    h += '<div class="ovn" style="font-size:18px;text-align:right">🕑 שיחות אחרונות</div>' + (r.recent.length ? r.recent.map(function (c) {
      return '<div class="small" style="padding:4px 0;border-bottom:1px solid var(--line)">' + esc(c.when.slice(5)) + ' · <b>' + esc(c.who) + '</b> · ' + esc(c.name) + ' · ' + esc(c.st) + (c.note ? ' · ' + esc(c.note) : '') + '</div>';
    }).join('') : '<div class="small">עדיין אין.</div>');
    overlay(h + '<button class="btn grey" onclick="overlay(\'\')">סגירה</button>');
  }).catch(function (e) { overlay(''); toast(e.message); });
}
function drawLeads(d, keepFocus) {
  var box = $('leads'); if (!box || !d || !d.leads) return;
  var all = d.leads, today = ymd(new Date());
  var isDue = function (x) { return x.due && x.due.slice(0, 10) <= today; };
  var FU = ['לא ענה', 'לחזור', 'נשלחו פרטים'];
  var isFU = function (x) { return x.due && FU.indexOf(x.status) >= 0; };
  var F = [['הכל', function (x) { return x.status !== 'לא רלוונטי'; }], ['📅 פולו־אפ', isFU], ['פגישות', function (x) { return x.status === 'פגישה'; }], ['➕ שהוספתי', function (x) { return /^נוסף ע״י/.test(x.source || ''); }]];
  if (!F.some(function (f) { return f[0] === leadF; })) leadF = 'הכל';
  var fn = F.filter(function (f) { return f[0] === leadF; })[0][1];
  var chipsH = F.map(function (f) { var n = all.filter(f[1]).length; return '<button class="chip' + (f[0] === leadF ? ' on' : '') + (f[0] === '📅 פולו־אפ' && all.some(function (x) { return isFU(x) && isDue(x); }) ? ' hot' : '') + '" onclick="leadFilter(\'' + f[0] + '\')">' + f[0] + ' (' + n + ')</button>'; }).join('');
  var q = leadQs.trim();
  var list = all.filter(function (x) { return q ? (x.name + ' ' + x.city + ' ' + (x.note || '')).indexOf(q) >= 0 : fn(x); });
  var mob = function (x) { return /^(05|\+?9725)/.test(String(x.phone || '').replace(/[^0-9+]/g, '')) ? 0 : 1; };
  list.sort(function (a, b) {
    if (leadF === 'הכל') { var s = (a.status === 'חדש' ? 0 : 1) - (b.status === 'חדש' ? 0 : 1); if (s) return s; }
    var m = mob(a) - mob(b); if (m && leadF === 'הכל') return m;
    var c = (a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : 0; return c || m;
  });
  var pages = Math.max(1, Math.ceil(list.length / LEAD_PAGE)); if (leadPg >= pages) leadPg = pages - 1;
  var pageList = list.slice(leadPg * LEAD_PAGE, leadPg * LEAD_PAGE + LEAD_PAGE);
  var cards = pageList.map(function (x) {
    var st = x.status === 'חדש' ? '' : '<span class="lst" style="background:' + (LEAD_CLR[x.status] || '#F4F1ED') + '">' + esc(x.status) + '</span>';
    return '<div class="card lcard"><div class="row"><div class="name">' + (x.added && (Date.now() - new Date(x.added).getTime()) < 7 * 864e5 && x.status === 'חדש' ? '🆕 ' : '') + esc(x.name) + '</div>' + st + '</div>' +
      '<div class="small">' + esc(x.city) + (x.who ? ' · טיפל: ' + esc(x.who) : '') + (role === 'admin' && x.owner ? ' · 📌 של ' + esc(x.owner) : '') + '</div>' +
      dueTxt(x) +
      (/👤/.test(x.note || '') ? '' : '<div class="lwho">👤 לבקש: <b>' + esc(LEAD_WHO[x.type] || 'מנהל המקום') + '</b></div>') +
      (x.note ? '<div class="lnote">' + esc(x.note.split('\n')[0]) + '</div>' : '') +
      '<div class="lbtns"><a class="lb call" href="tel:' + esc(String(x.phone).replace(/[^0-9*+]/g, '')) + '">📞 ' + esc(x.phone) + '</a>' +
      '<button class="lb" onclick="leadPick(\'' + x.id + '\')">📨 שליחת פרטים</button></div>' +
      '<div class="lbtns">' + ['לא ענה', 'לחזור', 'פגישה', 'מעוניין', 'לא רלוונטי'].map(function (s) {
        return '<button class="lb sm" style="background:' + LEAD_CLR[s] + '" onclick="' + (s === 'פגישה' ? 'meetBox' : s === 'לחזור' ? 'dueBox' : 'leadSet') + '(\'' + x.id + '\',\'' + s + '\')">' + s + '</button>';
      }).join('') + '<button class="lb sm" onclick="leadNote(\'' + x.id + '\')">📝</button></div></div>';
  }).join('') || '<div class="none">' + (leadF === '📅 פולו־אפ' ? '✅ אין פולו־אפים פתוחים.' : 'אין לידים כאן.') + '</div>';
  if (pages > 1) cards += '<div class="lpager">' + (leadPg > 0 ? '<button class="lb" onclick="leadPage(-1)">→ הקודם</button>' : '<span></span>') + '<span>עמוד ' + (leadPg + 1) + ' מתוך ' + pages + '</span>' + (leadPg < pages - 1 ? '<button class="lb" onclick="leadPage(1)">הבא ←</button>' : '<span></span>') + '</div>';
  if (keepFocus && $('l-list')) { $('l-list').innerHTML = cards; return; }
  box.innerHTML = (role === 'admin' ? '<button class="btn" style="margin-bottom:8px" onclick="callReport()">📊 דוח שיחות – מי התקשר ומה יצא</button>' : '') +
    '<button class="btn grey" style="margin-bottom:8px" onclick="leadNewBox()">➕ הוספת ליד משלי</button>' + '<div class="chips lchips">' + chipsH + '</div>' +
    '<input class="lsearch" placeholder="🔍 חיפוש בכל הלידים (שם, עיר, איש קשר)" value="' + esc(leadQs) + '" oninput="leadSearch(this.value)">' +
    '<div id="l-list">' + cards + '</div>';
}
function leadNewBox() {
  overlay('<div class="ovt">➕ ליד חדש</div><div class="ovn">ייכנס לרשימה שלך</div>' +
    '<label>שם העסק *</label><input id="n-name" placeholder="למשל: משרדי אלון בע״מ">' +
    '<label>טלפון</label><input id="n-phone" type="tel" inputmode="tel" placeholder="05X-XXXXXXX">' +
    '<label>עיר</label><input id="n-city" placeholder="למשל: תל אביב">' +
    '<label>איש קשר (שם ותפקיד)</label><input id="n-person" placeholder="למשל: רונית – מנהלת משרד">' +
    '<label>מייל</label><input id="n-email" type="email" inputmode="email" placeholder="לא חובה">' +
    '<label>הערה</label><input id="n-note" placeholder="לא חובה">' +
    '<button class="btn" id="n-ok" onclick="leadNewSave()">הוספה</button><button class="btn grey" onclick="overlay(\'\')">ביטול</button>');
}
function leadNewSave() {
  var q = { api: 'leadnew' };
  ['name', 'phone', 'city', 'person', 'email', 'note'].forEach(function (k) { q[k] = $('n-' + k).value.trim(); });
  if (!q.name) { toast('צריך שם עסק'); return; }
  if (q.phone && q.phone.replace(/\D/g, '').length < 9) { toast('מספר הטלפון לא תקין'); return; }
  $('n-ok').disabled = true; $('n-ok').textContent = 'שומר...';
  api(q).then(function (r) { overlay(''); toast(r.msg); data.leads = r.data.leads; leadF = '➕ שהוספתי'; leadQs = ''; leadPg = 0; drawLeads(data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); $('n-ok').disabled = false; $('n-ok').textContent = 'הוספה'; });
}
function leadPage(n) { leadPg += n; drawLeads(data); $('leads').scrollIntoView(); }
function leadById(id) { return ((data && data.leads) || []).filter(function (x) { return x.id === id; })[0]; }
function leadPick(id) {
  var x = leadById(id); if (!x) return;
  curLead = id;
  $('l-place').value = x.name; $('l-email').value = x.email || ''; $('l-phone').value = '';
  var t = LEAD_TPL[x.type] || x.type;
  if (t && [].some.call($('l-type').options, function (o) { return o.value === t; })) $('l-type').value = t;
  $('l-cur').textContent = 'ליד: ' + x.name + ' · ' + x.city + '. כתוב את שם האיש שדיברת איתו, ואם יש – את הנייד שלו לוואטסאפ.';
  preview();
  $('l-form').scrollIntoView({ behavior: 'smooth' });
}
function leadSet(id, st, note, due) {
  var who = myName(true); if (!who) return;
  toast('שומר...');
  api({ api: 'leadset', id: id, status: st, who: who, note: note || '', due: due || '' }).then(function (r) {
    data.leads = r.data.leads; toast(r.msg); drawLeads(data);
  }).catch(function (e) { toast('שגיאה: ' + e.message); });
}
function leadNote(id) {
  var x = leadById(id); if (!x) return;
  var n = (prompt('הערה על ' + x.name + ' (למשל: לדבר עם רונית)', '') || '').trim();
  if (n) leadSet(id, x.status === 'חדש' ? 'לחזור' : x.status, n, x.due);
}
// מתי לחזור / מתי הפגישה
function meetBox(id) {
  var x = leadById(id); if (!x) return;
  var d0 = new Date(), add = function (n) { return ymd(new Date(d0.getTime() + n * 864e5)); };
  var who = (x.note || '').match(/👤 (?:לבקש את: )?([^–\n(]+)/);
  overlay('<div class="ovt">🤝 קביעת פגישה</div><div class="ovn">' + esc(x.name) + '</div>' +
    '<div class="lbtns">' + [['מחר', add(1)], ['מחרתיים', add(2)], ['בעוד שבוע', add(7)]].map(function (q) { return '<button class="lb" onclick="$(\'m-day\').value=\'' + q[1] + '\'">' + q[0] + '</button>'; }).join('') + '</div>' +
    '<div class="row2" style="margin-top:10px"><div style="flex:2"><label>תאריך</label><input id="m-day" type="date"></div>' +
    '<div style="flex:1"><label>שעה</label><input id="m-time" type="time"></div></div>' +
    '<label>כמה זמן</label><select id="m-dur"><option value="60">שעה</option><option value="30">חצי שעה</option><option value="45">45 דקות</option><option value="90">שעה וחצי</option></select>' +
    '<label>מקום / כתובת</label><input id="m-place" placeholder="למשל: הברזל 30 תל אביב, קומה 3">' +
    '<label>עם מי</label><input id="m-person" value="' + esc(who ? who[1].trim() : '') + '" placeholder="שם ותפקיד">' +
    '<label>טלפון שלו</label><input id="m-phone" inputmode="tel" value="' + esc(x.phone || '') + '">' +
    '<label>פרטים (לא חובה)</label><textarea id="m-details" rows="3" placeholder="למשל: לבוא עם דוגמה, חניה בכניסה האחורית"></textarea>' +
    '<button class="btn" onclick="meetSave(\'' + id + '\')">שמירה ביומן</button><button class="btn grey" onclick="overlay(\'\')">ביטול</button>');
}
function meetSave(id) {
  var q = { api: 'meet', id: id, day: $('m-day').value, time: $('m-time').value, dur: $('m-dur').value, place: $('m-place').value.trim(),
    person: $('m-person').value.trim(), phone: $('m-phone').value.trim(), details: $('m-details').value.trim() };
  if (!q.day || !q.time) { toast('צריך תאריך ושעה'); return; }
  q.who = myName(true); if (!q.who) return;
  overlay(''); toast('קובע פגישה...');
  api(q).then(function (r) { data.leads = r.data.leads; toast(r.msg); drawLeads(data); }).catch(function (e) { toast(e.message); });
}
function dueBox(id, st) {
  var x = leadById(id); if (!x) return;
  var d0 = new Date(), add = function (n) { return ymd(new Date(d0.getTime() + n * 864e5)); };
  var quick = [['היום', add(0)], ['מחר', add(1)], ['בעוד 3 ימים', add(3)], ['בעוד שבוע', add(7)]];
  overlay('<div class="ovt">' + (st === 'פגישה' ? '🤝 מתי הפגישה?' : '📅 מתי לחזור?') + '</div><div class="ovn">' + esc(x.name) + '</div>' +
    '<div class="lbtns">' + quick.map(function (q) { return '<button class="lb" onclick="$(\'d-day\').value=\'' + q[1] + '\'">' + q[0] + '</button>'; }).join('') + '</div>' +
    '<div class="row2" style="margin-top:10px"><div style="flex:2"><label>תאריך</label><input id="d-day" type="date" value="' + (st === 'פגישה' ? '' : add(1)) + '"></div>' +
    '<div style="flex:1"><label>שעה (לא חובה)</label><input id="d-time" type="time"></div></div>' +
    '<label>הערה (לא חובה)</label><input id="d-note" placeholder="' + (st === 'פגישה' ? 'למשל: עם רונית, מנהלת תפעול, בכניסה הראשית' : 'למשל: ביקשו לחזור אחרי החג') + '">' +
    '<button class="btn" onclick="dueSave(\'' + id + '\',\'' + st + '\')">שמירה</button><button class="btn grey" onclick="overlay(\'\')">ביטול</button>');
}
function dueSave(id, st) {
  var d = $('d-day').value, t = $('d-time').value, n = $('d-note').value.trim();
  if (!d) { toast('צריך לבחור תאריך'); return; }
  overlay('');
  leadSet(id, st, n, d + (t ? ' ' + t : ''));
}
