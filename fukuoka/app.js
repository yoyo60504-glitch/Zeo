'use strict';
const $ = id => document.getElementById(id);
const h = (tag, a, ...c) => { const e = document.createElement(tag); for (const k in a || {}) { if (a[k] == null || a[k] === false) continue; if (k.startsWith('on')) e[k] = a[k]; else if (k === 'class') e.className = a[k]; else e.setAttribute(k, a[k] === true ? '' : a[k]); } e.append(...c.flat().filter(x => x != null && x !== false)); return e; };
const KEY = 'fukuoka.v1';
let db = { start: '', plan: null, done: {}, check: {}, extra: [], spend: [], people: 2, budget: 0, rate: 0.2036, rateAt: '2026-12-31', rateMine: false, wx: null, memo: '' };
try { db = Object.assign(db, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { toast('手機空間不足，沒有存進去'); } };
const plan = () => db.plan || (db.plan = JSON.parse(JSON.stringify(PLAN.map(d => ({ t: d.t, w: d.w, s: d.s.map((x, i) => ({ id: x[0] + x[1], time: x[0], name: x[1], note: x[2], place: x[3], yen: x[4] })) })))));
const place = id => PLACES.find(p => p.id === id);
const yen = n => Math.round(n).toLocaleString('en-US') + ' 円', twd = n => '約 NT$' + Math.round(n * db.rate).toLocaleString('en-US');
let tt; function toast(t) { ($('dlg').open ? $('dlg') : document.body).append($('toast')); $('toast').textContent = t; $('toast').className = 'on'; clearTimeout(tt); tt = setTimeout(() => $('toast').className = '', 2600); }
// 日本時間
const jst = (d = new Date()) => { const j = new Date(d.getTime() + 9 * 3600e3); return { date: j.toISOString().slice(0, 10), min: j.getUTCHours() * 60 + j.getUTCMinutes(), wd: j.getUTCDay() }; };
const addDay = (s, n) => new Date(Date.parse(s + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10);
const WD = '日一二三四五六', md = s => `${+s.slice(5, 7)}/${+s.slice(8)}（${WD[new Date(s + 'T00:00Z').getUTCDay()]}）`;
const gmap = p => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.jp + ' 福岡');
const groute = p => 'https://www.google.com/maps/dir/?api=1&travelmode=transit&destination=' + encodeURIComponent(p.jp + ' 福岡');
const ext = (t, u, c) => h('a', { class: 'btn ' + (c || ''), href: u, target: '_blank', rel: 'noopener' }, t);
function pop(title, ...body) { $('dbox').replaceChildren(h('div', { class: 'dh' }, h('h2', {}, title), h('button', { onclick: () => $('dlg').close() }, '關閉')), ...body.flat().filter(Boolean)); if (!$('dlg').open) $('dlg').showModal(); $('dlg').scrollTop = 0; }
$('dlg').onclick = e => { if (e.target === $('dlg')) $('dlg').close(); };

/* ---------- 分頁 ---------- */
const TABS = [['plan', '行程', '<path d="M5 5h14v15H5zM5 9h14M9 3v4M15 3v4"/>'], ['map', '地圖', '<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.500-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>'], ['find', '美食景點', '<path d="M6 3v7a2 2 0 0 0 4 0V3M8 12v9M17 3c-2 1-3 4-3 7h3zM17 10v11"/>'], ['rail', '地鐵', '<rect x="6" y="3" width="12" height="14" rx="3"/><path d="M6 11h12M9 21l2-4M15 21l-2-4"/><path d="M9 14h.01M15 14h.01"/>'], ['tool', '工具', '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>']];
let tab = 'plan';
function go(t) {
  tab = t; for (const [k] of TABS) $('v-' + k).hidden = k !== t;
  $('title').textContent = TABS.find(x => x[0] === t)[1];
  [...$('nav').children].forEach((b, i) => { const on = TABS[i][0] === t; b.className = on ? 'on' : ''; b.setAttribute('aria-current', on ? 'page' : 'false'); });
  ({ plan: drawPlan, map: () => window.showMap && showMap(), find: drawFind, rail: drawRail, tool: drawTools })[t]();
}
TABS.forEach(([k, n, svg]) => { const b = h('button', { onclick: () => go(k) }); b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${svg}</svg>`; b.append(n); $('nav').append(b); });

/* ---------- 行程 ---------- */
let day = 0;
function today() { if (!db.start) return -1; const n = Math.round((Date.parse(jst().date) - Date.parse(db.start)) / 864e5); return n >= 0 && n < plan().length ? n : -1; }
function drawPlan() {
  const P = plan(), d = P[day] || P[day = 0];
  $('days').replaceChildren(...P.map((x, i) => h('button', { class: i === day ? 'on' : '', role: 'tab', 'aria-selected': String(i === day), onclick: () => { day = i; drawPlan(); } }, `第 ${i + 1} 天` + (db.start ? ' ' + md(addDay(db.start, i)) : ''))), h('button', { onclick: () => { P.push({ t: '自由活動', w: '', s: [] }); day = P.length - 1; save(); drawPlan(); } }, '＋ 加一天'));
  const sum = d.s.reduce((a, s) => a + (+s.yen || 0), 0);
  $('dayhead').replaceChildren(h('h2', {}, d.t), h('p', { class: 'sub', style: 'margin:0' }, d.w), h('p', { style: 'margin:4px 0 0' }, h('span', { class: 'yen' }, '一人約 ' + yen(sum)), h('span', { class: 'sub' }, '，' + twd(sum) + '，不含購物住宿')),
    !db.start && h('div', { class: 'card', style: 'margin:12px 0 0' }, h('label', {}, '你哪一天出發？填了會顯示日期和天氣', h('input', { type: 'date', onchange: e => { db.start = e.target.value; save(); drawPlan(); } }))));
  $('stops').replaceChildren(...d.s.map((s, i) => {
    const p = place(s.place), k = day + '|' + s.id;
    return h('li', { class: db.done[k] ? 'done' : '' }, h('div', { class: 'tm' }, s.time), h('div', { class: 'stop' }, h('h3', {}, s.name), p && h('div', { class: 'jp', lang: 'ja' }, p.jp), s.note && h('p', {}, s.note), closed(p, day) && h('p', { class: 'yen' }, closed(p, day)), +s.yen > 0 && h('div', { class: 'yen' }, yen(s.yen)),
      h('div', { class: 'acts' }, h('button', { 'aria-pressed': String(!!db.done[k]), onclick: () => { db.done[k] = !db.done[k]; save(); drawPlan(); } }, db.done[k] ? '已完成' : '完成'), p && h('button', { onclick: () => showPlace(p) }, '詳細'), p && ext('導航', groute(p)), h('button', { onclick: () => editStop(i) }, '修改'))));
  }));
}
// 依星期提醒公休
const OFF = { karon: [2], rakusui: [2], artm: [1], yanagi: [0] };
function closed(p, i) { if (!p || !db.start || !OFF[p.id]) return ''; const s = addDay(db.start, i), w = new Date(s + 'T00:00Z').getUTCDay(); return OFF[p.id].includes(w) ? `這天是週${WD[w]}，${p.id === 'yanagi' ? '多半' : '通常'}公休，請調整順序` : ''; }
function editStop(i) {
  const d = plan()[day], s = i == null ? { id: 'u' + Date.now(), time: '', name: '', note: '', place: '', yen: 0 } : d.s[i];
  const f = { time: h('input', { value: s.time, placeholder: '14:30' }), name: h('input', { value: s.name }), note: h('textarea', { rows: 3 }, s.note), yen: h('input', { type: 'number', inputmode: 'numeric', value: s.yen || '' }), place: h('select', {}, h('option', { value: '' }, '不連結'), PLACES.map(p => h('option', { value: p.id, selected: p.id === s.place }, p.zh))) };
  f.place.onchange = () => { const p = place(f.place.value); if (p && !f.name.value) { f.name.value = p.zh; f.yen.value = p.cost || ''; } };
  const move = n => { const j = i + n; if (j < 0 || j >= d.s.length) return; [d.s[i], d.s[j]] = [d.s[j], d.s[i]]; i = j; save(); drawPlan(); toast(n < 0 ? '往前移了' : '往後移了'); };
  pop(i == null ? '加一個行程' : '修改行程', h('label', {}, '時間', f.time), h('label', {}, '連結餐廳或景點', f.place), h('label', {}, '名稱', f.name), h('label', {}, '備註', f.note), h('label', {}, '一人費用（日圓）', f.yen),
    i != null && h('div', { class: 'row' }, h('button', { onclick: () => move(-1) }, '往前移'), h('button', { onclick: () => move(1) }, '往後移'), h('button', { class: 'yen', onclick: () => { if (!confirm(`刪除「${s.name}」？`)) return; d.s.splice(i, 1); save(); $('dlg').close(); drawPlan(); } }, '刪除')),
    h('div', { class: 'row' }, h('button', { class: 'solid', onclick: () => { if (!f.name.value.trim()) return toast('請填名稱'); Object.assign(s, { time: f.time.value.trim(), name: f.name.value.trim(), note: f.note.value.trim(), yen: +f.yen.value || 0, place: f.place.value }); if (i == null) d.s.push(s); save(); $('dlg').close(); drawPlan(); } }, '儲存')));
}
$('addStop').onclick = () => editStop(null);
$('resetDay').onclick = () => { const src = PLAN[day]; if (!src) { if (confirm('刪除這一天？')) { plan().splice(day, 1); day = 0; save(); drawPlan(); } return; } if (!confirm('還原成原本的建議行程？這天的修改會不見。')) return; const keep = db.plan; db.plan = null; const fresh = plan()[day]; db.plan = keep; db.plan[day] = fresh; save(); drawPlan(); };

/* ---------- 天氣 ---------- */
const WMO = c => c === 0 ? '晴' : c <= 2 ? '晴時多雲' : c === 3 ? '陰' : c <= 48 ? '有霧' : c <= 57 ? '毛毛雨' : c <= 67 ? '雨' : c <= 77 ? '雪' : c <= 82 ? '陣雨' : c <= 86 ? '陣雪' : '雷雨';
const wear = (lo, hi) => hi < 10 ? '羽絨外套、圍巾、手套' : hi < 16 ? '厚外套加毛衣' : hi < 21 ? '薄外套加長袖' : hi < 26 ? '長袖或短袖加薄外套' : '短袖，注意防曬補水';
async function loadWx() {
  drawWx(); if (db.wx && Date.now() - db.wx.at < 30 * 6e4) return;
  try {
    const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=33.59&longitude=130.40&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunset&timezone=Asia%2FTokyo&forecast_days=10');
    const j = await r.json(); if (!j.daily) throw 0;
    db.wx = { at: Date.now(), now: [j.current.temperature_2m, j.current.apparent_temperature, WMO(j.current.weather_code), j.current.wind_speed_10m], d: j.daily.time.map((t, i) => [t, WMO(j.daily.weather_code[i]), j.daily.temperature_2m_max[i], j.daily.temperature_2m_min[i], j.daily.precipitation_probability_max[i], j.daily.sunset[i].slice(11)]) };
  } catch {
    try { // 備援：挪威氣象局
      const j = await (await fetch('https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=33.59&lon=130.40')).json(), T = j.properties.timeseries, by = {};
      const name = s => /thunder/.test(s) ? '雷雨' : /snow|sleet/.test(s) ? '雪' : /rain/.test(s) ? '雨' : /fog/.test(s) ? '有霧' : /clearsky/.test(s) ? '晴' : /fair|partly/.test(s) ? '晴時多雲' : '陰';
      for (const x of T) { const k = jst(new Date(x.time)), n = x.data.next_6_hours || x.data.next_1_hours, o = by[k.date] || (by[k.date] = { hi: -99, lo: 99, s: '', g: 99 }), t = x.data.instant.details.air_temperature; o.hi = Math.max(o.hi, t); o.lo = Math.min(o.lo, t); if (n && Math.abs(k.min - 780) < o.g) { o.g = Math.abs(k.min - 780); o.s = n.summary.symbol_code; } }
      const c = T[0].data; db.wx = { at: Date.now(), now: [c.instant.details.air_temperature, null, name((c.next_1_hours || c.next_6_hours).summary.symbol_code), c.instant.details.wind_speed * 3.6], d: Object.entries(by).slice(0, 9).map(([t, o]) => [t, name(o.s), o.hi, o.lo, null, '']) };
    } catch { return drawWx(); }
  }
  save(); drawWx();
}
function drawWx() {
  const w = db.wx, el = $('wx'); if (!w) return el.replaceChildren(h('span', {}, '福岡天氣讀取中。沒有網路時會顯示上次的資料。'));
  const old = Date.now() - w.at > 3 * 3600e3, t = w.d.find(x => x[0] === jst().date) || w.d[0];
  el.replaceChildren(h('b', { class: 'num' }, Math.round(w.now[0]) + '°'), h('span', {}, `福岡 ${w.now[2]}，${Math.round(t[3])}–${Math.round(t[2])}°` + (t[4] != null ? `，降雨 ${t[4]}%` : ''), h('br'), old ? '這是較早的資料，連上網會更新' : '穿著：' + wear(t[3], t[2])));
}
$('wx').onclick = () => { const w = db.wx; if (!w) return loadWx(); pop('福岡天氣', h('div', { class: 'card' }, h('div', { class: 'big', style: 'margin:0' }, Math.round(w.now[0]) + '°　' + w.now[2]), h('p', { class: 'sub', style: 'margin:0' }, (w.now[1] != null ? `體感 ${Math.round(w.now[1])}°，` : '') + `風速 ${Math.round(w.now[3])} km/h，更新於 ${new Date(w.at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`)),
  h('div', { class: 'card' }, w.d.map(x => { const n = db.start ? Math.round((Date.parse(x[0]) - Date.parse(db.start)) / 864e5) : -1; return h('div', { class: 'wd num' }, h('span', {}, md(x[0])), h('span', {}, x[1], n >= 0 && n < plan().length && h('b', { class: 'yen' }, `　第 ${n + 1} 天`), x[5] && h('div', { class: 'sub' }, '日落 ' + x[5])), h('span', { class: 'sub' }, x[4] == null ? '' : '雨 ' + x[4] + '%'), h('b', {}, Math.round(x[3]) + '–' + Math.round(x[2]) + '°')); })), h('p', { class: 'sub' }, '資料來源：Open-Meteo，備援為挪威氣象局。超過一週的預報僅供參考。')); };

/* ---------- 美食景點 ---------- */
let kind = 'food', tagF = '', near = false; window.here = null;
const dist = (a, b) => { const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r; return Math.hypot(x, y) * 6371000; };
const far = m => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km';
function drawFind() {
  $('kinds').replaceChildren(...[['food', '餐廳'], ['spot', '特色景點'], ['hidden', '隱藏景點']].map(([k, n]) => h('button', { class: k === kind ? 'on' : '', onclick: () => { kind = k; tagF = ''; drawFind(); } }, n)));
  const all = PLACES.filter(p => p.k === kind), tags = [...new Set(all.map(p => p.tag))];
  $('sort').replaceChildren(h('button', { class: near ? 'on' : '', onclick: () => { if (near) { near = false; return drawFind(); } locate(() => { near = true; drawFind(); }); } }, '離我最近'), ...tags.map(t => h('button', { class: t === tagF ? 'on' : '', onclick: () => { tagF = tagF === t ? '' : t; drawFind(); } }, t)));
  let L = all.filter(p => !tagF || p.tag === tagF); if (near && here) L = [...L].sort((a, b) => dist(here, a) - dist(here, b));
  $('list').replaceChildren(...L.map(p => h('button', { class: 'place', onclick: () => showPlace(p) }, h('div', { class: 'hdr' }, h('h3', {}, p.zh), here && h('span', { class: 'far' }, far(dist(here, p)))), h('div', { class: 'jp', lang: 'ja' }, p.jp), h('p', {}, p.d), h('p', { class: 'yen' }, p.price))));
}
function locate(ok) { if (!navigator.geolocation) return toast('這支手機沒有定位功能'); toast('定位中…'); navigator.geolocation.getCurrentPosition(p => { window.here = { lat: p.coords.latitude, lng: p.coords.longitude }; ok(); }, () => toast('抓不到位置，請允許定位'), { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }); }
function showPlace(p) {
  pop(p.zh, h('div', { class: 'jp', lang: 'ja', style: 'font-size:18px' }, p.jp), h('p', {}, p.d),
    h('div', { class: 'card' }, h('table', {}, [['花費', p.price], ['時間', p.hrs], ['車站', p.st]].map(r => h('tr', {}, h('td', { class: 'sub', style: 'width:4em' }, r[0]), h('td', { style: 'text-align:left;white-space:normal' }, r[1]))))),
    h('div', { class: 'pc' }, h('div', { class: 'g' }, h('h4', {}, '優點'), h('ul', {}, p.good.map(x => h('li', {}, x)))), h('div', { class: 'b' }, h('h4', {}, '缺點、注意'), h('ul', {}, p.bad.map(x => h('li', {}, x))))),
    p.menu && h('div', { class: 'card' }, h('h3', {}, '菜單'), h('p', { class: 'sub', style: 'margin:0' }, '點餐時直接指給店員看。點一道可以加進記帳。'), h('table', {}, p.menu.map(m => h('tr', { onclick: m[2] ? () => addSpend(m[2], p.zh + ' ' + m[1], '餐飲') : null }, h('td', {}, h('div', { lang: 'ja', style: 'font-weight:600' }, m[0]), h('div', { class: 'sub' }, m[1])), h('td', { class: 'num' }, m[2] ? yen(m[2]) : '看現場', m[2] ? h('div', { class: 'sub' }, twd(m[2])) : ''))))),
    h('div', { class: 'row' }, ext('導航過去', groute(p), 'solid'), ext('Google 最新評價', gmap(p))),
    h('div', { class: 'row' }, h('button', { onclick: () => { $('dlg').close(); go('map'); window.flyTo && flyTo(p); } }, '在地圖上看'), h('button', { onclick: () => { plan()[day].s.push({ id: 'u' + Date.now(), time: '', name: p.zh, note: '', place: p.id, yen: p.cost }); save(); toast(`已加到第 ${day + 1} 天`); } }, `加到第 ${day + 1} 天`), h('button', { onclick: () => bigText(p.jp, p.zh) }, '給司機看')),
    h('p', { class: 'sub' }, (p.src ? `優缺點和價格整理自 ${p.src}。` : '') + `${UPDATED} 整理，營業時間和價格可能變動，出發前請再看一次 Google 地圖。` + (p.approx ? '地圖上的點是大約位置，導航以 Google 為準。' : '')));
}
const bigText = (j, z, r) => pop('給對方看', h('div', { class: 'big', lang: 'ja' }, j), r && h('p', { class: 'sub' }, r), h('p', { style: 'font-size:20px' }, z), h('div', { class: 'row' }, h('button', { class: 'solid', onclick: () => speak(j) }, '唸出來')));
function speak(t) { if (!window.speechSynthesis) return toast('這支手機不能唸日文'); speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'ja-JP'; u.rate = .85; speechSynthesis.speak(u); }

/* ---------- 地鐵 ---------- */
let rf = 'K13', rt = 'K11', kindDay = '', ttOpen = false; const min = s => { const [a, b] = s.split(':'); return a * 60 + +b; }, hm = m => `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`;
const dayType = () => { const j = jst(new Date(Date.now() - 2 * 3600e3)); return j.wd === 0 || j.wd === 6 || HOLIDAYS.includes(j.date) ? 'hd' : 'wk'; }; // 半夜兩點前算前一天
function trains() {
  const a = STATIONS.find(s => s.id === rf), b = STATIONS.find(s => s.id === rt), dir = b.out > a.out ? 'out' : 'in', dt = kindDay || dayType();
  let L = TRAINS[dir][dt].map(min).map(t => dir === 'out' ? [t + a.out, t + b.out] : [t + a.in, t + b.in]);
  return { a, b, dt, L };
}
function drawRail() {
  if (!$('rf').children.length) { for (const [id, set] of [['rf', v => rf = v], ['rt', v => rt = v]]) { $(id).append(...STATIONS.map(s => h('option', { value: s.id }, s.zh))); $(id).onchange = e => { set(e.target.value); drawRail(); }; } }
  $('rf').value = rf; $('rt').value = rt;
  if (rf === rt) return $('rail').replaceChildren(h('p', {}, '起點和終點一樣，請換一站。'));
  const { a, b, dt, L } = trains(); let now = jst().min; if (now < 120) now += 1440;
  const auto = (kindDay || dayType()) === dayType(), nx = L.filter(x => x[0] >= now).slice(0, 4), fare = FARES[[a.id, b.id].sort().join('-')], by = {};
  L.forEach(x => (by[Math.floor(x[0] / 60)] = by[Math.floor(x[0] / 60)] || []).push(x[0]));
  const last = L[L.length - 1];
  $('rail').replaceChildren(
    h('div', { class: 'card' }, h('h3', {}, h('span', { lang: 'ja' }, a.jp), ' → ', h('span', { lang: 'ja' }, b.jp)), h('p', { class: 'sub', style: 'margin:0 0 6px' }, `${a.zh}到${b.zh}，約 ${L[0][1] - L[0][0]} 分鐘，${fare ? fare + ' 円' : '210 円起，看售票機上方的票價圖'}。月台找開往「`, h('b', { lang: 'ja' }, b.out > a.out ? '姪浜・筑前前原' : '福岡空港'), '」的車。'),
      auto && nx.length ? nx.map(x => h('div', { class: 'next' }, h('b', { class: 'num' }, hm(x[0])), h('span', { class: 'sub num' }, hm(x[1]) + ' 到'), h('span', { class: 'in num' }, x[0] - now < 1 ? '進站中' : x[0] - now < 90 ? `${x[0] - now} 分後` : ''))) : h('p', {}, auto ? '今天的車已經結束，請搭計程車或等首班車。' : '下面是你選的日子的時刻。'),
      h('p', { class: 'num', style: 'margin:10px 0 0' }, `首班 ${hm(L[0][0])}，`, h('b', { class: 'yen' }, `末班 ${hm(last[0])}`)), h('p', { class: 'sub', style: 'margin:2px 0 0' }, '用日本時間計算。末班車請提早 10 分鐘到。')),
    h('div', { class: 'card' }, h('div', { class: 'seg' }, [['wk', '平日'], ['hd', '週末假日']].map(([k, n]) => h('button', { class: dt === k ? 'on' : '', onclick: () => { kindDay = k; ttOpen = true; drawRail(); } }, n))), h('details', { open: ttOpen, ontoggle: e => ttOpen = e.target.open }, h('summary', {}, '完整時刻表　', h('span', { lang: 'ja', class: 'sub' }, '時刻表')), h('div', { class: 'tt' }, Object.entries(by).flatMap(([hh, ms]) => [h('b', {}, String(hh % 24)), h('span', {}, ms.map(m => h('i', { class: auto && m < now ? 'past' : '' }, String(m % 60).padStart(2, '0'))))]))),
      h('p', { class: 'sub' }, '依福岡市地下鉄 2026/3/14 改點的官方時刻表人工整理，各站約有 1 分鐘誤差。只列直達機場線的車，中洲川端到姪濱之間實際班次更多。'), h('div', { class: 'row' }, ext('官方時刻表 PDF', 'https://subway.city.fukuoka.lg.jp/schedule/date/kukohakozaki_timetable.pdf'), ext('官方運行狀況', 'https://subway.city.fukuoka.lg.jp/cha_trad/'))),
    h('div', { class: 'card' }, h('h3', {}, '空港線各站 ', h('span', { lang: 'ja', class: 'sub' }, '空港線')), h('ul', { class: 'line' }, STATIONS.map(s => h('li', {}, h('span', { class: 'c' }, s.id), h('div', {}, h('b', { lang: 'ja' }, s.jp), ` ${s.zh}`, h('div', { class: 'jp', lang: 'ja' }, s.kana), s.tip && h('div', { class: 'sub' }, s.tip)))))),
    h('div', { class: 'card' }, h('h3', {}, '怎麼搭'), ROUTES.map((r, i) => h('details', { open: i === 0 }, h('summary', {}, r.t), h('ol', {}, r.s.map(x => h('li', {}, x)))))),
    h('div', { class: 'card' }, h('h3', {}, '車站看得到的日文'), h('table', {}, SIGNS.map(s => h('tr', {}, h('td', { lang: 'ja', style: 'font-weight:600' }, s[0]), h('td', { style: 'white-space:normal;text-align:left' }, s[1]))))));
}
$('swap').onclick = () => { [rf, rt] = [rt, rf]; drawRail(); };

/* ---------- 工具 ---------- */
async function loadRate(force) { if (db.rateMine && !force) return; try { const j = await (await fetch('https://open.er-api.com/v6/latest/JPY')).json(); if (j.rates && j.rates.TWD) { db.rate = j.rates.TWD; db.rateAt = new Date(j.time_last_update_unix * 1000).toISOString().slice(0, 10); db.rateMine = false; save(); if (force) { toast('匯率已更新'); money(); } } } catch { if (force) toast('現在抓不到匯率'); } }
const total = () => db.spend.reduce((a, s) => a + s.y, 0);
function drawTools() {
  const n = CHECK.reduce((a, c) => a + c[1].length, 0) + db.extra.length, k = Object.values(db.check).filter(Boolean).length;
  const B = (t, s, f) => h('button', { onclick: f }, h('b', {}, t), h('span', {}, s));
  $('tools').replaceChildren(h('div', { class: 'menu' }, B('換算、記帳', `1,000 円 ${twd(1000)}`, money), B('清單', `完成 ${k}／${n}`, checks), B('日文會話', '可以唸出來、放大給人看', talk), B('天氣', '10 天預報和穿著', () => $('wx').onclick()), B('免稅、緊急電話', '新制退稅、110、119', tips), B('設定、備份', '出發日、筆記、更新', setup)),
    h('div', { class: 'card', style: 'margin-top:14px' }, h('h3', {}, '隨手筆記'), h('textarea', { rows: 5, placeholder: '航班、飯店地址、訂位號碼……只存在這支手機', oninput: e => { db.memo = e.target.value; save(); } }, db.memo)), h('p', { class: 'sub' }, `內容整理日期 ${UPDATED}。所有個人資料只存在這支手機。`));
}
function money() {
  const j = h('input', { inputmode: 'decimal', 'aria-label': '日圓' }), t = h('input', { inputmode: 'decimal', 'aria-label': '台幣' }), nm = h('input', { placeholder: '例如 拉麵' }), ct = h('select', {}, ['餐飲', '交通', '購物', '門票', '住宿', '其他'].map(x => h('option', {}, x)));
  const num = e => +String(e.value).replace(/,/g, '') || 0; j.oninput = () => t.value = num(j) ? Math.round(num(j) * db.rate) : ''; t.oninput = () => j.value = num(t) ? Math.round(num(t) / db.rate) : ''; 
  const sum = total(), cats = {}; db.spend.forEach(s => cats[s.c] = (cats[s.c] || 0) + s.y);
  pop('換算、記帳', h('div', { class: 'card' }, h('div', { class: 'conv' }, h('label', {}, '日圓', j), h('span', { style: 'padding-bottom:12px' }, '＝'), h('label', {}, '台幣', t)), h('div', { class: 'chips', style: 'margin:10px 0 0' }, [500, 1000, 3000, 5000, 10000].map(v => h('button', { onclick: () => { j.value = v; j.oninput(); } }, v.toLocaleString() + ' 円'))), h('p', { class: 'sub num', style: 'margin:8px 0 0' }, `1 円 = NT$${db.rate.toFixed(4)}（${db.rateMine ? '你自己設定的' : db.rateAt + ' 中間價，刷卡和換現金會貴一點'}）`), h('div', { class: 'row', style: 'margin:8px 0 0' }, h('button', { onclick: () => loadRate(true) }, '更新匯率'), h('button', { onclick: () => { const v = +prompt('1 日圓等於多少台幣？例如銀行換 0.2100', db.rate.toFixed(4)); if (v > 0 && v < 2) { db.rate = v; db.rateMine = true; save(); money(); } } }, '自己設定'))),
    h('div', { class: 'card' }, h('h3', {}, '記一筆'), h('label', {}, '項目', nm), h('label', {}, '分類', ct), h('div', { class: 'row' }, h('button', { class: 'solid', onclick: () => { if (!num(j)) { j.focus(); return toast('先在上面輸入日圓金額'); } addSpend(num(j), nm.value.trim() || ct.value, ct.value); money(); } }, '用上面的日圓金額記帳'))),
    h('div', { class: 'card' }, h('h3', {}, '總花費'), h('div', { class: 'big num', style: 'margin:0' }, yen(sum)), h('p', { class: 'num', style: 'margin:0' }, `${twd(sum)}，${db.people} 個人平均每人 ${yen(sum / db.people)}`), db.budget > 0 && h('div', {}, h('div', { class: 'bar' }, h('i', { style: `width:${Math.min(100, sum / db.budget * 100)}%` })), h('p', { class: 'sub num', style: 'margin:0' }, sum <= db.budget ? `預算還剩 ${yen(db.budget - sum)}` : `超過預算 ${yen(sum - db.budget)}`)), h('p', { class: 'sub num' }, Object.entries(cats).map(([c, v]) => `${c} ${yen(v)}`).join('、')), h('div', { class: 'row' }, h('label', {}, '人數', h('input', { type: 'number', min: 1, value: db.people, onchange: e => { db.people = Math.max(1, +e.target.value || 1); save(); money(); } })), h('label', {}, '總預算（日圓）', h('input', { type: 'number', value: db.budget || '', onchange: e => { db.budget = +e.target.value || 0; save(); money(); } }))),
      [...db.spend].reverse().map(s => h('div', { class: 'chk', style: 'grid-template-columns:1fr auto auto' }, h('span', {}, s.n, h('div', { class: 'sub' }, `${md(s.d)} ${s.c}`)), h('span', { class: 'num' }, yen(s.y)), h('button', { class: 'x', 'aria-label': '刪除 ' + s.n, onclick: () => { db.spend = db.spend.filter(x => x !== s); save(); money(); } }, '刪除')))));
}
function addSpend(y, n, c) { db.spend.push({ y, n, c, d: jst().date }); save(); toast(`記好了：${n} ${yen(y)}`); }
function checks() {
  const one = (g, t, own) => { const k = g + '|' + t; return h('label', { class: 'chk' + (db.check[k] ? ' on' : '') }, h('input', { type: 'checkbox', checked: db.check[k], onchange: e => { db.check[k] = e.target.checked; e.target.parentNode.classList.toggle('on', e.target.checked); save(); drawTools(); } }), h('span', {}, t), own ? h('button', { class: 'x', onclick: e => { e.preventDefault(); db.extra = db.extra.filter(x => x !== t); delete db.check[k]; save(); checks(); } }, '刪除') : h('span')); };
  const inp = h('input', { placeholder: '例如 幫媽媽買明太子' });
  pop('清單', CHECK.map(([g, L]) => h('div', { class: 'card' }, h('h3', {}, g), L.map(t => one(g, t)))), h('div', { class: 'card' }, h('h3', {}, '自己加的'), db.extra.map(t => one('我的', t, true)), h('label', {}, '新增', inp), h('div', { class: 'row' }, h('button', { class: 'solid', onclick: () => { const v = inp.value.trim(); if (!v || db.extra.includes(v)) return; db.extra.push(v); save(); checks(); } }, '加入清單'))));
}
const talk = () => pop('日文會話', h('p', { class: 'sub', style: 'margin-top:0' }, '點一句會放大，按「唸出來」就有聲音。'), PHRASES.map(([g, L]) => [h('h3', { style: 'margin:14px 0 8px' }, g), ...L.map(p => h('button', { class: 'say', onclick: () => bigText(p[0], p[2], p[1]) }, h('b', { lang: 'ja' }, p[0]), h('span', { class: 'sub' }, p[1]), h('div', {}, p[2])))]).flat());
const tel = s => { const m = s.match(/(\d{3}-\d{3,4}-\d{4}|\b1(?:10|19)\b)/); return m ? h('span', {}, s.replace(m[0], ''), ' ', h('a', { href: 'tel:' + m[0], class: 'yen' }, m[0])) : s; };
const tips = () => pop('免稅、緊急電話', TIPS.map(([t, L]) => h('div', { class: 'card' }, h('h3', {}, t), h('ul', { style: 'padding-left:1.2em;margin:0' }, L.map(x => h('li', { style: 'margin:6px 0' }, tel(x)))))), h('div', { class: 'row' }, ext('Visit Japan Web', 'https://www.vjw.digital.go.jp/'), ext('駐福岡辦事處', 'https://www.roc-taiwan.org/jpfuk/')));
function setup() {
  const box = h('textarea', { rows: 4, placeholder: '貼上備份文字，再按還原' });
  pop('設定、備份', h('div', { class: 'card' }, h('label', {}, '出發日', h('input', { type: 'date', value: db.start, onchange: e => { db.start = e.target.value; save(); } })), h('p', { class: 'sub' }, '填了以後，行程會標日期、對到天氣，也會提醒公休。')),
    h('div', { class: 'card' }, h('h3', {}, '換手機或分享給同行的人'), h('p', { class: 'sub' }, '備份包含行程修改、清單、記帳和筆記。'), h('div', { class: 'row' }, h('button', { onclick: async () => { const s = JSON.stringify(db); try { await navigator.clipboard.writeText(s); toast('已複製，貼到 LINE 或備忘錄'); } catch { box.value = s; toast('請手動複製下面的文字'); } } }, '複製備份')), box, h('div', { class: 'row' }, h('button', { onclick: () => { try { const o = JSON.parse(box.value); if (!o || typeof o !== 'object' || !('spend' in o)) throw 0; if (!confirm('會蓋掉這支手機現在的資料，確定嗎？')) return; db = Object.assign(db, o); save(); location.reload(); } catch { toast('這段文字不是備份'); } } }, '還原'))),
    h('div', { class: 'card' }, h('h3', {}, '更新'), h('p', { class: 'sub' }, `內容版本 ${UPDATED}。有新版時，連上網重開 App 就會換上，你的修改會留著。`), h('div', { class: 'row' }, h('button', { onclick: async () => { const r = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (r) await r.update().catch(() => {}); toast('檢查好了，有新版會自動重開'); } }, '檢查更新'), h('button', { onclick: () => { if (confirm('全部換成最新的建議行程？你改過的行程會不見，記帳和清單不受影響。')) { db.plan = null; db.done = {}; save(); day = 0; $('dlg').close(); go('plan'); } } }, '套用最新行程'))));
}
$('dlg').addEventListener('close', () => { if (tab === 'plan') drawPlan(); if (tab === 'tool') drawTools(); });

/* ---------- 啟動 ---------- */
const tick = () => { const m = jst().min; $('clock').textContent = '日本 ' + hm(m); if (tab === 'rail' && !$('dlg').open) { const y = $('v-rail').scrollTop; drawRail(); $('v-rail').scrollTop = y; } };
day = Math.max(0, today()); setTimeout(() => go('plan')); $('clock').textContent = '日本 ' + hm(jst().min); setInterval(tick, 20000); loadWx(); loadRate();
document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); loadWx(); } });
if ('serviceWorker' in navigator) { const had = navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !$('dlg').open) location.reload(); }); navigator.serviceWorker.register('sw.js').catch(() => {}); }
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
