// orange2go – האפליקציה בטלפון. הנתונים מגיעים מהסקריפט של גוגל.
var API = 'https://script.google.com/macros/s/AKfycbz2XgToCgu_mWmyUOduU6KxQF2RPe49ZoD9cv6BBLKoBlerskbwKGkOg_pnmf1khPOw/exec';
var FULL = 5, WASTE = 1.2; // ארגזים למכונה מלאה, ותוספת בלאי לסך הכול
var code = localStorage.getItem('go2go_code') || '';
var role = localStorage.getItem('go2go_role') || '';
var cur = '', data = null;
var HOME_WHERE = 'אצל השותפים'; // איפה נשארים התפוזים לימים שהשותפים ממלאים. משנים כאן בלבד
var SIMPLE = true; // גרסה פשוטה לצוות (26/12): בלי דאשבורד, לידים וביקורים
var pendingTake = new URLSearchParams(location.search).get('take'); // מדבקת סריקה: ?take=מזהה

function $(id) { return document.getElementById(id); }
function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function toast(t) { var x = $('toast'); x.textContent = String(t).replace(/^[^\u0590-\u05FFA-Za-z0-9("']+/, ''); x.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(function () { x.style.display = 'none'; }, 4000); }
// בקשה אחת לשרת. אם אין קליטה או שאין תשובה, השגיאה מסומנת ב-net ואפשר לנסות שוב
function call(params, post) {
  var c = window.AbortController ? new AbortController() : null, url = API, o = {};
  if (c) o.signal = c.signal;
  if (post) { o.method = 'POST'; o.headers = { 'Content-Type': 'text/plain;charset=utf-8' }; o.body = JSON.stringify(params); }
  else url += '?' + Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k] == null ? '' : params[k]); }).join('&');
  var t = setTimeout(function () { if (c) c.abort(); }, post ? 120000 : 60000);
  return fetch(url, o).then(function (r) { return r.json(); }).then(function (j) { clearTimeout(t); return j; }, function () {
    clearTimeout(t); var e = new Error('אין קליטה כרגע. לנסות שוב בעוד רגע'); e.net = true; throw e;
  });
}
function checkRes(j) {
  if (j.badCode) { logout(); throw new Error('קוד שגוי'); }
  if (j.error && !j.machines) throw new Error(j.error); // בנתוני מכונות, error הוא רק אזהרה על עדכון שנכשל
  return j;
}
function api(params) { params.code = code; return call(params).then(checkRes); }

// ---------- עבודה בלי קליטה: פעולה שלא נשלחה מחכה בטלפון ונשלחת לבד ----------
var offAt = 0, flushing = false, sending = {};
function qWait() { return qGet().filter(function (x) { return !x.err && !x.note && !sending[x.rid]; }); }
function qGet() { try { return JSON.parse(localStorage.getItem('go2go_queue') || '[]'); } catch (e) { return []; } }
function qPut(l) { localStorage.setItem('go2go_queue', JSON.stringify(l)); qBar(); }
function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function qSave(q) {
  try { qPut(qGet().concat(q)); } catch (e) { throw new Error('אין קליטה, והזיכרון בטלפון מלא. הפעולה לא נשמרה'); }
  return { queued: true, msg: 'אין קליטה. נשמר בטלפון ויישלח לבד' };
}
// הפעולה נשמרת בטלפון לפני השליחה, כדי שלא תאבד אם האפליקציה נסגרת באמצע.
// שולח פעולה. לכל פעולה מזהה, כך שגם אם היא נשלחת פעמיים היא נרשמת פעם אחת
function act(q) {
  q.rid = newId(); q.at = q.at || Date.now(); q.code = code;
  if (qWait().length) { try { var r = qSave(q); } catch (e) { return Promise.reject(e); } qFlush(); return Promise.resolve({ queued: true, msg: 'נשמר. נשלח ברגע שתהיה קליטה' }); }
  var kept = true, off = function () { delete sending[q.rid]; if (kept) qPut(qGet().filter(function (x) { return x.rid !== q.rid; })); };
  sending[q.rid] = 1;
  try { qPut(qGet().concat(q)); } catch (e) { kept = false; }
  return call(q, !!q.img).then(checkRes).then(function (r) { off(); return r; }, function (e) {
    if (!e.net && !/עסוקה/.test(e.message)) { off(); throw e; }
    delete sending[q.rid]; if (!kept) return qSave(q);
    qBar(); return { queued: true, msg: 'אין קליטה. נשמר בטלפון ויישלח לבד' };
  });
}
function qFlush() {
  var q = qWait()[0];
  if (flushing || !q) return;
  flushing = true;
  var out = function (fn) { qPut(qGet().map(function (x) { return x.rid === q.rid ? fn(x) : x; }).filter(Boolean)); };
  call(q, !!q.img).then(function (j) {
    if (j.error && /עסוקה/.test(j.error)) throw new Error('busy');
    if (j.error) out(function (x) { x.err = j.error; return x; });
    else if (/לא נשמר|עוד לא נרשמה/.test(j.msg || '')) out(function (x) { x.note = j.msg; delete x.img; return x; }); // נשמר רק חלק: שיראו את זה
    else out(function () { return null; });
    flushing = false; offAt = 0;
    if (qWait().length) { qFlush(); return; }
    if (!qGet().length) toast('הכול נשלח ונשמר');
    if (j.status && role === 'worker') { cacheSet('status', j.status); show(j.status); }
    if (code === q.code) { if (j.data) { cacheSet('data', j.data); draw(j.data); } else loadData(); }
  }).catch(function () { flushing = false; qBar(); });
}
function qName(q) {
  var x = mBy(q.m), he = x ? ' ב' + (x.he || x.name) : '';
  return ({ visit: 'ביקור', clean: 'דיפ קלין', filled: 'מילוי', inv: 'שינוי במחסן', home: 'תפוזים בבית', photo: 'תמונה', press: 'נוכחות', task: 'משימה', seen: 'ביקור' }[q.api] || 'פעולה') + he;
}
function qBar() {
  var b = $('qbar'); if (!b) return;
  var l = qGet(), bad = l.filter(function (x) { return x.err; }), n = qWait().length, h = '';
  if (n) h += '<div class="qb"><span>' + (n === 1 ? 'פעולה אחת מחכה לקליטה. היא שמורה בטלפון ותישלח לבד.' : n + ' פעולות מחכות לקליטה. הן שמורות בטלפון ויישלחו לבד.') + '</span><button class="mb" onclick="qFlush()">לשלוח עכשיו</button></div>';
  else if (offAt) h += '<div class="qb"><span>אין קליטה. מוצגים הנתונים האחרונים שנשמרו בטלפון' + (offAt > 1 ? ', מ-' + hhmm(offAt) : '') + '. אפשר להמשיך לעבוד.</span></div>';
  h += bad.map(function (x) {
    return '<div class="qb bad"><span><b>לא נשמר: ' + esc(qName(x)) + '</b> ' + esc(x.err) + '</span><button class="mb" onclick="qRetry(\'' + x.rid + '\')">לנסות שוב</button><button class="mb" onclick="qDrop(\'' + x.rid + '\')">להסיר</button></div>';
  }).join('');
  h += l.filter(function (x) { return x.note; }).map(function (x) {
    return '<div class="qb bad"><span>' + esc(x.note.replace(/^[^\u0590-\u05FF]+/, '')) + '</span><button class="mb" onclick="qSeen(\'' + x.rid + '\')">הבנתי</button></div>';
  }).join('');
  b.innerHTML = h;
}
function qSeen(id) { qPut(qGet().filter(function (x) { return x.rid !== id; })); }
function qRetry(id) { qPut(qGet().map(function (x) { if (x.rid === id) { delete x.err; } return x; })); qFlush(); }
function qDrop(id) { ask({ t: 'להסיר את הפעולה?', s: 'היא לא תישמר.', ok: 'להסיר' }).then(function (y) { if (y) qPut(qGet().filter(function (x) { return x.rid !== id; })); }); }
function hhmm(ts) { var d = new Date(ts), t = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); return ymd(d) === ymd(new Date()) ? t : ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + ' ' + t; }
window.addEventListener('online', function () { qFlush(); if (code) loadData(); });

