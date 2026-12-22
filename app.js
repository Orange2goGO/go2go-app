// go2go – האפליקציה בטלפון. הנתונים מגיעים מהסקריפט של גוגל.
var API = 'https://script.google.com/macros/s/AKfycbz2XgToCgu_mWmyUOduU6KxQF2RPe49ZoD9cv6BBLKoBlerskbwKGkOg_pnmf1khPOw/exec';
var FULL = 5, WASTE = 1.2; // ארגזים למכונה מלאה, ותוספת בלאי לסך הכול
var code = localStorage.getItem('go2go_code') || '';
var role = localStorage.getItem('go2go_role') || '';
var cur = '', data = null;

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
    code = c; role = j.role;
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

// ---------- לשוניות ----------
function tab(t) {
  ['att', 'mac', 'sales', 'lead', 'alerts'].forEach(function (x) {
    $('t-' + x).className = 'tab' + (x === t ? ' on' : '');
    $('n-' + x).className = x === t ? 'on' : '';
  });
  cur = t;
  $('title').textContent = { att: 'שעון נוכחות', mac: 'מכונות', sales: 'מכירות', lead: 'שליחת פרטים', alerts: 'התראות' }[t];
  localStorage.setItem('go2go_tab', t);
  window.scrollTo(0, 0);
  refresh();
}
function refresh() {
  if (cur === 'att') loadStatus(); else if (cur === 'lead') loadTpl(); else loadData();
}

// ---------- נוכחות ----------
function show(st) {
  $('adate').textContent = 'היום ' + st.date;
  $('s').textContent = st.start || '-'; $('e').textContent = st.end || '-';
}
function busy(b) { $('in').disabled = b; $('out').disabled = b; }
function say(t, bad) { var m = $('amsg'); m.textContent = t; m.style.color = bad ? '#dc2626' : '#1f2937'; }
function loadStatus() { api({ api: 'status' }).then(show).catch(function (e) { say(e.message, true); }); }
function go(k) {
  busy(true);
  if (!navigator.geolocation) { busy(false); say('הטלפון לא תומך במיקום.', true); return; }
  say('בודק מיקום...');
  navigator.geolocation.getCurrentPosition(function (p) {
    say('רושם...');
    api({ api: 'press', kind: k, lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) })
      .then(function (r) { busy(false); say(r.msg, r.bad); show(r.status); })
      .catch(function (e) { busy(false); say('שגיאה: ' + e.message, true); });
  }, function (e) {
    busy(false);
    say(e.code === 1 ? 'צריך לאשר מיקום. פתח את הגדרות הטלפון, אשר מיקום, ונסה שוב.' : 'לא הצלחתי לקבל מיקום. נסה שוב.', true);
  }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
}

