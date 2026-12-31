using System;
using System.Collections.Generic;
using System.IO;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace Podium
{
    // 最小的 MQTT 3.1.1 over WebSocket 用戶端（QoS 0），斷線會自己重連。
    public class Mqtt
    {
        public readonly string Url;
        public volatile bool Online;
        public event Action<byte[]> Message;
        public event Action StateChanged;

        readonly string subTopic;
        readonly CancellationTokenSource stop = new CancellationTokenSource();
        readonly SemaphoreSlim sendLock = new SemaphoreSlim(1, 1);
        ClientWebSocket ws;
        long lastRx;

        public Mqtt(string url, string subTopic) { Url = url; this.subTopic = subTopic; }

        public void Start() { Task.Run((Func<Task>)Loop); }
        public void Stop() { stop.Cancel(); Kill(); }

        void Kill() { try { ClientWebSocket w = ws; if (w != null) w.Abort(); } catch { } }

        void SetOnline(bool v)
        {
            if (Online == v) return;
            Online = v;
            Action h = StateChanged; if (h != null) h();
        }

        async Task Loop()
        {
            int wait = 1000;
            while (!stop.IsCancellationRequested)
            {
                bool wasOnline = false;
                try { await Session(); }
                catch { }
                wasOnline = Online;
                SetOnline(false);
                Kill();
                wait = wasOnline ? 1000 : Math.Min(wait * 2, 15000);
                try { await Task.Delay(wait, stop.Token); } catch { }
            }
        }

        async Task Session()
        {
            ws = new ClientWebSocket();
            ws.Options.AddSubProtocol("mqtt");
            using (CancellationTokenSource t = CancellationTokenSource.CreateLinkedTokenSource(stop.Token))
            {
                t.CancelAfter(12000);
                await ws.ConnectAsync(new Uri(Url), t.Token);
            }
            Interlocked.Exchange(ref lastRx, DateTime.UtcNow.Ticks);

            List<byte> c = new List<byte>();
            Str(c, "MQTT"); c.Add(4); c.Add(2); c.Add(0); c.Add(30);
            Str(c, "podium-" + Guid.NewGuid().ToString("N").Substring(0, 14));
            await Send(0x10, c);

            using (CancellationTokenSource pingStop = new CancellationTokenSource())
            {
                Task ping = Ping(pingStop.Token);
                try { await Receive(); }
                finally { pingStop.Cancel(); }
            }
        }

        async Task Ping(CancellationToken t)
        {
            try
            {
                while (true)
                {
                    await Task.Delay(15000, t);
                    long idle = DateTime.UtcNow.Ticks - Interlocked.Read(ref lastRx);
                    if (idle > TimeSpan.FromSeconds(40).Ticks) { Kill(); return; }
                    await Send(0xC0, new List<byte>());
                }
            }
            catch { }
        }

        async Task Receive()
        {
            byte[] chunk = new byte[16384];
            List<byte> buf = new List<byte>();
            while (true)
            {
                WebSocketReceiveResult r = await ws.ReceiveAsync(new ArraySegment<byte>(chunk), stop.Token);
                if (r.MessageType == WebSocketMessageType.Close) return;
                Interlocked.Exchange(ref lastRx, DateTime.UtcNow.Ticks);
                for (int i = 0; i < r.Count; i++) buf.Add(chunk[i]);
                if (buf.Count > 2000000) return;

                // 一個 WebSocket 訊框可能有半個或好幾個 MQTT 封包
                while (true)
                {
                    int len = 0, mul = 1, p = 1; bool full = false;
                    while (p < buf.Count && p < 5)
                    {
                        byte b = buf[p++];
                        len += (b & 127) * mul; mul *= 128;
                        if ((b & 128) == 0) { full = true; break; }
                    }
                    if (!full || buf.Count < p + len) break;
                    byte head = buf[0];
                    byte[] body = buf.GetRange(p, len).ToArray();
                    buf.RemoveRange(0, p + len);

                    int type = head >> 4;
                    if (type == 2)
                    {
                        if (body.Length < 2 || body[1] != 0) return;
                        List<byte> s = new List<byte>();
                        s.Add(0); s.Add(1); Str(s, subTopic); s.Add(0);
                        await Send(0x82, s);
                    }
                    else if (type == 9)
                    {
                        if (body.Length < 3 || body[2] == 0x80) return;
                        SetOnline(true);
                    }
                    else if (type == 3 && body.Length >= 2)
                    {
                        int off = 2 + (body[0] << 8 | body[1]) + ((head & 6) != 0 ? 2 : 0);
                        if (off > body.Length) continue;
                        byte[] payload = new byte[body.Length - off];
                        Buffer.BlockCopy(body, off, payload, 0, payload.Length);
                        Action<byte[]> h = Message; if (h != null) h(payload);
                    }
                }
            }
        }

        public async void Publish(string topic, byte[] payload)
        {
            if (!Online) return;
            List<byte> b = new List<byte>();
            Str(b, topic); b.AddRange(payload);
            try { await Send(0x30, b); } catch { Kill(); }
        }

        async Task Send(byte head, List<byte> body)
        {
            List<byte> o = new List<byte>();
            o.Add(head);
            int n = body.Count;
            do { int d = n % 128; n /= 128; o.Add((byte)(n > 0 ? d | 128 : d)); } while (n > 0);
            o.AddRange(body);
            await sendLock.WaitAsync();
            try { await ws.SendAsync(new ArraySegment<byte>(o.ToArray()), WebSocketMessageType.Binary, true, stop.Token); }
            finally { sendLock.Release(); }
        }

        static void Str(List<byte> o, string s)
        {
            byte[] b = Encoding.UTF8.GetBytes(s);
            o.Add((byte)(b.Length >> 8)); o.Add((byte)b.Length); o.AddRange(b);
        }
    }
}
