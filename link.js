'use strict';
// 加密格式要和電腦端 Secure.cs 一致：IV(16) + AES-256-CBC + HMAC-SHA256(32)
const enc = new TextEncoder(), dec = new TextDecoder();

function cleanCode(s) {
  s = String(s || '').toUpperCase().replace(/^PODIUM:/, '').replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{16}$/.test(s) ? s : null;
}

class Secure {
  static async create(code) {
    const s = new Secure(), k = await crypto.subtle.importKey('raw', enc.encode(code), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const d = label => crypto.subtle.sign('HMAC', k, enc.encode('podium-v1-' + label));
    s.enc = await crypto.subtle.importKey('raw', await d('enc'), 'AES-CBC', false, ['encrypt', 'decrypt']);
    s.mac = await crypto.subtle.importKey('raw', await d('mac'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    s.room = [...new Uint8Array(await d('room'))].slice(0, 10).map(b => b.toString(16).padStart(2, '0')).join('');
    return s;
  }
  static join(...parts) {
    const o = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0;
    for (const p of parts) { o.set(p, i); i += p.length; }
    return o;
  }
  async seal(dir, text) {
    const iv = crypto.getRandomValues(new Uint8Array(16));
    const body = Secure.join(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, this.enc, enc.encode(text))));
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', this.mac, Secure.join(enc.encode(dir), body)));
    return Secure.join(body, mac);
  }
  async open(dir, p) {
    if (p.length < 64 || (p.length - 48) % 16) return null;
    const body = p.slice(0, -32);
    if (!await crypto.subtle.verify('HMAC', this.mac, p.slice(-32), Secure.join(enc.encode(dir), body))) return null;
    try { return dec.decode(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: body.slice(0, 16) }, this.enc, body.slice(16))); }
    catch { return null; }
  }
}

// 最小的 MQTT 3.1.1 over WebSocket（QoS 0），會自己重連
class Mqtt {
  constructor(url, topic, onMessage, onState) { Object.assign(this, { url, topic, onMessage, onState, online: false, wait: 1000, dead: false }); this.open(); }
  static str(s) { const b = enc.encode(s); return Secure.join([b.length >> 8, b.length & 255], b); }
  open() {
    clearTimeout(this.retry); clearInterval(this.ping);
    const ws = this.ws = new WebSocket(this.url, 'mqtt');
    ws.binaryType = 'arraybuffer';
    let buf = new Uint8Array(0), rx = Date.now();
    const giveUp = setTimeout(() => { if (!this.online && this.ws === ws) this.drop(); }, 12000);
    ws.onopen = () => {
      const id = 'podium-' + crypto.getRandomValues(new Uint32Array(2)).join('').slice(0, 14);
      this.send(0x10, Secure.join(Mqtt.str('MQTT'), [4, 2, 0, 30], Mqtt.str(id)));
      this.ping = setInterval(() => { if (Date.now() - rx > 40000) this.drop(); else this.send(0xC0, new Uint8Array(0)); }, 15000);
    };
    ws.onmessage = e => {
      if (this.ws !== ws) return;
      rx = Date.now(); buf = Secure.join(buf, new Uint8Array(e.data));
      for (;;) {
        let len = 0, mul = 1, p = 1, full = false;
        while (p < buf.length && p < 5) { const b = buf[p++]; len += (b & 127) * mul; mul *= 128; if (!(b & 128)) { full = true; break; } }
        if (!full || buf.length < p + len) break;
        const head = buf[0], body = buf.slice(p, p + len); buf = buf.slice(p + len);
        const type = head >> 4;
        if (type === 2) { if (body[1]) return this.drop(); this.send(0x82, Secure.join([0, 1], Mqtt.str(this.topic), [0])); }
        else if (type === 9) { if (body[2] === 0x80) return this.drop(); clearTimeout(giveUp); this.online = true; this.wait = 1000; this.onState(); }
        else if (type === 3) this.onMessage(body.slice(2 + (body[0] << 8 | body[1]) + (head & 6 ? 2 : 0)));
      }
    };
    ws.onclose = ws.onerror = () => { if (this.ws === ws) this.drop(); };
  }
  drop() {
    clearInterval(this.ping); clearTimeout(this.retry);
    const ws = this.ws; this.ws = null; try { ws && ws.close(); } catch {}
    const was = this.online; this.online = false; if (was) this.onState();
    if (this.dead) return;
    this.retry = setTimeout(() => this.open(), this.wait); this.wait = Math.min(this.wait * 2, 15000);
  }
  wake() { if (!this.online && !this.dead) { this.wait = 1000; if (this.ws) { const w = this.ws; this.ws = null; try { w.close(); } catch {} } this.open(); } }
  stop() { this.dead = true; this.drop(); }
  send(head, body) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    const l = []; let n = body.length;
    do { let d = n % 128; n = Math.floor(n / 128); l.push(n ? d | 128 : d); } while (n);
    this.ws.send(Secure.join([head], l, body)); return true;
  }
  publish(topic, payload) { return this.online && this.send(0x30, Secure.join(Mqtt.str(topic), payload)); }
}

