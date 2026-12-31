using System;
using System.Collections.Generic;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;

namespace Podium
{
    public class ShowState
    {
        public bool App, HasFile, Running, Black, Done;
        public int Index, Total;
        public string Name = "";
        public string Key() { return App + "|" + HasFile + "|" + Running + "|" + Black + "|" + Done + "|" + Index + "|" + Total + "|" + Name; }
    }

    public class SlideNote { public int Index; public string Title = "", Text = ""; }

    // 投影片上的一段文字；位置以投影片座標（pt）表示
    public class TextSpot { public string Text = ""; public bool Title; public float X, Y, W, H; }

    public interface ISlides
    {
        List<TextSpot> ReadSpots(int index);
        Rectangle Locate(TextSpot s);
        ShowState Read();
        void Do(string action, int page);
        int NoteCount();
        SlideNote ReadNote(int index);
    }

    // 用 COM 操作正在跑的 PowerPoint。全部都要在 UI（STA）執行緒呼叫。
    public class PowerPoint : ISlides
    {
        const int StateRunning = 1, StateBlack = 3, StateDone = 5;

        static dynamic App()
        {
            try { return Marshal.GetActiveObject("PowerPoint.Application"); }
            catch (COMException) { return null; }
        }

        // PowerPoint 忙碌時（切換動畫、開著對話框）會拒絕呼叫，稍等再試。
        static T Retry<T>(Func<T> f)
        {
            for (int i = 0; ; i++)
            {
                try { return f(); }
                catch (COMException e)
                {
                    bool busy = e.ErrorCode == unchecked((int)0x80010001) || e.ErrorCode == unchecked((int)0x8001010A);
                    if (!busy || i >= 8) throw;
                }
                Thread.Sleep(60);
            }
        }

        static dynamic Pres(dynamic app)
        {
            if ((int)app.SlideShowWindows.Count > 0) return app.SlideShowWindows[1].Presentation;
            if ((int)app.Presentations.Count == 0) return null;
            try { return app.ActivePresentation; } catch (COMException) { return null; }
        }

        public ShowState Read()
        {
            ShowState s = new ShowState();
            dynamic app = App();
            if (app == null) return s;
            s.App = true;
            dynamic pres = Pres(app);
            if (pres == null) return s;
            s.HasFile = true;
            s.Name = (string)pres.Name;
            s.Total = (int)pres.Slides.Count;
            if ((int)app.SlideShowWindows.Count == 0) return s;
            s.Running = true;
            dynamic view = app.SlideShowWindows[1].View;
            int st = (int)view.State;
            s.Black = st == StateBlack;
            s.Done = st == StateDone;
            s.Index = s.Done ? s.Total : (int)view.Slide.SlideIndex;
            return s;
        }

        public void Do(string action, int page)
        {
            Retry<int>(delegate { Act(action, page); return 0; });
        }

        static void Act(string action, int page)
        {
            dynamic app = App();
            if (app == null) return;
            if ((int)app.SlideShowWindows.Count == 0)
            {
                if (action == "start") { dynamic p = Pres(app); if (p != null) p.SlideShowSettings.Run(); }
                return;
            }
            dynamic win = app.SlideShowWindows[1];
            dynamic view = win.View;
            int st = (int)view.State;
            if (action == "black") view.State = st == StateBlack ? StateRunning : StateBlack;
            else if (action == "next")
            {
                if (st == StateBlack) view.State = StateRunning;
                else if (st != StateDone) view.Next();      // 會照順序播動畫；已結束就不動，免得跳出放映
            }
            else if (action == "prev")
            {
                if (st == StateBlack) view.State = StateRunning;
                else view.Previous();
            }
            else if (action == "goto" && page >= 1 && page <= (int)win.Presentation.Slides.Count)
                view.GotoSlide(page);
        }

        public int NoteCount()
        {
            return Retry<int>(delegate
            {
                dynamic app = App(); if (app == null) return 0;
                dynamic pres = Pres(app); if (pres == null) return 0;
                return (int)pres.Slides.Count;
            });
        }

        public SlideNote ReadNote(int index)
        {
            return Retry<SlideNote>(delegate
            {
                SlideNote n = new SlideNote(); n.Index = index;
                dynamic slide = Pres(App()).Slides[index];
                if ((int)slide.Shapes.HasTitle != 0) n.Title = Clean((string)slide.Shapes.Title.TextFrame.TextRange.Text).Replace("\n", " ");
                dynamic ph = slide.NotesPage.Shapes.Placeholders;
                int c = (int)ph.Count;
                for (int i = 1; i <= c; i++)
                {
                    dynamic shape = ph[i];
                    if ((int)shape.PlaceholderFormat.Type == 2) // ppPlaceholderBody：備忘稿文字
                    { n.Text = Clean((string)shape.TextFrame.TextRange.Text); break; }
                }
                return n;
            });
        }

        public List<TextSpot> ReadSpots(int index)
        {
            return Retry<List<TextSpot>>(delegate
            {
                List<TextSpot> o = new List<TextSpot>();
                dynamic slide = Pres(App()).Slides[index];
                int title = -1;
                try { if ((int)slide.Shapes.HasTitle != 0) title = (int)slide.Shapes.Title.Id; } catch (Exception) { }
                int n = (int)slide.Shapes.Count;
                for (int i = 1; i <= n; i++) Collect(slide.Shapes[i], title, o, 0);
                return o;
            });
        }

