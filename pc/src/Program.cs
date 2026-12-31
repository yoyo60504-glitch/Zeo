using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly: AssemblyTitle("簡報神器")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.5.2", FrameworkDisplayName = ".NET Framework 4.5.2")]

namespace Podium
{
    public class Settings
    {
        public string code = "";
        public const string DefaultUrl = "https://yoyo60504-glitch.github.io/Zeo/";
        public string phoneUrl = DefaultUrl;
        public string[] brokers = { "wss://broker.hivemq.com:8884/mqtt", "wss://broker.emqx.io:8084/mqtt" };

        static string path;
        public static Settings Load()
        {
            // 放在 exe 旁邊，整個資料夾可以帶在隨身碟上；沒有寫入權限才改存 AppData
            path = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "podium-settings.json");
            string alt = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Podium", "podium-settings.json");
            Settings s = null;
            foreach (string p in new[] { path, alt })
            {
                try { if (File.Exists(p)) { s = new JavaScriptSerializer().Deserialize<Settings>(File.ReadAllText(p, Encoding.UTF8)); if (s != null) { path = p; break; } } }
                catch { }
            }
            if (s == null) s = new Settings();
            if (!GoodUrl(s.phoneUrl)) s.phoneUrl = DefaultUrl; // 沒填或貼錯，就用內建網址
            if (s.brokers == null || s.brokers.Length == 0) s.brokers = new Settings().brokers;
            if (!Secure.ValidCode(s.code)) { s.code = Secure.NewCode(); s.Save(alt); }
            return s;
        }
        // 擋掉常見的貼錯：GitHub 的管理頁、登入頁等不是手機網頁
        public static bool GoodUrl(string u)
        {
            Uri x;
            if (!Uri.TryCreate(u, UriKind.Absolute, out x) || x.Scheme != "https") return false;
            string h = x.Host.ToLowerInvariant();
            foreach (string bad in new[] { "github.com", "google.com", "claude.ai", "microsoft.com", "live.com" })
                if (h == bad || h.EndsWith("." + bad)) return false;
            return true;
        }
        void Save(string alt)
        {
            string json = new JavaScriptSerializer().Serialize(this);
            try { File.WriteAllText(path, json, new UTF8Encoding(false)); }
            catch { path = alt; try { Directory.CreateDirectory(Path.GetDirectoryName(alt)); File.WriteAllText(alt, json, new UTF8Encoding(false)); } catch { } }
        }
        public void Save()
        {
            Save(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Podium", "podium-settings.json"));
        }
    }

    public class MainForm : Form
    {
        static readonly Color Paper = Color.FromArgb(243, 244, 238), Ink = Color.FromArgb(28, 44, 37),
            Board = Color.FromArgb(31, 56, 46), Soft = Color.FromArgb(96, 112, 104), Warn = Color.FromArgb(168, 74, 32);

        readonly Settings cfg = Settings.Load();
        readonly ISlides slides;
        readonly JavaScriptSerializer json = new JavaScriptSerializer();
        readonly string session = BitConverter.ToString(Secure.RandomBytes(8)).Replace("-", "").ToLowerInvariant();
        readonly Dictionary<string, long> lastCmd = new Dictionary<string, long>();
        readonly Queue<Dictionary<string, object>> outbox = new Queue<Dictionary<string, object>>();
        readonly List<Mqtt> links = new List<Mqtt>();
        readonly System.Windows.Forms.Timer poll = new System.Windows.Forms.Timer();

        Secure sec;
        ShowState state = new ShowState();
        string lastKey = "";
        long counter;
        int ticks;
        DateTime lastSent = DateTime.MinValue, phoneSeen = DateTime.MinValue;

        readonly PictureBox qr = new PictureBox();
        readonly Label codeLabel = new Label(), hint = new Label();
        readonly Label[] rows = { new Label(), new Label(), new Label() };
        readonly TextBox url = new TextBox();

