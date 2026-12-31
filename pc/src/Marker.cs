using System;
using System.Collections.Generic;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

namespace Podium
{
    // 蓋在放映畫面上的螢光筆：半透明、滑鼠可穿透、不搶焦點，不會改到簡報檔。
    public class Marker : Form
    {
        public int Page;
        public TextSpot Spot;

        public Marker()
        {
            FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual;
            TopMost = true; BackColor = Color.FromArgb(255, 208, 40); Opacity = 0.36;
            Bounds = new Rectangle(0, 0, 10, 10);
        }
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override CreateParams CreateParams
        {
            get { CreateParams c = base.CreateParams; c.ExStyle |= 0x20 | 0x80 | 0x80000 | 0x08000000; return c; } // 穿透、工具視窗、分層、不啟用
        }

        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);

        public void Put(int page, TextSpot s, Rectangle r)
        {
            Page = page; Spot = s;
            if (r.Width < 4 || r.Height < 4) { Clear(); return; }
            Bounds = r;
            if (!Visible) Show();
            try { SetWindowPos(Handle, new IntPtr(-1), 0, 0, 0, 0, 0x13); } catch (Exception) { } // 保持在放映視窗上面
        }
        public void Clear() { Spot = null; if (Visible) Hide(); }

        // 投影片座標 -> 螢幕像素；比例不同時投影片置中、上下或左右留黑邊
        public static Rectangle Map(Rectangle win, float sw, float sh, TextSpot s)
        {
            if (sw <= 0 || sh <= 0) return Rectangle.Empty;
            float k = Math.Min(win.Width / sw, win.Height / sh), ox = win.X + (win.Width - sw * k) / 2, oy = win.Y + (win.Height - sh * k) / 2;
            float pad = 4;
            RectangleF r = new RectangleF(ox + (s.X - pad) * k, oy + (s.Y - pad / 2) * k, (s.W + 2 * pad) * k, (s.H + pad) * k);
            return Rectangle.Intersect(Rectangle.Round(r), win);
        }

        static string Norm(string s)
        {
            StringBuilder b = new StringBuilder();
            foreach (char c in s.Normalize(NormalizationForm.FormKC).ToLowerInvariant()) if (char.IsLetterOrDigit(c)) b.Append(c);
            return b.ToString();
        }
        static HashSet<string> Pairs(string s)
        {
            HashSet<string> h = new HashSet<string>(); s = Norm(s);
            for (int i = 0; i + 1 < s.Length; i++) h.Add(s.Substring(i, 2));
            return h;
        }

        // 找出投影片上和「剛剛說的話＋講稿那一句」最像的一段；都不像就回傳 null
        public static TextSpot Match(List<TextSpot> spots, string sentence, string heard, TextSpot current)
        {
            string hn = Norm(heard); if (hn.Length > 24) hn = hn.Substring(hn.Length - 24);
            HashSet<string> H = Pairs(hn), Q = Pairs(sentence);
            List<HashSet<string>> sets = new List<HashSet<string>>();
            Dictionary<string, int> df = new Dictionary<string, int>();
            foreach (TextSpot s in spots)
            {
                HashSet<string> p = Pairs(s.Text); sets.Add(p);
                foreach (string g in p) { int n; df.TryGetValue(g, out n); df[g] = n + 1; }
            }
            TextSpot best = null; double top = 0, cur = 0;
            for (int i = 0; i < spots.Count; i++)
            {
                double hit = 0, all = 0; int count = 0;
                foreach (string g in sets[i])
                {
                    double w = 1.0 / df[g]; all += w;       // 每段都有的詞（例如公司名）比重降低
                    if (H.Contains(g)) { hit += w; count++; } else if (Q.Contains(g)) { hit += w * 0.7; count++; }
                }
                if (count == 0 || (count < 2 && sets[i].Count > 1)) continue;
                double score = hit / Math.Sqrt(all + 1) * (spots[i].Title ? 0.7 : 1);
                if (score < (sets[i].Count <= 3 ? 0.45 : 0.75)) continue;
                if (spots[i] == current) cur = score;
                if (score > top) { top = score; best = spots[i]; }
            }
            return current != null && cur >= top * 0.85 ? current : best;  // 差不多時不跳，避免標記閃來閃去
        }
    }
}