// 和電腦的一條「邏輯連線」：底下同時走多個 broker，重複的訊息靠序號去掉
class PcLink {
  constructor(code, client, brokers, onState, onNote) {
    Object.assign(this, { client, onState, onNote, links: [], state: null, session: null, lastN: 0, seen: 0, cmdN: 0, helloAt: 0, queue: Promise.resolve() });
    this.nonce = this.rand();
    this.ready = Secure.create(code).then(s => {
      if (this.dead) return;
      this.sec = s;
      this.links = brokers.map(u => new Mqtt(u, `podium/${s.room}/p`,
        p => { this.queue = this.queue.then(() => this.receive(p)).catch(() => {}); },
        () => { this.hello(true); this.onState(); }));
    });
    this.beat = setInterval(() => { this.hello(true); this.onState(); }, 6000);
  }
  rand() { return [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join(''); }
  get network() { return this.links.some(l => l.online); }
  get pc() { return this.network && this.session && Date.now() - this.seen < 14000; }
  async hello(force) {
    if (!this.network || (!force && Date.now() - this.helloAt < 1000)) return;
    this.helloAt = Date.now();
    await this.post({ t: 'hi', h: this.nonce, s: this.session || '' });
  }
  post(o) { // 依序加密送出，連按時順序不會亂
    o.c = this.client;
    const job = (this.out || Promise.resolve()).then(async () => {
      const p = await this.sec.seal('C', JSON.stringify(o));
      return this.links.map(l => l.publish(`podium/${this.sec.room}/c`, p)).some(Boolean);
    });
    this.out = job.catch(() => {}); return job;
  }
  cmd(a, extra) {
    if (!this.pc) return Promise.resolve(false);
    this.cmdN = Math.max(Date.now(), this.cmdN + 1);
    return this.post({ t: 'cmd', s: this.session, n: this.cmdN, a, ...extra });
  }
  async receive(p) {
    const text = await this.sec.open('P', p); if (text === null) return;
    const m = JSON.parse(text);
    if (m.s !== this.session) {
      // 新的 session 必須回應我剛剛出的亂數，錄下來的舊訊息混不進來
      if (m.h !== this.nonce) return this.hello(false);
      this.session = m.s; this.lastN = 0; this.nonce = this.rand();
      this.hello(true);
    }
    this.seen = Math.max(this.seen, Date.now());
    if (m.t === 'note') return this.onNote(m);
    if (m.t === 'st' && m.n > this.lastN) { this.lastN = m.n; this.state = m; this.onState(true); }
  }
  wake() { this.links.forEach(l => l.wake()); this.hello(true); }
  stop() { this.dead = true; clearInterval(this.beat); this.links.forEach(l => l.stop()); }
}