        public MainForm(bool demo)
        {
            slides = demo ? (ISlides)new DemoSlides() : new PowerPoint();
            Text = "簡報神器" + (demo ? "（示範模式）" : "");
            AutoScaleDimensions = new SizeF(96, 96);
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(400, 628);
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Paper; ForeColor = Ink;
            Font = new Font("Microsoft JhengHei UI", 10f);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            Label top = L("用手機掃描配對", 0, 0, 400, 52, 13f, true);
            top.BackColor = Board; top.ForeColor = Color.FromArgb(238, 240, 230);
            top.TextAlign = ContentAlignment.MiddleCenter;

            qr.SetBounds(70, 68, 260, 260); qr.BackColor = Color.White; qr.SizeMode = PictureBoxSizeMode.Zoom;
            Controls.Add(qr);

            Setup(codeLabel, "", 20, 334, 360, 30, 13f, true);
            codeLabel.Font = new Font("Consolas", 14f, FontStyle.Bold); codeLabel.TextAlign = ContentAlignment.MiddleCenter;
            Setup(hint, "", 20, 364, 360, 40, 9f, false);
            hint.ForeColor = Soft; hint.TextAlign = ContentAlignment.TopCenter;

            string[] names = { "PowerPoint", "手機", "網路中繼" };
            for (int i = 0; i < 3; i++)
            {
                L(names[i], 28, 412 + i * 30, 100, 26, 10f, false).ForeColor = Soft;
                Setup(rows[i], "", 130, 412 + i * 30, 250, 26, 10f, true);
                rows[i].AutoEllipsis = true;
            }

            L("手機網頁的網址（已內建，不用改）", 28, 510, 344, 22, 9f, false).ForeColor = Soft;
            url.SetBounds(28, 534, 262, 27); url.Text = cfg.phoneUrl; Controls.Add(url);
            Button save = B("儲存", 298, 532, 74); save.Click += delegate { SaveUrl(); };
            Button renew = B("換一組配對碼", 28, 578, 140); renew.Click += delegate { Renew(); };
            Button copy = B("複製配對碼", 178, 578, 120);
            copy.Click += delegate { try { Clipboard.SetText(cfg.code); } catch { } };

            Connect();
            poll.Interval = 250; poll.Tick += delegate { Tick(); }; 
            Shown += delegate { poll.Start(); Tick(); };
            FormClosed += delegate { poll.Stop(); foreach (Mqtt m in links) m.Stop(); };
        }

        Label L(string t, int x, int y, int w, int h, float size, bool bold) { Label l = new Label(); Setup(l, t, x, y, w, h, size, bold); return l; }
        void Setup(Label l, string t, int x, int y, int w, int h, float size, bool bold)
        {
            l.Text = t; l.SetBounds(x, y, w, h); l.TextAlign = ContentAlignment.MiddleLeft;
            l.Font = new Font("Microsoft JhengHei UI", size, bold ? FontStyle.Bold : FontStyle.Regular);
            Controls.Add(l);
        }
        Button B(string t, int x, int y, int w)
        {
            Button b = new Button(); b.Text = t; b.SetBounds(x, y, w, 31);
            b.FlatStyle = FlatStyle.Flat; b.FlatAppearance.BorderColor = Soft; b.BackColor = Color.White;
            Controls.Add(b); return b;
        }

        void SaveUrl()
        {
            string u = url.Text.Trim();
            int h = u.IndexOf('#'); if (h >= 0) u = u.Substring(0, h);
            if (u.Length == 0) u = Settings.DefaultUrl;
            if (!Settings.GoodUrl(u))
            { MessageBox.Show(this, "這不是手機網頁的網址，應該像這樣：\n" + Settings.DefaultUrl, Text); return; }
            string old = cfg.phoneUrl;
            cfg.phoneUrl = u;
            try { Qr.Encode(u + "#k=" + cfg.code); }
            catch (ArgumentException e) { cfg.phoneUrl = old; MessageBox.Show(this, e.Message, Text); return; }
            url.Text = u; cfg.Save(); DrawQr();
        }