// ---------- מכונות, מכירות, התראות ----------
function cls(st) { return st === 'תקין' ? 'ok' : st === 'תקלה' ? 'bad' : st === 'לא מחובר' ? 'off' : ''; }
function crates(c) {
  var m = String(c || '').match(/([0-9]+)[^0-9]+([0-9]+)/);
  if (!m || !+m[2]) return null;
  return Math.max(0, (+m[2] - +m[1]) / +m[2] * FULL);
}
function money(n) { return Math.round(n).toLocaleString('en-US'); }
function loadData() {
  return api({ api: 'data' }).then(draw).catch(function (e) { toast('שגיאה בטעינה: ' + e.message); });
}
// ---------- קווים ----------
function myLine() { return localStorage.getItem('go2go_line') || ''; }
function pickLine(l) { localStorage.setItem('go2go_line', l); if (data) draw(data); }
function linesOf(x) { return String(x.line || '').split(',').map(function (s) { return s.trim(); }).filter(String); }
function inLine(x) { var l = myLine(); return !l || (l === '-' ? !x.line : linesOf(x).indexOf(l) >= 0); }
function chips(d) {
  var lines = d.lines || [], l = myLine();
  if (l && l !== '-' && lines.indexOf(l) < 0) { l = ''; localStorage.removeItem('go2go_line'); }
  var noLine = d.machines.some(function (m) { return !m.line; });
  var list = [['', 'כל המכונות']].concat(lines.map(function (x) { return [x, x]; }));
  if (noLine && role === 'admin') list.push(['-', 'בלי קו']);
  $('chips').innerHTML = list.map(function (c) {
    return '<button class="chip' + (c[0] === l ? ' on' : '') + '" onclick="pickLine(\'' + esc(c[0]) + '\')">' + esc(c[1]) + '</button>';
  }).join('');
}
var editing = '';
function editM(name) { editing = editing === name ? '' : name; draw(data); }
function saveM(i) {
  var m = data.machines[i];
  var he = $('e-he').value, line = [].slice.call(document.querySelectorAll('.e-ln:checked')).map(function (c) { return c.value; }).join(','), addr = $('e-addr').value, notes = $('e-notes').value;
  toast('שומר...');
  api({ api: 'setm', m: m.name, he: he, line: line, addr: addr, notes: notes }).then(function (r) { editing = ''; toast('✅ נשמר'); draw(r.data); })
    .catch(function (e) { toast('שגיאה: ' + e.message); });
}
function editBox(m, i) {
  var mine = linesOf(m);
  var opts = (data.lines || []).map(function (l) {
    return '<label class="lnck"><input type="checkbox" class="e-ln" value="' + esc(l) + '"' + (mine.indexOf(l) >= 0 ? ' checked' : '') + '> ' + esc(l) + '</label>';
  }).join('');
  return '<div class="edit"><div class="small">שם במערכת: ' + esc(m.name) + '</div>' +
    '<label>שם בעברית</label><input id="e-he" value="' + esc(m.he === m.name ? '' : m.he) + '" placeholder="למשל: חולון סיירים">' +
    '<label>קווים (אפשר לסמן כמה)</label>' + opts +
    '<label>כתובת (לוויז)</label><input id="e-addr" value="' + esc(m.addr || '') + '" placeholder="למשל: הסיירים 5, חולון">' +
    '<label>הערות למקום</label><textarea id="e-notes" rows="4" placeholder="למשל: זבל זורקים בפח הירוק ליד החניה. מפתח אצל השומר.">' + esc(m.notes || '') + '</textarea>' +
    '<button class="btn" onclick="saveM(' + i + ')">שמירה</button>' +
    '<label style="margin-top:14px">אנשי קשר במקום</label>' +
    (m.contacts || []).map(function (c) {
      return '<div class="crow">' + esc(c.name) + (c.role ? ' · ' + esc(c.role) : '') + ' · ' + esc(c.phone) +
        ' <button class="eb" onclick="delContact(\'' + esc(m.name) + '\',\'' + esc(c.row) + '\')">🗑️</button></div>';
    }).join('') +
    '<input id="c-name" placeholder="שם"><input id="c-role" placeholder="תפקיד (למשל: מנהל אחזקה)"><input id="c-phone" type="tel" placeholder="טלפון">' +
    '<button class="btn grey" onclick="addContact(' + i + ')">➕ הוספת איש קשר</button></div>';
}
function addContact(i) {
  var m = data.machines[i];
  toast('שומר...');
  api({ api: 'contact', m: m.name, name: $('c-name').value, role: $('c-role').value, phone: $('c-phone').value })
    .then(function (r) { toast(r.msg); draw(r.data); }).catch(function (e) { toast('שגיאה: ' + e.message); });
}
function delContact(name, row) {
  if (!confirm('למחוק את איש הקשר?')) return;
  api({ api: 'contact', m: name, del: row }).then(function (r) { toast('נמחק'); draw(r.data); }).catch(function (e) { toast('שגיאה: ' + e.message); });
}
function waNum(p) { p = String(p).replace(/[^0-9]/g, ''); return p.charAt(0) === '0' ? '972' + p.slice(1) : p; }
function contactsLine(x) {
  if (!x.contacts || !x.contacts.length) return '';
  return '<div class="contacts">' + x.contacts.map(function (c) {
    return '<div class="crow">👤 ' + esc(c.name) + (c.role ? ' · ' + esc(c.role) : '') +
      ' <a class="cbtn" href="tel:' + esc(c.phone) + '">📞</a><a class="cbtn" href="https://api.whatsapp.com/send?phone=' + waNum(c.phone) + '" target="_blank">💬</a></div>';
  }).join('') + '</div>';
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
// ---------- צילום תקלה ----------
var photoBtn = null;
function takePhoto(b) {
  photoBtn = b;
  var inp = $('photo-in');
  if (!inp) {
    inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', 'environment');
    inp.id = 'photo-in'; inp.style.display = 'none'; inp.onchange = sendPhoto; document.body.appendChild(inp);
  }
  inp.value = ''; inp.click();
}
function sendPhoto() {
  var f = this.files && this.files[0], b = photoBtn;
  if (!f || !b) return;
  var who = localStorage.getItem('go2go_name') || prompt('מה השם שלך?', '') || '';
  who = who.trim(); if (who) localStorage.setItem('go2go_name', who);
  var note = prompt('מה רואים בתמונה? (כמה מילים, אפשר גם להשאיר ריק)', '') || '';
  var old = b.innerHTML; b.disabled = true; b.innerHTML = 'שולח תמונה...';
  var img = new Image();
  img.onload = function () {
    var s = Math.min(1, 1400 / Math.max(img.width, img.height));
    var c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(img.src);
    fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({
      api: 'photo', code: code, m: b.getAttribute('data-m'), fault: b.getAttribute('data-f'), who: who, note: note, img: c.toDataURL('image/jpeg', 0.75) }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j.error) throw new Error(j.error); toast(j.msg); })
      .catch(function (e) { toast('שגיאה בשליחת התמונה: ' + e.message); })
      .then(function () { b.disabled = false; b.innerHTML = old; });
  };
  img.onerror = function () { toast('לא הצלחתי לקרוא את התמונה'); b.disabled = false; b.innerHTML = old; };
  img.src = URL.createObjectURL(f);
}