// ---------- חלון שאלה אחיד. מחזיר את הטקסט או true, ו-null בביטול ----------
function ask(o) {
  return new Promise(function (done) {
    var b = $('ask'), back = document.activeElement;
    if (!b) { b = document.createElement('div'); b.id = 'ask'; document.body.appendChild(b); }
    if (b.end) b.end(null);
    b.innerHTML = '<div class="ovbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><div class="ovn" id="ask-t">' + esc(o.t) + '</div>' + (o.s ? '<div class="asks">' + esc(o.s).replace(/\n/g, '<br>') + '</div>' : '') +
      (o.input != null ? '<input id="ask-i" aria-labelledby="ask-t" autocomplete="off" maxlength="200">' : '') +
      '<button class="btn" id="ask-y">' + esc(o.ok || 'אישור') + '</button><button class="btn grey" id="ask-n">' + esc(o.no || 'ביטול') + '</button></div>';
    b.style.display = 'flex'; $('toast').classList.add('up'); // ההודעה הקופצת עולה למעלה כדי לא לכסות את הכפתורים
    var i = $('ask-i'); if (i) { i.value = o.input; i.placeholder = o.ph || ''; }
    b.end = function (v) { b.end = null; $('toast').classList.remove('up'); b.style.display = 'none'; b.innerHTML = ''; b.onkeydown = null; if (back && back.focus) try { back.focus(); } catch (e) {} done(v); };
    var yes = function () { if (!i) return b.end(true); var v = i.value.trim(); if (!v) { i.focus(); return; } b.end(v); };
    $('ask-y').onclick = yes; $('ask-n').onclick = function () { b.end(null); };
    b.onkeydown = function (e) { if (e.key === 'Escape') b.end(null); else if (e.key === 'Enter' && e.target === i) yes(); };
    (i || $('ask-y')).focus();
  });
}
function askName() {
  return ask({ t: 'מה השם שלך?', s: 'שואלים פעם אחת, כדי שיראו מי טיפל.', input: localStorage.getItem('go2go_name') || '', ok: 'שמירה' }).then(function (n) {
    if (n === 'אבא' && !viewOnly()) { toast('השם הזה שמור לצפייה בלבד'); return ''; }
    if (n) { localStorage.setItem('go2go_name', n); if (data) draw(data); } return n || '';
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
function logoutAsk() {
  var n = qGet().filter(function (x) { return !x.note; }).length;
  ask({ t: 'לצאת מהאפליקציה?', s: n ? 'שימו לב: ' + (n === 1 ? 'פעולה אחת עוד לא נשלחה. היא תישלח' : n + ' פעולות עוד לא נשלחו. הן יישלחו') + ' כשנכנסים שוב עם קליטה.' : 'כדי להיכנס שוב צריך את הקוד או את מספר הטלפון.', ok: 'יציאה' }).then(function (y) { if (y) logout(); });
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
  if (SIMPLE) return ''; // בלי כפתור יומן (בקשת המשתמש 26/12)
  var d = x.day.replace(/-/g, ''), n = new Date(x.day + 'T12:00:00'); n.setDate(n.getDate() + 1);
  var d2 = n.getFullYear() + ('0' + (n.getMonth() + 1)).slice(-2) + ('0' + n.getDate()).slice(-2);
  var what = x.stops.map(function (s) { return s.he + ' – ' + s.crates + ' ארגזים'; }).join('\n');
  var url = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('orange2go – מילוי מכונות') +
    '&dates=' + d + '/' + d2 + '&details=' + encodeURIComponent(what + (x.load ? '\nלהעמיס ' + x.load + ' ארגזים' : ''));
  return '<a class="btn grey" style="display:block;text-align:center;text-decoration:none;margin-top:8px" target="_blank" rel="noopener" href="' + url + '">הוספה ליומן גוגל</a>';
}

// ---------- לשוניות ----------
function tab(t) {
  if (t === 'print') { if (partner()) finPrev(); else tab('plan'); return; } // מהתראת ה-1 לחודש
  if (t === 'att' && role !== 'worker') t = 'plan'; // לשותפים אין נוכחות. לעובד (27/12): נוכחות בעמוד משלה
  if (role === 'worker' && t === 'alerts') t = 'plan'; // לעובד: נוכחות, סבב, מכונות, מחסן
  ['att', 'dash', 'mac', 'plan', 'inv', 'sales', 'lead', 'alerts'].forEach(function (x) {
    $('t-' + x).className = 'tab' + (x === t ? ' on' : '');
    var nb = $('n-' + x); if (nb) nb.classList.toggle('on', x === t);
  });
  cur = t;
  if (t === 'alerts' && data) { seenAlerts(); }
  $('title').textContent = { att: 'נוכחות', dash: 'דאשבורד', plan: 'סבב', mac: 'מכונות', inv: 'מחסן', sales: 'כספים', lead: 'לידים', alerts: 'התראות' }[t];
  localStorage.setItem('go2go_tab', t);
  window.scrollTo(0, 0);
  refresh();
}
function refresh() {
  if (cur === 'att') { loadStatus(); loadData(); }
  else if (cur === 'plan') { if (role === 'worker') loadStatus(); loadData(); } else if (cur === 'lead') { loadTpl(); loadData(); } else loadData();
}

// ---------- נוכחות ----------
var attSt = null; // הנוכחות של היום
function attToday() { return attSt && attSt.date === hhDate(new Date()) ? attSt : { start: '', end: '' }; }
function hhDate(d) { return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear(); }
function show(st) {
  if (st.date !== hhDate(new Date())) st = { date: hhDate(new Date()), start: '', end: '' };
  attSt = st;
  $('in').style.display = st.start ? 'none' : ''; $('out').style.display = st.start ? '' : 'none'; // בכל רגע רק הכפתור שצריך
  $('adate').textContent = 'היום ' + st.date;
  $('s').textContent = st.start || '-'; $('e').textContent = st.end || '-';
}
function busy(b) { $('in').disabled = b; $('out').disabled = b; }
function say(t, bad) { var m = $('amsg'); m.textContent = String(t).replace(/^[^\u0590-\u05FF]+/, ''); m.style.color = bad ? 'var(--red)' : 'var(--green)'; }
function loadStatus() {
  var c = cacheGet('status'); if (c) { try { show(c); } catch (e) {} }
  if (qGet().some(function (q) { return q.api === 'press' && !q.err && !q.note; })) return; // לחיצה שעוד לא נשלחה: לא לדרוס אותה
  api({ api: 'status' }).then(function (j) { cacheSet('status', j); show(j); }).catch(function (e) { say(e.net ? '' : e.message, true); });
}
function go(k) {
  busy(true);
  // כרגע בלי בדיקת מיקום: לחיצה = רישום
  say('רושם...');
  act({ api: 'press', kind: k })
    .then(function (r) {
      busy(false); say(r.msg, r.bad);
      if (r.status) { cacheSet('status', r.status); show(r.status); return; }
      var a = attToday(), t = hhmm(Date.now()); // נשמר בטלפון: מציגים את השעה שנלחצה
      if (k === 'in') { if (!a.start) a.start = t; } else a.end = t;
      a.date = hhDate(new Date()); cacheSet('status', a); show(a);
    })
    .catch(function (e) { busy(false); say('שגיאה: ' + e.message, true); });
}

// ---------- מכונות, מכירות, התראות ----------
function cls(st) { return st === 'תקין' ? 'ok' : st === 'תקלה' ? 'bad' : st === 'לא מחובר' ? 'off' : ''; }
function badStock(c) { var m = String(c || '').match(/([0-9]+)[^0-9]+([0-9]+)/); return !!(m && +m[2] && +m[1] > +m[2]); }
function pendLine(x) { return x.rebootPending == null ? '' : '<div class="state" style="color:var(--green);font-weight:bold">ריבוט ממתין (נשלח לפני ' + x.rebootPending + ' דק׳) – יתבצע כשהתוכנה הסינית פתוחה במכונה</div>'; }
function money(n) { return Math.round(n).toLocaleString('en-US'); }
// זיכרון מקומי: מציגים מיד את הנתונים האחרונים, ומעדכנים ברקע
function cacheGet(k) { try { var c = JSON.parse(localStorage.getItem('go2go_c_' + k + '_' + role) || 'null'); return c && c.code === code ? c.v : null; } catch (e) { return null; } }
function cacheSet(k, v) { try { localStorage.setItem('go2go_c_' + k + '_' + role, JSON.stringify({ code: code, v: v, t: Date.now() })); } catch (e) {} }
function cacheAt(k) { try { return JSON.parse(localStorage.getItem('go2go_c_' + k + '_' + role)).t || 1; } catch (e) { return 1; } }
function loadData() {
  if (!data) { var c = cacheGet('data'); if (c) { try { draw(c); } catch (e) {} } }
  return api({ api: 'data' }).then(function (j) { offAt = 0; cacheSet('data', j); draw(j); qBar(); qFlush(); }).catch(function (e) {
    if (e.net) { offAt = cacheAt('data'); qBar(); } else toast('שגיאה בטעינה: ' + e.message);
  });
}
// ---------- ימים: לכל מכונה הימים שבהם מגיעים אליה ----------
var DAYS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
// ---------- סינון, חיפוש ואזורים במסך המכונות (בנוי גם ל-20 מכונות ויותר) ----------
var mf = '', mq = '', mArea = '';
function BIG(d) { return d.machines.length > 8; }
function setF(v) { mf = mf === v ? '' : v; draw(data); }
function goMac(v) { mf = v; mq = ''; mArea = ''; tab('mac'); draw(data); }
function setQ(v) { mq = v; drawMachines(data); }
function setArea(v) { mArea = v; drawMachines(data); }
function wMode() { return role === 'worker' && mf === 'pick' ? 'pick' : 'all'; }
function daysTxt(x) { return (x.days || []).map(function (d) { return d + '׳'; }).join(' '); }
function chips(d) {
  // רק לעובד: סימון המכונות שהוא עובר בהן, כדי לדעת כמה ארגזים להביא
  $('chips').innerHTML = role === 'worker' ? '<button class="chip' + (mf === 'pick' ? ' on' : '') + '" aria-pressed="' + (mf === 'pick') + '" onclick="setF(\'pick\')">לחשב ארגזים למכונות שאבחר</button>' : '';
  var box = $('msearch'); if (!BIG(d)) { box.innerHTML = ''; mq = mArea = ''; return; }
  var ar = d.machines.map(function (x) { return x.area; }).filter(function (a, i, l) { return a && l.indexOf(a) === i; }).sort();
  if (!$('mq')) box.innerHTML = '<input id="mq" type="search" placeholder="חיפוש מכונה" aria-label="חיפוש מכונה" oninput="setQ(this.value)"><select id="ma" aria-label="אזור" onchange="setArea(this.value)"></select>';
  $('ma').innerHTML = '<option value="">כל האזורים</option>' + ar.map(function (a) { return '<option' + (a === mArea ? ' selected' : '') + '>' + esc(a) + '</option>'; }).join('');
  if ($('mq').value !== mq) $('mq').value = mq;
}
function picked() { try { return JSON.parse(localStorage.getItem('go2go_pick') || '[]'); } catch (e) { return []; } }
function togglePick(i, ev) { if (ev) ev.stopPropagation(); var name = data.machines[i].name, p = picked(), j = p.indexOf(name); if (j >= 0) p.splice(j, 1); else p.push(name); localStorage.setItem('go2go_pick', JSON.stringify(p)); draw(data); }
var editing = '';
function editM(name) { editing = editing === name ? '' : name; draw(data); }
function saveM(i) {
  var m = data.machines[i];
  var he = $('e-he').value, line = [].slice.call(document.querySelectorAll('.e-ln:checked')).map(function (c) { return c.value; }).join(','), addr = $('e-addr').value, notes = $('e-notes').value;
  var open = [].slice.call(document.querySelectorAll('.e-op:checked')).map(function (c) { return c.value; }).join(','), hours = ($('e-hf').value || '') + '-' + ($('e-ht').value || '');
  toast('שומר...');
  api({ api: 'setm', m: m.name, he: he, line: line, addr: addr, notes: notes, open: open, hours: hours === '-' ? '' : hours, area: $('e-area').value.trim() }).then(function (r) { editing = ''; toast('✅ נשמר'); draw(r.data); })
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
    '<label>אזור (לחלוקה למסלולים)</label><input id="e-area" value="' + esc(m.area === 'בלי אזור' ? '' : m.area || '') + '" placeholder="למשל: חולון">' +
    '<label>הערות למקום</label><textarea id="e-notes" rows="4" placeholder="למשל: מפתח אצל השומר. חניה בכניסה האחורית.">' + esc(m.notes || '') + '</textarea>' +
    '<label>ימי פעילות של המקום (בימים האלה בודקים אם המכונה תקועה)</label><div class="dayck">' + DAYS.map(function (l) {
      var op = m.open && m.open.length ? m.open : DAYS;
      return '<label><input type="checkbox" class="e-op" value="' + l + '"' + (op.indexOf(l) >= 0 ? ' checked' : '') + '><span>' + l + '׳</span></label>';
    }).join('') + '</div>' +
    '<label>שעות פעילות</label><div class="row2"><div style="flex:1"><input id="e-hf" type="time" value="' + esc((m.hours || '').split('-')[0] || '') + '"></div><div style="flex:1"><input id="e-ht" type="time" value="' + esc((m.hours || '').split('-')[1] || '') + '"></div></div>' +
    '<button class="btn" onclick="saveM(' + i + ')">שמירה</button></div>';
}
function addContact(i) {
  overlay('<div class="ovt">איש קשר חדש</div><div class="ovn">' + esc(data.machines[i].he || data.machines[i].name) + '</div>' +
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
  ask({ t: 'למחוק את איש הקשר?', ok: 'מחיקה' }).then(function (y) {
    if (y) api({ api: 'contact', m: name, del: row }).then(function (r) { toast('נמחק'); draw(r.data); }).catch(function (e) { toast('שגיאה: ' + e.message); });
  });
}
function waNum(p) { p = String(p).replace(/[^0-9]/g, ''); return p.charAt(0) === '0' ? '972' + p.slice(1) : p; }
function contactsLine(x) {
  if (!x.contacts || !x.contacts.length) return '';
  return '<div class="contacts">' + x.contacts.map(function (c) {
    return '<div class="crow"><b>' + esc(c.name) + '</b>' + (c.role ? ' · ' + esc(c.role) : '') + ' · <span class="small">' + esc(c.phone) + '</span>' +
      ' <a class="cbtn" href="tel:' + esc(c.phone) + '" aria-label="חיוג">' + ic('tel') + '</a><a class="cbtn" href="https://api.whatsapp.com/send?phone=' + waNum(c.phone) + '" target="_blank" aria-label="וואטסאפ">' + ic('chat') + '</a>' +
      ' <button class="cbtn" aria-label="מחיקה" onclick="delContact(\'' + esc(x.name) + '\',\'' + esc(c.row) + '\')">' + ic('bin') + '</button></div>';
  }).join('') + '</div>';
}
// פרטי המקום: טופס אחד לכל מכונה, ואפשר לעבור ממכונה למכונה
function placeMiss(x) { return !x.trash || !x.water || !(x.contacts || []).length; }
function placeBox(x, i) {
  return '<div class="notes" style="border-right-color:var(--green)"><b>זבל:</b> ' + (x.trash ? esc(x.trash) : '<span class="small">לא נכתב</span>') + '<br><b>מים:</b> ' + (x.water ? esc(x.water) : '<span class="small">לא נכתב</span>') + '<br><b>קוד דלת צד:</b> ' + (x.door ? esc(x.door) : '<span class="small">לא נכתב</span>') + '</div>';
}
function placeEdit(i, all) {
  var x = data.machines[i], has = (x.contacts || []).length;
  overlay('<div class="ovt">פרטי המקום</div><div class="ovn">' + esc(x.he || x.name) + '</div>' +
    '<label for="p-trash">איפה זורקים זבל</label><textarea id="p-trash" rows="2" placeholder="למשל: פח ירוק ליד החניה">' + esc(x.trash || '') + '</textarea>' +
    '<label for="p-water">איפה לוקחים מים</label><textarea id="p-water" rows="2" placeholder="למשל: ברז במטבחון בקומה 1">' + esc(x.water || '') + '</textarea>' +
    '<label for="p-door">קוד דלת צד</label><input id="p-door" inputmode="numeric" dir="ltr" value="' + esc(x.door || '') + '">' +
    '<div class="ptitle" style="margin:14px 0 0">' + (has ? 'עוד איש קשר (לא חובה)' : 'איש קשר') + '</div>' +
    '<label for="c-name">שם</label><input id="c-name"><label for="c-phone">טלפון</label><input id="c-phone" type="tel" inputmode="tel" dir="ltr">' +
    '<label for="c-role">תפקיד</label><input id="c-role" placeholder="למשל: אב הבית, קבלה">' +
    '<button class="btn" id="p-ok" onclick="placeSave(' + i + ',' + (all ? 1 : 0) + ')">שמירה</button>' + (all ? '<button class="btn grey" onclick="placeNext(' + i + ')">דילוג למכונה הבאה</button>' : '') + '<button class="btn grey" onclick="overlay(\'\')">סגירה</button>');
}
function placeNext(i) {
  for (var j = i + 1; j < data.machines.length; j++) if (placeMiss(data.machines[j])) return placeEdit(j, 1);
  overlay(''); toast('סיימנו לעבור על המכונות');
}
function placeSave(i, all) {
  var x = data.machines[i], nm = $('c-name').value.trim(), ph = $('c-phone').value.trim(), rl = $('c-role').value.trim();
  if (!!nm !== !!ph) { toast('לאיש קשר צריך גם שם וגם טלפון'); return; }
  $('p-ok').disabled = true; $('p-ok').textContent = 'שומר...';
  api({ api: 'place', m: x.name, trash: $('p-trash').value.trim(), water: $('p-water').value.trim(), door: $('p-door').value.trim() })
    .then(function (r) { return nm ? api({ api: 'contact', m: x.name, name: nm, phone: ph, role: rl }) : r; })
    .then(function (r) { toast(r.msg); draw(r.data); if (all) placeNext(i); else overlay(''); })
    .catch(function (e) { toast('שגיאה: ' + e.message); if ($('p-ok')) { $('p-ok').disabled = false; $('p-ok').textContent = 'שמירה'; } });
}
function claimRefill(b) {
  var who = myName(true); if (!who) return;
  b.disabled = true;
  act({ api: 'refillwho', m: b.getAttribute('data-m'), who: who }).then(function (r) { toast(r.msg); draw(r.data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); b.disabled = false; });
}
// ---------- אייקונים: קו אחיד בצבע אחד, בסגנון ספר המותג ----------
var IC = {
  orange: '<circle cx="12" cy="13.500" r="7.500"/><path d="M12 6c0-2 1.500-3.500 4.500-3.500C16.500 5 15 6 12 6zM9 13.500a3 3 0 0 1 3-3"/>',
  lid: '<path d="M4 15.500h16M6 15.500c0-4.500 2.500-7 6-7s6 2.500 6 7M12 8.500V4h4M5 18.500h14"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3.500M12 17.500V21M3 12h3.500M17.500 12H21M5.600 5.600l2.500 2.500M15.900 15.900l2.500 2.500M18.400 5.600l-2.500 2.500M8.100 15.900l-2.500 2.500"/>',
  blade: '<path d="M3 17.500 16 4.500c2 2 2.500 5 .500 7L10.500 17.500zM13.500 17.500h7"/>',
  filter: '<path d="M3.500 9h17a8.500 8.500 0 0 1-17 0zM8 12h.01M12 12h.01M16 12h.01M10 15h.01M14 15h.01"/>',
  hose: '<path d="M4 4v9a4 4 0 0 0 8 0v-2a4 4 0 0 1 8 0v9M2.500 4h3M18.500 20h3"/>',
  brush: '<path d="M9.500 3h5v8h-5zM7 11h10v3.500H7zM8 14.500V21M12 14.500V21M16 14.500V21"/>',
  sim: '<path d="M6 3h8l4.500 4.500V21H6zM9 12h6.500v5.500H9zM12.200 12v5.500"/>',
  dongle: '<path d="M8 9h8v12H8zM9.500 9V3h5v6M11.200 5.500h.01M12.900 5.500h.01M12 13v3.500"/>',
  router: '<rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 16.500h.01M10.500 16.500h.01M17 13V8M14 6a4.300 4.300 0 0 1 6 0"/>',
  cable: '<path d="M4 3.500h5V8H4zM6.500 8v7a4.500 4.500 0 0 0 9 0V9a2 2 0 0 1 4 0v7M17.500 16h4v4.500h-4z"/>',
  key: '<circle cx="8" cy="15.500" r="4.500"/><path d="M11.200 12.300 20 3.500M16 7.500l3 3"/>',
  dash: '<path d="M4 20.500h16M6.500 17v-5M12 17V5M17.500 17V9"/>',
  plug: '<path d="M9 2.5v5M15 2.5v5M6 7.500h12v3.500a6 6 0 0 1-12 0zM12 17v4.500"/>',
  net: '<path d="M2.5 9.5a14 14 0 0 1 19 0M6 13a9 9 0 0 1 12 0M9.3 16.4a4.2 4.2 0 0 1 5.4 0"/><circle cx="12" cy="19.6" r="1" fill="currentColor"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/>',
  car: '<path d="M4 16.5v-4l2-5.2A2 2 0 0 1 7.9 6h8.2a2 2 0 0 1 1.9 1.3l2 5.2v4zM4 12.5h16"/><circle cx="7.6" cy="16.8" r="1.9" fill="#fff"/><circle cx="16.4" cy="16.8" r="1.9" fill="#fff"/>',
  cup: '<path d="M6 8h12l-1.4 12.2a1 1 0 0 1-1 .8H8.4a1 1 0 0 1-1-.8zM5 8h14M12 8l1.6-5H17"/>',
  box: '<path d="M3.5 8 12 3.5 20.5 8v8.5L12 21l-8.5-4.5zM3.5 8l8.5 4.5L20.5 8M12 12.5V21"/>',
  drop: '<path d="M12 3s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3z"/>',
  star: '<path d="M10 3c.7 5 2 6.300 7 7-5 .7-6.300 2-7 7-.7-5-2-6.300-7-7 5-.7 6.300-2 7-7zM18 14c.4 2.600 1 3.200 3.500 3.500-2.500.4-3.100 1-3.500 3.500-.4-2.500-1-3.100-3.500-3.500 2.500-.3 3.100-.9 3.500-3.500z"/>',
  warn: '<path d="M12 3.500 22 20.500H2zM12 10v5"/><circle cx="12" cy="17.700" r=".9" fill="currentColor"/>',
  ok: '<path d="m4.500 12.500 5 5 10-11"/>',
  again: '<path d="M20 11.500A8 8 0 1 0 18 17.300M20 5v6.500h-6.500"/>',
  bell: '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 21h4"/>',
  cal: '<rect x="3.500" y="5" width="17" height="16" rx="2.500"/><path d="M3.500 10h17M8 2.800V6.500M16 2.800V6.500"/>',
  mac: '<rect x="5" y="2.500" width="14" height="19" rx="2.500"/><circle cx="12" cy="8.500" r="3"/><path d="M9 15h6v3.500H9z"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M8.500 16V9h3.200a2 2 0 0 1 2 2v2.500M15.500 8v7h-3.200a2 2 0 0 1-2-2"/>',
  list: '<rect x="4.500" y="4" width="15" height="17" rx="2.500"/><path d="M9 2.800h6V6H9zM8.500 11h7M8.500 15.500h7"/>',
  pin: '<path d="M12 21.500S5 15 5 9.800a7 7 0 0 1 14 0C19 15 12 21.500 12 21.500z"/><circle cx="12" cy="9.800" r="2.500"/>',
  pen: '<path d="M4 20l1-4.500L16.500 4 20 7.500 8.500 19z"/>',
  note: '<path d="M5 3.500h14v12L14 20.500H5zM8.500 8.500h7M8.500 12.500h5"/>',
  bin: '<path d="M4 6.500h16M9 6.500V3.500h6v3M6 6.500l1 14h10l1-14M10 10.500v6M14 10.500v6"/>',
  man: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  tel: '<path d="M5 3.500h4l1.500 5-2.300 1.700a12 12 0 0 0 5.600 5.600l1.700-2.300 5 1.500v4a1.500 1.500 0 0 1-1.500 1.500A17 17 0 0 1 3.500 5 1.500 1.500 0 0 1 5 3.500z"/>',
  chat: '<path d="M4 20.500l1.300-4A8.500 8.500 0 1 1 8.300 19.500z"/>'
};
function ic(n) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + '</svg>'; }
document.querySelectorAll('[data-ic]').forEach(function (e) { e.innerHTML = ic(e.getAttribute('data-ic')); });
$('refresh').innerHTML = ic('again'); $('bellI').innerHTML = ic('bell');
$('legend').innerHTML = '<span>' + ic('net') + 'חיבור לאינטרנט: ירוק מחובר, אדום מנותק</span><span>' + ic('card') + 'מסופון אשראי: ירוק תקין, צהוב תקלה, אדום מנותק, אפור אין מידע</span>';

// ---------- חיבור: נקודה לאינטרנט (כמו בממשק הסיני) ונקודה למסופון ----------
function netOf(x) { return x.net || { on: x.state !== 'לא מחובר', since: 0 }; }
function offMin(x) { var n = netOf(x); return n.on ? 0 : n.since ? Math.max(0, Math.round((Date.now() - n.since) / 60000)) : 1e6; }
function durTxt(min) {
  if (min < 60) return min + ' דקות';
  var h = Math.round(min / 60); if (h < 24) return h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : h + ' שעות';
  var d = Math.round(min / 1440); return d === 1 ? 'יום' : d === 2 ? 'יומיים' : d + ' ימים';
}
function netTxt(x) { var m = offMin(x); return netOf(x).on ? 'מחובר' : m >= 1e6 ? 'מנותק' : 'מנותק כבר ' + durTxt(m); }
var PAY = { ok: ['g', 'מחובר ותקין'], fault: ['y', 'מחובר, יש תקלה'], off: ['rd', 'מנותק'] };
function payOf(x) { return PAY[x.pay] || ['n', 'אין מידע עדיין']; } // x.pay יגיע מנייאקס
function dots(x) {
  var p = payOf(x);
  return '<span class="dots"><span class="dt wf ' + (netOf(x).on ? 'g' : 'rd') + '" role="img" aria-label="אינטרנט: ' + netTxt(x) + '">' + ic('net') + '</span>' +
    '<span class="dt ' + p[0] + '" role="img" aria-label="מסופון: ' + p[1] + '">' + ic('card') + '<i></i></span></span>';
}

// ---------- מה דורש טיפול, לפי הסדר: תקלה, ניתוק, מלאי, דיפ קלין ----------
function cupsOf(x) { // כמה כוסות יש. במכונה מנותקת: הערכה
  if (!netOf(x).on) return x.est ? { n: x.est.n, est: true } : null;
  var n = parseInt(x.cups, 10); return isNaN(n) || badStock(x.cups) ? null : { n: n, est: false };
}
function missCrates(x) { var c = cupsOf(x); return c ? Math.max(0, (75 - c.n) / 75 * FULL) : null; }
function issues(x, d) {
  var out = [], fs = d.faults.filter(function (f) { return f.machine === x.name; }), c = cupsOf(x), m = offMin(x), mx = d.cleanDays || 7;
  if (fs.length) out.push({ i: 'warn', t: fs.map(function (f) { return f.text; }).join(', '),
    a: x.rebootPending != null ? 'נשלח ריבוט לפני ' + x.rebootPending + ' דקות. לחכות שהמכונה תעלה.' : 'לנקות את התקלה. אם היא חוזרת, לגשת למכונה.', f: fs });
  if (m >= 30 && noPower(x)) out.push({ i: 'plug', t: 'כנראה אין חשמל במכונה', a: 'גם האינטרנט וגם המסופון מנותקים' + (m < 1e6 ? ' כבר ' + durTxt(m) : '') + '. לבדוק במקום את השקע ואת המפסק.' });
  else if (m >= 30 && !x.seen) out.push({ i: 'net', t: m >= 1e6 ? 'אין נתונים מהמכונה' : 'מנותקת מהאינטרנט כבר ' + durTxt(m), a: 'לבדוק את הסים של המכונה ואת הקליטה במקום.' });
  if (!noPower(x) && (x.pay === 'off' || x.pay === 'fault')) out.push({ i: 'card', t: x.pay === 'off' ? 'מסופון האשראי מנותק' : 'תקלה במסופון האשראי', a: 'כנראה אי אפשר לשלם באשראי. לבדוק את המסופון במקום.' });
  if (netOf(x).on && badStock(x.cups)) out.push({ i: 'cup', t: 'המלאי במכונה לא תקין', a: 'לעדכן את מספר הכוסות על מסך המכונה.' });
  else if (c && c.n <= 10) out.push({ i: 'cup', t: c.est ? 'כנראה נשארו רק ' + c.n + ' כוסות' : c.n ? 'נשארו רק ' + c.n + ' כוסות' : 'נגמרו הכוסות', a: 'למלא בהקדם.' });
  else if (x.run) out.push({ i: 'cup', t: 'תיגמר לפני הביקור ביום ' + x.run.day, a: 'יש ' + (c && c.est ? 'בערך ' : '') + x.run.left + ' כוסות, ועד הביקור צפויות להימכר בערך ' + x.run.exp + (x.run.parts && x.run.parts.length > 1 ? ' (' + x.run.parts.join(', ') + ')' : '') + '. למלא לפני.' });
  if (x.cleanDays == null || x.cleanDays >= mx) out.push({ i: 'star', t: x.cleanDays == null ? 'עוד לא נרשם דיפ קלין' : 'דיפ קלין באיחור, עברו ' + x.cleanDays + ' ימים', a: 'לעשות בביקור הקרוב.' });
  out.forEach(function (o) { o.p = { plug: 0, warn: 1, net: 2, card: 2, cup: 3, star: 4 }[o.i]; });
  return out.sort(function (a, b) { return a.p - b.p; });
}
function whenTxt(ts) { // מתי המכונה תתרוקן
  if (!ts || SIMPLE) return ''; // בלי "יספיק עד" מתחת למכונה (בקשת המשתמש 26/12)
  var a = new Date(), b = new Date(ts); a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0);
  var n = Math.round((b - a) / 864e5);
  return n <= 0 ? 'יספיק עד היום' : n === 1 ? 'יספיק עד מחר' : n < 7 ? 'יספיק עד יום ' + DAYS[b.getDay()] + '׳' : 'יספיק ליותר משבוע';
}
function cupsBar(x) {
  var c = cupsOf(x);
  if (!c) return '<div class="mcups"><span>' + ic('cup') + '</span><b>לא ידוע כמה כוסות יש</b></div>';
  return '<div class="mcups">' + ic('cup') + '<b>' + (c.est ? 'בערך ' : '') + c.n + '</b><span>כוסות מתוך 75' + (x.empty && c.n > 10 && !SIMPLE ? ' · ' + whenTxt(x.empty) : '') + '</span>' +
    '<div class="bar"><i style="width:' + Math.min(100, Math.round(c.n / 75 * 100)) + '%"' + (c.n <= 10 ? ' class="lo"' : '') + '></i></div></div>' +
    (c.est ? '<div class="small">המכונה מנותקת, אז המספר מחושב לפי ' + (x.est.by === 'pay' ? 'העסקאות במסופון' : 'קצב המכירות הרגיל שלה') + '.</div>' : '');
}
// שורה קצרה למכונה תקינה
function macRow(x, i) {
  var c = cupsOf(x);
  return '<div class="mrow" onclick="showM(' + i + ')"><div class="mr1"><button class="mname">' + esc(x.he || x.name) + '</button><div class="small">' + (c ? c.n + ' כוסות' + (x.empty && !SIMPLE ? ' · ' + whenTxt(x.empty) : '') : 'לא ידוע כמה כוסות יש') + '</div>' + (x.seen ? '<div class="small">' + seenTxt(x) + '</div>' : '') + '</div>' + dots(x) +
    '<a class="mwz" href="' + wazeUrl(x) + '" target="_blank" rel="noopener" aria-label="ניווט בוויז" onclick="event.stopPropagation()">' + ic('car') + '</a></div>';
}
function seenTxt(x) { return x.seen ? 'עדיין מנותקת, טופלה היום (' + esc(x.seen) + ')' : ''; }
function seenGo(i, b) {
  var who = myName(true); if (!who) return;
  b.disabled = true;
  act({ api: 'seen', m: data.machines[i].name, who: who }).then(function (r) { toast(r.msg); draw(r.data); })
    .catch(function (e) { b.disabled = false; toast('שגיאה: ' + e.message); });
}
function macCard(x, i, d) {
  var is = issues(x, d), top = is[0], off = !netOf(x).on, act = '';
  var wp = role === 'worker' && wMode() === 'pick', pk = wp && picked().indexOf(x.name) >= 0, k = missCrates(x);
  if (!viewOnly()) {
    if (top && top.f && x.rebootPending == null) top.f.forEach(function (f) { act += '<button class="mb" data-id="' + esc(f.id) + '" data-m="' + esc(x.he || x.name) + '" onclick="event.stopPropagation();clr(this)">ניקוי תקלה</button>'; });
    if (off) act += '<button class="mb" onclick="event.stopPropagation();fillBox(' + i + ')">מילאתי</button>';
    if (top && top.i === 'net' && !SIMPLE) act += '<button class="mb" onclick="event.stopPropagation();seenGo(' + i + ',this)">היינו שם היום</button>';
  }
  return '<div class="mcard' + (top ? ' need p' + top.p : '') + '" onclick="showM(' + i + ')">' +
    '<div class="mtop"><button class="mname">' + esc(x.he || x.name) + '</button>' + dots(x) +
    '<a class="mwz" href="' + wazeUrl(x) + '" target="_blank" rel="noopener" aria-label="ניווט בוויז" onclick="event.stopPropagation()">' + ic('car') + '</a></div>' +
    (top ? '<div class="miss">' + ic(top.i) + '<div><b>' + esc(top.t) + '</b><span>' + esc(top.a) + '</span></div></div>' : '') +
    (is.length > 1 ? '<div class="malso">וגם: ' + is.slice(1).map(function (o) { return esc(o.t); }).join(' · ') + '</div>' : '') +
    cupsBar(x) + (act ? '<div class="macts">' + act + '</div>' : '') +
    (wp ? '<button class="mb' + (pk ? ' on' : '') + '" style="width:100%;margin-top:10px" onclick="togglePick(' + i + ', event)">' + (pk ? 'עובר כאן' + (k != null ? ' · ' + Math.round(k * 10) / 10 + ' ארגזים' : '') : 'לסמן: עובר כאן') + '</button>' : '') +
    '</div>';
}
// בלי אינטרנט וגם המסופון מנותק = כנראה אין חשמל (אפשרי רק כשיש מידע מנייאקס)
function noPower(x) { return !netOf(x).on && x.pay === 'off'; }
function connBox(d, fn) {
  var M = d.machines, cnt = function (f) { return M.filter(f).length; }, off = cnt(function (x) { return !netOf(x).on; }), pw = cnt(noPower), po = cnt(function (x) { return x.pay === 'off'; }), nx = cnt(function (x) { return !!PAY[x.pay]; });
  var t = function (k, icon, n, txt, cl) {
    return '<button class="ns' + (mf === k && fn === 'setF' ? ' on' : '') + '" onclick="' + fn + '(\'' + k + '\')"><span class="' + cl + '">' + ic(icon) + '</span><b>' + n + '</b><span>' + txt + '</span></button>';
  };
  return '<div class="netsum">' + t('on', 'net', M.length - off, 'מחוברות', 'wfg') + t('off', 'net', off, 'מנותקות', off ? 'wfr' : '') + '</div>' +
    (nx ? '<div class="netsum">' + t('pay', 'card', po, 'מסופון מנותק', po ? 'wfr' : 'wfg') + t('power', 'plug', pw, 'כנראה אין חשמל', pw ? 'wfr' : 'wfg') + '</div>'
      : '<div class="nxno">' + ic('plug') + '<span>מסופון מנותק ומכונה בלי חשמל יוצגו כאן אחרי החיבור לנייאקס.</span></div>');
}
// רשימת תקלות למעלה במסך המכונות (בקשת המשתמש 26/12)
function faultBox(d) {
  var L = [];
  d.machines.forEach(function (x) { issues(x, d).forEach(function (o) { if (o.f && o.f.length) o.f.forEach(function (f) { L.push({ x: x, o: o, f: f }); }); }); });
  return '<div class="card fbox"><div class="ptitle" style="margin:0 0 6px">תקלות</div>' + (!L.length ? '<div class="small">' + ic('ok') + ' אין תקלות פתוחות</div>' : L.map(function (r) {
    return '<div class="exp"><div><b>' + esc(r.x.he || r.x.name) + '</b><div class="small">' + esc(r.o.t) + (r.f.since ? ' · מאז ' + esc(r.f.since) : '') + '</div></div>' +
      (viewOnly() || r.x.rebootPending != null ? '' : '<button class="mb" data-id="' + esc(r.f.id) + '" data-m="' + esc(r.x.he || r.x.name) + '" onclick="clr(this)">ניקוי תקלה</button>') + '</div>';
  }).join('') + '<div class="small" style="margin-top:6px">תקלה במכונה: עושים ריסטרט ידני מהאפליקציה הסינית, ואז ניקוי תקלה כאן.</div>') + '</div>';
}
function drawMachines(d) {
  $('netsum').innerHTML = (SIMPLE && role !== 'worker' ? faultBox(d) : '') + connBox(d, 'setF');
  var wp = wMode() === 'pick', q = mq.trim();
  var shown = d.machines.map(function (x, i) { return { x: x, i: i, s: issues(x, d) }; }).filter(function (o) {
    return (mf === 'off' ? !netOf(o.x).on : mf === 'on' ? netOf(o.x).on : mf === 'pay' ? o.x.pay === 'off' : mf === 'power' ? noPower(o.x) : true) &&
      (!mArea || o.x.area === mArea) && (!q || ((o.x.he || '') + ' ' + o.x.name + ' ' + (o.x.addr || '')).indexOf(q) >= 0);
  });
  var need = shown.filter(function (o) { return o.s.length; }).sort(function (a, b) { return a.s[0].p - b.s[0].p || (a.x.empty || 9e15) - (b.x.empty || 9e15) || a.i - b.i; });
  var fine = shown.filter(function (o) { return !o.s.length; }).sort(function (a, b) { return (a.x.empty || 9e15) - (b.x.empty || 9e15) || a.i - b.i; });
  var card = function (o) { return macCard(o.x, o.i, d); }, row = function (o) { return macRow(o.x, o.i); };
  $('machines').innerHTML = !shown.length ? '<div class="allok">' + ic('ok') + (q || mArea ? 'לא נמצאה מכונה מתאימה' : mf === 'off' ? 'אין מכונות מנותקות' : mf === 'power' ? 'אין מכונה בלי חשמל' : mf === 'pay' ? 'אין מסופון מנותק' : 'אין מכונות להציג') + '</div>' :
    (need.length ? '<h2>דורשות טיפול <span class="cnt">' + need.length + '</span></h2>' + need.map(card).join('') : '<div class="allok">' + ic('ok') + 'אין מכונה שדורשת טיפול</div>') +
    (fine.length ? '<h2>שאר המכונות <span class="cnt ok">' + fine.length + '</span></h2>' + (wp ? fine.map(card).join('') : '<div class="mrows">' + fine.map(row).join('') + '</div>') : '');
  var pm = viewOnly() ? [] : d.machines.map(function (x, i) { return placeMiss(x) ? i : -1; }).filter(function (i) { return i >= 0; });
  if (pm.length && !wp) $('machines').innerHTML += '<button class="btn grey" onclick="placeEdit(' + pm[0] + ',1)">להשלים פרטי מקום ב' + (pm.length === 1 ? 'מכונה אחת' : '-' + pm.length + ' מכונות') + '</button><div class="small" style="text-align:center">איש קשר, מים וזבל</div>';
  // כמה ארגזים להביא: רק כשבוחרים מכונות או מסתכלים על היום
  var b = '';
  if (wp) {
    var list = wp ? d.machines.filter(function (x) { return picked().indexOf(x.name) >= 0; }) : shown.map(function (o) { return o.x; });
    var total = 0, est = [], unk = [];
    list.forEach(function (x) { var k = missCrates(x); if (k == null) { unk.push(x.he || x.name); return; } total += k; if (cupsOf(x).est) est.push(x.he || x.name); });
    var n = Math.ceil(total * WASTE), names = function (l) { return l.length < 3 ? l.map(esc).join(' ו') : l.length + ' מכונות'; };
    b = !list.length ? (wp ? '<div class="buybox">מסמנים מכונות כדי לראות כמה ארגזים להביא</div>' : '') :
      '<div class="buybox">כדי למלא עד הסוף: <b>' + (n === 1 ? 'ארגז אחד' : n + ' ארגזים') + '</b>' +
      (est.length ? '<div class="small">' + names(est) + (est.length === 1 ? ' מנותקת' : ' מנותקות') + ', אז הכמות שם מחושבת לפי קצב המכירות.</div>' : '') +
      (unk.length ? '<div class="small">בלי ' + names(unk) + ': לא ידוע כמה כוסות יש שם.</div>' : '') + '</div>';
  }
  $('buy').innerHTML = b;
}
// "מילאתי" במכונה מנותקת
function fillBox(i) {
  var x = data.machines[i], c = cupsOf(x);
  overlay('<div class="ovt">מילוי מכונה מנותקת</div><div class="ovn">' + esc(x.he || x.name) + '</div>' +
    '<label for="f-b">כמה כוסות היו לפני המילוי</label><input id="f-b" type="number" inputmode="numeric" min="0" max="75" placeholder="' + (c ? 'לפי החישוב: ' + c.n : '') + '">' +
    '<label for="f-a">כמה יש עכשיו</label><input id="f-a" type="number" inputmode="numeric" min="0" max="75" value="75">' +
    '<label for="f-w">מי מילא</label><input id="f-w" value="' + esc(localStorage.getItem('go2go_name') || '') + '">' +
    '<button class="btn" onclick="fillSave(' + i + ',this)">שמירה</button><button class="btn grey" onclick="overlay(\'\')">ביטול</button>');
}
function fillSave(i, b) {
  var bf = $('f-b').value.trim(), af = $('f-a').value.trim(), w = $('f-w').value.trim();
  if (bf === '' || af === '') { toast('צריך לכתוב כמה היו וכמה יש עכשיו'); return; }
  if (+bf < 0 || +af > 75 || +bf > 75) { toast('המספר צריך להיות בין 0 ל-75'); return; }
  if (+af < +bf) { toast('אחרי מילוי צריכות להיות יותר כוסות'); return; }
  if (!w) { toast('צריך לכתוב שם'); return; }
  b.disabled = true;
  act({ api: 'filled', m: data.machines[i].name, before: bf, after: af, who: w }).then(function (r) { overlay(''); toast(r.msg); draw(r.data); })
    .catch(function (e) { b.disabled = false; toast('שגיאה: ' + e.message); });
}

// ---------- דף מכונה ----------
function wazeUrl(x) { return 'https://waze.com/ul?q=' + encodeURIComponent(x.addr || x.he || x.name) + '&navigate=yes'; }
var curM = null; // השם במערכת של המכונה שפתוחה בדף נפרד
function openMac(m) { var i = ((data && data.machines) || []).map(function (x) { return x.name; }).indexOf(m); if (i >= 0) showM(i); } // לחיצה על שם מכונה בסבב: הפרטים שלה (27/12)
function showM(i) {
  curM = data.machines[i].name; editing = '';
  history.pushState({ m: curM }, '');
  drawM(); window.scrollTo(0, 0);
}
function closeM() { if (history.state && history.state.m) history.back(); else { curM = null; drawM(); } }
window.addEventListener('popstate', function () { curM = (history.state && history.state.m) || null; editing = ''; drawM(); });
function drawM() {
  var box = $('mdetail');
  if (!box) { box = document.createElement('div'); box.id = 'mdetail'; document.body.appendChild(box); }
  var i = -1;
  if (curM && data) data.machines.forEach(function (m, j) { if (m.name === curM) i = j; });
  if (i < 0) { box.style.display = 'none'; curM = null; return; }
  var x = data.machines[i], he = esc(x.he || x.name), can = !viewOnly();
  var is = issues(x, data), c = cupsOf(x), k = missCrates(x), n = netOf(x), p = payOf(x);
  var dd = x.cleanDays, cleanTxt = dd == null ? 'עוד לא נרשם' : dd === 0 ? 'היום' : dd === 1 ? 'אתמול' : 'לפני ' + dd + ' ימים';
  var rf = x.refill, rfTxt = !rf ? 'עוד לא זוהה' : (rf.days === 0 ? 'היום' : rf.days === 1 ? 'אתמול' : 'לפני ' + rf.days + ' ימים') + (rf.who ? ' · ' + esc(rf.who) : '');
  var sec = function (icon, title, body, edit) { return '<div class="sec"><div class="sect">' + ic(icon) + title + (edit && can ? '<button class="pen" aria-label="עריכה" onclick="' + edit + '">✏️</button>' : '') + '</div>' + body + '</div>'; }; // ✏️ בצד הכותרת במקום כפתור גדול (27/12)
  var row = function (icon, t, v, cl) { return '<div class="r"><span>' + ic(icon) + t + '</span><b class="' + (cl || '') + '">' + v + '</b></div>'; };
  var estWhy = !c || !c.est ? '' : (x.est.from === 'fill' ? 'מילאו ל-' + x.est.base + ' כוסות' : 'היו ' + x.est.base + ' כוסות כשהתנתקה') + ', ומאז ירדו כוסות לפי ' + (x.est.by === 'pay' ? 'העסקאות במסופון.' : 'קצב המכירות הרגיל.');
  var h = '<div class="mhead"><button class="back" aria-label="חזרה" onclick="closeM()">→</button><b>' + he + '</b>' +
    (partner() ? '<button class="hb" onclick="editM(\'' + esc(x.name) + '\');drawM()">עריכה</button>' : '<span style="width:40px"></span>') + '</div>' +
    '<div class="mbody">' +
    (is.length ? is.map(function (o) {
      return '<div class="miss mbig' + (o.p > 2 ? ' soft' : '') + '">' + ic(o.i) + '<div><b>' + esc(o.t) + '</b><span>' + esc(o.a) + '</span>' +
        (o.f && can ? o.f.map(function (f) { return '<div class="small">' + (f.since ? 'מאז ' + esc(f.since) : '') + '</div><button class="mb" data-id="' + esc(f.id) + '" data-m="' + he + '" onclick="clr(this)">ניקוי תקלה</button>'; }).join('') : '') + '</div></div>';
    }).join('') : '<div class="allok">' + ic('ok') + (x.seen ? seenTxt(x) : 'המכונה תקינה, אין מה לטפל') + '</div>') +
    (editing === x.name ? editBox(x, i) : '') +
    '<div class="tiles"><div class="tile"><b>' + (c ? c.n : '?') + '</b><span>כוסות מתוך 75' + (c && c.est ? ' (בערך)' : '') + '</span></div>' +
    '<div class="tile"><b>' + (k == null ? '?' : Math.round(k * 10) / 10) + '</b><span>ארגזים חסרים</span></div></div>' +
    (estWhy ? '<div class="small" style="text-align:center">' + estWhy + '</div>' : '') + pendLine(x) +
    '<a class="btn wzb" href="' + wazeUrl(x) + '" target="_blank" rel="noopener">' + ic('car') + 'ניווט בוויז</a>' +
    (x.addr ? '<div class="small" style="text-align:center">' + esc(x.addr) + '</div>' : '') +
    // 27/12: אחרי הניווט קודם מה שצריך במקום (זבל, מים, אנשי קשר, הערות), ורק אחר כך מצב המכונה ודיפ קלין
    sec('bin', 'זבל ומים', placeBox(x, i), 'placeEdit(' + i + ')') +
    sec('man', 'אנשי קשר', contactsLine(x) || '<div class="small">אין עדיין.</div>', 'addContact(' + i + ')') +
    sec('note', 'הערות למקום', x.notes ? '<div class="notes">' + esc(x.notes).replace(/\n/g, '<br>') + '</div>'
      : '<div class="small">אין הערות.</div>', partner() ? 'editM(\'' + esc(x.name) + '\');drawM()' : '') +
    '<div class="rows">' +
    row('net', 'אינטרנט', netTxt(x), n.on ? '' : 'red').replace('<span>', '<span class="' + (n.on ? 'wfg' : 'wfr') + '">') +
    row('card', 'מסופון', '<i class="sd ' + p[0] + '"></i>' + p[1]) +
    row('box', 'מילוי אחרון', rfTxt) +
    row('star', 'דיפ קלין', cleanTxt, dd == null || dd >= (data.cleanDays || 7) ? 'red' : '') + '</div>' +
    (can ? (SIMPLE ? '' : '<button class="btn wzb" onclick="openVisit(\'' + esc(x.name) + '\')">' + ic('ok') + (vGet() && vGet().m === x.name ? 'להמשיך את הביקור' : 'התחלת ביקור') + '</button>' +
      sec('list', 'משימות לביקור הבא', (x.tasks || []).map(function (t) {
        return '<div class="trow2"><span>' + esc(t.t) + '<small>' + esc(t.by) + ' · ' + esc(t.at.slice(0, 5)) + '</small></span><button class="mb" onclick="taskDone(\'' + esc(x.name) + '\',\'' + esc(t.id) + '\')">בוצע</button></div>';
      }).join('') + '<button class="btn grey" onclick="taskNew(\'' + esc(x.name) + '\')">הוספת משימה</button>')) +
      sec('ok', 'רישום מהיר', '<div class="grid">' +
      (!n.on ? '<button class="act" onclick="fillBox(' + i + ')">' + ic('box') + 'מילאתי</button>' + (!SIMPLE && is.some(function (o) { return o.i === 'net'; }) ? '<button class="act" onclick="seenGo(' + i + ',this)">' + ic('ok') + 'היינו שם היום</button>' : '') : rf && !rf.who ? '<button class="act" data-m="' + esc(x.name) + '" onclick="claimRefill(this)">' + ic('box') + 'אני מילאתי</button>' : '') +
      '<button class="act" data-m="' + esc(x.name) + '" data-he="' + he + '" onclick="doClean(this)">' + ic('star') + 'עשיתי דיפ קלין</button></div>') : '') +
    (SIMPLE ? '' : sec('cal', 'ביקורים אחרונים', (x.visits || []).map(function (v) {
      return '<div class="trow2"><span><b>' + esc(v.at.slice(0, 5) + ' ' + v.at.slice(11)) + ' · ' + esc(v.who) + '</b><small>' + esc(vWhat(v)) + '</small>' + (v.note ? '<small>' + esc(v.note) + '</small>' : '') + '</span></div>';
    }).join('') || '<div class="small">עוד לא נרשמו ביקורים.</div>')) +
    (SIMPLE ? sec('again', 'המכונה תקועה?', '<div class="small">עושים ריסטרט ידני מהאפליקציה הסינית בטלפון. אחרי שהמכונה עולה, לוחצים "ניקוי תקלה" למעלה.</div>') :
    x.zid && can ? sec('again', 'המכונה תקועה?', '<div class="small">ריבוט עובד רק כשהמכונה מחוברת לאינטרנט. לוקח כדקה.</div>' + (x.rebootLock
      ? '<button class="btn rb" disabled>ריבוט נעול עוד ' + x.rebootLock + ' דקות</button><div class="small">הרגע נעשה ריבוט. מחכים שהמכונה תעלה.</div>'
      : '<button class="btn rb" data-he="' + he + '" onclick="reboot(\'' + esc(x.zid) + '\',this.getAttribute(\'data-he\'))">ריבוט למכונה</button><div class="small">המערכת עושה ריבוט לבד בתקלה. ידני רק אם הגיעה הודעה שלא הסתדר.</div>')) : '') +
    '</div>';
  box.innerHTML = h; box.style.display = 'block';
}

function draw(d) {
  if (!d) d = data; if (!d) return; // פעולה שמחכה לקליטה: מציירים שוב את מה שיש
  if (role === 'sales' || d.role === 'sales') { data = d; drawLeads(d); return; }
  data = d;
  if (curM) setTimeout(drawM, 0);
  chips(d);
  $('last').textContent = d.last ? 'עודכן לאחרונה: ' + d.last : 'עוד אין נתונים';
  var w = '';
  if (d.stale) w += '<div class="warn">' + (d.ageMin == null ? 'עוד אין נתונים מהמערכת.' : 'אין עדכון כבר ' + d.ageMin + ' דקות. ייתכן שהנתונים לא עדכניים.') + '</div>';
  if (d.error) w += '<div class="warn">העדכון האחרון נכשל: ' + esc(d.error) + '</div>';
  $('warn').innerHTML = w;
  drawMachines(d);
  drawAlerts(d);
  drawInv(d); drawDash(d); drawPlan(d); drawFin(d); drawLeads(d);
  if (d.alerts && d.alerts.length) cfg('seen', d.alerts[0].id);
  if (vOpen) vIssues();
}
// ---------- התראות: לפי ימים, עם סמל. לחיצה פותחת את המקום הנכון ----------
function alIcon(t) { return /מנותקת|חזרה לפעול|לא מתעדכנת|להתעדכן/.test(t) ? 'net' : /תקלה|ריבוט|אין מכירות|לשלוח מישהו/.test(t) ? 'warn' : /דיפ קלין/.test(t) ? 'star' : /מלאי|להיגמר/.test(t) ? 'cup' : /ליד|לחזור אליהם/.test(t) ? 'list' : /הערה|תמונה/.test(t) ? 'note' : /סבב|ממלא|מילוי|בוקר|תגבור|יוצא/.test(t) ? 'cal' : 'bell'; }
function alGo(i) {
  var a = data.alerts[i], k = alIcon(a.title), j = -1;
  data.machines.forEach(function (x, n) { if (x.he && a.title.indexOf(x.he) >= 0) j = n; });
  if (/רואה החשבון/.test(a.title)) { finPrev(); return; }
  if (j >= 0) showM(j); else if (k === 'cal') tab('plan'); else if (k === 'cup') tab('inv'); else if (k === 'list' && role === 'admin') tab('lead'); else tab('mac');
}
function drawAlerts(d) {
  var day = '', t0 = hhDate(new Date()), y0 = hhDate(new Date(Date.now() - 864e5)), l = d.alerts || [];
  var h = l.map(function (a, i) {
    var k = String(a.at).slice(0, 10), top = k === day ? '' : '<h2>' + (k === t0 ? 'היום' : k === y0 ? 'אתמול' : esc(k.slice(0, 5))) + '</h2>'; day = k;
    var body = esc(a.body).replace(/https:\/\/(?:drive|docs)\.google\.com\/[^\s<"']+/g, function (u) { return '<a href="' + u + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">לפתיחת התמונה</a>'; });
    return top + '<div class="alert al" role="button" tabindex="0" onclick="alGo(' + i + ')" onkeydown="if(event.key===\'Enter\')alGo(' + i + ')">' + ic(alIcon(a.title)) + '<div><b>' + esc(a.title.replace(/^[^\u0590-\u05FFA-Za-z0-9]+/, '')) + '</b>' + body + '<div class="small">' + esc(String(a.at).slice(11)) + '</div></div></div>';
  }).join('');
  $('alerts').innerHTML = h || '<div class="allok">' + ic('ok') + 'אין התראות</div>';
  if (cur === 'alerts') seenAlerts();
  var last = +localStorage.getItem('go2go_alseen') || 0, n = l.filter(function (a) { return a.id > last; }).length, b = $('bellN');
  b.textContent = n > 9 ? '9+' : n; b.style.display = n ? 'block' : 'none';
  $('n-alerts').setAttribute('aria-label', n ? 'התראות, ' + n + ' חדשות' : 'התראות');
  $('me').innerHTML = '<div class="ptitle">הגדרות</div><div class="small">גודל הטקסט</div><div class="seg">' + [['1', 'רגיל'], ['1.12', 'גדול'], ['1.25', 'גדול מאוד']].map(function (z) { return '<button aria-pressed="' + (zoomNow() === z[0]) + '" class="' + (zoomNow() === z[0] ? 'on' : '') + '" onclick="setZoom(\'' + z[0] + '\')">' + z[1] + '</button>'; }).join('') + '</div>' +
    (role === 'worker' ? '<div class="trow2"><span>השם שלי: <b>' + esc(myName()) + '</b></span><button class="mb" onclick="askName()">שינוי</button></div>' : '');
}
function seenAlerts() { if (data && data.alerts && data.alerts.length) localStorage.setItem('go2go_alseen', Math.max.apply(null, data.alerts.map(function (a) { return a.id; }))); $('bellN').style.display = 'none'; }
function zoomNow() { return localStorage.getItem('go2go_zoom') || '1'; }
function setZoom(z) { localStorage.setItem('go2go_zoom', z); fitZoom(); if (data) drawAlerts(data); }
function fitZoom() { // בטלפון צר מגדילים רק עד כמה שנכנס במסך
  document.documentElement.style.setProperty('--z', Math.max(1, Math.min(+zoomNow(), document.documentElement.clientWidth / 312)));
}
fitZoom(); window.addEventListener('resize', fitZoom);
// ---------- דיפ קלין (חובה פעם בשבוע) ----------
function doClean(b) {
  ask({ t: 'מי עשה דיפ קלין?', s: b.getAttribute('data-he'), input: myName(), ok: 'לרשום' }).then(function (who) {
    if (!who) return;
    var old = b.innerHTML; b.disabled = true; b.innerHTML = 'רושם...';
    act({ api: 'clean', m: b.getAttribute('data-m'), who: who }).then(function (r) { toast(r.msg); draw(r.data); })
      .catch(function (e) { toast('שגיאה: ' + e.message); b.disabled = false; b.innerHTML = old; });
  });
}
function clr(b) {
  ask({ t: 'לנקות את התקלה?', s: b.getAttribute('data-m'), ok: 'ניקוי תקלה' }).then(function (y) {
    if (!y) return;
    b.disabled = true; b.textContent = 'מנקה...';
    api({ api: 'clear', id: b.getAttribute('data-id') }).then(function (r) { toast(r.msg); draw(r.data); })
      .catch(function (e) { toast('שגיאה: ' + e.message); b.disabled = false; b.textContent = 'ניקוי תקלה'; });
  });
}
function reboot(id, name) {
  ask({ t: 'לעשות ריבוט?', s: name + '\nהריבוט לוקח כדקה, ועובד רק כשהמכונה מחוברת לאינטרנט.', ok: 'ריבוט' }).then(function (y) {
    if (!y) return;
    toast('שולח פקודת ריבוט...');
    api({ api: 'reboot', m: id }).then(function (r) { toast(r.msg); }).catch(function (e) { toast(e.message); });
  });
}

// ---------- התראות לטלפון ----------
function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent); }
function standalone() { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }
function pushBar() {
  var bar = $('pushbar');
  if (!('serviceWorker' in navigator)) { bar.innerHTML = ''; return; }
  if (isIOS() && !standalone()) {
    bar.innerHTML = '<div class="warn">כדי לקבל התראות באייפון: לוחצים על כפתור השיתוף, בוחרים "הוסף למסך הבית", ופותחים את orange2go מהאייקון.</div>';
    return;
  }
  if (!('PushManager' in window) || !('Notification' in window)) { bar.innerHTML = ''; return; }
  if (Notification.permission === 'granted' && localStorage.getItem('go2go_push') === code) { bar.innerHTML = ''; return; }
  if (Notification.permission === 'denied') {
    bar.innerHTML = '<div class="warn">ההתראות חסומות. אפשר להפעיל אותן בהגדרות הטלפון, תחת orange2go.</div>';
    return;
  }
  bar.innerHTML = '<button class="btn blue" onclick="enablePush()">הפעלת התראות בטלפון</button>';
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
  // גרסה פשוטה (26/12): בלי דאשבורד, ולידים רק לאיש המכירות. הקוד נשאר, אפשר להחזיר עם SIMPLE = false
  $('n-dash').style.display = role === 'admin' && !SIMPLE ? '' : 'none';
  $('n-lead').style.display = (role === 'admin' && !viewOnly()) || role === 'sales' ? '' : 'none'; // אבא בלי לידים (26/12)
  $('l-out').style.display = role === 'sales' ? '' : 'none';
  ['mac', 'plan', 'inv', 'alerts'].forEach(function (x) { $('n-' + x).style.display = role === 'sales' ? 'none' : ''; });
  var q = new URLSearchParams(location.search).get('tab');
  var t = pendingTake ? 'inv' : q || (role === 'admin' ? (SIMPLE ? 'mac' : 'dash') : localStorage.getItem('go2go_tab') || 'plan');
  if ((t === 'sales' || t === 'lead' || t === 'dash' || t === 'print') && role !== 'admin') t = 'mac';
  if (SIMPLE && role === 'admin' && (t === 'dash' || (t === 'lead' && viewOnly()))) t = 'mac';
  if (role === 'sales') t = 'lead';
  $('clock').style.display = role === 'worker' ? '' : 'none'; // שעון נוכחות: רק לעובד
  if (role === 'worker') { // מסך פשוט לעובד (27/12): נוכחות | סבב | מכונות | מחסן
    $('t-att').appendChild($('clock'));
    if (!$('w-out')) $('t-att').insertAdjacentHTML('beforeend', '<button class="btn grey" id="w-out" style="margin-top:40px" onclick="logoutAsk()">יציאה</button>');
    $('n-att').style.display = ''; $('n-alerts').style.display = 'none';
    $('n-plan').lastChild.textContent = 'סבב'; $('n-plan').firstChild.innerHTML = ic('car');
    if (t === 'alerts') t = 'plan';
  }
  if (role === 'admin') { // מסך פשוט לשותפים (27/12): סבב | מכונות | מחסן | לידים. כספים והתראות רק ליובל
    var yv = myName() === 'יובל';
    $('n-plan').lastChild.textContent = 'סבב'; $('n-plan').firstChild.innerHTML = ic('car');
    $('n-sales').style.display = yv ? '' : 'none'; $('n-alerts').style.display = yv ? '' : 'none';
    if (!q && !pendingTake) t = 'plan';
    if (!yv && (t === 'alerts' || t === 'sales' || t === 'print')) t = 'plan';
  }
  tab(t);
  if (role !== 'sales') pushBar();
  qBar(); qFlush();
  if (role === 'worker' && !myName()) askName();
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
    $('l-files').textContent = lfiles.length ? 'יצורפו למייל: ' + lfiles.map(function (f) { return f.name || f; }).join(', ') + '. בוואטסאפ יישלחו כקישור.' : 'אין קבצים לצירוף בתיקייה.';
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
  ask({ t: 'לשלוח את המייל?', s: (q.name ? q.name + '\n' : '') + q.email, ok: 'שליחה' }).then(function (y) { if (y) sendMailGo(q); });
}
function sendMailGo(q) {
  var b = $('l-mail'); b.disabled = true; b.textContent = 'שולח...';
  q.api = 'lead'; q.lid = curLead; q.who = myName();
  api(q).then(function (r) { toast(r.msg); $('l-name').value = ''; $('l-place').value = ''; $('l-email').value = ''; $('l-phone').value = ''; curLead = ''; $('l-cur').textContent = ''; preview(); loadData(); })
    .catch(function (e) { toast('המייל לא נשלח: ' + e.message); })
    .then(function () { b.disabled = false; b.textContent = 'שליחת מייל עכשיו'; });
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

// ---------- מחסן ----------
// לכל אחד מחסן משלו: wh = אצל השותפים, wk = אצל העובד. טכנולוגיה רק לשותפים. לחיצה על פריט פותחת את הפעולות שלו.
function apiPost(params) { params.code = code; return call(params, true).then(checkRes); }
function num(n) { return Math.round((+n || 0) * 10) / 10; }
var PARTS = 'חלקי דיפ קלין', TECH = 'טכנולוגיה', invTab = 'wh';
var INV_IC = [['orange', 'תפוז'], ['cup', 'כוס'], ['lid', 'מכסה'], ['gear', 'חלק'], ['blade', 'סכין'], ['filter', 'מסננת'], ['hose', 'צינור'], ['brush', 'מברשת'], ['drop', 'נוזל'], ['sim', 'סים'], ['dongle', 'דונגל'], ['router', 'ראוטר'], ['cable', 'כבל'], ['card', 'מסופון'], ['key', 'מפתח'], ['box', 'ארגז']];
function invItem(id) { return ((data && data.inv && data.inv.items) || []).filter(function (x) { return x.id === id; })[0]; }
function invLoc() { return role === 'worker' ? 'wk' : invTab === 'wk' ? 'wk' : 'wh'; }
function invPicOf(x) { return x.img ? '<img src="' + x.img + '" alt="">' : '<span class="noimg">' + ic(IC[x.icon] ? x.icon : { oranges: 'orange', cups: 'cup', lids: 'lid' }[x.id] || (x.group === PARTS ? 'gear' : 'box')) + '</span>'; }
function setInvTab(t) { invTab = t; drawInv(data); }
function invRow(x, loc) {
  var n = num(x[loc]), dirty = num(x['d' + loc]), sub = x.group === PARTS ? (dirty ? dirty + ' לשטיפה' : '') + (x.per > 1 ? (dirty ? ' · ' : '') + 'צריך ' + num(x.per) + ' לדיפ קלין' : '') : '';
  if (x.id === 'oranges' && loc === 'wh' && data && data.route && data.route.homeNeed) { var hn = data.route.homeNeed; sub += n >= hn ? 'מספיק עד שהעובד מגיע' : '<span class="red">חסרים ' + num(hn - n) + ' ארגזים עד שהעובד מגיע</span>'; }
  if (x.lasts != null) sub += 'מספיק בערך ל' + (x.lasts < 1 ? 'פחות מיום' : x.lasts === 1 ? 'יום אחד' : '-' + x.lasts + ' ימים') + ', לכל המכונות';
  if (x.isLow) sub += (sub ? ' · ' : '') + '<span class="red">' + (x.id === 'cups' || x.id === 'lids' ? 'צריך להזמין עכשיו, משלוח לוקח חודש' : 'עומד להיגמר') + '</span>';
  if (x.id === 'oranges' && n) sub += (sub ? ' · ' : '') + 'בערך ' + Math.round(n * ((data.route && data.route.cfg && data.route.cfg.kg) || 12)) + ' ק״ג';
  if (role === 'worker' && x.pack && x.pack.sleeve && n) sub += (sub ? ' · ' : '') + 'בערך ' + num(n / x.pack.sleeve) + ' שרוולים';
  if (x.pack && x.pack.box && n) sub += (sub ? ' · ' : '') + 'בערך ' + num(n / x.pack.box) + ' ארגזים';
  return '<button class="irow"' + (viewOnly() ? ' disabled' : ' onclick="invOpen(\'' + esc(x.id) + '\')"') + '>' + invPicOf(x) + '<span class="in"><b>' + esc(x.name) + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span>' +
    '<span class="iq"><b>' + n + '</b><small>' + (x.group === PARTS ? 'נקיים' : esc(x.unit)) + '</small></span></button>';
}
// כוסות ומכסים: אפשר לספור ביחידות, בשרוולים או בארגזים (הגדרה בעריכת הפריט)
var qMul = 1;
function packSeg(x) {
  qMul = 1; var p = x.pack || {}, o = [[1, x.unit || 'יחידות']];
  if (p.sleeve) o.push([p.sleeve, 'שרוולים']); if (p.box) o.push([p.box, 'ארגזים']);
  if (o.length < 2) return x.id === 'cups' || x.id === 'lids' ? '<div class="small" style="text-align:center">כדי לספור בארגזים או בשרוולים: "עריכת הפריט" וכותבים כמה יש בכל אחד.</div>' : '';
  return '<div class="seg" id="q-u">' + o.map(function (u, j) { return '<button class="' + (j ? '' : 'on') + '" onclick="qUnit(this,' + u[0] + ')">' + esc(u[1]) + '</button>'; }).join('') + '</div>';
}
function qUnit(b, m) { qMul = m; [].forEach.call(b.parentNode.children, function (c) { c.className = c === b ? 'on' : ''; }); }
function drawInv(d) {
  var box = $('inv'); if (!box) return;
  var v = d.inv;
  if (!v || v.error || !v.cleans) { box.innerHTML = '<div class="warn">המחסן לא נטען' + (v && v.error ? ': ' + esc(v.error) : '') + '</div>'; return; }
  var h = '', adm = role === 'admin', loc = invLoc(), can = !viewOnly();
  if (adm) h += '<div class="seg iseg">' + [['wh', 'מחסן בבית'], ['wk', 'מחסן של עובד']].map(function (t) { return '<button class="' + (invTab === t[0] ? 'on' : '') + '" onclick="setInvTab(\'' + t[0] + '\')">' + t[1] + '</button>'; }).join('') + '</div>';
  if (adm && invTab === 'tech') {
    h += v.items.filter(function (x) { return x.group === TECH; }).map(function (x) { return invRow(x, 'wh'); }).join('') || '<div class="none">אין פריטים.</div>';
    if (partner()) h += '<button class="btn grey" onclick="invEditBox(\'\',TECH)">הוספת פריט</button>';
  } else {
    var others = v.items.filter(function (x) { return x.group !== TECH && x.group !== PARTS && (role !== 'worker' || ['oranges', 'cups', 'lids'].indexOf(x.id) >= 0); }).map(function (x) { return invRow(x, loc); }).join('');
    var c = v.cleans[loc], ps = v.items.filter(function (x) { return x.group === PARTS; });
    var open = box.querySelector('.ifold') ? box.querySelector('.ifold').open : role === 'worker'; // לעובד החלקים פתוחים ולמעלה
    var fold = '<details class="ifold"' + (open ? ' open' : '') + '><summary><span class="noimg">' + ic('star') + '</span><span class="in"><b>חלקי דיפ קלין</b><small>' + (!ps.length ? 'עוד לא הוכנסו חלקים' : ps.length === 1 ? 'חלק אחד בתיקייה' : ps.length + ' חלקים בתיקייה') + '</small></span>' +
      (c.n == null ? '' : '<span class="iq"><b class="' + (c.n ? '' : 'red') + '">' + c.n + '</b><small>' + (c.n === 1 ? 'דיפ קלין אפשרי' : 'דיפ קלינים אפשריים') + '</small></span>') + '<i>›</i></summary>' +
      (c.n === 0 ? '<div class="small red">חסרים נקיים: ' + c.missing.map(esc).join(', ') + '</div>' : '') +
      (c.dirty && can ? '<button class="btn" onclick="invWash(\'' + loc + '\',this)">שטפתי, כל החלקים נקיים</button>' : '') +
      ps.map(function (x) { return invRow(x, loc); }).join('') +
      (partner() ? '<button class="btn grey" onclick="invEditBox(\'\',PARTS)">הוספת חלק</button>' : !ps.length ? '<div class="small">שותף צריך להוסיף את החלקים.</div>' : '') + '</details>';
    h += role === 'worker' ? '<div class="small" style="margin-bottom:8px">המחסן שלך: מה שיש אצלך בבית. לוחצים על פריט כדי לעדכן.</div>' + fold + others : others + fold;
    if (partner()) h = '<button class="btn grey" style="margin:0 0 12px" onclick="shopBox()">מה צריך לקנות</button>' + h + '<button class="btn grey" onclick="invEditBox(\'\',\'כוסות ומכסים\')">הוספת פריט אחר</button>';
  }
  box.innerHTML = h;
  if (pendingTake && can) { var id = pendingTake; pendingTake = null; if (invItem(id)) invOpen(id); else toast('המדבקה לא מחוברת לפריט קיים'); }
}
function overlay(html) {
  var o = $('ovl');
  if (!o) { o = document.createElement('div'); o.id = 'ovl'; document.body.appendChild(o); }
  o.innerHTML = html ? '<div class="ovbox" role="dialog" aria-modal="true">' + html + '</div>' : ''; o.style.display = html ? 'flex' : 'none';
  o.onkeydown = function (e) { if (e.key === 'Escape') overlay(''); };
}
// רשימת קנייה: תפוזים לסבב הקרוב ופריטים שעומדים להיגמר. אפשר לשתף, שום דבר לא נשלח לבד
function shopList(d) {
  var out = [], R = d.route, its = (d.inv && d.inv.items) || [], o = its.filter(function (x) { return x.id === 'oranges'; })[0];
  if (R && R.days) {
    var w = R.days.filter(function (x) { return x.type === 'work' && !(x.today && x.stops.some(stopState)); })[0], n = w ? Math.max(0, Math.ceil(w.load - (o ? num(o.wk) : 0))) : 0;
    if (n) out.push('תפוזים: ' + (n === 1 ? 'ארגז אחד' : n + ' ארגזים') + ' לסבב של ' + (w.today ? 'היום' : 'יום ' + w.he) + (o && o.wk ? ' (אצל העובד כבר יש ' + num(o.wk) + ')' : ''));
  }
  if (R && R.home && R.homeNeed > R.home.crates) out.unshift('תפוזים לבית: ' + num(R.homeNeed - R.home.crates) + ' ארגזים חסרים');
  its.filter(function (x) { return x.isLow; }).forEach(function (x) { out.push(x.name + ': נשארו ' + num(num(x.wh) + num(x.wk) + num(x.dwh) + num(x.dwk)) + ' ' + x.unit); });
  return out;
}
function shopBox() {
  var l = shopList(data);
  overlay('<div class="ovn">מה צריך לקנות</div>' + (l.length ? '<div class="shop">' + l.map(function (t) { return '<div>' + esc(t) + '</div>'; }).join('') + '</div><button class="btn" onclick="shopShare()">שיתוף הרשימה</button>' : '<div class="allok">' + ic('ok') + 'אין מה לקנות עכשיו</div>') +
    '<div class="small" style="text-align:center">התפוזים מחושבים לפי הסידור. שאר הפריטים מופיעים כשהם עומדים להיגמר.</div><button class="btn grey" onclick="overlay(\'\')">סגירה</button>');
}
function shopShare() {
  var t = 'רשימת קנייה – orange2go\n' + shopList(data).map(function (x) { return '• ' + x; }).join('\n');
  if (navigator.share) { navigator.share({ text: t }).catch(function () {}); return; }
  if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast('הרשימה הועתקה'); }, function () { toast('ההעתקה לא הצליחה'); });
}
// חלון של פריט: בוחרים כמות ואז מה קרה
function invOpen(id) {
  var x = invItem(id); if (!x) return;
  var loc = x.group === TECH ? 'wh' : invLoc(), part = x.group === PARTS, w = role === 'worker', b = [];
  b.push(['add', 'הוספתי']);
  if (part) { if (x['d' + loc] > 0) b.push(['wash', 'שטפתי']); b.push(['broke', 'נשבר או נזרק']); } else b.push(['use', x.group === TECH ? 'לקחתי' : 'השתמשתי']);
  if (w) b.push(['get', 'קיבלתי מהשותפים']);
  if (x.group !== TECH) b.push(['move', loc === 'wh' ? 'העברתי לעובד' : w ? 'נתתי לשותפים' : 'חזר לשותפים']);
  overlay('<div class="ovt">' + (x.group === TECH ? 'טכנולוגיה' : loc === 'wh' ? 'המחסן של השותפים' : w ? 'המחסן שלי' : 'המחסן של העובד') + '</div><div class="ovn">' + esc(x.name) + '</div>' +
    '<div class="small" style="text-align:center">' + (part ? num(x[loc]) + ' נקיים, ' + num(x['d' + loc]) + ' לשטיפה' : 'יש עכשיו ' + num(x[loc]) + ' ' + esc(x.unit)) + '</div>' +
    '<div class="qty"><button aria-label="פחות" onclick="qAdd(-1)">−</button><input id="q-n" aria-label="כמות" type="number" inputmode="decimal" value="1"><button aria-label="יותר" onclick="qAdd(1)">+</button></div>' + packSeg(x) +
    '<div class="invbtns iact">' + b.map(function (a) { return '<button class="' + (a[0] === 'add' ? 'add' : '') + '" onclick="invGo(\'' + esc(id) + '\',\'' + a[0] + '\',\'' + loc + '\')">' + a[1] + '</button>'; }).join('') + '</div>' +
    '<button class="btn grey" onclick="invCount(\'' + esc(id) + '\',\'' + loc + '\')">לתקן את הכמות</button>' +
    (partner() && x.id !== 'oranges' ? '<button class="btn grey" onclick="invEditBox(\'' + esc(id) + '\')">עריכת הפריט</button>' : '') +
    '<button class="btn grey" onclick="overlay(\'\')">סגירה</button>');
}
function qAdd(k) { var i = $('q-n'); i.value = Math.max(0, num(+i.value + k)); }
function invCall(q) {
  var who = myName(true); if (!who) return;
  q.api = 'inv'; q.who = who;
  [].forEach.call(document.querySelectorAll('#ovl button'), function (b) { b.disabled = true; });
  act(q).then(function (r) { overlay(''); toast(r.msg); draw(r.data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); [].forEach.call(document.querySelectorAll('#ovl button'), function (b) { b.disabled = false; }); });
}
function invGo(id, act, loc) {
  var n = num(num($('q-n').value) * qMul); if (!(n > 0)) { toast('צריך כמות'); return; }
  invCall({ id: id, act: act, n: n, loc: loc });
}
function invCount(id, loc) {
  var x = invItem(id), part = x.group === PARTS;
  overlay('<div class="ovt">כמה יש עכשיו?</div><div class="ovn">' + esc(x.name) + '</div>' +
    (x.pack && (x.pack.box || x.pack.sleeve) ? '<label for="k-n">כמה יש (רשום עכשיו ' + num(x[loc]) + ' ' + esc(x.unit) + ')</label><input id="k-n" type="number" inputmode="decimal" min="0">' :
    '<label for="k-n">' + (part ? 'נקיים' : esc(x.unit)) + '</label><input id="k-n" type="number" inputmode="decimal" min="0" value="' + num(x[loc]) + '">') +
    (part ? '' : packSeg(x)) +
    (part ? '<label for="k-d">לשטיפה</label><input id="k-d" type="number" inputmode="decimal" min="0" value="' + num(x['d' + loc]) + '">' : '') +
    '<button class="btn" onclick="invCountSave(\'' + esc(id) + '\',\'' + loc + '\')">שמירה</button><button class="btn grey" onclick="overlay(\'\')">ביטול</button>');
}
function invCountSave(id, loc) {
  var v = $('k-n').value.trim(); if (v === '' || !(+v >= 0)) { toast('צריך לכתוב כמה יש'); return; }
  invCall({ id: id, act: 'set', loc: loc, n: String(num(+v * qMul)), d: $('k-d') ? $('k-d').value : 0 });
}
function invWash(loc, b) { b.disabled = true; invCall({ id: 'all', act: 'wash', loc: loc }); setTimeout(function () { b.disabled = false; }, 4000); }
var invImg = '';
function invEditBox(id, group) {
  var g = group || PARTS, x = invItem(id) || { id: '', name: '', group: g, unit: 'יחידות', per: 1, reuse: g === PARTS, low: null, img: '', icon: g === PARTS ? 'gear' : g === TECH ? 'sim' : 'box' };
  var part = x.group === PARTS, link = location.origin + location.pathname + '?take=' + encodeURIComponent(x.id);
  invImg = '';
  overlay('<div class="ovt">' + (x.id ? 'עריכת פריט' : part ? 'חלק חדש לדיפ קלין' : x.group === TECH ? 'פריט טכנולוגיה חדש' : 'פריט חדש') + '</div><div class="edit" style="margin:0">' +
    '<label for="v-name">שם</label><input id="v-name" value="' + esc(x.name) + '" placeholder="' + (part ? 'למשל: מסננת' : x.group === TECH ? 'למשל: ראוטר' : 'למשל: שקיות זבל') + '">' +
    '<input type="hidden" id="v-group" value="' + esc(x.group) + '">' +
    '<label>סמל</label><div class="icp">' + INV_IC.map(function (i) { return '<button type="button" aria-label="' + i[1] + '" data-i="' + i[0] + '" class="' + (i[0] === x.icon ? 'on' : '') + '" onclick="icPick(this)">' + ic(i[0]) + '</button>'; }).join('') + '</div>' +
    (part ? '<label for="v-per">כמה כאלה צריך לדיפ קלין אחד</label><input id="v-per" type="number" inputmode="decimal" value="' + num(x.per) + '">' +
      '<label class="lnck"><input type="checkbox" id="v-reuse"' + (x.reuse ? ' checked' : '') + '> שוטפים אותו ומשתמשים שוב</label>'
      : '<label for="v-unit">סופרים לפי</label><input id="v-unit" value="' + esc(x.unit) + '">' + (x.id === 'cups' || x.id === 'lids' ? '<label for="v-box">כמה ' + esc(x.unit) + ' בארגז אחד</label><input id="v-box" type="number" inputmode="numeric" value="' + ((x.pack && x.pack.box) || '') + '"><label for="v-sleeve">כמה ' + esc(x.unit) + ' בשרוול אחד</label><input id="v-sleeve" type="number" inputmode="numeric" value="' + ((x.pack && x.pack.sleeve) || '') + '">' : '')) +
    '<label for="v-low">להודיע לי כשנשארו (אפשר להשאיר ריק)</label><input id="v-low" type="number" inputmode="decimal" value="' + (x.low == null ? '' : num(x.low)) + '">' +
    '<label>תמונה במקום סמל (לא חובה)</label>' + (x.img ? '<img src="' + x.img + '" class="vimg" alt="">' : '') + '<input id="v-img" type="file" accept="image/*" onchange="invPic(this)">' +
    '<button class="btn" id="v-ok" onclick="invSaveItem(\'' + esc(x.id) + '\')">שמירה</button>' +
    (x.id ? '<details class="tdet"><summary>קישור למדבקת סריקה</summary><input readonly value="' + esc(link) + '" onclick="this.select()"><div class="small">כותבים את הקישור על מדבקה, מצמידים טלפון, והפריט נפתח.</div></details>' +
      '<button class="btn grey" onclick="invDel(\'' + esc(x.id) + '\')">מחיקת הפריט</button>' : '') +
    '<button class="btn grey" onclick="overlay(\'\')">ביטול</button></div>');
}
function icPick(b) { [].forEach.call(b.parentNode.children, function (c) { c.className = c === b ? 'on' : ''; }); }
function invPic(inp) {
  var f = inp.files && inp.files[0]; if (!f) return;
  var img = new Image();
  img.onload = function () {
    var s = Math.min(1, 240 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    invImg = c.toDataURL('image/jpeg', 0.7); URL.revokeObjectURL(img.src); toast('התמונה מוכנה. לוחצים שמירה.');
  };
  img.onerror = function () { toast('לא הצלחתי לקרוא את התמונה'); };
  img.src = URL.createObjectURL(f);
}
function invSaveItem(id) {
  var q = { api: 'invedit', id: id, name: $('v-name').value, group: $('v-group').value, unit: $('v-unit') ? $('v-unit').value : 'יחידות', icon: (document.querySelector('.icp .on') || { getAttribute: function () { return ''; } }).getAttribute('data-i'),
    per: $('v-per') ? $('v-per').value : 0, reuse: $('v-reuse') && $('v-reuse').checked ? 'כן' : 'לא', low: $('v-low').value };
  if ($('v-box')) { q.box = $('v-box').value; q.sleeve = $('v-sleeve').value; }
  if (invImg) q.img = invImg;
  $('v-ok').disabled = true; $('v-ok').textContent = 'שומר...';
  apiPost(q).then(function (r) { overlay(''); toast(r.msg); draw(r.data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); $('v-ok').disabled = false; $('v-ok').textContent = 'שמירה'; });
}
function invDel(id) {
  ask({ t: 'למחוק את הפריט?', ok: 'מחיקה' }).then(function (y) {
    if (y) api({ api: 'invdel', id: id }).then(function (r) { overlay(''); toast(r.msg); draw(r.data); }).catch(function (e) { toast('שגיאה: ' + e.message); });
  });
}

// ---------- סידור עבודה + מלאי תפוזים בבית ----------
function stopsTxt(x) { return x.stops.map(function (s) { return esc(s.he) + ' <b>' + s.crates + '</b>'; }).join(' · '); }
function whoBadge(x) {
  if (x.type === 'off') return '<span class="pbadge grey">אין מילוי</span>';
  if (x.type === 'work') return '<span class="pbadge blue">העובד ממלא</span>';
  if (x.who) return '<span class="pbadge green">' + esc(x.who) + ' ממלא</span>';
  if (x.today && x.stops && x.stops.length && x.stops.every(stopState)) return '<span class="pbadge green">הכול טופל היום</span>'; // טיפלו בלי לקחת את היום מראש
  if (x.today && x.stops && x.stops.some(stopState)) return '<span class="pbadge green">בטיפול</span>';
  return '<span class="pbadge red">אף שותף עוד לא לקח</span>';
}
// רשימת המכונות למילוי. כשיש הרבה מכונות היא מתחלקת למסלולים לפי אזור
function stopRow(s, x, btn, k) {
  var st = x.today ? stopState(s) : s.done, v = vGet(), w = simpleDay(x), mm = mBy(s.m) || {};
  var arrows = w && x.today && !st ? ordBtns(s.m) : '';
  return '<div class="pstop' + (st ? ' done' : '') + '">' + arrows + '<div><b class="mtap" onclick="openMac(\'' + esc(s.m) + '\')">' + (k ? k + '. ' : '') + esc(s.he) + '</b>'+ (w && !st ? fillLine(s) : '') + (!w && x.today && s.live != null && !st ? '<div class="small">יש בה עכשיו ' + s.live + ' כוסות</div>' : '') + '</div><div class="pcr"><b>' + s.crates + '</b><span>' + (s.crates === 1 ? 'ארגז' : 'ארגזים') + '</span></div>' +
    (st ? '<span class="pdone">' + ic('ok') + esc(st) + '</span>' : '<a class="mwz" href="' + wazeUrl(mBy(s.m) || s) + '" target="_blank" rel="noopener" aria-label="ניווט בוויז">' + ic('car') + '</a>') +
    (btn && SIMPLE && !st ? '<button class="sbtn go2" data-m="' + esc(s.m) + '" onclick="markDone(this)">טיפלתי</button>' : '') +
    (btn && !SIMPLE && (!st || (s.auto && !s.done && x.type === 'owner' && !qVisit(s.m))) ? '<button class="sbtn go2" onclick="openVisit(\'' + esc(s.m) + '\')">' + (v && v.m === s.m ? 'להמשיך' : st ? 'לרשום' : 'הגעתי') + '</button>' : '') + '</div>';
}
// מה מצב המכונה בסבב של היום. ריק = עוד לא היו שם
function qVisit(m) { return qGet().filter(function (q) { return q.api === 'visit' && q.m === m && !q.err && !q.note && q.fill === '1' && ymd(new Date(q.at)) === ymd(new Date()); })[0]; }
function mBy(name) { return ((data && data.machines) || []).filter(function (x) { return x.name === name; })[0]; }
function stopState(s) {
  if (s.done) return s.done;
  var q = qVisit(s.m), x = mBy(s.m); if (q) return q.who;
  return x && x.seen ? x.seen : s.auto ? (s.fillCr ? 'מולאה, בערך ' + s.fillCr + ' ארגזים' : 'מולאה') : '';
}
// מילוי היום: כמה נעשה, המכונה הבאה בגדול, והשאר ברשימה
var nextM = '';
function setNext(m) { nextM = m; drawPlan(data); window.scrollTo(0, 0); }
// סדר ידני לעובד (27/12): חיצים למעלה ולמטה, נשמר בטלפון לאותו יום
// מסך סבב פשוט (27/12): לעובד בימי עבודה, ולשותפים בימים שהם ממלאים
function simpleDay(t) { return (role === 'worker' && t.type === 'work') || (partner() && t.type === 'owner'); }
function ordKey(t) { return 'go2go_ord_' + t.day; }
function ordSeq(t) { // הסדר של העובד: בית האריזה + המכונות. ברירת מחדל: קודם בית האריזה
  var o = []; try { o = JSON.parse(localStorage.getItem(ordKey(t)) || '[]'); } catch (e) {}
  var R = data.route || {}, def = R.order || ['__pack'], ms = t.stops.map(function (s) { return s.m; });
  var keys = t.type === 'owner' ? (R.homeDrop ? ['__take'] : []).concat(ms) : (t.fromCar ? [] : ['__pack']).concat(t.leave && R.homeDrop ? ['__home'] : [], ms);
  var p = function (k) { var i = o.indexOf(k); if (i >= 0) return i; if (k === '__take') return -100; var d = def.indexOf(k); return 50 + (d < 0 ? 40 + ms.indexOf(k) : d); };
  return keys.sort(function (a, b) { return p(a) - p(b); });
}
function ordApply(t) { var q = ordSeq(t); return t.stops.slice().sort(function (a, b) { return q.indexOf(a.m) - q.indexOf(b.m); }); }
function ordMove(m, dir) {
  var t = data && data.route && data.route.days && data.route.days[0]; if (!t) return;
  var L = ordSeq(t), i = L.indexOf(m), j = i + dir;
  if (i < 0 || j < 0 || j >= L.length) return;
  L[i] = L[j]; L[j] = m; localStorage.setItem(ordKey(t), JSON.stringify(L)); nextM = ''; drawPlan(data);
}
function ordReset() { var t = data.route.days[0]; localStorage.removeItem(ordKey(t)); drawPlan(data); }
// קו כתום: כמה כוסות נשארו במכונה (מתוך 75). את הפרטים רואים בלחיצה על השם
function fillLine(s) { if (s.live == null) return ''; var p = Math.max(0, Math.min(100, Math.round(s.live / 75 * 100))); return '<div class="fline" title="' + s.live + ' כוסות"><i style="width:' + p + '%"></i></div><div class="small">נשארו ' + s.live + ' כוסות</div>'; }
function ordBtns(k) { return '<span class="ord"><button onclick="ordMove(\'' + esc(k) + '\',-1)" aria-label="להקדים">▲</button><button onclick="ordMove(\'' + esc(k) + '\',1)" aria-label="לדחות">▼</button></span>'; }
// "היום" של העובד: לפי הסדר שבחר, עם מספרים. המכונה הבאה בגדול
function packDone(t) { return !!localStorage.getItem('go2go_pack_' + t.day); }
function packGo() { var t = data.route.days[0]; localStorage.setItem('go2go_pack_' + t.day, '1'); drawPlan(data); window.scrollTo(0, 0); }
function wTodayHtml(t) {
  var S = t.stops, left = S.filter(function (s) { return !stopState(s); }), n = S.length - left.length, k = 0, R = data.route;
  var own = t.type === 'owner', tk = own ? S.reduce(function (a, s) { return a + (s.crates || 0); }, 0) : 0;
  var pk = (own ? !R.homeDrop : !R.start) || packDone(t) || n > 0; // בית האריזה נגמר: לחצו "קניתי" או שכבר טיפלו במכונה
  var seq = ordSeq(t), big = seq.filter(function (key) { return key === '__pack' || key === '__take' ? !pk : key !== '__home' && left.some(function (s) { return s.m === key; }); })[0];
  var h = '<div class="prog"><div class="bar"><i style="width:' + Math.round(n / S.length * 100) + '%"></i></div><b>' + (left.length ? n + ' מתוך ' + S.length : 'הכול נעשה') + '</b></div>';
  if (localStorage.getItem(ordKey(t))) h += '<div class="small" style="text-align:left;margin:4px 0"><button class="lnk" onclick="ordReset()">חזרה לסדר הקבוע</button></div>';
  var nav = function (addr, x) { return '<a class="mb" href="' + wazeUrl(x || { addr: addr }) + '" target="_blank" rel="noopener">' + ic('car') + ' ניווט</a>'; };
  seq.forEach(function (key) {
    if (key === '__pack') {
      if (!R.start) return; k++;
      if (key === big) h += '<div class="vnext"><div class="row">' + ordBtns('__pack') + '<b class="vn" style="flex:1">' + k + '. ' + esc(R.start.he) + '</b><span class="pcr"><b>' + t.load + '</b> <span>ארגזים</span></span></div>' +
        '<div class="small">לקנות ' + t.load + ' ארגזים, בערך ' + t.kg + ' ק״ג</div><div class="macts">' + nav(R.start.addr) + '<button class="mb on" onclick="packGo()">' + ic('ok') + ' קניתי</button></div></div>';
      else h += '<div class="pstop' + (pk ? ' done' : '') + '">' + (pk ? '' : ordBtns('__pack')) + '<div><b>' + k + '. ' + esc(R.start.he) + '</b><div class="small">לקנות ' + t.load + ' ארגזים</div></div>' + (pk ? '<span class="pdone">' + ic('ok') + 'קניתי</span>' : '<a class="mwz" href="' + wazeUrl({ addr: R.start.addr }) + '" target="_blank" rel="noopener" aria-label="ניווט בוויז">' + ic('car') + '</a>') + '</div>';
      return;
    }
    if (key === '__take') { // שותפים: קודם לוקחים תפוזים מהבית של יובל
      k++;
      if (key === big) h += '<div class="vnext"><div class="row">' + ordBtns('__take') + '<b class="vn" style="flex:1">' + k + '. ' + esc(R.homeDrop.he) + '</b><span class="pcr"><b>' + tk + '</b> <span>ארגזים</span></span></div>' +
        '<div class="small">לקחת ' + tk + ' ארגזים</div><div class="macts">' + nav(R.homeDrop.addr) + '<button class="mb on" onclick="packGo();homeBox(\'use\',' + tk + ')">' + ic('ok') + ' לקחתי</button></div></div>';
      else h += '<div class="pstop' + (pk ? ' done' : '') + '">' + (pk ? '' : ordBtns('__take')) + '<div><b>' + k + '. ' + esc(R.homeDrop.he) + '</b><div class="small">לקחת ' + tk + ' ארגזים</div></div>' + (pk ? '<span class="pdone">' + ic('ok') + 'לקחתי</span>' : '<a class="mwz" href="' + wazeUrl({ addr: R.homeDrop.addr }) + '" target="_blank" rel="noopener" aria-label="ניווט בוויז">' + ic('car') + '</a>') + '</div>';
      return;
    }
    if (key === '__home') {
      k++;
      h += '<div class="pstop">' + ordBtns('__home') + '<div><b>' + k + '. ' + esc(R.homeDrop.he) + '</b><div class="small">להשאיר ' + t.leave + ' ארגזים</div></div><a class="mwz" href="' + wazeUrl({ addr: R.homeDrop.addr }) + '" target="_blank" rel="noopener" aria-label="ניווט בוויז">' + ic('car') + '</a><button class="sbtn go2" onclick="homeBox(\'add\',' + t.leave + ')">השארתי</button></div>';
      return;
    }
    var s = S.filter(function (x) { return x.m === key; })[0]; if (!s) return; k++;
    if (key !== big) { h += stopRow(s, t, true, k); return; }
    var x = mBy(s.m) || { name: s.m };
    h += '<div class="vnext"><div class="row">' + ordBtns(s.m) + '<b class="vn mtap" style="flex:1" onclick="openMac(\'' + esc(s.m) + '\')">' + k + '. ' + esc(s.he) + '</b><span class="pcr"><b>' + s.crates + '</b> <span>' + (s.crates === 1 ? 'ארגז' : 'ארגזים') + '</span></span></div>' +
      fillLine(s) +
      '<div class="macts">' + nav('', x) + '<button class="mb on" data-m="' + esc(s.m) + '" onclick="markDone(this)">' + ic('ok') + ' טיפלתי בה</button></div></div>';
  });
  return h;
}
function todayHtml(t, can) {
  if (simpleDay(t) && t.today && can) return wTodayHtml(t);
  var S = t.stops, left = S.filter(function (s) { return !stopState(s); }), n = S.length - left.length, v = vGet();
  var h = '<div class="prog"><div class="bar"><i style="width:' + Math.round(n / S.length * 100) + '%"></i></div><b>' + (left.length ? n + ' מתוך ' + S.length : 'הכול נעשה') + '</b></div>';
  if (!can || !left.length) return h + stopsHtml(t, can);
  var s = left.filter(function (x) { return v && x.m === v.m; })[0] || left.filter(function (x) { return x.m === nextM; })[0] || left[0], x = mBy(s.m) || { name: s.m }, open = v && v.m === s.m;
  var is = mBy(s.m) ? issues(x, data).filter(function (o) { return o.p < 3 || o.i === 'star'; }) : [];
  h += '<div class="vnext"><small>' + (open ? 'ביקור פתוח' : n ? 'המכונה הבאה' : 'מתחילים כאן') + '</small><div class="row"><b class="vn mtap" onclick="openMac(\'' + esc(s.m) + '\')">' + esc(s.he) + '</b><span class="pcr"><b>' + s.crates + '</b> <span>' + (s.crates === 1 ? 'ארגז' : 'ארגזים') + '</span></span></div>' +
    (role === 'worker' ? (x.door ? '<div class="vis">' + ic('key') + 'קוד דלת צד: <b>' + esc(x.door) + '</b></div>' : '') + (x.water ? '<div class="small">מים: ' + esc(x.water) + '</div>' : '') + (x.trash ? '<div class="small">זבל: ' + esc(x.trash) + '</div>' : '') : '') +
    (x.addr ? '<div class="small">' + esc(x.addr) + '</div>' : '') + is.slice(0, 2).map(function (o) { return '<div class="vis">' + ic(o.i) + esc(o.t) + '</div>'; }).join('') +
    ((x.tasks || []).length ? '<div class="vis">' + ic('list') + (x.tasks.length === 1 ? 'משימה: ' + esc(x.tasks[0].t) : x.tasks.length + ' משימות') + '</div>' : '') +
    '<div class="macts"><a class="mb" href="' + wazeUrl(x) + '" target="_blank" rel="noopener">' + ic('car') + ' ניווט</a>' + (SIMPLE ? '<button class="mb on" data-m="' + esc(s.m) + '" onclick="markDone(this)">' + ic('ok') + ' טיפלתי בה</button>' : '<button class="mb on" onclick="openVisit(\'' + esc(s.m) + '\')">' + (open ? 'להמשיך' : 'הגעתי') + '</button>') + '</div></div>';
  var rest = Object.assign({}, t, { stops: S.filter(function (y) { return y !== s; }) });
  return h + (rest.stops.length ? stopsHtml(rest, true) : '');
}

// ---------- ביקור במכונה: מסך אחד עם כל מה שעושים במקום, ושמירה אחת ----------
var vOpen = false, vImg = '', vBusy = false;
function vGet() { try { return JSON.parse(localStorage.getItem('go2go_visit') || 'null'); } catch (e) { return null; } }
(function () { // האפליקציה נסגרה בזמן שהביקור נשלח: הוא כבר בתור, אז לא פותחים אותו שוב
  var v = vGet(); if (v && qGet().some(function (q) { return q.api === 'visit' && q.m === v.m && +q.from === +v.from; })) localStorage.removeItem('go2go_visit');
  if (history.state) history.replaceState(null, ''); // אחרי טעינה מחדש אין דף פתוח לחזור ממנו
})();
function vOld(v) { return !!v && Date.now() - v.from > 12 * 36e5; }
function vSet(v) { if (v && !vOld(v)) v.t = Date.now(); if (v) localStorage.setItem('go2go_visit', JSON.stringify(v)); else localStorage.removeItem('go2go_visit'); }
function vMarked(v) { return v && (v.fill || v.water || v.trash || v.clean || v.note || (v.tasks || []).length); }
function vWhat(v) { return [v.fill ? 'מילוי' + (v.crates ? ' (' + (v.crates === 1 ? 'ארגז' : v.crates + ' ארגזים') + ')' : '') : '', v.water ? 'מים' : '', v.trash ? 'זבל' : '', v.clean ? 'דיפ קלין' : ''].filter(String).join(', ') || 'ביקור'; }
function openVisit(m, old) {
  if (viewOnly() || !mBy(m)) return;
  if (!myName()) { askName().then(function (n) { if (n) openVisit(m); }); return; }
  var v = vGet(), o = v && mBy(v.m);
  if (vOld(v) && (!vMarked(v) || !o || Date.now() - v.from > 13 * 864e5)) { vSet(null); v = null; }
  if (vOld(v) && !old) { // ביקור שנשכח פתוח: לא מוחקים בלי לשאול
    ask({ t: 'נשאר ביקור שלא נשמר ב' + (o.he || o.name), s: 'מ-' + hhmm(v.t || v.from) + ': ' + vWhat(v), ok: 'לפתוח ולשמור אותו', no: 'למחוק ולהתחיל חדש' }).then(function (y) { if (y) openVisit(v.m, true); else { vSet(null); openVisit(m); } });
    return;
  }
  if (v && v.m !== m && vMarked(v)) {
    ask({ t: 'יש ביקור פתוח ב' + (o ? o.he || o.name : 'מכונה אחרת'), s: 'הוא עוד לא נשמר.', ok: 'לחזור אליו', no: 'למחוק ולהתחיל חדש' }).then(function (y) { if (y) openVisit(v.m); else { vSet(null); openVisit(m); } });
    return;
  }
  if (!v || v.m !== m) {
    var t = data.route && data.route.days && data.route.days[0], s = t && t.stops.filter(function (x) { return x.m === m; })[0], k = missCrates(mBy(m));
    vSet({ m: m, from: Date.now(), crates: s ? s.crates : k == null ? FULL : Math.ceil(k * WASTE), after: 75, before: '' }); vImg = '';
  }
  if (!vOpen) history.pushState({ m: curM, v: 1 }, '');
  vOpen = true; drawVisit(); $('vpage').scrollTop = 0;
  if (role === 'worker' && !attToday().start && !localStorage.getItem('go2go_attask_' + ymd(new Date()))) {
    localStorage.setItem('go2go_attask_' + ymd(new Date()), '1');
    ask({ t: 'לרשום התחלת עבודה?', s: 'השעה עכשיו ' + hhmm(Date.now()), ok: 'כן, התחלתי', no: 'לא עכשיו' }).then(function (y) { if (y) go('in'); });
  }
}
function hideVisit() { vOpen = false; var b = $('vpage'); if (b) b.style.display = 'none'; }
function closeVisit() { if (history.state && history.state.v) history.back(); else hideVisit(); }
window.addEventListener('popstate', function () { if (vOpen && !(history.state && history.state.v)) { hideVisit(); if (data) draw(data); } });
function vTog(k) { var v = vGet(); v[k] = !v[k]; vSet(v); drawVisit(k); }
function vTask(id) { var v = vGet(), l = v.tasks || [], i = l.indexOf(id); if (i >= 0) l.splice(i, 1); else l.push(id); v.tasks = l; vSet(v); drawVisit(id); }
function vAll() { var v = vGet(), all = v.fill && v.water && v.trash; v.fill = v.water = v.trash = !all; vSet(v); drawVisit(); }
function vVal(k, x) { var v = vGet(); v[k] = x; vSet(v); }
function vCr(n) { var v = vGet(); v.crates = Math.max(0, Math.min(50, num(+v.crates + n))); vSet(v); $('v-cr').value = v.crates; }
function vPic(inp) {
  var f = inp.files && inp.files[0]; if (!f) return;
  var img = new Image();
  img.onload = function () {
    var s = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    vImg = c.toDataURL('image/jpeg', 0.65); URL.revokeObjectURL(img.src); drawVisit('photo');
  };
  img.onerror = function () { toast('לא הצלחתי לקרוא את התמונה'); };
  img.src = URL.createObjectURL(f);
}
function vIssues() { // הנתונים התעדכנו ברקע: מרעננים רק את החלק העליון, בלי לגעת במה שמסמנים
  var v = vGet(), x = v && mBy(v.m), b = $('v-top'); if (!x || !b) return;
  b.innerHTML = issues(x, data).filter(function (o) { return o.p < 3; }).map(function (o) { return '<div class="miss mbig">' + ic(o.i) + '<div><b>' + esc(o.t) + '</b><span>' + esc(o.a) + '</span></div></div>'; }).join('');
}
function drawVisit(focus) {
  var v = vGet(), x = v && mBy(v.m), box = $('vpage'); if (!x) return hideVisit();
  if (!box) { box = document.createElement('div'); box.id = 'vpage'; document.body.appendChild(box); }
  var mx = data.cleanDays || 7, dd = x.cleanDays, due = dd == null || dd >= mx, off = !netOf(x).on, top = box.scrollTop;
  var row = function (k, icon, t, sub, on, fn, tag) {
    return '<button class="vck' + (on ? ' on' : '') + '" data-k="' + k + '" role="checkbox" aria-checked="' + !!on + '" onclick="' + fn + '">' + ic(icon) + '<span><b>' + t + (tag ? ' <em>' + tag + '</em>' : '') + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span><i>' + ic('ok') + '</i></button>';
  };
  var h = '<div class="mhead"><button class="back" aria-label="חזרה" onclick="closeVisit()">→</button><b>' + esc(x.he || x.name) + '</b><span style="width:40px"></span></div><div class="mbody"><div id="v-top"></div>' +
    (x.notes ? '<div class="notes">' + esc(x.notes).replace(/\n/g, '<br>') + '</div>' : '') +
    '<div class="row"><div class="sect" style="margin:8px 0">מה נעשה כאן?</div><button class="wlink" onclick="vAll()">לסמן מילוי, מים וזבל</button></div>' +
    row('fill', 'box', 'מילאתי', off ? 'המכונה מנותקת, אז רושמים כמה כוסות יש בה' : 'ממלאים עד 75 כוסות. הכמות מתעדכנת לבד', v.fill, 'vTog(\'fill\')') +
    (v.fill ? '<div class="vmore"><div class="vcr"><span>כמה ארגזים נכנסו</span><button aria-label="פחות" onclick="vCr(-1)">−</button><input id="v-cr" type="number" inputmode="decimal" min="0" max="50" aria-label="ארגזים" value="' + num(v.crates) + '" onchange="vVal(\'crates\',num(this.value))"><button aria-label="יותר" onclick="vCr(1)">+</button></div>' +
      (off ? '<div class="row2"><div style="flex:1"><label for="v-bf">כוסות לפני (לא חובה)</label><input id="v-bf" type="number" inputmode="numeric" min="0" max="75" value="' + esc(v.before) + '" oninput="vVal(\'before\',this.value)"></div><div style="flex:1"><label for="v-af">כוסות עכשיו</label><input id="v-af" type="number" inputmode="numeric" min="0" max="75" value="' + esc(v.after) + '" oninput="vVal(\'after\',this.value)"></div></div>' : '') + '</div>' : '') +
    row('water', 'drop', 'מים', x.water ? esc(x.water) : 'עוד לא כתוב איפה לוקחים מים', v.water, 'vTog(\'water\')') +
    row('trash', 'bin', 'זבל', x.trash ? esc(x.trash) : 'עוד לא כתוב איפה זורקים זבל', v.trash, 'vTog(\'trash\')') +
    row('clean', 'star', 'דיפ קלין', dd == null ? 'עוד לא נרשם אף פעם' : dd === 0 ? 'נעשה היום' : dd === 1 ? 'נעשה אתמול' : 'נעשה לפני ' + dd + ' ימים', v.clean, 'vTog(\'clean\')', due ? 'צריך היום' : '') +
    (x.tasks || []).map(function (t) { return row(esc(t.id), 'list', esc(t.t), 'משימה מ' + esc(t.by), (v.tasks || []).indexOf(t.id) >= 0, 'vTask(\'' + esc(t.id) + '\')'); }).join('') +
    '<label class="vlab" for="v-note">משהו לא תקין? (לא חובה, מגיע לשותפים)</label><textarea id="v-note" rows="2" maxlength="300" oninput="vVal(\'note\',this.value)">' + esc(v.note || '') + '</textarea>' +
    '<label class="btn grey vph">' + (vImg ? 'להחליף תמונה' : 'צילום תמונה') + '<input type="file" accept="image/*" capture="environment" onchange="vPic(this)"></label>' + (vImg ? '<div class="vpv"><img src="' + vImg + '" alt="התמונה שצולמה"><button class="wlink" onclick="vImg=\'\';drawVisit()">להסיר</button></div>' : '') +
    ((x.contacts || []).length ? '<div class="sect" style="margin-top:16px">אנשי קשר</div>' + contactsLine(x).replace(/<button class="cbtn"[\s\S]*?<\/button>/g, '') : '') +
    '<button class="btn grey" onclick="vCancel()">ביטול הביקור</button></div><div class="vend"><button class="btn" id="v-ok" onclick="vDone()">סיימתי כאן</button></div>';
  box.innerHTML = h; box.style.display = 'block'; box.scrollTop = top; vIssues();
  if (focus) { var f = box.querySelector('[data-k="' + focus + '"]'); if (f) f.focus({ preventScroll: true }); }
}
function vCancel() {
  if (!vMarked(vGet()) && !vImg) { vSet(null); closeVisit(); return; }
  ask({ t: 'לבטל את הביקור?', s: 'מה שסומן לא יישמר.', ok: 'לבטל אותו', no: 'להמשיך בביקור' }).then(function (y) { if (y) { vSet(null); vImg = ''; closeVisit(); } });
}
function vDone() {
  var v = vGet(), x = v && mBy(v.m); if (!x || vBusy) return;
  var off = !netOf(x).on, who = myName(true), note = (v.note || '').trim(); if (!who) return;
  if (!vMarked(v) && !vImg) { toast('עוד לא סומן מה נעשה'); return; }
  if (v.fill && !(+v.crates >= 0 && +v.crates <= 50)) { toast('מספר הארגזים לא תקין'); return; }
  if (v.fill && off) {
    if (String(v.after) === '' || !(+v.after >= 0 && +v.after <= 75)) { toast('כמה כוסות יש עכשיו? מספר בין 0 ל-75'); return; }
    if (v.before !== '' && !(+v.before >= 0 && +v.before <= +v.after)) { toast('הכוסות שהיו לפני צריכות להיות פחות ממה שיש עכשיו'); return; }
  }
  var on = function (k) { return v[k] ? '1' : ''; }, b = $('v-ok'), end = vOld(v) ? v.t || v.from : Date.now();
  vBusy = true; b.disabled = true; b.textContent = 'שומר...';
  var fin = function (r) {
    vBusy = false; vSet(null); vImg = ''; nextM = '';
    if (r.data) { cacheSet('data', r.data); data = r.data; }

    closeVisit(); toast(r.msg); draw(data);
    var t = data.route && data.route.days && data.route.days[0], a = attToday();
    if (role === 'worker' && t && t.type === 'work' && t.stops.every(stopState) && a.start && !a.end)
      ask({ t: 'כל המכונות נעשו', s: 'לרשום סיום עבודה? השעה עכשיו ' + hhmm(Date.now()), ok: 'כן, סיימתי', no: 'עוד לא' }).then(function (y) { if (y) go('out'); });
  };
  var photo = vImg ? { api: 'photo', m: v.m, who: who, note: note, img: vImg, at: end } : null;
  var main = vMarked(v) ? act({ api: 'visit', m: v.m, who: who, from: v.from, at: end, fill: on('fill'), crates: v.fill ? num(v.crates) : 0, before: v.fill && off ? v.before : '', after: v.fill && off ? v.after : '', water: on('water'), trash: on('trash'), clean: on('clean'), note: note, tasks: (v.tasks || []).join(','), photo: photo ? '1' : '' }) : Promise.resolve(null);
  main.then(function (r) {
    if (!photo) return r;
    return act(photo).then(function (p) { return r || p; }, function (e) { return { data: r && r.data, msg: (r ? 'הביקור נשמר, אבל ' : '') + 'התמונה לא נשמרה: ' + e.message }; });
  }).then(fin).catch(function (e) { vBusy = false; if ($('v-ok')) { $('v-ok').disabled = false; $('v-ok').textContent = 'סיימתי כאן'; } toast('לא נשמר: ' + e.message); });
}
function taskNew(m) {
  var x = mBy(m), who = myName(true); if (!who) return;
  ask({ t: 'מה לעשות בביקור הבא?', s: x.he || x.name, input: '', ph: 'למשל: להביא מפתח חדש', ok: 'הוספה' }).then(function (t) {
    if (t) act({ api: 'task', m: m, text: t, who: who }).then(function (r) { toast(r.msg); draw(r.data); }).catch(function (e) { toast('שגיאה: ' + e.message); });
  });
}
function taskDone(m, id) {
  var who = myName(true); if (!who) return;
  act({ api: 'task', m: m, done: id, who: who }).then(function (r) { toast(r.msg); draw(r.data); }).catch(function (e) { toast('שגיאה: ' + e.message); });
}
function stopsHtml(x, btn) {
  var R = x.routes || [];
  var st0 = x.type === 'work' && data && data.route && data.route.start && !(role === 'worker' && x.today) ? '<div class="pstop"><div><b>' + esc(data.route.start.he) + '</b><div class="small">קונים תפוזים ויוצאים לפי הסדר</div></div><a class="mwz" href="' + wazeUrl({ addr: data.route.start.addr }) + '" target="_blank" rel="noopener" aria-label="ניווט בוויז">' + ic('car') + '</a></div>' : '';
  if (R.length < 2) return st0 + x.stops.map(function (s, i) { return stopRow(s, x, btn, i + 1); }).join('');
  return st0 + R.map(function (r, i) {
    var st = x.stops.filter(function (s) { return r.stops.indexOf(s.m) >= 0; });
    return '<details class="rt"' + (i ? '' : ' open') + '><summary><b>מסלול ' + (i + 1) + '</b><span>' + r.areas.map(esc).join(', ') + '</span><i>' + r.stops.length + ' מכונות · ' + r.crates + ' ארגזים · ' + r.hours + ' שעות</i></summary>' + st.map(function (s) { return stopRow(s, x, btn); }).join('') + '</details>';
  }).join('');
}
function drawPlan(d) {
  var box = $('plan'); if (!box) return;
  var R = d.route, html = '';
  if (!R || R.error || !R.days) { box.innerHTML = html + '<div class="warn">הסידור לא נטען' + (R && R.error ? ': ' + esc(R.error) : '') + '</div>'; return; }
  var C = R.cfg, t = R.days[0], h = R.home, me = localStorage.getItem('go2go_name') || '';
  if (simpleDay(t)) t.stops = ordApply(t); // הסדר שהעובד בחר
  var can = t.type === 'work' ? role === 'worker' : t.type === 'owner' && partner(), began = t.stops.some(stopState), load = t.type === 'work' ? loadBox(t, C, true) : '';
  var nextWork = R.days.filter(function (x) { return x.type === 'work' && !x.today; })[0];
  // --- מילוי היום ---
  var mineNext = role === 'worker' && t.type !== 'work' && nextWork; // לעובד ביום שהוא לא עובד: הסבב הבא שלו
  var allDone = !mineNext && t.type !== 'off' && t.stops.length && t.stops.every(stopState);
  if (mineNext) html += '<div class="phero"><div class="row"><div class="ptitle" style="margin:0">הסבב הבא שלך</div><span class="pbadge blue">יום ' + esc(nextWork.he) + ' ' + esc(nextWork.date) + '</span></div>' +
    '<div class="small">' + (t.type === 'owner' ? 'היום השותפים ממלאים.' : 'היום אין מילוי.') + '</div>' + loadBox(nextWork, C, true) + stopsHtml(nextWork, false) + calBtn(nextWork) + '</div>';
  else if (allDone) html += '<details class="phero"><summary><div class="ptitle" style="margin:0">מילוי היום</div>' + whoBadge(t) + '</summary>' + todayHtml(t, can); // הכול טופל: סגור, לחיצה פותחת
  else html += '<div class="phero"><div class="row"><div class="ptitle" style="margin:0">מילוי היום</div>' + whoBadge(t) + '</div>' +
    (t.type === 'off' ? '<div class="small">אין היום מכונות למלא.</div>' : (began ? '' : load) + todayHtml(t, can));
  if (t.type === 'work' && role === 'worker' && !began && !SIMPLE) html += calBtn(t);
  if (t.type === 'owner' && partner() && !allDone) {
    if (!t.who) html += '<button class="btn grey" onclick="shiftGo(\'' + t.day + '\',0)">אני ממלא היום</button>';
    else if (me && t.who === me) html += '<button class="btn grey" onclick="shiftGo(\'' + t.day + '\',1)">ביטול, אני לא ממלא היום</button>';
  }
  if (!mineNext) html += allDone ? '</details>' : '</div>';
  // --- תפוזים בבית ---
  var need = R.homeNeed, ok = h.crates >= need, by = nextWork ? ' עד שהעובד מגיע ביום ' + esc(nextWork.he) : '';
  if (SIMPLE && role !== 'worker') { /* התפוזים של השותפים מופיעים רק במחסן */ }
  else if (SIMPLE) html += t.type !== 'work' && nextWork && (t.type === 'work' ? t.leave : nextWork.leave) ? '<button class="btn grey" onclick="homeBox(\'add\',' + (t.type === 'work' ? t.leave : nextWork.leave) + ')">השארתי ארגזים ' + HOME_WHERE + '</button>' : '';
  else html += '<div class="phome"><div class="ptitle">תפוזים ' + HOME_WHERE + '</div>' +
    '<div class="hnums"><div><b>' + num(h.crates) + '</b><span>ארגזים יש</span></div><div><b>' + need + '</b><span>ארגזים צריך' + (nextWork ? ' עד יום ' + esc(nextWork.he) : '') + '</span></div></div>' +
    (R.homeParts && R.homeParts.length > 1 ? '<div class="small" style="text-align:center">' + R.homeParts.map(function (p) { return p.he + ': ' + p.n; }).join(' · ') + '</div>' : '') +
    (need ? '<div class="hsay ' + (ok ? 'green' : 'red') + '">' + (ok ? 'מספיק' + by : 'חסרים ' + num(need - h.crates) + ' ארגזים' + by) + '</div>' : '') +
    (viewOnly() ? '' : '<div class="invbtns">' +
    (role === 'worker' ? '<button class="add" onclick="homeBox(\'add\',' + (t.type === 'work' ? t.leave : nextWork ? nextWork.leave : 0) + ')">השארתי ארגזים ' + HOME_WHERE + '</button>'
      : '<button class="add" onclick="homeBox(\'add\')">הוספתי ארגזים</button><button onclick="homeBox(\'use\')">לקחתי ארגזים</button>') +
    '<button onclick="homeBox(\'set\')">לתקן את הכמות</button></div>') +
    (h.at ? '<div class="small" style="text-align:center">עודכן ' + esc(h.at) + ' על ידי ' + esc(h.who) + '</div>' : '') + '</div>';
  if (role !== 'worker') html += weekStrip(R); // לעובד: רק היום
  html += '<button class="btn grey" style="margin-top:12px" onclick="' + (role === 'worker' ? 'wExpBox' : 'expBox') + '()">' + ic('note') + (role === 'worker' ? ' צילום חשבונית' : ' העלאת חשבונית') + '</button>'; // כולם מעלים, גם אבא (27/12)
  box.innerHTML = html;
  if (wkOpen) drawWeek();
}
// ---------- דאשבורד לשותפים: רק מה שצריך טיפול. בלי כסף (נמצא בכספים) ----------
function drow(icon, title, sub, go, cl) {
  return '<button class="drow ' + (cl || '') + '" onclick="' + go + '">' + ic(icon) + '<span><b>' + title + '</b>' + sub + '</span><i>›</i></button>';
}
function drawDash(d) {
  var box = $('dash'); if (!box || role !== 'admin') return;
  var h = '', R = d.route;
  var names = function (l) { return l.length < 4 ? l.map(esc).join(', ') : l.slice(0, 3).map(esc).join(', ') + ' ועוד ' + (l.length - 3); };
  var L = d.machines.map(function (x) { return { he: x.he || x.name, s: issues(x, d) }; }).filter(function (o) { return o.s.length; }).sort(function (a, b) { return a.s[0].p - b.s[0].p; });
  h += L.length ? drow('warn', L.length === 1 ? 'מכונה אחת דורשת טיפול' : L.length + ' מכונות דורשות טיפול', names(L.map(function (o) { return o.he; })), 'goMac(\'\')', L[0].s[0].p < 3 ? 'bad' : 'mid')
    : '';
  if (R && R.days && !R.error) {
    // מילוי מופיע רק ביום של השותפים, וכל עוד אף אחד לא לקח אותו
    var t = R.days[0], need = R.homeNeed, have = R.home.crates;
    var left = t.stops.filter(function (s) { return !stopState(s); }), n = t.stops.length - left.length, me = myName();
    if (partner() && t.type === 'owner' && t.who && t.who === me && left.length) h = drow('cal', 'המילוי שלך היום', 'נשארו: ' + names(left.map(function (s) { return s.he; })), 'tab(\'plan\')', 'mid') + h;
    if (t.type === 'work' && n && left.length) h += drow('cal', 'הסבב היום: ' + n + ' מתוך ' + t.stops.length, 'נשארו: ' + names(left.map(function (s) { return s.he; })), 'tab(\'plan\')');
    if (t.type === 'owner' && !t.who && left.length) h += drow('cal', 'אף אחד לא לקח את המילוי של היום', names(left.map(function (s) { return s.he; })), 'tab(\'plan\')', 'mid');
    if (have < need) h += drow('box', 'חסרים ' + num(need - have) + ' ארגזי תפוזים בבית', 'יש ' + num(have) + ', צריך ' + need + ' עד שהעובד מגיע', 'tab(\'plan\')', 'mid');
  }
  var low = ((d.inv && d.inv.items) || []).filter(function (x) { return x.isLow; }), cw = d.inv && d.inv.cleans && d.inv.cleans.wk;
  if (low.length) h += drow('box', 'עומד להיגמר במחסן', names(low.map(function (x) { return x.name; })), 'tab(\'inv\')', 'mid');
  if (cw && cw.n === 0) h += drow('star', 'אין לעובד חלקים נקיים לדיפ קלין', 'חסר: ' + names(cw.missing), 'setInvTab(\'wk\');tab(\'inv\')', 'mid');
  box.innerHTML = h || '<div class="allok">' + ic('ok') + 'הכול בסדר, אין מה לטפל עכשיו</div>';

}
function missLine(v, per) {
  if (!v || !v.miss.length) return '';
  var n = v.miss.map(function (m) { return esc(m.he); });
  return '<div class="missl">' + ic('net') + '<span>המספרים לא מלאים: ' + (n.length < 3 ? n.join(' ו') : n.length + ' מכונות') + (n.length === 1 ? ' הייתה מנותקת' : ' היו מנותקות') + ' חלק מהזמן. ' + (v.e ? per + ' חסרים בערך ' + nis(v.e) + '.' : '') + '</span></div>';
}
// ---------- סידור השבוע: פס ימים קצר במסך המילוי, ועמוד מלא נפרד ----------
var wkI = 1, wkOpen = false;
function wkWho(x) { if (x.type === 'work') return x.who ? esc(String(x.who).split(' ')[0]) : 'עובד'; if (x.type === 'owner') return x.who ? esc(String(x.who).split(' ')[0]) : 'חסר'; return '–'; }
function wkDays(R, sel, fn) {
  return '<div class="wstrip">' + R.days.slice(0, 7).map(function (x, i) { // הפס: 7 ימים. הרשימה המלאה: שבועיים, כדי שאפשר לקחת גם את השבת הבאה
    return '<button class="wd ' + x.type + (x.type === 'owner' && !x.who ? ' nowho' : '') + (x.today ? ' today' : '') + (i === sel ? ' sel' : '') + '" onclick="event.stopPropagation();' + fn + '(' + i + ')">' +
      '<span>' + esc(String(x.he).replace('׳', '')) + '</span><b' + (x.type === 'owner' && !x.who ? ' class="nowho"' : '') + '>' + esc(String(x.date).split('/')[0]) + '</b><i>' + wkWho(x) + '</i></button>';
  }).join('') + '</div>';
}
function weekStrip(R) {
  return '<div class="wcard" onclick="openWeek(1)"><div class="row"><div class="ptitle" style="margin:0">סידור השבוע</div><span class="wlink">לסידור המלא ›</span></div>' +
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
    '<div class="wsay">' + (x.type === 'work' ? 'העובד עושה סבב בכל המכונות' : x.type === 'owner' ? (x.who ? esc(x.who) + ' ממלא מהבית' : 'השותפים ממלאים מהבית') : 'אין מילוי ביום הזה') + '</div>';
  h += stopsHtml(x, false);
  if (x.type === 'work') h += loadBox(x, C, true);
  if (x.type === 'owner') h += '<div class="pload">סה״כ <b>' + x.crates + ' ארגזים</b> מהבית</div>';
  if (x.type === 'owner' && partner()) {
    if (!x.who) h += '<button class="btn" onclick="shiftGo(\'' + x.day + '\',0)">אני ממלא ביום הזה</button>';
    else if (me && x.who === me) h += '<button class="btn grey" onclick="shiftGo(\'' + x.day + '\',1)">ביטול, אני לא ממלא</button>';
    if (me && x.who === me && !SIMPLE) h += calBtn(x);
  }
  h += '</div>';
  // כל השבוע במבט אחד
  h += '<div class="sect" style="margin-top:18px">החודש הקרוב</div><div class="wlist">' + R.days.map(function (y, i) {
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
    '• לכל מכונה המערכת יודעת כמה כוסות היא מוכרת בכל יום בשבוע (מהמכירות של 4 השבועות האחרונים, בלי ימים שהמכונה הייתה מנותקת, או ממספר שהוזן במחשבון).<br>' +
    '• בימי העובד הוא עובר בכל המכונות. בימים שביניהם מגיעים למכונה רק אם היא תיגמר באותו יום.<br>' +
    '• ממלאים כל מכונה במה שנמכר מאז הביקור הקודם. ארגז = ' + C.crateCups + ' כוסות (' + C.kg + ' ק״ג), ועוד ' + Math.round((C.waste - 1) * 100) + '% בלאי.<br>' +
    '• לפני סבב, העובד יודע כמה ארגזים להשאיר ' + HOME_WHERE + ' לימים שהשותפים ממלאים, לפי מה שכבר יש שם.<br>' +
    '• אם מכונה מוכרת יותר מהרגיל ועלולה להיגמר לפני הביקור הבא – מגיעה התראה.</div></details></div>';
  box.innerHTML = h;
}
function loadBox(x, C, big) {
  if (x.fromCar) return '<div class="pload' + (big ? ' pbig' : '') + '">היום בלי בית אריזה<div class="small">ממלאים מהתפוזים שנשארו ברכב</div></div>';
  return '<div class="pload' + (big ? ' pbig' : '') + '">לטעון: <b>' + x.load + ' ארגזים</b> (בערך ' + x.kg + ' ק״ג)' +
    '<div class="small">' + x.crates + ' לסבב' + (x.leave ? ' + <b>' + x.leave + ' להשאיר ' + HOME_WHERE + '</b>' + (x.leaveFor && x.leaveFor.length ? ' (לימים שהשותפים ממלאים: ' + x.leaveFor.map(function (p) { return 'יום ' + esc(p.he) + ' ' + p.n; }).join(', ') + ')' : '') + (x.leaveEarly ? ' (לשישי ושבת. ביום חמישי לא הכול נכנס ברכב)' : '') + (x.over ? '<div class="small red">גם ככה לא נכנס ברכב: חסרים ' + x.over + ' ארגזים, שותף צריך להביא</div>' : '') : x.homeNeed && role !== 'worker' ? ' · ' + HOME_WHERE + ' כבר יש מספיק' : '') +
    (role === 'admin' ? ' · כ-' + x.hours + ' שעות, ' + money(x.cost) + ' ₪' : '') + '</div></div>';
}
var HOME_ACT = { set: 'כמה ארגזים יש עכשיו ' + HOME_WHERE + '?', add: 'כמה ארגזים נוספו ' + HOME_WHERE + '?', use: 'כמה ארגזים נלקחו ' + HOME_WHERE + '?' };
function homeBox(act, def, m, day, he) {
  var h = data.route.home;
  overlay('<div class="ovt">' + HOME_ACT[act] + '</div>' + (he ? '<div class="ovn">' + esc(he) + '</div>' : '<div class="ovn">תפוזים ' + HOME_WHERE + '</div>') +
    '<div class="qty"><button onclick="qAdd(-1)">−</button><input id="q-n" type="number" inputmode="decimal" value="' + (def != null ? def : act === 'set' ? num(h.crates) : 1) + '"><button onclick="qAdd(1)">+</button></div>' +
    '<div class="small" style="text-align:center">ארגזים · ' + HOME_WHERE + ' עכשיו ' + num(h.crates) + '</div>' +
    '<button class="btn" id="q-ok" onclick="homeGo(\'' + act + '\',\'' + (m || '') + '\',\'' + (day || '') + '\')">אישור</button><button class="btn grey" onclick="overlay(\'\')">ביטול</button>');
}
function homeUse(m, day, crates, he) { homeBox('use', crates, m, day, he + ' – מילאתי'); }
function homeGo(act, m, day) {
  var n = num($('q-n').value);
  if (!(n >= 0) || (act !== 'set' && !(n > 0))) { toast('צריך כמות'); return; }
  var who = myName(true); if (!who) return;
  $('q-ok').disabled = true; $('q-ok').textContent = 'שומר...';
  window.act({ api: 'home', act: act, n: n, who: who, m: m, day: day }).then(function (r) { overlay(''); toast(r.msg); draw(r.data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); $('q-ok').disabled = false; $('q-ok').textContent = 'אישור'; });
}
// ---------- מחשבון מכונות (שותפים) ----------
var SRC_HE = { sales: 'לפי המכירות', est: 'לפי הערכה', few: 'מעט נתונים', none: 'אין נתונים' };
function calcList(d) {
  var rs = d.rates || []; if (!rs.length) return '';
  return '<div class="sect" style="margin-top:18px">מחשבון מכונות</div><div class="small" style="margin-bottom:6px">לוחצים על מכונה כדי לשנות הערכה או ימים. מכונה חדשה נכנסת לסידור לבד.</div>' +
    rs.map(function (r, i) {
      return '<div class="card tap" onclick="calcBox(' + i + ')"><div class="row"><b>' + esc(r.he) + '</b><span class="pbadge ' + (r.src === 'sales' ? 'green' : r.src === 'est' ? 'blue' : 'red') + '">' + SRC_HE[r.src] + '</span></div>' +
        '<div class="small">' + (r.avg ? 'בערך <b>' + r.avg + '</b> כוסות ביום · מלאה מחזיקה ' + r.lasts + ' ימים' : 'צריך להכניס הערכה') + '</div>' +
        '<div class="small">מגיעים: ' + r.visit.map(function (x) { return x + '׳'; }).join(' ') + (r.auto ? ' (אוטומטי)' : ' (ימים קבועים)') + '</div></div>';
    }).join('');
}
function calcBox(i) {
  var r = data.rates[i], C = data.route.cfg, D = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'], mx = Math.max.apply(null, r.by.concat([1]));
  overlay('<div class="ovt">מחשבון</div><div class="ovn">' + esc(r.he) + '</div>' +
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

function shiftGo(day, drop) {
  var who = myName(true); if (!who) return;
  if (drop) { ask({ t: 'לבטל את המילוי שלך?', s: 'היום יחזור להיות פנוי.', ok: 'לבטל אותו', no: 'להשאיר' }).then(function (y) { if (y) shiftSend(day, who, 1); }); return; }
  shiftSend(day, who, 0);
}
// מיד על המסך, והשמירה בשרת ברקע. אם נכשלה, חוזרים למה שהיה
function shiftWho(day, w) {
  var old = '';
  ((data && data.route && data.route.days) || []).forEach(function (x) { if (x.day === day) { old = x.who || ''; x.who = w; } });
  ((data && data.shifts) || []).forEach(function (x) { if (x.day === day) x.who = w; });
  return old;
}
function shiftSend(day, who, drop) {
  var old = shiftWho(day, drop ? '' : who); draw(data);
  toast(drop ? 'בוטל. היום פנוי' : 'נרשם: ' + who + ' ממלא');
  api({ api: 'shift', day: day, who: who, drop: drop ? '1' : '' }).then(function (r) { if (r && r.data) draw(r.data); })
    .catch(function (e) { shiftWho(day, old); draw(data); toast('לא נשמר: ' + e.message); });
}

// ---------- כספים: הכנסות, הוצאות, חשבוניות ----------
var finMonth = '', finCache = null;
function nis(n) { return Math.round(n || 0).toLocaleString('en-US') + '\u00a0₪'; }
function monthHe(ym) {
  var M = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  return M[+ym.slice(5) - 1] + ' ' + ym.slice(0, 4);
}
// ---------- סיכום מכירות לפי ימים. v[2]: 0 מלא, 1 חסר, 2 הושלם מנייאקס ----------
function sumV(d, i0, i1) {
  var S = d.salesV, o = { a: 0, c: 0, e: 0, x: 0, miss: [], days: [], m: [] };
  for (var i = i0; i <= i1; i++) { o.days.push({ k: S.days[i], a: 0, c: 0, miss: 0, e: 0 }); o.x += (S.exp || [])[i] || 0; }
  S.m.forEach(function (m) {
    var r = { n: m.n, he: m.he, a: 0, c: 0, e: 0, miss: [], act: false, pay: 0, at: '' };
    for (var i = i0; i <= i1; i++) {
      var v = m.d[i], y = o.days[i - i0]; if (!v) continue;
      r.act = true; if (v[4]) { r.pay++; r.at = v[5]; } r.a += v[1]; r.c += v[0]; y.a += v[1]; y.c += v[0];
      if (v[2] === 1) { r.miss.push(S.days[i]); r.e += v[3]; y.miss = 1; y.e += v[3]; }
    }
    if (!r.act) return;
    o.a += r.a; o.c += r.c; o.e += r.e; o.m.push(r); if (r.miss.length) o.miss.push(r);
  });
  return o;
}
function todayV(d) { return sumV(d, 20, 20); }
function weekV(d, back) { var dow = new Date(d.salesV.days[20] + 'T12:00:00').getDay(), s = 20 - dow - 7 * back; return sumV(d, s, back ? s + 6 : 20); }
var monCur = null;
function finV(f) {
  var o = { a: f.income, c: 0, e: 0, x: f.expenses, miss: [], m: [], days: (f.daily || []).map(function (y) { return { k: y[0], c: y[1], a: y[2], miss: y[3], e: y[4] }; }) };
  f.machines.forEach(function (m) {
    var r = { n: m.m, he: m.name, a: m.income, c: m.cups, e: m.missAmt || 0, miss: m.miss || [], exp: m.exp };
    if (!r.a && !r.exp && !r.miss.length) return;
    o.c += r.c; o.e += r.e; o.m.push(r); if (r.miss.length) o.miss.push(r);
  });
  return o;
}
function monthV(d) { var ym = d.salesV.days[20].slice(0, 7); if (d.fin && d.fin.month === ym) monCur = d.fin; return monCur && monCur.month === ym ? finV(monCur) : null; }
var finP = 'week', finW = 0, finSel = -1, finList = null;
function setFinP(p) { finP = p; finSel = -1; drawFin(data); }
function finWk(n) { finW = Math.max(0, Math.min(2, finW + n)); finSel = -1; drawFin(data); }
function cupTxt(n) { return n === 1 ? 'כוס אחת' : money(n) + ' כוסות'; }
function dm(k) { return +k.slice(8) + '.' + +k.slice(5, 7); }
function dayBars(v, week) {
  finList = v; var mx = Math.max.apply(null, v.days.map(function (y) { return y.a; }).concat([1]));
  var best = v.days.reduce(function (b, y, i) { return y.a > v.days[b].a ? i : b; }, 0);
  return '<div class="dbars' + (week ? ' wk' : '') + '">' + v.days.map(function (y, i) {
    return '<button class="' + (y.miss ? 'ms ' : '') + (i === finSel ? 'sel' : '') + '" aria-label="' + dm(y.k) + ': ' + nis(y.a) + (y.miss ? ', נתונים חסרים' : '') + '" onclick="finDay(' + i + ')">' +
      (week || i === best || i === finSel ? '<b>' + money(y.a) + '</b>' : '') + '<i style="height:' + Math.max(3, Math.round(y.a / mx * 90)) + 'px"></i><span>' + (week ? DAYS[new Date(y.k + 'T12:00:00').getDay()] + '׳' : (+y.k.slice(8) % 5 === 1 ? +y.k.slice(8) : '')) + '</span></button>';
  }).join('') + '</div><div class="dsay" id="dsay">' + daySay(v) + '</div>' +
    (v.days.some(function (y) { return y.miss; }) ? '<div class="dleg"><span><i class="full"></i>כל הנתונים</span><span><i class="part"></i>חסרים נתונים, מכונה הייתה מנותקת</span></div>' : '');
}
function daySay(v) { var y = v.days[finSel]; return y ? 'יום ' + DAYS[new Date(y.k + 'T12:00:00').getDay()] + '׳ ' + dm(y.k) + ': <b>' + nis(y.a) + '</b> · ' + cupTxt(y.c) + (y.miss ? ' · חסרים בערך ' + nis(y.e) : '') : 'לחיצה על יום מראה את הסכום שלו'; }
function finDay(i) { finSel = finSel === i ? -1 : i; drawFin(data); }
function mTable(v, exp) {
  var R = v.m.slice().sort(function (a, b) { return b.a - a.a; });
  return '<table class="ftab"><tr><th>מכונה</th><th>כוסות</th><th>הכנסות</th>' + (exp ? '<th>הוצאות</th>' : '') + '</tr>' + R.map(function (m) {
    var none = m.miss.length && !m.a;
    return '<tr><td>' + esc(m.he) + (m.miss.length ? '<div class="small red">' + (m.miss.length === 1 ? 'יום אחד חסר' : m.miss.length + ' ימים חסרים') + '</div>' : '') + '</td><td>' + (none ? 'אין נתונים' : m.c) + '</td><td><b>' + (none ? 'אין נתונים' : nis(m.a)) + '</b></td>' + (exp ? '<td>' + nis(m.exp) + '</td>' : '') + '</tr>';
  }).join('') + '</table>';
}
// כספים בגרסה הפשוטה: רק מכירות יומיות (כוסות והכנסות), בלי שבוע וחודש
function drawFinSimple(d, box) { // כספים פשוט (בקשת המשתמש 26/12): רק היום, וחשבוניות
  var S = d.salesV;
  if (!S || !S.days) { box.innerHTML = '<div class="warn">הנתונים לא נטענו</div>'; return; }
  var v = sumV(d, 20, 20);
  var h = '<div class="phome"><div class="ptitle">היום</div>' +
    '<div class="hnums"><div><b>' + num(v.c) + '</b><span>כוסות</span></div><div><b>' + nis(v.a) + '</b><span>הכנסות</span></div></div>' +
    v.m.map(function (m) {
      return '<div class="row trow"><span>' + esc(m.he) + '</span><span>' + (m.miss.length && !m.c ? 'אין נתונים' : cupTxt(m.c) + ' · ' + nis(m.a)) + '</span></div>';
    }).join('') +
    (v.miss.length ? '<div class="small" style="margin-top:6px">מכונה מנותקת לא שולחת מכירות, אז המספר שלה חסר.</div>' : '') + '</div>';
  // חודש אחד במקום אחד: הכנסות נייאקס, חשבוניות והדפסה (27/12)
  if (d.fin && !d.fin.error && (!finMonth || d.fin.month === finMonth)) finCache = d.fin;
  var ff = finCache; if (!ff) { box.innerHTML = h; return; }
  var N = ff.nayax, cur = S.days[20].slice(0, 7), its = ff.items || [];
  h += '<div class="finhead"><div class="mnav"><button aria-label="חודש קודם" onclick="finGo(-1)">‹</button><span>' + monthHe(ff.month) + '</span>' +
    (ff.month < cur ? '<button aria-label="חודש הבא" onclick="finGo(1)">›</button>' : '<span style="width:44px"></span>') + '</div>' +
    '<div class="finnums"><div><b>' + (N && N.on ? nis(N.amount) : 'לא מחובר') + '</b><span>הכנסות נייאקס</span></div><div><b>' + nis(ff.expenses) + '</b><span>' + its.length + ' חשבוניות</span></div></div>' +
    (N && N.on && N.miss ? '<div class="small red">' + naxMissTxt(N) + '</div>' : '') +
    '<button class="btn" onclick="printBox()">הדפסה לרואה החשבון</button></div>';
  if (partner()) h += '<button class="btn grey" onclick="expBox()">' + ic('note') + ' העלאת חשבונית</button>';
  h += its.map(function (x) {
    var nof = x.file === false;
    return '<div class="exp"><div><b>' + (x.amount > 0 ? nis(x.amount) : '<span class="red">חסר סכום</span>') + '</b> · ' + esc(x.vendor) +
      '<div class="small">' + esc(x.date.split('-').reverse().slice(0, 2).join('/')) + (x.no ? ' · מס׳ ' + esc(x.no) : '') + (x.by ? ' · ' + esc(x.by) : '') + (x.note ? ' · ' + esc(x.note) : '') + (nof ? ' · <span class="red">חסר קובץ</span>' : '') + '</div></div>' +
      (x.url ? '<a href="' + esc(x.url) + '" target="_blank" aria-label="פתיחת החשבונית">' + ic('note') + '</a>' : '') +
      (partner() ? '<button aria-label="עריכה" onclick="expEditBox(\'' + esc(x.id) + '\')">ערוך</button><button aria-label="מחיקה" onclick="expDel(\'' + esc(x.id) + '\')">' + ic('bin') + '</button>' : '') + '</div>';
  }).join('') || '<div class="none">אין חשבוניות בחודש הזה.</div>';
  box.innerHTML = h;
}
function naxMissTxt(N) { return 'חסרים נתונים מנייאקס: ' + N.machines.filter(function (m) { return m.miss.length; }).map(function (m) { return m.name + ' ' + (m.miss.length === 1 ? 'יום אחד' : m.miss.length + ' ימים'); }).join(', '); }
// מהתראת ה-1 לחודש: פותח את כספים על החודש הקודם
function finPrev() {
  tab('sales'); var t = ymd(new Date()).slice(0, 7), y = +t.slice(0, 4), m = +t.slice(5) - 1; if (!m) { m = 12; y--; }
  finLoad(y + '-' + ('0' + m).slice(-2));
}

// ---------- הדפסה לרואה החשבון: קובץ אחד, דף סיכום ואחריו כל החשבוניות ----------
var prBlob = null;
function pdfLib() {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = 'lib/pdf-lib.min.js'; s.onload = function () { ok(window.PDFLib); }; s.onerror = function () { s.remove(); no(new Error('אין קליטה כרגע. לנסות שוב בעוד רגע')); }; document.head.appendChild(s); });
}
function b64bytes(b) { var t = atob(b), u = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; }
function prSay(t) { var x = $('pr-s'); if (x) x.textContent = t; }
function nis2(n) { return (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₪'; }
function printBox() {
  var f = finCache; if (!f) return; prBlob = null;
  overlay('<div class="ovn">הדפסה לרואה החשבון</div><div style="text-align:center"><b>' + monthHe(f.month) + '</b></div><div id="pr-s" class="small" style="text-align:center;margin:10px 0" role="status">מכין את הקובץ...</div>' +
    '<button class="btn" id="pr-go" disabled onclick="prOpen()">פתיחה להדפסה</button><button class="btn grey" onclick="overlay(\'\')">סגירה</button>');
  prMake(f).then(function (r) {
    if (!$('pr-go')) return;
    prBlob = r.blob; $('pr-go').disabled = false;
    prSay('מוכן: ' + r.pages + ' דפים.' + (r.bad.length ? ' ' + r.bad.length + ' חשבוניות לא נכנסו, והן רשומות בדף הראשון.' : ''));
  }).catch(function (e) { prSay('שגיאה: ' + e.message); });
}
function prOpen() {
  if (!prBlob) return;
  var n = 'orange2go-' + finCache.month + '.pdf', file = window.File ? new File([prBlob], n, { type: 'application/pdf' }) : null, phone = /iPhone|iPad|Android/i.test(navigator.userAgent);
  if (phone && file && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file] }).catch(function () {}); return; }
  var u = URL.createObjectURL(prBlob), a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
}
function prMake(f) {
  var its = f.items.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }), bad = [], got = [], P;
  return pdfLib().then(function (L) {
    P = L; var i = 0;
    var next = function () {
      if (i >= its.length) return;
      var x = its[i++];
      if (!x.file) { bad.push([x, 'אין קובץ']); return next(); }
      prSay('טוען חשבונית ' + i + ' מתוך ' + its.length);
      return api({ api: 'invfile', id: x.id }).then(function (r) {
        var u = b64bytes(r.data);
        if (/pdf/.test(r.type)) return P.PDFDocument.load(u).then(function (d) { got.push([x, d]); });
        if (!/jpe?g|png/.test(r.type)) throw new Error('סוג');
        return P.PDFDocument.create().then(function (d) { // תמונה: דף אחד, בגודל הכי גדול שנכנס
          return (/png/.test(r.type) ? d.embedPng(u) : d.embedJpg(u)).then(function (im) {
            var s = Math.min(545 / im.width, 792 / im.height), p = d.addPage([595, 842]);
            p.drawImage(im, { x: (595 - im.width * s) / 2, y: (842 - im.height * s) / 2, width: im.width * s, height: im.height * s });
            return d.save();
          }).then(function (b) { return P.PDFDocument.load(b); }).then(function (d2) { got.push([x, d2]); });
        });
      }).catch(function (e) { if (e.net) throw e; bad.push([x, 'להדפיס לבד']); }).then(next);
    };
    return next();
  }).then(function () { return Promise.all([P.PDFDocument.create(), prCover(f, its, bad)]); }).then(function (r) {
    var out = r[0];
    return r[1].reduce(function (p, c) { return p.then(function () { return out.embedPng(c); }).then(function (im) { out.addPage([595, 842]).drawImage(im, { x: 0, y: 0, width: 595, height: 842 }); }); }, Promise.resolve())
      .then(function () { return got.reduce(function (p, g) { return p.then(function () { return out.copyPages(g[1], g[1].getPageIndices()); }).then(function (ps) { ps.forEach(function (x) { out.addPage(x); }); }); }, Promise.resolve()); })
      .then(function () { return out.save(); }).then(function (b) { return { blob: new Blob([b], { type: 'application/pdf' }), pages: out.getPageCount(), bad: bad }; });
  });
}
// דף הסיכום מצויר כתמונה, כדי שהעברית תצא נכון בכל מדפסת
function prCover(f, its, bad) {
  var W = 1240, H = 1754, R = W - 90, pages = [], g, y, N = f.nayax;
  var fonts = document.fonts && document.fonts.load ? Promise.all([document.fonts.load('400 26px "Noto Sans Hebrew"', 'א'), document.fonts.load('800 26px "Noto Sans Hebrew"', 'א')]).catch(function () {}) : Promise.resolve();
  var page = function () {
    var c = document.createElement('canvas'); c.width = W; c.height = H; g = c.getContext('2d'); pages.push(c);
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, H); g.fillStyle = '#FF6B00'; g.fillRect(0, 0, W, 16); g.direction = 'rtl'; y = 110;
  };
  var txt = function (t, x, size, w, col, al, max) { g.font = (w || 400) + ' ' + size + 'px "Noto Sans Hebrew", Arial, sans-serif'; g.fillStyle = col || '#214C39'; g.textAlign = al || 'right'; t = String(t); if (max) { while (g.measureText(t).width > max && t.length > 2) t = t.slice(0, -2) + '…'; } g.fillText(t, x, y); };
  var line = function () { g.fillStyle = '#ECE6DF'; g.fillRect(90, y + 14, W - 180, 2); };
  var room = function (n) { if (y + n > H - 80) page(); };
  var head = function (t, sum) { room(150); y += 50; txt(t, R, 34, 800); if (sum) txt(sum, 90, 34, 800, '#214C39', 'left'); y += 14; g.fillStyle = '#FF6B00'; g.fillRect(90, y, W - 180, 3); y += 44; };
  return fonts.then(function () {
    page(); txt('הכנסות וחשבוניות', R, 54, 800); y += 56; txt('orange2go · ' + monthHe(f.month), R, 32, 400); y += 20;
    head('הכנסות לפי נייאקס', N && N.on ? nis2(N.amount) : '');
    if (!N || !N.on) { txt('אין נתונים מנייאקס לחודש הזה', R, 26, 800, '#C62828'); y += 44; }
    else {
      N.machines.forEach(function (m) { room(44); txt(m.name + (m.miss.length ? ' (חסרים ' + m.miss.length + ' ימים)' : ''), R, 26); txt(nis2(m.amount), 90, 26, 400, '#214C39', 'left'); line(); y += 46; });
      txt('לא כולל כרטיסי פריפייד של העסק. לפני עמלות נייאקס.', R, 22, 400, '#5C7A6B'); y += 36;
      if (N.wait) { txt(N.wait + ' עסקאות כלולות בסכום ועוד ממתינות לאישור סופי.', R, 22, 400, '#5C7A6B'); y += 36; }
      if (N.miss) { txt('הסכום חלקי: יש ימים בלי נתונים מנייאקס.', R, 24, 800, '#C62828'); y += 36; }
    }
    head('חשבוניות (' + its.length + ')', nis2(f.expenses));
    its.forEach(function (x) {
      room(46); var b = bad.filter(function (k) { return k[0] === x; })[0];
      txt(x.date.split('-').reverse().slice(0, 2).join('/'), R, 26); txt(x.vendor + (x.no ? ' · ' + x.no : ''), R - 110, 26, 400, '#214C39', 'right', 470);
      if (b || /אולי כפול/.test(x.note || '')) txt(b ? b[1] : 'אולי כפול', 480, 22, 800, '#C62828', 'right', 210);
      txt(x.amount > 0 ? nis2(x.amount) : 'חסר סכום', 90, 26, 400, x.amount > 0 ? '#214C39' : '#C62828', 'left'); line(); y += 46;
    });
    return pages.map(function (c) { return c.toDataURL('image/png'); });
  });
}
function drawFin(d) {
  var box = $('fin'); if (!box || role !== 'admin') return;
  if (SIMPLE) { drawFinSimple(d, box); return; }
  if (d.fin && !d.fin.error && (!finMonth || d.fin.month === finMonth)) finCache = d.fin;
  var f = finCache, S = d.salesV;
  if (!f || !S) { box.innerHTML = '<div class="warn">הנתונים לא נטענו' + (d.fin && d.fin.error ? ': ' + esc(d.fin.error) : '') + '</div>'; return; }
  var today = S.days[20], cur = today.slice(0, 7), T = todayV(d), wk = finP === 'week', v = wk ? weekV(d, finW) : finV(f);
  var profit = v.a - v.x, prev = wk && finW < 2 ? weekV(d, finW + 1) : null, cmp = '';
  if (prev && !v.miss.length && !prev.miss.length && prev.a) { // משווים רק נתונים מלאים, ורק אותם ימים
    var p = sumV(d, S.days.indexOf(prev.days[0].k), S.days.indexOf(prev.days[0].k) + v.days.length - 1).a, pc = p ? Math.round((v.a - p) / p * 100) : 0;
    if (p) cmp = '<div class="small">' + (pc === 0 ? 'כמו' : pc > 0 ? pc + '% יותר מאשר' : -pc + '% פחות מאשר') + ' באותם ימים בשבוע הקודם</div>';
  }
  var h = '<div class="finhead" style="margin-top:0"><div class="row"><b>היום</b><b>' + nis(T.a) + ' · ' + cupTxt(T.c) + '</b></div>' + (BIG(d) ? '<details class="tdet"><summary>לפי מכונה</summary>' : '') + T.m.map(function (m) {
    return '<div class="row trow"><span>' + esc(m.he) + '</span><span>' + (m.miss.length && !m.c ? '<b class="red">אין נתונים, מנותקת</b>' : '<b>' + nis(m.a) + '</b> · ' + cupTxt(m.c) + (m.pay ? '<div class="small">לפי המסופון' + (m.at ? ', נכון ל-' + esc(m.at) : '') + '</div>' : m.miss.length ? ' <b class="red">(חלקי)</b>' : '')) + '</span></div>';
  }).join('') + (BIG(d) ? '</details>' : '') + '</div>';
  h += '<div class="seg"><button class="' + (wk ? 'on' : '') + '" onclick="setFinP(\'week\')">שבוע</button><button class="' + (wk ? '' : 'on') + '" onclick="setFinP(\'month\')">חודש</button></div>';
  h += '<div class="finhead"><div class="mnav">' + (wk ? (finW < 2 ? '<button aria-label="שבוע קודם" onclick="finWk(1)">‹</button>' : '<span style="width:44px"></span>') : '<button aria-label="חודש קודם" onclick="finGo(-1)">‹</button>') +
    '<span>' + (wk ? (finW === 0 ? 'השבוע' : finW === 1 ? 'שבוע שעבר' : 'לפני שבועיים') + ' <small>' + dm(v.days[0].k) + ' עד ' + dm(v.days[v.days.length - 1].k) + '</small>' : monthHe(f.month)) + '</span>' +
    ((wk ? finW > 0 : f.month < cur) ? '<button aria-label="הבא" onclick="' + (wk ? 'finWk(-1)' : 'finGo(1)') + '">›</button>' : '<span style="width:44px"></span>') + '</div>' +
    '<div class="small" style="margin-top:8px">הכנסות' + (v.miss.length ? ' שנרשמו' : '') + '</div><div class="bignum">' + nis(v.a) + '</div>' + cmp +
    '<div class="finnums"><div><b>' + money(v.c) + '</b><span>כוסות</span></div><div><b>' + (v.x ? nis(v.x) : 'לא הוזנו') + '</b><span>הוצאות</span></div><div><b class="' + (v.x && profit < 0 ? 'red' : '') + '">' + (v.x ? nis(profit) : '—') + '</b><span>רווח</span></div></div>' +
    '<div class="small">' + (v.x ? 'הרווח הוא ההכנסות פחות ההוצאות שהוזנו באפליקציה.' : 'הרווח יופיע אחרי שיוזנו הוצאות.') + '</div></div>';
  if (v.miss.length) h += '<div class="missb"><div class="ptitle">חסרים נתונים</div><div class="small">כשמכונה מנותקת המכירות שלה לא מגיעות למערכת הסינית. הן כן רשומות בנייאקס.' + (v.e ? ' בסך הכול חסרים בערך <b>' + nis(v.e) + '</b>, והם לא נכללים בהכנסות.' : '') + '</div>' +
    v.miss.map(function (m) {
      var past = m.miss.filter(function (k) { return k <= today; });
      return '<div class="mline"><div><b>' + esc(m.he) + '</b><div class="small">' + (m.miss.length > 4 ? m.miss.length + ' ימים' : m.miss.map(dm).join(', ')) + (m.e ? ' · בערך ' + nis(m.e) : '') + '</div></div>' + (partner() && past.length ? '<button class="mb" onclick="naxBox(\'' + esc(m.n) + '\')">להשלים</button>' : '') + '</div>';
    }).join('') + '</div>';
  h += '<div class="sect">לפי יום</div><div class="finhead">' + dayBars(v, wk) + '</div>';
  h += '<div class="sect">לפי מכונה</div>' + mTable(v, !wk && v.x);
  if (partner()) h += '<button class="btn" onclick="expBox()">הוספת הוצאה או חשבונית</button><div class="small" style="text-align:center">חשבוניות שמגיעות למייל נכנסות לבד. קבלת נייר מצלמים ושומרים כאן.</div>';
  if (!wk) h += '<div class="sect">הוצאות החודש (' + f.items.length + ')</div>' + (f.items.map(function (x) {
    return '<div class="exp"><div><b>' + nis(x.amount) + '</b> · ' + esc(x.vendor) +
      '<div class="small">' + esc(x.date.split('-').reverse().slice(0, 2).join('/')) + ' · ' + esc(x.cat) + ' · ' + esc(x.machine) + (x.note ? ' · ' + esc(x.note) : '') + '</div></div>' +
      (x.url ? '<a href="' + esc(x.url) + '" target="_blank" aria-label="פתיחת החשבונית">' + ic('note') + '</a>' : '<span class="small">אין קובץ</span>') +
      (partner() ? '<button aria-label="עריכה" onclick="expEditBox(\'' + esc(x.id) + '\')">ערוך</button><button aria-label="מחיקה" onclick="expDel(\'' + esc(x.id) + '\')">' + ic('bin') + '</button>' : '') + '</div>';
  }).join('') || '<div class="none">אין הוצאות בחודש הזה.</div>') +
    '<div class="grid" style="margin-top:12px">' + (f.folder ? '<a class="btn grey" style="text-align:center;text-decoration:none" href="' + esc(f.folder) + '" target="_blank">תיקיית החשבוניות</a>' : '') +
    '<button class="btn grey" onclick="cpaBox()">סיכום לרואה החשבון</button></div>';
  box.innerHTML = h;
}
// השלמת ימים חסרים לפי נייאקס
function naxBox(n) {
  var m = finList.miss.filter(function (x) { return x.n === n; })[0]; if (!m) return;
  var ks = m.miss.filter(function (k) { return k <= data.salesV.days[20]; });
  overlay('<div class="ovt">השלמה לפי נייאקס</div><div class="ovn">' + esc(m.he) + '</div><div class="small">כותבים את סך כל היום כפי שמופיע בנייאקס. ב"היום" כותבים מה שנמכר עד עכשיו. אפשר למלא רק חלק מהימים.</div>' +
    '<div class="nx"><span></span><span>כוסות</span><span>הכנסות ₪</span></div>' + ks.map(function (k) {
      return '<div class="nx" data-k="' + k + '"><b>' + (k === data.salesV.days[20] ? 'היום' : dm(k)) + '</b><input type="number" inputmode="numeric" min="0" aria-label="כוסות ' + dm(k) + '"><input type="number" inputmode="decimal" min="0" aria-label="הכנסות ' + dm(k) + '"></div>';
    }).join('') + '<button class="btn" onclick="naxSave(\'' + esc(n) + '\',this)">שמירה</button><button class="btn grey" onclick="overlay(\'\')">ביטול</button>');
}
function naxSave(n, b) {
  var bad = false, rows = [].slice.call(document.querySelectorAll('.nx[data-k]')).map(function (r) { var i = r.querySelectorAll('input'); return { date: r.getAttribute('data-k'), cups: i[0].value.trim(), amount: i[1].value.trim() }; })
    .filter(function (r) { if ((r.cups === '') !== (r.amount === '')) bad = true; return r.cups !== ''; });
  if (bad) { toast('צריך גם כוסות וגם סכום לכל יום'); return; }
  if (!rows.length) { toast('לא נכתבו מספרים'); return; }
  b.disabled = true;
  apiPost({ api: 'nayaxday', m: n, rows: JSON.stringify(rows), who: myName(), month: finCache ? finCache.month : '' }).then(function (r) { overlay(''); if (r.data.fin && !r.data.fin.error) finCache = r.data.fin; toast(r.msg); draw(r.data); })
    .catch(function (e) { b.disabled = false; toast('שגיאה: ' + e.message); });
}
function finGo(step) {
  var f = finCache; if (!f) return;
  var y = +f.month.slice(0, 4), m = +f.month.slice(5) + step;
  if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
  finLoad(y + '-' + ('0' + m).slice(-2));
}
function finLoad(ym) {
  finMonth = ym; toast('טוען...');
  api({ api: 'fin', month: finMonth }).then(function (r) { finCache = r.data.fin; $('toast').style.display = 'none'; draw(r.data); }).catch(function (e) { toast('שגיאה: ' + e.message); });
}
var expFile = '', expRid = '';
function expBox() { // טופס אחד קצר לכולם (27/12). מי העלה נרשם לבד
  var f = finCache || (data && data.fin) || {}; expFile = ''; expRid = newId();
  overlay('<div class="ovn">העלאת חשבונית</div>' +
    '<label class="btn" style="display:block;text-align:center">' + ic('note') + ' צילום או קובץ<input type="file" accept="image/*,application/pdf" style="display:none" onchange="expPick(this)"></label>' +
    '<div id="x-prev" class="small" style="text-align:center;margin:6px 0">עוד לא נבחר קובץ</div>' +
    '<label for="x-amt">סכום ₪ (כולל מע״מ)</label><input id="x-amt" type="number" inputmode="decimal" placeholder="למשל 350">' +
    '<label for="x-ven">ממי</label><input id="x-ven" placeholder="שם העסק שעל החשבונית">' +
    '<label for="x-date">תאריך החשבונית</label><input id="x-date" type="date" value="' + ymd(new Date()) + '">' +
    '<div class="row2"><div style="flex:1"><label for="x-cat">על מה</label><select id="x-cat">' + (f.catList || ['אחר']).map(function (c) { return '<option' + (c === 'אחר' ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></div>' +
    '<div style="flex:1"><label for="x-no">מספר חשבונית</label><input id="x-no" placeholder="לא חובה"></div></div>' +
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
  var p = { api: 'exp', rid: expRid, amount: $('x-amt').value, vendor: $('x-ven').value.trim(), date: $('x-date').value, cat: $('x-cat').value, no: $('x-no').value.trim(), file: expFile, month: ($('x-date').value || '').slice(0, 7) };
  if (!expFile) { toast('צריך צילום או קובץ'); return; }
  if (!(parseFloat(p.amount) > 0)) { toast('צריך סכום'); return; }
  if (!p.vendor) { toast('צריך לכתוב ממי'); return; }
  if (!p.date) { toast('צריך תאריך'); return; }
  $('x-save').disabled = true; toast('שומר...');
  apiPost(p).then(function (r) { overlay(''); toast(r.msg); if (r.data) { if (r.data.fin && !r.data.fin.error) { finMonth = r.data.fin.month; finCache = r.data.fin; } draw(r.data); } })
    .catch(function (e) { if ($('x-save')) $('x-save').disabled = false; toast('שגיאה: ' + e.message); });
}
// העובד מצלם חשבונית (27/12): צילום, סכום, ספק. נכנס לחשבוניות של השותפים
function wExpBox() {
  expFile = '';
  overlay('<div class="ovn">צילום חשבונית</div>' +
    '<label class="btn" style="display:block;text-align:center">' + ic('note') + ' לצלם את החשבונית<input type="file" accept="image/*,application/pdf" capture="environment" style="display:none" onchange="expPick(this)"></label>' +
    '<div id="x-prev" class="small" style="text-align:center;margin:6px 0">עוד לא צולם</div>' +
    '<label>סכום ₪</label><input id="x-amt" type="number" inputmode="decimal" placeholder="למשל 350">' +
    '<label>ממי</label><input id="x-ven" value="פז פרי הזהב">' +
    '<label>על מה</label><select id="x-cat"><option>תפוזים</option><option>דלק ונסיעות</option><option>ניקוי וחלקים</option><option>אחר</option></select>' +
    '<button class="btn" id="x-save" onclick="wExpSave()">שליחה</button><button class="btn grey" onclick="overlay(\'\')">ביטול</button>');
}
function wExpSave() {
  var p = { api: 'exp', amount: $('x-amt').value, vendor: $('x-ven').value.trim(), cat: $('x-cat').value, file: expFile, date: new Date().toISOString().slice(0, 10) };
  if (!expFile) { toast('צריך לצלם את החשבונית'); return; }
  if (!(parseFloat(p.amount) > 0)) { toast('צריך סכום'); return; }
  if (!p.vendor) { toast('צריך לכתוב ממי'); return; }
  $('x-save').disabled = true; toast('שולח...');
  apiPost(p).then(function (r) { overlay(''); toast('✅ החשבונית נשלחה'); if (r.data) draw(r.data); })
    .catch(function (e) { $('x-save').disabled = false; toast('שגיאה: ' + e.message); });
}
function expDel(id) {
  ask({ t: 'למחוק את ההוצאה?', s: 'גם הקובץ שלה יעבור לאשפה.', ok: 'מחיקה' }).then(function (y) {
    if (!y) return;
    toast('מוחק...');
    api({ api: 'expdel', id: id, month: finCache.month }).then(function (r) { finCache = r.data.fin; toast(r.msg); draw(r.data); }).catch(function (e) { toast('שגיאה: ' + e.message); });
  });
}
// עריכת הוצאה: בעיקר להשלים סכום לחשבונית שנכנסה לבד מהמייל
function expEditBox(id) {
  var f = finCache, x = f && f.items.filter(function (i) { return i.id === id; })[0]; if (!x) return;
  overlay('<div class="ovn">עריכת הוצאה</div>' +
    '<label>סכום ₪</label><input id="e-amt" type="number" inputmode="decimal" value="' + (x.amount > 0 ? x.amount : '') + '" placeholder="למשל 350">' +
    '<label>ספק</label><input id="e-ven" value="' + esc(x.vendor) + '">' +
    '<div class="row2"><div style="flex:1"><label>תאריך</label><input id="e-date" type="date" value="' + esc(x.date) + '"></div>' +
    '<div style="flex:1"><label>קטגוריה</label><select id="e-cat">' + f.catList.map(function (c) { return '<option' + (c === x.cat ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></div></div>' +
    '<button class="btn" id="e-save" onclick="expEditSave(\'' + esc(id) + '\')">שמירה</button><button class="btn grey" onclick="overlay(\'\')">ביטול</button>');
}
function expEditSave(id) {
  var p = { api: 'expedit', id: id, amount: $('e-amt').value, vendor: $('e-ven').value.trim(), date: $('e-date').value, cat: $('e-cat').value, month: finCache.month };
  if (!(parseFloat(p.amount) > 0)) { toast('צריך סכום'); return; }
  if (!p.vendor) { toast('צריך ספק'); return; }
  $('e-save').disabled = true; toast('שומר...');
  api(p).then(function (r) { finCache = r.data.fin; overlay(''); toast(r.msg); draw(r.data); })
    .catch(function (e) { $('e-save').disabled = false; toast('שגיאה: ' + e.message); });
}
function cpaBox() {
  var f = finCache, cats = Object.keys(f.cats);
  var t = 'שלום,\nמצורף סיכום הוצאות go2go לחודש ' + monthHe(f.month) + '.\n\n' +
    'סה״כ הוצאות: ' + nis(f.expenses) + ' (' + f.items.length + ' חשבוניות)\n' +
    cats.map(function (c) { return '• ' + c + ': ' + nis(f.cats[c]); }).join('\n') +
    '\n\nכל החשבוניות בתיקייה:\n' + (f.folder || '') + '\n\nתודה';
  overlay('<div class="ovn">סיכום לרואה החשבון</div><div class="small" style="text-align:center;margin-bottom:6px">לא נשלח לבד. מעתיקים ושולחים בוואטסאפ או במייל. צריך לשתף איתו את התיקייה בדרייב.</div>' +
    '<textarea id="cpa" rows="12" style="width:100%;box-sizing:border-box;font-size:15px;border-radius:10px;padding:10px">' + esc(t) + '</textarea>' +
    '<button class="btn" onclick="navigator.clipboard.writeText($(\'cpa\').value).then(function(){toast(\'✅ הועתק\')})">העתקה</button>' +
    '<button class="btn grey" onclick="overlay(\'\')">סגירה</button>');
}

// ---------- רשימת לידים לשיחות ----------
var curLead = '', leadF = 'הכל', leadQs = '', leadPg = 0, LEAD_PAGE = 10;
var LEAD_ST = ['חדש', 'לא ענה', 'לחזור', 'נשלחו פרטים', 'מעוניין', 'לא רלוונטי'];
var LEAD_CLR = { 'חדש': '#F4F1ED', 'לא ענה': '#FFF6D9', 'לחזור': '#FFE3CC', 'נשלחו פרטים': '#EDF3EF', 'פגישה': '#D9E8DF', 'מעוניין': '#BFDCCB', 'לא רלוונטי': '#FDECEC' };
var LEAD_TPL = {}; // סוג הליד = סוג הנוסח
function myName(need) {
  if (data && data.me) { localStorage.setItem('go2go_name', data.me); return data.me; }
  var n = localStorage.getItem('go2go_name') || '';
  if (!n && need) askName().then(function (x) { if (x) toast('השם נשמר. עכשיו ללחוץ שוב'); });
  return n;
}
var leadPicked = false;
function leadFilter(f) { leadPicked = true; leadF = f; leadPg = 0; localStorage.setItem('go2go_leadf', f); drawLeads(data); }
function leadSearch(v) { leadQs = v; leadPg = 0; drawLeads(data, true); }
var LEAD_WHO = { 'בית חולים / מרכז רפואי': 'מנהל התפעול או הרכש', 'אוניברסיטה / מכללה': 'אגף נכסים או דיקנאט הסטודנטים', 'בניין משרדים': 'חברת הניהול של הבניין', 'קניון / מרכז מסחרי': 'מנהל הקניון או מנהל השיווק', 'חברה': 'מנהל רווחה, משאבי אנוש או אדמיניסטרציה', 'בריכה / קאנטרי': 'מנהל המקום', 'חדר כושר / מרכז ספורט': 'בעל המקום או המנהל' };
var LEAD_TODO = ['חדש', 'לא ענה', 'לחזור', 'נשלחו פרטים', 'פגישה'];
function ymd(dt) { return dt.getFullYear() + '-' + ('0' + (dt.getMonth() + 1)).slice(-2) + '-' + ('0' + dt.getDate()).slice(-2); }
function dueTxt(x) {
  if (!x.due) return '';
  var today = ymd(new Date()), d = x.due.slice(0, 10), t = x.due.slice(11);
  var dd = d === today ? 'היום' : d === ymd(new Date(Date.now() + 864e5)) ? 'מחר' : d.slice(8) + '/' + d.slice(5, 7);
  var late = d < today;
  var what = x.status === 'פגישה' ? 'פגישה' : x.status === 'נשלחו פרטים' ? 'מחכים לתשובה – לבדוק' : 'לחזור';
  return '<div class="ldue' + (late ? ' late' : d === today ? ' now' : '') + '">' + what + ' ' + dd + (t ? ' ב-' + t : '') + (late ? ' (באיחור)' : '') + '</div>';
}
function callReport() {
  overlay('<div class="ovt">דוח שיחות</div><div class="none">טוען...</div>');
  api({ api: 'callstats' }).then(function (r) {
    var per = [['today', 'היום'], ['week', '7 ימים אחרונים'], ['all', 'מההתחלה']];
    var ST = ['לא ענה', 'לחזור', 'נשלחו פרטים', 'פגישה', 'מעוניין', 'לא רלוונטי'];
    var h = '<div class="ovt">דוח שיחות</div>';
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
    h += '<div class="ovn" style="font-size:18px;text-align:right">פגישות שנקבעו</div>' + (r.meets.length ? r.meets.map(function (m) {
      return '<div class="card"><b>' + esc(m.name) + '</b> · ' + esc(m.due) + '<div class="small">קבע: ' + esc(m.who) + ' (' + esc(m.when) + ')' + (m.note ? ' · ' + esc(m.note) : '') + '</div></div>';
    }).join('') : '<div class="small">עדיין אין.</div>');
    h += '<div class="ovn" style="font-size:18px;text-align:right">שיחות אחרונות</div>' + (r.recent.length ? r.recent.map(function (c) {
      return '<div class="small" style="padding:4px 0;border-bottom:1px solid var(--line)">' + esc(c.when.slice(5)) + ' · <b>' + esc(c.who) + '</b> · ' + esc(c.name) + ' · ' + esc(c.st) + (c.note ? ' · ' + esc(c.note) : '') + '</div>';
    }).join('') : '<div class="small">עדיין אין.</div>');
    overlay(h + '<button class="btn grey" onclick="overlay(\'\')">סגירה</button>');
  }).catch(function (e) { overlay(''); toast(e.message); });
}
// מה להגיד בשיחה (27/12): פתיחה לנייד של האחראית, או למרכזייה
function leadSay(x) {
  var me = myName() || '', who = (x.note || '').match(/👤\s*(?:לבקש את:\s*)?([^–\n]+?)\s*–\s*([^(\n]+)/), nm = who ? who[1].trim() : '', job = who ? who[2].trim() : (LEAD_WHO[x.type] || 'מנהל המקום');
  var sw = /מרכזייה/.test((x.note || '') + (x.src || '')) || !/\((נייד|טלפון ישיר)/.test(x.note || ''), I = me === 'יובל' ? me + ', הבעלים של orange2go מקבוצת go2go' : me && role === 'admin' ? me + ', אחד הבעלים של orange2go מקבוצת go2go' : (me || '') + ' מ־orange2go';
  var b = function (t) { return '<bdi>' + esc(t) + '</bdi>'; };
  var P = function (t) { return '<p>"' + t + '"</p>'; };
  if (sw) return '<details class="lsay"><summary>מה להגיד</summary>' + P('היי, מדבר ' + esc(me || 'יובל') + ' מ־orange2go. אפשר את ' + (nm ? b(nm) + ', ' : '') + esc(job) + '?') + '<p><small>אם שואלים בקשר למה: "בנושא רווחת עובדים." כשמעבירים אותך, ממשיכים כמו בנייד.</small></p></details>';
  return '<details class="lsay"><summary>מה להגיד</summary>' +
    P('היי' + (nm ? ' ' + b(nm.split(' ')[0]) : '') + ', מדבר ' + esc(I) + '. תפסתי אותך בזמן טוב? זה ייקח דקה.') +
    P('אנחנו מציבים בחברות מובילות עמדות מיץ טבעי, שסוחטות תפוזים טריים מול העיניים. זו תוספת לרווחת העובדים שאנשים באמת משתמשים בה כל יום.') +
    P('מהצד שלכם אין התעסקות: אנחנו מביאים את העמדה, ממלאים, מנקים ומתחזקים. כל מה שצריך זה פינה ושקע חשמל. ובנוסף, אתם מקבלים שכירות או אחוז מהפדיון.') +
    P('אנחנו כבר עובדים עם קבוצת עזריאלי, הרכבת הקלה וחברות הייטק מובילות כמו פרטנר.') +
    P('כמה עובדים יש אצלכם? ויש לובי או מטבחון מרכזי שכולם עוברים בו?') +
    P('אשמח לקבוע פגישה קצרה של עשר דקות, להציג את העמדה ושתטעמו. מה נוח לך, תחילת השבוע או סוף השבוע?') + '</details>';
}
function drawLeads(d, keepFocus) {
  var box = $('leads'); if (!box || !d || !d.leads) return;
  var all = d.leads, today = ymd(new Date());
  var isDue = function (x) { return x.due && x.due.slice(0, 10) <= today; };
  var FU = ['לא ענה', 'לחזור', 'נשלחו פרטים'];
  var isFU = function (x) { return x.due && FU.indexOf(x.status) >= 0; };
  var F = [['הכל', function (x) { return x.status !== 'לא רלוונטי'; }], ['להמשך טיפול', isFU], ['פגישות', function (x) { return x.status === 'פגישה'; }], ['שהוספתי', function (x) { return /^נוסף ע״י/.test(x.source || ''); }]];
  var me = role === 'admin' ? myName() : ''; // לידים שלי (27/12): ליובל יש רשימה משלו
  if (me && all.some(function (x) { return x.owner === me; })) { F.unshift(['שלי', function (x) { return x.owner === me && x.status !== 'לא רלוונטי'; }]); if (!leadPicked) leadF = 'שלי'; }
  if (!F.some(function (f) { return f[0] === leadF; })) leadF = 'הכל';
  var fn = F.filter(function (f) { return f[0] === leadF; })[0][1];
  var chipsH = F.map(function (f) { var n = all.filter(f[1]).length; return '<button class="chip' + (f[0] === leadF ? ' on' : '') + (f[0] === 'להמשך טיפול' && all.some(function (x) { return isFU(x) && isDue(x); }) ? ' hot' : '') + '" onclick="leadFilter(\'' + f[0] + '\')">' + f[0] + ' (' + n + ')</button>'; }).join('');
  var q = leadQs.trim();
  var list = all.filter(function (x) { return q ? (x.name + ' ' + x.city + ' ' + (x.note || '')).indexOf(q) >= 0 : fn(x); });
  var mob = function (x) { return /^(05|\+?9725)/.test(String(x.phone || '').replace(/[^0-9+]/g, '')) ? 0 : 1; };
  list.sort(function (a, b) {
    if (leadF === 'הכל' || leadF === 'שלי') { var s = (a.status === 'חדש' ? 0 : 1) - (b.status === 'חדש' ? 0 : 1); if (s) return s; }
    var m = mob(a) - mob(b); if (m && (leadF === 'הכל' || leadF === 'שלי')) return m;
    var c = (a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : 0; return c || m;
  });
  var pages = Math.max(1, Math.ceil(list.length / LEAD_PAGE)); if (leadPg >= pages) leadPg = pages - 1;
  var pageList = list.slice(leadPg * LEAD_PAGE, leadPg * LEAD_PAGE + LEAD_PAGE);
  var cards = pageList.map(function (x) {
    var st = x.status === 'חדש' ? '' : '<span class="lst" style="background:' + (LEAD_CLR[x.status] || '#F4F1ED') + '">' + esc(x.status) + '</span>';
    return '<div class="card lcard"><div class="row"><div class="name">' + (x.added && (Date.now() - new Date(x.added).getTime()) < 7 * 864e5 && x.status === 'חדש' ? 'חדש · ' : '') + esc(x.name) + '</div>' + st + '</div>' +
      '<div class="small">' + [x.type, x.size, x.city].filter(Boolean).map(esc).join(' · ') + (x.who ? ' · טיפל: ' + esc(x.who) : '') + (role === 'admin' && x.owner ? ' · של ' + esc(x.owner) : '') + '</div>' +
      (x.about ? '<div class="labout">' + esc(x.about) + '</div>' : '') +
      dueTxt(x) +
      leadSay(x) +
      (/👤/.test(x.note || '') ? '' : '<div class="lwho">לבקש: <b>' + esc(LEAD_WHO[x.type] || 'מנהל המקום') + '</b></div>') +
      (x.note ? '<div class="lnote">' + esc(x.note.split('\n')[0]) + '</div>' : '') +
      '<div class="lbtns"><a class="lb call" href="tel:' + esc(String(x.phone).replace(/[^0-9*+]/g, '')) + '">' + ic('tel') + ' <bdi>' + esc(x.phone) + '</bdi></a>' +
      '<button class="lb" onclick="leadPick(\'' + x.id + '\')">שליחת פרטים</button></div>' +
      '<div class="lbtns">' + ['לא ענה', 'לחזור', 'פגישה', 'מעוניין', 'לא רלוונטי'].map(function (s) {
        return '<button class="lb sm" style="background:' + LEAD_CLR[s] + '" onclick="' + (s === 'פגישה' ? 'meetBox' : s === 'לחזור' ? 'dueBox' : 'leadSet') + '(\'' + x.id + '\',\'' + s + '\')">' + s + '</button>';
      }).join('') + '<button class="lb sm" onclick="leadNote(\'' + x.id + '\')">הערה</button></div></div>';
  }).join('') || '<div class="none">' + (leadF === 'להמשך טיפול' ? 'אין לידים שמחכים להמשך.' : 'אין לידים כאן.') + '</div>';
  if (pages > 1) cards += '<div class="lpager">' + (leadPg > 0 ? '<button class="lb" onclick="leadPage(-1)">→ הקודם</button>' : '<span></span>') + '<span>עמוד ' + (leadPg + 1) + ' מתוך ' + pages + '</span>' + (leadPg < pages - 1 ? '<button class="lb" onclick="leadPage(1)">הבא ←</button>' : '<span></span>') + '</div>';
  if (keepFocus && $('l-list')) { $('l-list').innerHTML = cards; return; }
  box.innerHTML = (role === 'admin' ? '<button class="btn" style="margin-bottom:8px" onclick="callReport()">דוח שיחות – מי התקשר ומה יצא</button>' : '') +
    '<button class="btn grey" style="margin-bottom:8px" onclick="leadNewBox()">הוספת ליד משלי</button>' + '<div class="chips lchips">' + chipsH + '</div>' +
    '<input class="lsearch" placeholder="חיפוש בכל הלידים (שם, עיר, איש קשר)" value="' + esc(leadQs) + '" oninput="leadSearch(this.value)">' +
    '<div id="l-list">' + cards + '</div>';
}
function leadNewBox() {
  overlay('<div class="ovt">ליד חדש</div><div class="ovn">ייכנס לרשימה שלך</div>' +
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
  api(q).then(function (r) { overlay(''); toast(r.msg); data.leads = r.data.leads; leadF = 'שהוספתי'; leadQs = ''; leadPg = 0; drawLeads(data); })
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
  ask({ t: 'הערה', s: x.name, input: '', ph: 'למשל: לדבר עם רונית', ok: 'שמירה' }).then(function (n) { if (n) leadSet(id, x.status === 'חדש' ? 'לחזור' : x.status, n, x.due); });
}
// מתי לחזור / מתי הפגישה
function meetBox(id) {
  var x = leadById(id); if (!x) return;
  var d0 = new Date(), add = function (n) { return ymd(new Date(d0.getTime() + n * 864e5)); };
  var who = (x.note || '').match(/👤 (?:לבקש את: )?([^–\n(]+)/);
  overlay('<div class="ovt">קביעת פגישה</div><div class="ovn">' + esc(x.name) + '</div>' +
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
  overlay('<div class="ovt">' + (st === 'פגישה' ? 'מתי הפגישה?' : 'מתי לחזור?') + '</div><div class="ovn">' + esc(x.name) + '</div>' +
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
// מצב פשוט: כפתור אחד לסמן שטיפלו במכונה היום, כשהמילוי לא זוהה לבד (למשל לא עדכנו מלאי במכונה)
function markDone(b) {
  var m = b.getAttribute('data-m'), x = mBy(m) || { name: m }, who = myName(true); if (!who) return;
  ask({ t: 'לסמן שטיפלו בה היום?', s: (x.he || m) + '\nאם מילאת תפוזים, חשוב גם לעדכן את המלאי במכונה.', ok: 'כן, טיפלתי', no: 'ביטול' }).then(function (y) {
    if (!y) return;
    b.disabled = true;
    act({ api: 'visit', m: m, who: who, from: Date.now(), at: Date.now(), fill: '1', crates: 0 })
      .then(function (r) { toast(r.msg); draw(r.data || data); })
      .catch(function (e) { b.disabled = false; toast('לא נשמר: ' + e.message); });
  });
}