        void Renew()
        {
            if (MessageBox.Show(this, "換掉之後，已配對的手機要重新掃描。要換嗎？", Text, MessageBoxButtons.OKCancel) != DialogResult.OK) return;
            cfg.code = Secure.NewCode(); cfg.Save();
            phoneSeen = DateTime.MinValue; lastCmd.Clear(); outbox.Clear();
            Connect();
        }

        void Connect()
        {
            foreach (Mqtt m in links) m.Stop();
            links.Clear();
            sec = new Secure(cfg.code);
            Secure mine = sec;
            foreach (string b in cfg.brokers)
            {
                Mqtt m = new Mqtt(b, "podium/" + sec.Room + "/c");
                m.Message += delegate(byte[] p) { string t = mine.Open('C', p); if (t != null) Ui(delegate { if (mine == sec) OnPhone(t); }); };
                m.StateChanged += delegate { Ui(delegate { lastSent = DateTime.MinValue; ShowRows(); }); };
                links.Add(m); m.Start();
            }
            DrawQr();
        }

        void Ui(MethodInvoker a) { try { if (IsHandleCreated && !IsDisposed) BeginInvoke(a); } catch (InvalidOperationException) { } }

        void DrawQr()
        {
            string c = cfg.code;
            codeLabel.Text = c.Substring(0, 4) + " " + c.Substring(4, 4) + " " + c.Substring(8, 4) + " " + c.Substring(12);
            bool has = cfg.phoneUrl.Length > 0;
            hint.Text = has ? "用手機相機掃描，或在手機的簡報神器裡按「掃描配對」" : "還沒填手機網頁的網址。先在下面填好，\n掃描後才會直接打開。";
            hint.ForeColor = has ? Soft : Warn;
            bool[,] m = Qr.Encode(has ? cfg.phoneUrl + "#k=" + c : "PODIUM:" + c);
            int n = m.GetLength(0), px = 8, q = 4;
            Bitmap bmp = new Bitmap((n + 2 * q) * px, (n + 2 * q) * px);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.Clear(Color.White);
                for (int y = 0; y < n; y++) for (int x = 0; x < n; x++)
                    if (m[y, x]) g.FillRectangle(Brushes.Black, (x + q) * px, (y + q) * px, px, px);
            }
            Image old = qr.Image; qr.Image = bmp; if (old != null) old.Dispose();
        }

        void Tick()
        {
            try { state = slides.Read(); }
            catch (Exception) { }                        // PowerPoint 正忙或剛好在關閉：保留上一次的狀態，下次再讀
            string k = state.Key();
            if (k != lastKey || (DateTime.UtcNow - lastSent).TotalSeconds > 5) { lastKey = k; SendState(null); }
            for (int i = 0; i < 4 && outbox.Count > 0; i++) SendNote(outbox.Dequeue());
            ShowRows();
            if (++ticks % 40 == 0) { GC.Collect(); GC.WaitForPendingFinalizers(); } // 放掉 COM 參照，PowerPoint 才關得乾淨
        }

        void Row(int i, string t, bool ok) { if (rows[i].Text != t) rows[i].Text = t; rows[i].ForeColor = ok ? Ink : Warn; }

        void ShowRows()
        {
            ShowState s = state;
            if (!s.App) Row(0, "還沒打開", false);
            else if (!s.HasFile) Row(0, "沒有開啟簡報", false);
            else if (!s.Running) Row(0, "待命：" + s.Name, true);
            else Row(0, s.Done ? "放映結束" : "放映中 " + s.Index + " / " + s.Total + (s.Black ? "（黑畫面）" : ""), true);
            bool phone = (DateTime.UtcNow - phoneSeen).TotalSeconds < 25;
            Row(1, phone ? "已連線" : "等待連線", phone);
            int up = 0; List<string> n = new List<string>();
            foreach (Mqtt m in links) if (m.Online) { up++; n.Add(new Uri(m.Url).Host.Replace("broker.", "")); }
            Row(2, up == 0 ? "連線中…" : string.Join("、", n.ToArray()), up > 0);
        }

