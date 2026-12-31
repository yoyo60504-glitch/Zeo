'use strict';
let map, me, follow = false, watch = null, tilt = true, demoT = null, heading = 0, moved = 0, layer = 'all', poi = [], pins = [], ready = false, wantFly = null;
const START = { lat: 33.5899, lng: 130.4195 }; // 博多站
const say = t => $('mapmsg').textContent = t || '';
function script(u) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = no; document.head.append(s); }); }
async function showMap() {
  drawNear(); if (map) return map.resize();
  if (showMap.busy) return; showMap.busy = true; say('地圖載入中…');
  try {
    if (!window.maplibregl) { document.head.append(h('link', { rel: 'stylesheet', href: 'maplibre-gl.css' })); await script('maplibre-gl.js'); }
    map = new maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/liberty', center: [130.4105, 33.5925], zoom: 15.2, pitch: 58, bearing: -18, maxPitch: 75, attributionControl: { compact: true } });
  } catch { showMap.busy = false; map = null; return say('這支手機開不了 3D 地圖，請改用「美食景點」裡的導航。'); }
  map.on('load', () => { ready = true; say(''); buildings(); japanese(); drawPins(); if (wantFly) { flyTo(wantFly); wantFly = null; } });
  map.on('error', () => { if (!ready) say(navigator.onLine ? '地圖載入比較慢，請稍等' : '沒有網路，地圖要連線才能看'); });
  for (const ev of ['dragstart', 'pitchstart', 'rotatestart']) map.on(ev, e => { if (e.originalEvent && follow) { follow = false; drawFollow(); } });
  $('filters').replaceChildren(...[['all', '全部'], ['food', '餐廳'], ['spot', '景點'], ['hidden', '隱藏']].map(([k, n]) => h('button', { 'data-k': k, class: k === layer ? 'on' : '', onclick: e => { layer = k; [...$('filters').children].forEach(b => b.className = b.dataset.k === k ? 'on' : ''); drawPins(); } }, n)));
}
function buildings() { // 3D 房子：樣式本身有就調整，沒有就自己加
  const L = map.getStyle().layers; let b = L.find(l => l.type === 'fill-extrusion');
  if (!b && map.getSource('openmaptiles')) { map.addLayer({ id: 'b3d', source: 'openmaptiles', 'source-layer': 'building', type: 'fill-extrusion', minzoom: 14, paint: { 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0] } }); b = { id: 'b3d' }; }
  if (b) { map.setPaintProperty(b.id, 'fill-extrusion-color', ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 8], 0, '#e9e2d3', 30, '#cfd6e4', 90, '#9fb0cd']); map.setPaintProperty(b.id, 'fill-extrusion-opacity', .88); }
}
function japanese() { for (const l of map.getStyle().layers) if (l.type === 'symbol' && l.layout && JSON.stringify(l.layout['text-field'] || '').includes('name')) try { map.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:ja'], ['get', 'name']]); } catch {} }
function drawPins() {
  if (!ready) return; pins.forEach(p => p.remove()); pins = [];
  for (const p of PLACES) if (layer === 'all' || layer === p.k) { const e = h('button', { class: 'pin ' + p.k, 'aria-label': p.zh, onclick: ev => { ev.stopPropagation(); showPlace(p); } }, h('i', {}, { food: '食', spot: '景', hidden: '隱' }[p.k])); pins.push(new maplibregl.Marker({ element: h('div', {}, e), anchor: 'bottom' }).setLngLat([p.lng, p.lat]).addTo(map)); }
  for (const p of poi) pins.push(new maplibregl.Marker({ element: h('div', {}, h('button', { class: 'pin poi', 'aria-label': p.n, onclick: () => showPoi(p) }, h('i', {}, p.c[1]))), anchor: 'bottom' }).setLngLat([p.lng, p.lat]).addTo(map));
}
function flyTo(p) { if (!ready) { wantFly = p; return; } follow = false; drawFollow(); map.flyTo({ center: [p.lng, p.lat], zoom: 17, pitch: tilt ? 60 : 0, duration: 1600 }); }

/* 走路的小人 */
function person() {
  const d = h('div', { class: 'me' }); d.innerHTML = `<div class="ring"></div><div class="shade"></div><svg class="walk" viewBox="0 0 40 58"><g class="bod"><g class="lb"><rect x="21" y="35" width="7" height="19" rx="3.500" fill="#1b2a4e"/><rect x="20.500" y="50" width="10" height="5.500" rx="2.700" fill="#fff" stroke="#17233f"/></g><g class="la"><rect x="12" y="35" width="7" height="19" rx="3.500" fill="#23427f"/><rect x="11.500" y="50" width="10" height="5.500" rx="2.700" fill="#fff" stroke="#17233f"/></g><g class="ab"><rect x="28" y="20" width="6" height="16" rx="3" fill="#a92f1f"/></g><rect x="9" y="17" width="22" height="22" rx="8" fill="#cf3f2c"/><rect x="12" y="19" width="16" height="15" rx="5" fill="#e0a526"/><path d="M15 24h10" stroke="#17233f" stroke-width="1.500"/><g class="aa"><rect x="6" y="20" width="6" height="16" rx="3" fill="#cf3f2c"/></g><circle cx="20" cy="10" r="8.500" fill="#f3c9a5"/><path d="M11.300 11a8.700 8.700 0 1 1 17.400 0c-2-4-5-5-8.700-5s-6.700 1-8.700 5z" fill="#2b2118"/></g></svg>`; return d;
}
function place_me(p, spd) {
  const prev = window.here; window.here = { lat: p.lat, lng: p.lng };
  if (!ready) return; if (!me) { me = new maplibregl.Marker({ element: person(), anchor: 'bottom', offset: [0, 10] }).setLngLat([p.lng, p.lat]).addTo(map); } else me.setLngLat([p.lng, p.lat]);
  const m = prev ? dist(prev, here) : 0; if (m > 1.5) { moved = Date.now(); if (p.head == null) p.head = Math.atan2((here.lng - prev.lng) * Math.cos(here.lat * Math.PI / 180), here.lat - prev.lat) * 180 / Math.PI; }
  if (p.head != null && (m > 1.5 || spd > .5)) heading = p.head;
  me.getElement().classList.toggle('moving', Date.now() - moved < 3500);
  if (follow) map.easeTo({ center: [p.lng, p.lat], bearing: tilt ? heading : 0, pitch: tilt ? 64 : 0, zoom: Math.max(map.getZoom(), 17.6), offset: [0, 90], duration: 900, easing: t => t });
}
const drawFollow = () => { $('follow').setAttribute('aria-pressed', follow); $('follow').textContent = follow ? '跟隨中' : '跟著我'; };
function startWatch() {
  if (watch != null) return; if (!navigator.geolocation) return say('這支手機沒有定位功能');
  say('定位中…'); let first = true;
  watch = navigator.geolocation.watchPosition(p => {
    const c = p.coords; if (demoT) return; say(c.accuracy > 60 ? `定位誤差約 ${Math.round(c.accuracy)} 公尺，走到空曠處會更準` : '');
    place_me({ lat: c.latitude, lng: c.longitude, head: c.heading != null && !isNaN(c.heading) ? c.heading : null }, c.speed || 0);
    if (first) { first = false; if (dist(here, START) > 60000) say(`你現在離福岡約 ${Math.round(dist(here, START) / 1000)} 公里。按「試走」可以先看在博多走路的樣子`); }
  }, e => { watch = null; follow = false; drawFollow(); say(e.code === 1 ? '沒有定位權限。iPhone 到「設定 > 隱私權與安全性 > 定位服務 > Safari 網站」改成「使用 App 期間」' : '抓不到位置，請到戶外再試'); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
}
let lock = null; async function awake() { try { if (!lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.onrelease = () => lock = null; } } catch {} }
$('follow').onclick = () => { if (demoT) stopDemo(); follow = !follow; drawFollow(); if (follow) { awake(); startWatch(); compass(); if (window.here) place_me({ ...here }, 0); } else if (lock) lock.release(); };
$('tilt').onclick = () => { tilt = !tilt; $('tilt').setAttribute('aria-pressed', tilt); $('tilt').textContent = tilt ? '3D' : '2D'; if (map) map.easeTo({ pitch: tilt ? 60 : 0, bearing: tilt ? heading : 0, duration: 600 }); };
// 站著不動時用手機羅盤決定方向（iPhone 要按過才會給權限）
async function compass() {
  if (compass.on || !window.DeviceOrientationEvent) return; try { if (DeviceOrientationEvent.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') return; } catch { return; }
  compass.on = true; let last = 0; addEventListener('deviceorientation', e => { const a = e.webkitCompassHeading; if (a == null || Date.now() - last < 400 || Date.now() - moved < 3500 || demoT) return; last = Date.now(); if (Math.abs(((a - heading + 540) % 360) - 180) < 8) return; heading = a; if (follow && tilt && map) map.easeTo({ bearing: heading, duration: 380 }); });
}
/* 試走：從博多站沿大博通走到櫛田神社，出國前先體驗 */
const WALK = [[130.4193, 33.5904], [130.4180, 33.5917], [130.4163, 33.5933], [130.4148, 33.5945], [130.4139, 33.5950], [130.4129, 33.5942], [130.4119, 33.5934], [130.4110, 33.5931]];
function stopDemo() { clearInterval(demoT); demoT = null; $('demo').textContent = '試走'; window.here = null; if (me) { me.remove(); me = null; } }
$('demo').onclick = () => {
  if (demoT) { stopDemo(); follow = false; drawFollow(); return say(''); } if (!ready) return;
  follow = true; drawFollow(); $('demo').textContent = '停止'; say('這是模擬走路：博多站 → 東長寺 → 櫛田神社'); let i = 0, f = 0; window.here = null;
  const go1 = () => { const a = WALK[i], b = WALK[i + 1]; if (!b) { stopDemo(); follow = false; drawFollow(); return say('試走結束。到了福岡按「跟著我」就會跟著你的位置'); } const L = dist({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] }); place_me({ lng: a[0] + (b[0] - a[0]) * f, lat: a[1] + (b[1] - a[1]) * f }, 2); f += 9 / L; if (f >= 1) { f = 0; i++; } };
  demoT = setInterval(go1, 900); go1();
};
/* 掃描附近：用 OpenStreetMap 找周邊的店 */
const CATS = [['便利商店', '超', '["shop"="convenience"]'], ['餐廳', '食', '["amenity"~"^(restaurant|fast_food)$"]'], ['咖啡', '咖', '["amenity"="cafe"]'], ['藥妝', '藥', '["shop"~"^(chemist|cosmetics)$"]'], ['提款機、銀行', '錢', '["amenity"~"^(atm|bank)$"]'], ['廁所', '廁', '["amenity"="toilets"]'], ['車站', '站', '["railway"~"^(station|subway_entrance)$"]'], ['景點、神社', '景', '["tourism"~"^(attraction|museum|artwork)$"]'], ['', '', '["amenity"="place_of_worship"]']];
let cat = '便利商店';
async function scan() {
  if (!map) return; const c = window.here && dist(here, START) < 60000 ? here : map.getCenter(), at = { lat: c.lat, lng: c.lng }; if (me) me.getElement().classList.add('scanning'); $('scan').disabled = true; $('scan').textContent = '掃描中…';
  const q = `[out:json][timeout:20];(${CATS.map(x => `nwr${x[2]}(around:450,${at.lat.toFixed(5)},${at.lng.toFixed(5)});`).join('')});out center 260;`; let j = null;
  for (const u of ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) { try { const ac = new AbortController(), t = setTimeout(() => ac.abort(), 14000); const r = await fetch(u, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ac.signal }); clearTimeout(t); if (r.ok) { j = await r.json(); break; } } catch {} }
  if (me) me.getElement().classList.remove('scanning'); $('scan').disabled = false; $('scan').textContent = '再掃一次';
  if (!j) return toast('掃描失敗，請確認網路後再試');
  scan.all = j.elements.map(e => { const g = e.tags || {}, p = { lat: e.lat || (e.center || {}).lat, lng: e.lon || (e.center || {}).lon }; const c = g.shop === 'convenience' ? 0 : /restaurant|fast_food/.test(g.amenity) ? 1 : g.amenity === 'cafe' ? 2 : /chemist|cosmetics/.test(g.shop) ? 3 : /^(atm|bank)$/.test(g.amenity) ? 4 : g.amenity === 'toilets' ? 5 : g.railway ? 6 : 7; return { ...p, c: CATS[c], n: g['name:zh'] || g['name:ja'] || g.name || CATS[c][0], h: g.opening_hours || '', m: dist(at, p), k: g.cuisine || '' }; }).filter(p => p.lat && (p.n !== p.c[0] || /廁所|提款機/.test(p.c[0]))).sort((a, b) => a.m - b.m);
  toast(`附近 450 公尺找到 ${scan.all.length} 個地方`); drawNear();
}
$('scan').onclick = scan;
function drawNear() {
  const A = scan.all; if (!A) return $('near').replaceChildren(h('p', { class: 'sub', style: 'margin:0' }, '按「掃描附近」找便利商店、餐廳、廁所、提款機。')); const names = CATS.map(c => c[0]).filter(n => n && A.some(p => p.c[0] === n)); if (!names.includes(cat)) cat = names[0];
  poi = A.filter(p => p.c[0] === cat).slice(0, 25); drawPins();
  $('near').replaceChildren(h('div', { class: 'chips' }, names.map(n => h('button', { class: n === cat ? 'on' : '', onclick: () => { cat = n; drawNear(); } }, `${n} ${A.filter(p => p.c[0] === n).length}`))), ...poi.map(p => h('button', { class: 'nr', onclick: () => showPoi(p) }, h('span', {}, h('span', { lang: 'ja' }, p.n), p.h && h('small', {}, p.h)), h('span', { class: 'num' }, far(p.m)))));
}
function showPoi(p) { const u = `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${p.lat},${p.lng}`; if (ready) map.easeTo({ center: [p.lng, p.lat], duration: 500 }); pop(p.n, h('p', {}, `${p.c[0]}，走路約 ${Math.max(1, Math.round(p.m / 70))} 分鐘（${far(p.m)}）`), p.h && h('p', { class: 'sub' }, '營業時間 ' + p.h), h('div', { class: 'row' }, ext('走路導航', u, 'solid'), ext('看評價', 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.n) + '%20' + p.lat + ',' + p.lng)), h('p', { class: 'sub' }, '店家資料來自 OpenStreetMap，可能不是最新。')); }
$('street').onclick = () => { const c = map ? map.getCenter() : START; window.open(`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${c.lat},${c.lng}&heading=${Math.round((heading + 360) % 360)}`, '_blank', 'noopener'); };