// ---------- דף מכונה ----------
function wazeUrl(x) { return 'https://waze.com/ul?q=' + encodeURIComponent(x.addr || x.he || x.name) + '&navigate=yes'; }
function infoLines(x, d) {
  var off = x.state === 'לא מחובר';
  var n = off ? NaN : parseInt(x.cups, 10), low = !isNaN(n) && n <= 10, k = off ? null : crates(x.cups);
  return '<div class="cups' + (low ? ' low' : '') + '">' + (x.cups && !off ? '🥤 ' + esc(x.cups) + ' כוסות' : 'כוסות: לא ידוע') + (low ? ' · מעט כוסות!' : '') + '</div>' +
    (off ? '<div class="state" style="color:#dc2626;font-weight:bold">🔴 לא מחוברת' + (x.detail ? ' · ' + esc(x.detail) : '') + '</div>' : '') +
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
    // מצב עבודה
    '<div class="rows">' +
    (cleanLate || dd >= mx - 1 ? '<div class="r"><span>🧽 ניקוי יסודי</span><b class="' + (cleanLate ? 'red' : '') + '">' + cleanTxt + (cleanLate ? ' · צריך לנקות' : '') + '</b></div>' : '') +
    '<div class="r"><span>📦 מילוי אחרון</span><b>' + rfTxt + '</b></div></div>' +
    // תקלות
    sec('⚠️ תקלות במכונה', faults.map(function (f) {
      return '<div class="fault"><div><b>' + esc(f.text) + '</b><div class="small">' + (f.since ? 'מאז ' + esc(f.since) : '') + '</div></div>' +
        '<button class="sbtn" data-id="' + esc(f.id) + '" data-m="' + he + '" onclick="clr(this)">ניקוי תקלה</button></div>';
    }).join('') || '<div class="okbox">✅ אין תקלות פעילות כרגע</div>') +
    sec('💳 תקלות בנאייקס', '<div class="okbox grey">עוד לא מחובר. יעבוד אחרי שנכניס את המפתח של נאייקס.</div>') +
    // כפתורי פעולה גדולים
    sec('מה עשית במכונה?', '<div class="grid">' +
      '<button class="act" data-m="' + esc(x.name) + '" data-he="' + he + '" onclick="doClean(this)"><i>🧽</i>עשיתי ניקוי יסודי</button>' +
      (rf && !rf.who ? '<button class="act" data-m="' + esc(x.name) + '" onclick="claimRefill(this)"><i>📦</i>אני מילאתי</button>' : '') +
      '</div>') +
    // הערות
    sec('📝 הערות למקום', x.notes ? '<div class="notes">' + esc(x.notes).replace(/\n/g, '<br>') + '</div>'
      : '<div class="none">' + (role === 'admin' ? 'אין עדיין. אפשר לכתוב דרך "עריכה" למעלה.' : 'אין הערות.') + '</div>') +
    // אנשי קשר
    sec('👤 אנשי קשר', contactsLine(x) || '<div class="none">אין עדיין.</div>') +
    (x.zid ? sec('🔄 המכונה תקועה?', (x.rebootLock
      ? '<button class="btn rb" disabled>🔄 ריבוט נעול עוד ' + x.rebootLock + ' דקות</button>' +
        '<div class="small" style="text-align:center">הרגע נעשה ריבוט. מחכים שהמכונה תעלה.</div>'
      : '<button class="btn rb" onclick="reboot(\'' + esc(x.zid) + '\',\'' + he + '\')">🔄 ריבוט למכונה</button>' +
        '<div class="small" style="text-align:center">המערכת עושה ריבוט לבד בתקלה. ידני רק אם הגיעה הודעה שלא הסתדר.</div>')) : '') +
    '</div>';
  box.innerHTML = h; box.style.display = 'block';
}

