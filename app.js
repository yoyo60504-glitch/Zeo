'use strict';
const $ = id => document.getElementById(id);
const KEY = 'podium.v1';
const BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');

let db = { decks: [], cur: null, code: null, client: hex(8), size: 26, timer: { from: 0, acc: 0 }, pick: {} };
try { db = Object.assign(db, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch {}
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch { toast('手機空間不足，沒有存進去'); return false; } }

let link = null, page = 1, shown = null, pages = {}, editing = null, pull = null, warned = 0;

/* ---------- 講稿 ---------- */
const MARK = /^\s*(?:#+\s*(\d{1,3})|第\s*(\d{1,3})\s*頁|[Pp]\.?\s*(\d{1,3}))(?:$|[\s:：、.|｜-]+(.*)$)/;
function parse(body) {
  const out = {}; let n = 0;
  const lines = body.replace(/\r\n?/g, '\n').split('\n'), marked = lines.some(l => MARK.test(l));
  const at = i => out[i] || (out[i] = { title: '', text: '' });
  for (const l of lines) {
    const m = marked && l.match(MARK);
    if (m) { n = +(m[1] || m[2] || m[3]) || 1; const p = at(n); if (m[4]) p.title = m[4].trim(); }
    else if (!marked && /^\s*-{3,}\s*$/.test(l)) { n = (n || 1) + 1; at(n); }
    else if (n || l.trim()) { n = n || 1; at(n).text += l + '\n'; }
  }
  for (const k in out) out[k].text = out[k].text.trim();
  return out;
}
const deck = () => db.decks.find(d => d.id === db.cur) || null;
const st = () => (link && link.pc && link.state) || null;
function total() { const s = st(), last = Math.max(0, ...Object.keys(pages).map(Number)); return s && s.total ? s.total : last || 1; }
function loadDeck() { const d = deck(); pages = d ? parse(d.body) : {}; shown = null; }

/* ---------- 畫面 ---------- */
function draw() {
  const d = deck(), s = st(), run = !!(s && s.run), t = total();
  if (page > t) page = t;
  $('deckName').textContent = d ? d.name : '講稿';
  $('page').textContent = page; $('total').textContent = t;
  $('done').style.width = page / t * 100 + '%';

  const c = !db.code ? ['未配對', ''] : !link || !link.network ? ['離線翻稿', 'bad'] : !link.pc ? ['找不到電腦', 'bad']
    : !s || !s.app ? ['PowerPoint 沒開', 'bad'] : !s.file ? ['沒有開啟簡報', 'bad'] : !run ? ['電腦待命', 'ok'] : s.done ? ['放映結束', 'ok'] : ['放映中', 'ok'];
  if ($('conn').textContent !== c[0]) $('conn').textContent = c[0];
  $('openPair').className = 'conn ' + c[1];

  const canStart = s && s.file && !run;
  $('next').textContent = canStart ? '開始放映' : s && s.black ? '恢復畫面' : s ? '下一步' : '下一頁稿';
  $('prev').textContent = s ? '上一步' : '上一頁稿';
  $('prev').disabled = !!canStart;
  $('black').disabled = !run; $('black').classList.toggle('on', !!(s && s.black)); $('black').textContent = s && s.black ? '黑畫面中' : '黑畫面';

  const key = (d ? d.id + d.at : '-') + '|' + page + '|' + t;
  if (key !== shown) {
    shown = key;
    const p = pages[page] || { title: '', text: '' }, nx = pages[page + 1];
    $('empty').hidden = !!d; $('title').hidden = $('text').hidden = !d;
    $('title').textContent = p.title;
    $('text').textContent = p.text || (d && d.src ? '這一頁沒有寫備忘稿' : '這一頁沒有講稿'); $('text').className = p.text ? '' : 'none';
    $('upnext').textContent = !d ? '' : page >= t ? '這是最後一頁' : '下一頁：' + (nx && (nx.title || nx.text.split('\n')[0].slice(0, 30)) || '沒有講稿');
    $('scroll').scrollTop = 0;
  }
  drawTime();
  drawPairState();
}
const elapsed = () => db.timer.acc + (db.timer.from ? Date.now() - db.timer.from : 0);
function drawTime() {
  const min = (deck() || {}).min || 15, e = elapsed(), left = min * 60 - Math.floor(e / 1000), a = Math.abs(left);
  $('clock').textContent = (left < 0 ? '+' : '') + Math.floor(a / 60) + ':' + String(a % 60).padStart(2, '0');
  $('timer').className = 'time' + (!db.timer.from ? ' idle' : left < 0 ? ' over' : left <= 180 ? ' warn' : '');
  $('clockNote').textContent = !db.timer.from ? (e ? '暫停中' : '點一下開始') : left < 0 ? '超過時間' : '剩餘';
  $('reset').hidden = !!db.timer.from || !e;
  $('tick').style.left = Math.min(100, e / (min * 600)) + '%';
  if (db.timer.from) {
    const lv = left <= 0 ? 3 : left <= 60 ? 2 : left <= 180 ? 1 : 0;
    if (lv > warned && navigator.vibrate) navigator.vibrate(Array(lv * 2 - 1).fill(180));
    warned = lv;
  }
}
let toastT; function toast(t) { $('toast').textContent = t; $('toast').className = 'on'; clearTimeout(toastT); toastT = setTimeout(() => $('toast').className = '', 2400); }
const buzz = () => navigator.vibrate && navigator.vibrate(12);

/* ---------- 遙控 ---------- */
async function send(a, extra) { if (!await link.cmd(a, extra)) toast('沒送出去，網路斷了'); }
function step(dir) {
  buzz(); awake();
  const s = st();
  if (!s) { page = Math.min(total(), Math.max(1, page + dir)); return draw(); } // 沒連上電腦：只翻手機的稿
  if (!s.file) return toast('電腦上還沒開啟簡報');
  if (!s.run) { if (dir > 0) send('start'); return; }
  if (s.done && dir > 0) return toast('已經放映完了');
  send(dir > 0 ? 'next' : 'prev');
}
function go(n) { const s = st(); if (s && s.run) send('goto', { p: n }); else { page = n; draw(); } }

function connect() {
  if (link) link.stop();
  link = null;
  let list = BROKERS; try { list = JSON.parse(localStorage.getItem('podium.brokers')) || BROKERS; } catch {}
  if (db.code) link = new PcLink(db.code, db.client, list, fresh => {
    if (fresh && link && link.state.run) page = link.state.i || page;
    if (fresh) autoSync();
    draw();
  }, gotNote);
  draw();
}
function pairWith(raw) {
  const m = String(raw).match(/#k=([^&\s]+)/), c = cleanCode(m ? m[1] : raw);
  if (!c) return false;
  db.code = c; save(); connect(); toast('已配對，正在找電腦'); return true;
}

/* ---------- 簡報備忘稿：自動偵測與載入 ---------- */
// 剛連上、換了簡報、頁數變了、開始放映，這四種時候會自動對一次。
// 在手機上改過的稿（edited），或你替這份簡報另外選的稿（pick），都不會被蓋掉。
let synced = { key: '', run: false };
function autoSync() {
  const s = st(); if (!s || !s.file || pull) return;
  const key = [s.s, s.name, s.total].join('|');
  const due = key !== synced.key || (s.run && !synced.run), sameFile = key === synced.key;
  synced = { key, run: s.run }; if (!due) return;
  const own = db.decks.find(d => d.id === db.pick[s.name]) || db.decks.find(d => d.src === s.name && d.edited);
  if (own && (!own.src || own.edited)) { if (!sameFile && db.cur !== own.id) { db.cur = own.id; save(); loadDeck(); } return; }
  startPull(true);
}
function pullSay(t, end) { $('pullMsg').textContent = t; if (end && !$('lib').open) toast(t); }
function startPull(auto) {
  const s = st();
  if (!s || !s.file) { $('pullMsg').textContent = !db.code ? '要先配對電腦。' : '電腦上要先打開簡報神器和簡報。'; return; }
  if (pull) clearInterval(pull.timer);
  pull = { r: hex(4), src: s.name, name: s.name.replace(/\.[^.]+$/, ''), auto: auto === true, got: {}, total: s.total, tries: 0, last: Date.now() };
  pull.timer = setInterval(() => {
    if (Date.now() - pull.last < 4000) return;
    if (++pull.tries > 4) { clearInterval(pull.timer); pull = null; pullSay('備忘稿沒有抓完，請到講稿裡重新抓一次', true); return; }
    const miss = []; for (let i = 1; i <= pull.total; i++) if (!pull.got[i]) miss.push(i);
    pull.last = Date.now(); link && link.cmd('notes', { r: pull.r, only: miss });
  }, 500);
  pullSay('讀取中…');
  link.cmd('notes', { r: pull.r });
}
function gotNote(m) {
  if (!pull || m.r !== pull.r || !m.i) return;
  pull.total = m.total; pull.got[m.i] = m; pull.last = Date.now(); pull.tries = 0;
  const n = Object.keys(pull.got).length;
  pullSay(`讀取中 ${n} / ${pull.total}`);
  if (n < pull.total) return;
  clearInterval(pull.timer);
  const job = pull; pull = null;
  let body = '', has = 0;
  for (let i = 1; i <= job.total; i++) { const g = job.got[i]; if (g.text) has++; body += `# ${i} ${g.title}`.trim() + '\n' + (g.text ? g.text + '\n' : '') + '\n'; }
  body = body.trim();
  const cur = deck();
  if (job.auto && !has && cur && !cur.src) return pullSay('這份簡報沒有寫備忘稿，先用目前的講稿', true);
  let d = db.decks.find(x => x.src === job.src && !x.edited);
  const isNew = !d, changed = isNew || d.body !== body;
  if (isNew) {
    let name = job.name, k = 2; while (db.decks.some(x => x.name === name)) name = `${job.name}（${k++}）`;
    d = { id: hex(6), name, min: cur ? cur.min : 15, src: job.src }; db.decks.unshift(d);
  }
  if (changed) { d.body = body; d.at = Date.now(); }
  const moved = db.cur !== d.id;
  db.cur = d.id; if (!job.auto) db.pick[job.src] = d.id;
  if (!save()) return;
  if (changed || moved) loadDeck();
  if ($('lib').open) drawDecks();
  pullSay(!has ? '這份簡報沒有寫備忘稿，只載入了標題' : isNew ? `已載入講稿，${has} 頁有內容` : changed ? '講稿已更新成簡報最新的備忘稿' : '講稿已經是最新的', isNew || changed || !job.auto);
  draw();
}

/* ---------- 講稿庫 ---------- */
function drawDecks() {
  $('decks').replaceChildren(...db.decks.map(d => {
    const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('small'), e = document.createElement('button');
    if (d.id === db.cur) li.className = 'cur';
    b.className = 'pick'; n.textContent = d.name; s.textContent = `${Object.keys(parse(d.body)).length} 頁，${d.min} 分鐘`; b.append(n, s);
    b.onclick = () => { db.cur = d.id; choose(d); if (!st() || !st().run) page = 1; save(); loadDeck(); $('lib').close(); draw(); };
    e.textContent = '編輯'; e.onclick = () => openEdit(d);
    li.append(b, e); return li;
  }));
}
const choose = d => { const s = st(); if (s && s.file) db.pick[s.name] = d.id; }; // 記住這份簡報要配哪份稿
function openEdit(d) {
  editing = d; $('eName').value = d ? d.name : ''; $('eMin').value = d ? d.min : 15; $('eBody').value = d ? d.body : '';
  $('eDel').hidden = !d; $('edit').showModal();
}
$('editForm').onsubmit = ev => {
  ev.preventDefault();
  const v = { name: $('eName').value.trim() || '未命名講稿', min: Math.min(180, Math.max(1, Math.round(+$('eMin').value) || 15)), body: $('eBody').value, at: Date.now() };
  if (editing) { if (editing.body !== v.body) v.edited = true; Object.assign(editing, v); } else { const d = { id: hex(6), ...v }; db.decks.unshift(d); db.cur = d.id; choose(d); if (!st()) page = 1; }
  if (save()) $('edit').close();
  loadDeck(); drawDecks(); draw();
};
$('eDel').onclick = () => {
  if (!confirm(`刪除「${editing.name}」？刪掉就找不回來了。`)) return;
  db.decks = db.decks.filter(d => d !== editing); if (db.cur === editing.id) db.cur = db.decks[0] ? db.decks[0].id : null;
  save(); loadDeck(); $('edit').close(); drawDecks(); draw();
};

/* ---------- 掃描 ---------- */
let stream = null;
function stopCam() { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('cam').hidden = true; $('scan').textContent = '掃描配對'; }
async function scan() {
  if (stream) return stopCam();
  try {
    if (!window.jsQR) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'jsQR.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } });
  } catch { return toast('相機打不開，請允許相機權限，或改輸入 16 碼'); }
  if (!$('pair').open) return stopCam();
  const v = $('cam'), cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
  v.srcObject = stream; v.hidden = false; $('scan').textContent = '停止掃描'; await v.play().catch(() => {});
  (function look() {
    if (!stream) return;
    if (v.videoWidth) {
      const k = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight)); cv.width = v.videoWidth * k; cv.height = v.videoHeight * k;
      g.drawImage(v, 0, 0, cv.width, cv.height);
      const r = jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
      if (r && pairWith(r.data)) { buzz(); stopCam(); $('pair').close(); return; }
    }
    setTimeout(look, 120);
  })();
}
function drawPairState() {
  $('unpair').hidden = !db.code;
  $('pairState').textContent = !db.code ? '在電腦打開簡報神器程式，掃描視窗上的 QR 碼。' : !link || !link.network ? '已配對，但手機連不到網路。講稿照樣能看。'
    : link.pc ? '已連上電腦。' : '已配對，但電腦沒有回應。請確認電腦上的簡報神器程式開著，而且配對碼相同。';
}

/* ---------- 綁定 ---------- */
let lock = null;
async function awake() { if (lock || !navigator.wakeLock || document.hidden) return; try { lock = await navigator.wakeLock.request('screen'); lock.onrelease = () => lock = null; } catch {} }
$('next').onclick = () => step(1); $('prev').onclick = () => step(-1);
$('black').onclick = () => { buzz(); send('black'); };
$('timer').onclick = () => { buzz(); awake(); const t = db.timer; if (t.from) { t.acc += Date.now() - t.from; t.from = 0; } else { t.from = Date.now(); } save(); drawTime(); };
$('reset').onclick = () => { db.timer = { from: 0, acc: 0 }; warned = 0; save(); drawTime(); };
const size = n => { db.size = Math.min(48, Math.max(18, db.size + n)); document.documentElement.style.setProperty('--size', db.size + 'px'); save(); };
$('bigger').onclick = () => size(2); $('smaller').onclick = () => size(-2);
$('openLib').onclick = () => { $('pullMsg').textContent = ''; drawDecks(); $('lib').showModal(); };
$('newDeck').onclick = $('emptyNew').onclick = () => openEdit(null);
$('pull').onclick = () => startPull(); $('emptyPull').onclick = () => { $('openLib').onclick(); startPull(); };
$('jump').onclick = $('openPages').onclick = () => {
  const t = total();
  $('pageList').replaceChildren(...Array.from({ length: t }, (_, k) => {
    const i = k + 1, li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), p = pages[i] || {};
    n.textContent = i; b.append(n, p.title || (p.text || '').split('\n')[0].slice(0, 30) || '（沒有講稿）'); if (i === page) b.className = 'cur';
    b.onclick = () => { $('pages').close(); buzz(); go(i); }; li.append(b); return li;
  }));
  $('pages').showModal(); const c = $('pageList').querySelector('.cur'); if (c) c.scrollIntoView({ block: 'center' });
};
$('openPair').onclick = () => { drawPairState(); $('codeIn').value = ''; $('pair').showModal(); };
$('scan').onclick = scan; $('pair').addEventListener('close', stopCam);
$('codeOk').onclick = () => pairWith($('codeIn').value) ? $('pair').close() : toast('配對碼不對，應該是 16 個英文或數字');
$('unpair').onclick = () => { db.code = null; save(); connect(); };
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
addEventListener('keydown', e => { if (document.querySelector('dialog[open]')) return; if (e.key === 'ArrowRight' || e.key === 'PageDown') step(1); if (e.key === 'ArrowLeft' || e.key === 'PageUp') step(-1); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { link && link.wake(); awake(); draw(); } });
addEventListener('online', () => link && link.wake());
function fromHash() { if (!location.hash.includes('k=')) return false; const ok = pairWith(location.hash); history.replaceState(null, '', location.pathname); if (!ok) toast('這個 QR 碼不能用來配對'); return ok; }
addEventListener('hashchange', fromHash);

size(0); loadDeck(); if (!fromHash()) connect();
setInterval(drawTime, 500);
if ('serviceWorker' in navigator) {
  const had = navigator.serviceWorker.controller; // 有新版就自動換上；放映中或編輯中不打斷
  navigator.serviceWorker.addEventListener('controllerchange', () => { const s = st(); if (had && !(s && s.run) && !document.querySelector('dialog[open]')) location.reload(); });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