        void Send(Dictionary<string, object> o)
        {
            o["s"] = session; o["n"] = ++counter;
            byte[] p = sec.Seal('P', json.Serialize(o));
            foreach (Mqtt m in links) m.Publish("podium/" + sec.Room + "/p", p);
        }

        void SendState(string echo)
        {
            lastSent = DateTime.UtcNow;
            Dictionary<string, object> o = new Dictionary<string, object>();
            o["t"] = "st"; o["app"] = state.App; o["file"] = state.HasFile; o["run"] = state.Running;
            o["i"] = state.Index; o["total"] = state.Total; o["black"] = state.Black; o["done"] = state.Done; o["name"] = state.Name;
            if (echo != null) o["h"] = echo;
            Send(o);
        }

        // 手機的訊息要通過三關才執行：HMAC 正確、是這次開啟的 session、序號比上一個大（擋重播，也順便去掉兩個 broker 的重複）
        void OnPhone(string text)
        {
            Dictionary<string, object> o;
            try { o = json.Deserialize<Dictionary<string, object>>(text); } catch { return; }
            string t = Get(o, "t"), id = Get(o, "c");
            if (id.Length == 0 || id.Length > 40) return;
            if (t == "hi") { string h = Get(o, "h"); if (h.Length > 0 && h.Length < 40) SendState(h); if (Get(o, "s") == session) phoneSeen = DateTime.UtcNow; return; }
            if (t != "cmd" || Get(o, "s") != session) return;
            long n, last; if (!long.TryParse(Get(o, "n"), out n)) return;
            if (lastCmd.TryGetValue(id, out last) && n <= last) return;
            lastCmd[id] = n;
            phoneSeen = DateTime.UtcNow;
            string a = Get(o, "a"); int page; int.TryParse(Get(o, "p"), out page);
            try
            {
                if (a == "notes") QueueNotes(o);
                else slides.Do(a, page);
            }
            catch (Exception) { }                        // 單一指令失敗不該讓程式在報告中途跳掉
            Tick();
        }

        static string Get(Dictionary<string, object> o, string k) { object v; return o.TryGetValue(k, out v) && v != null ? Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture) : ""; }

        void QueueNotes(Dictionary<string, object> o)
        {
            outbox.Clear();
            int total = slides.NoteCount();
            object only; List<int> want = new List<int>();
            if (o.TryGetValue("only", out only) && only is System.Collections.IEnumerable && !(only is string))
                foreach (object x in (System.Collections.IEnumerable)only) want.Add(Convert.ToInt32(x));
            else for (int i = 1; i <= total; i++) want.Add(i);
            foreach (int i in want)
            {
                if (i < 1 || i > total) continue;
                Dictionary<string, object> m = new Dictionary<string, object>();
                m["t"] = "note"; m["r"] = Get(o, "r"); m["i"] = i; m["total"] = total;
                outbox.Enqueue(m);
            }
            if (total == 0) { Dictionary<string, object> m = new Dictionary<string, object>(); m["t"] = "note"; m["r"] = Get(o, "r"); m["i"] = 0; m["total"] = 0; Send(m); }
        }

        void SendNote(Dictionary<string, object> m)
        {
            try { SlideNote n = slides.ReadNote((int)m["i"]); m["title"] = n.Title; m["text"] = n.Text; }
            catch (Exception) { return; } // 讀不到就不送，手機會再要一次
            Send(m);
        }
    }

    static class Program
    {
        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

        [STAThread]
        static void Main(string[] args)
        {
            bool first;
            using (Mutex mu = new Mutex(true, "PPTRemote-single", out first))
            {
                if (!first) { MessageBox.Show("簡報神器已經開著了，看一下工作列。"); return; }
                try { SetProcessDPIAware(); } catch { }
                try { ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12; } catch { }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new MainForm(Array.IndexOf(args, "--demo") >= 0));
            }
        }
    }
}
