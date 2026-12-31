'use strict';
// 語音標記：把聽到的話對到講稿的哪一句。只處理文字比對，錄音和辨識由手機瀏覽器負責。
const norm = s => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// 切句：先看句號、換行，太長的再從逗號切開
function sentences(text) {
  const out = []; let from = 0;
  const push = to => { if (norm(text.slice(from, to))) out.push({ from, to }); else if (out.length) out[out.length - 1].to = to; else return; from = to; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i], end = /[。！？!?；;\n]/.test(c) && !/[。！？!?；;\n」』）)]/.test(text[i + 1] || ''), soft = /[，,、：:]/.test(c) && !/\d/.test(text[i + 1] || '');
    if (end || (soft && i - from >= 22)) push(i + 1);
  }
  if (from < text.length) push(text.length);
  let n = 0; for (const s of out) { s.a = n; n += norm(text.slice(s.from, s.to)).length; s.b = n; }
  return out;
}

// 容錯比對（區域對齊）：聽錯幾個字、漏字、多講幾個字都還對得上。回傳講到第幾個字，對不上回傳 -1
function locate(script, heard, pos) {
  const t = heard.slice(-14), m = t.length, n = script.length; if (m < 4 || !n) return -1;
  let prev = new Float32Array(n + 1), best = 0, at = -1;
  for (let i = 1; i <= m; i++) {
    const row = new Float32Array(n + 1);
    for (let j = 1; j <= n; j++) {
      row[j] = Math.max(0, prev[j - 1] + (t[i - 1] === script[j - 1] ? 2 : -1), prev[j] - 1, row[j - 1] - 1);
      if (i < m - 4 || row[j] < 9) continue;
      const d = j - pos, far = d >= 0 ? Math.min(5, d * 0.03) : d > -4 ? 0 : 4 + Math.min(5, -d * 0.04); // 偏好往後、偏好附近
      const sc = row[j] - far - (m - i) * 0.5;
      if (sc > best) { best = sc; at = j; }
    }
    prev = row;
  }
  return best >= 7 ? at : -1;
}

class Listener {
  constructor(onText, onFail) { Object.assign(this, { onText, onFail, on: false, prev: '', full: '', cut: 0 }); }
  static get supported() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); }
  start() { this.on = true; this.got = false; this.quick = 0; this.prev = this.full = ''; this.cut = 0; this.open(); this.watch = setTimeout(() => { if (this.on && !this.got) this.onFail('silent'); }, 15000); }
  stop() { this.on = false; clearTimeout(this.watch); clearTimeout(this.again); const r = this.rec; this.rec = null; if (r) try { r.abort(); } catch {} }
  newPage() { this.cut = this.full.length; } // 換頁後，前一頁講的話不再拿來比對
  open() {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition, r = this.rec = new R(), t0 = Date.now();
    r.lang = 'zh-TW'; r.continuous = true; r.interimResults = true;
    r.onresult = e => {
      if (this.rec !== r) return;
      this.got = true; this.quick = 0;
      let s = ''; for (let i = 0; i < e.results.length; i++) s += e.results[i][0].transcript;
      this.full = this.prev + norm(s); if (this.full.length < this.cut) this.cut = this.full.length;
      this.onText(this.full.slice(this.cut).slice(-40));
    };
    r.onerror = e => { if (this.rec === r && /not-allowed|audio-capture|language/.test(e.error)) { this.stop(); this.onFail(e.error); } };
    r.onend = () => { // 系統停頓後會自己結束，要接著再開
      if (this.rec !== r || !this.on) return;
      this.quick = Date.now() - t0 < 1000 ? this.quick + 1 : 0;
      if (this.quick > 6) { this.stop(); return this.onFail('ended'); }
      const keep = this.full.slice(this.cut).slice(-20); this.prev = this.full = keep; this.cut = 0;
      this.again = setTimeout(() => this.on && this.open(), this.quick ? 600 : 80);
    };
    try { r.start(); } catch { this.stop(); this.onFail('start'); }
  }
}