function draw(d) {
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
    if (k != null) total += k;
    var nf = d.faults.filter(function (f) { return f.machine === x.name; }).length;
    return '<div class="card tap ' + cls(x.state) + '" onclick="showM(' + i + ')">' +
      '<div class="row"><div class="name">' + esc(x.he || x.name) + '</div>' +
      '<a class="wz" href="' + wazeUrl(x) + '" target="_blank" onclick="event.stopPropagation()">🚗 וויז</a></div>' +
      (x.line && !myLine() ? '<span class="line">' + esc(linesOf(x).join(' · ')) + '</span>' : '') +
      infoLines(x, d) +
      (nf ? '<div class="state" style="color:#dc2626;font-weight:bold">⚠️ ' + nf + ' תקלות פתוחות</div>' : '') +
      '<div class="go">לפרטים ופעולות ›</div>' +
      '</div>';
  }).join('') || '<div class="sub">אין מכונות בקו הזה.</div>';
  var ln = myLine() && myLine() !== '-' ? ' ל' + myLine() : '';
  // סיכום ארגזים לכל קו (כשמוצגות כל המכונות)
  var per = {};
  if (!myLine()) d.machines.forEach(function (x) {
    if (x.state === 'לא מחובר') return;
    var k2 = crates(x.cups); if (k2 == null) return;
    (linesOf(x).length ? linesOf(x) : ['בלי קו']).forEach(function (key) { per[key] = (per[key] || 0) + k2; });
  });
  var perTxt = Object.keys(per).length > 1 ? '<div class="perline">' + Object.keys(per).map(function (l) {
    return '<span>' + esc(l) + ': <b>' + Math.ceil(per[l] * WASTE) + '</b></span>';
  }).join('') + '</div>' : '';
  $('buy').innerHTML = shown.length ? '<div class="buybox">🍊 סה״כ להביא' + esc(ln) + ': <b>' + Math.ceil(total * WASTE) + ' ארגזים</b>' + perTxt + '</div>' : '';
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
  if (d.alerts && d.alerts.length) cfg('seen', d.alerts[0].id);
}
// ---------- ניקוי יסודי (חובה פעם בשבוע) ----------
function cleanLine(x, max) {
  var dd = x.cleanDays, late = dd == null || dd >= max;
  if (!late && dd < max - 1) return ''; // ברשימה: מופיע רק כשמתקרב מועד הניקוי
  var txt = dd == null ? 'עוד לא נרשם ניקוי יסודי'
    : 'ניקוי יסודי אחרון: ' + (dd === 0 ? 'היום' : dd === 1 ? 'אתמול' : 'לפני ' + dd + ' ימים') + ' · ' + esc(x.cleanWho);
  return '<div class="clean' + (late ? ' late' : '') + '">🧽 ' + txt + (late ? ' · צריך לנקות!' : '') + '</div>';
}
// פעולות במכונה: מופיעות רק אחרי לחיצה על "פעולות"
var opened = '';
function openM(name) { opened = opened === name ? '' : name; draw(data); }
function actions(x) {
  var a = '<div class="acts">';
  if (x.refill && !x.refill.who) a += '<button class="btn me2" data-m="' + esc(x.name) + '" onclick="claimRefill(this)">📦 אני מילאתי את המכונה</button>';
  a += '<button class="btn cb" data-m="' + esc(x.name) + '" data-he="' + esc(x.he || x.name) + '" onclick="doClean(this)">✅ סיימתי ניקוי יסודי</button>';
  a += '<button class="btn pb" data-m="' + esc(x.name) + '" data-he="' + esc(x.he || x.name) + '" data-f="" onclick="takePhoto(this)">📸 דיווח על בעיה בתמונה</button>' +
    '<div class="small">כשרואים בעיה שהמערכת לא מזהה: נזק, לכלוך, נזילה, מדבקה קרועה. התמונה נשלחת לשותפים.</div>';
  return a + '</div>';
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
  if (!confirm('לעשות ריבוט למכונה ' + name + '?\nהמכונה תכבה ותדלק מחדש, וזה לוקח כמה דקות.')) return;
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
  $('n-lead').style.display = role === 'admin' ? '' : 'none';
  var q = new URLSearchParams(location.search).get('tab');
  var t = q || localStorage.getItem('go2go_tab') || 'mac';
  if ((t === 'sales' || t === 'lead') && role !== 'admin') t = 'mac';
  tab(t);
  if (t === 'att') loadData();
  pushBar();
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
  q.api = 'lead';
  api(q).then(function (r) { toast(r.msg); $('l-name').value = ''; $('l-place').value = ''; $('l-email').value = ''; $('l-phone').value = ''; preview(); })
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
  q.api = 'leadlog';
  api(q).catch(function () {});
  window.location.href = url;
}