        static void Collect(dynamic shape, int title, List<TextSpot> o, int depth)
        {
            try
            {
                if ((int)shape.Visible == 0) return;
                int type = (int)shape.Type;
                if ((type == 6 || type == 24) && depth < 3)      // 群組、SmartArt
                {
                    int g = (int)shape.GroupItems.Count;
                    for (int i = 1; i <= g; i++) Collect(shape.GroupItems[i], title, o, depth + 1);
                    return;
                }
                if ((int)shape.HasTable != 0)
                {
                    int rows = (int)shape.Table.Rows.Count, cols = (int)shape.Table.Columns.Count;
                    for (int r = 1; r <= rows; r++) for (int c = 1; c <= cols; c++) Paragraphs(shape.Table.Cell(r, c).Shape, false, o);
                    return;
                }
                if ((int)shape.HasTextFrame != 0) Paragraphs(shape, (int)shape.Id == title, o);
            }
            catch (COMException e) { if (e.ErrorCode == unchecked((int)0x80010001)) throw; } // 個別物件讀不到就略過
            catch (Microsoft.CSharp.RuntimeBinder.RuntimeBinderException) { }
        }

        static void Paragraphs(dynamic shape, bool title, List<TextSpot> o)
        {
            if ((int)shape.TextFrame.HasText == 0) return;
            dynamic range = shape.TextFrame.TextRange;
            int n = (int)range.Paragraphs(-1, -1).Count;
            for (int i = 1; i <= n && o.Count < 200; i++)
            {
                dynamic p = range.Paragraphs(i, 1);
                TextSpot t = new TextSpot();
                t.Text = Clean((string)p.Text); if (t.Text.Length == 0) continue;
                t.Title = title;
                t.X = (float)p.BoundLeft; t.Y = (float)p.BoundTop; t.W = (float)p.BoundWidth; t.H = (float)p.BoundHeight;
                o.Add(t);
            }
        }

        [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
        [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
        [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out RECT r);
        [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref POINT p);

        public Rectangle Locate(TextSpot s)
        {
            return Retry<Rectangle>(delegate
            {
                dynamic win = App().SlideShowWindows[1];
                IntPtr h = new IntPtr(Convert.ToInt64(win.HWND));
                RECT r; POINT p = new POINT();
                if (!GetClientRect(h, out r) || !ClientToScreen(h, ref p)) return Rectangle.Empty;
                return Marker.Map(new Rectangle(p.X, p.Y, r.R, r.B),
                    (float)win.Presentation.PageSetup.SlideWidth, (float)win.Presentation.PageSetup.SlideHeight, s);
            });
        }

        static string Clean(string s)
        {
            return (s ?? "").Replace("\r\n", "\n").Replace('\r', '\n').Replace('\v', '\n').Trim();
        }
    }

    // 執行時加 --demo：不需要 PowerPoint，拿假的 8 頁簡報練習配對與操作。
    public class DemoSlides : ISlides
    {
        readonly ShowState s = new ShowState();
        static readonly string[] T = { "封面", "研究背景與動機", "文獻探討", "研究架構", "研究方法", "研究結果", "討論與建議", "Q&A" };
        public DemoSlides() { s.App = s.HasFile = true; s.Total = T.Length; s.Name = "示範簡報.pptx"; }
        public ShowState Read()
        {
            ShowState c = new ShowState();
            c.App = c.HasFile = true; c.Running = s.Running; c.Black = s.Black; c.Done = s.Done;
            c.Index = s.Index; c.Total = s.Total; c.Name = s.Name; return c;
        }
        public void Do(string a, int p)
        {
            if (a == "start") { if (!s.Running) { s.Running = true; s.Index = 1; } return; }
            if (!s.Running) return;
            if (a == "black") s.Black = !s.Black;
            else if (a == "goto") { if (p >= 1 && p <= s.Total) { s.Index = p; s.Done = s.Black = false; } }
            else if (s.Black) s.Black = false;
            else if (a == "next") { if (s.Index < s.Total) s.Index++; else s.Done = true; }
            else if (a == "prev") { if (s.Done) s.Done = false; else if (s.Index > 1) s.Index--; }
        }
        public List<TextSpot> ReadSpots(int i)
        {
            List<TextSpot> o = new List<TextSpot>();
            string[] t = { T[i - 1], "這是第 " + i + " 頁的重點", "確認備忘稿能不能傳到手機" };
            for (int k = 0; k < 3; k++) { TextSpot p = new TextSpot(); p.Text = t[k]; p.Title = k == 0; p.X = 80; p.Y = 60 + k * 120; p.W = 500; p.H = 50; o.Add(p); }
            return o;
        }
        public Rectangle Locate(TextSpot p) { return Marker.Map(System.Windows.Forms.Screen.PrimaryScreen.Bounds, 960, 540, p); }
        public int NoteCount() { return s.Total; }
        public SlideNote ReadNote(int i)
        {
            SlideNote n = new SlideNote(); n.Index = i; n.Title = T[i - 1];
            n.Text = "這是第 " + i + " 頁「" + T[i - 1] + "」的示範備忘稿。\n用來確認備忘稿能不能從電腦傳到手機。";
            return n;
        }
    }
}
