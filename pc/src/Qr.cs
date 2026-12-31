using System;
using System.Collections.Generic;
using System.Text;

namespace Podium
{
    // QR Code 產生器：byte 模式、容錯等級 M、版本 1–9（最多 180 位元組）。
    public static class Qr
    {
        static readonly int[] EccLen = { 0, 10, 16, 26, 18, 24, 16, 18, 22, 22 };
        static readonly int[] Blocks = { 0, 1, 1, 1, 2, 2, 4, 4, 4, 5 };
        static readonly int[][] Align = { null, new int[0], new[]{6,18}, new[]{6,22}, new[]{6,26}, new[]{6,30}, new[]{6,34},
            new[]{6,22,38}, new[]{6,24,42}, new[]{6,26,46} };

        static int Raw(int v)
        {
            int r = (16 * v + 128) * v + 64;
            if (v >= 2) { int a = v / 7 + 2; r -= (25 * a - 10) * a - 55; if (v >= 7) r -= 36; }
            return r / 8;
        }

        static int Mul(int x, int y)
        {
            int z = 0;
            for (int i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >> 7) * 0x11D); z ^= ((y >> i) & 1) * x; }
            return z;
        }

        public static bool[,] Encode(string text)
        {
            byte[] data = Encoding.UTF8.GetBytes(text);
            int v = 1;
            while (v <= 9 && Raw(v) - EccLen[v] * Blocks[v] < data.Length + 2) v++;
            if (v > 9) throw new ArgumentException("網址太長，放不進 QR 碼。");
            int cap = Raw(v) - EccLen[v] * Blocks[v];

            List<int> bits = new List<int>();
            Put(bits, 4, 4); Put(bits, data.Length, 8);
            foreach (byte b in data) Put(bits, b, 8);
            Put(bits, 0, Math.Min(4, cap * 8 - bits.Count));
            while (bits.Count % 8 != 0) bits.Add(0);
            for (int pad = 0xEC; bits.Count < cap * 8; pad ^= 0xEC ^ 0x11) Put(bits, pad, 8);
            int[] cw = new int[cap];
            for (int i = 0; i < bits.Count; i++) cw[i / 8] |= bits[i] << (7 - i % 8);

            int[] all = Interleave(cw, v);
            int size = v * 4 + 17;
            bool[,] m = new bool[size, size], fn = new bool[size, size];
            Patterns(m, fn, v, size);
            Place(m, fn, all, size);

            int best = 0, bestScore = int.MaxValue;
            for (int k = 0; k < 8; k++)
            {
                Mask(m, fn, k, size); Format(m, fn, k, size);
                int s = Score(m, size);
                if (s < bestScore) { bestScore = s; best = k; }
                Mask(m, fn, k, size);
            }
            Mask(m, fn, best, size); Format(m, fn, best, size);
            return m; // m[y, x]
        }

        static void Put(List<int> b, int val, int n) { for (int i = n - 1; i >= 0; i--) b.Add((val >> i) & 1); }

        static int[] Interleave(int[] data, int v)
        {
            int nb = Blocks[v], el = EccLen[v], raw = Raw(v);
            int shortCount = nb - raw % nb, shortLen = raw / nb - el;
            int[] gen = new int[el]; gen[el - 1] = 1;
            int root = 1;
            for (int i = 0; i < el; i++)
            {
                for (int j = 0; j < el; j++) { gen[j] = Mul(gen[j], root); if (j + 1 < el) gen[j] ^= gen[j + 1]; }
                root = Mul(root, 2);
            }
            int[][] d = new int[nb][], e = new int[nb][];
            int k = 0;
            for (int b = 0; b < nb; b++)
            {
                int len = shortLen + (b < shortCount ? 0 : 1);
                d[b] = new int[len]; Array.Copy(data, k, d[b], 0, len); k += len;
                int[] r = new int[el];
                foreach (int x in d[b])
                {
                    int f = x ^ r[0];
                    Array.Copy(r, 1, r, 0, el - 1); r[el - 1] = 0;
                    for (int j = 0; j < el; j++) r[j] ^= Mul(gen[j], f);
                }
                e[b] = r;
            }
            List<int> o = new List<int>();
            for (int i = 0; i <= shortLen; i++) for (int b = 0; b < nb; b++) if (i < d[b].Length) o.Add(d[b][i]);
            for (int i = 0; i < el; i++) for (int b = 0; b < nb; b++) o.Add(e[b][i]);
            return o.ToArray();
        }

        static void Set(bool[,] m, bool[,] fn, int x, int y, bool on) { m[y, x] = on; fn[y, x] = true; }

        static void Patterns(bool[,] m, bool[,] fn, int v, int n)
        {
            for (int i = 0; i < n; i++) { Set(m, fn, 6, i, i % 2 == 0); Set(m, fn, i, 6, i % 2 == 0); }
            int[][] c = { new[] { 3, 3 }, new[] { n - 4, 3 }, new[] { 3, n - 4 } };
            foreach (int[] p in c)
                for (int dy = -4; dy <= 4; dy++) for (int dx = -4; dx <= 4; dx++)
                {
                    int d = Math.Max(Math.Abs(dx), Math.Abs(dy)), x = p[0] + dx, y = p[1] + dy;
                    if (x >= 0 && x < n && y >= 0 && y < n) Set(m, fn, x, y, d != 2 && d != 4);
                }
            int[] a = Align[v]; int L = a.Length;
            for (int i = 0; i < L; i++) for (int j = 0; j < L; j++)
            {
                if ((i == 0 && j == 0) || (i == 0 && j == L - 1) || (i == L - 1 && j == 0)) continue;
                for (int dy = -2; dy <= 2; dy++) for (int dx = -2; dx <= 2; dx++)
                    Set(m, fn, a[i] + dx, a[j] + dy, Math.Max(Math.Abs(dx), Math.Abs(dy)) != 1);
            }
            Format(m, fn, 0, n);
            if (v >= 7)
            {
                int r = v;
                for (int i = 0; i < 12; i++) r = (r << 1) ^ ((r >> 11) * 0x1F25);
                int bits = v << 12 | r;
                for (int i = 0; i < 18; i++)
                {
                    bool b = ((bits >> i) & 1) != 0; int p = n - 11 + i % 3, q = i / 3;
                    Set(m, fn, p, q, b); Set(m, fn, q, p, b);
                }
            }
        }

        static void Format(bool[,] m, bool[,] fn, int mask, int n)
        {
            int data = mask, r = data; // 等級 M 的代碼是 00
            for (int i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 0x537);
            int bits = (data << 10 | r) ^ 0x5412;
            Func<int, bool> b = delegate(int i) { return ((bits >> i) & 1) != 0; };
            for (int i = 0; i <= 5; i++) Set(m, fn, 8, i, b(i));
            Set(m, fn, 8, 7, b(6)); Set(m, fn, 8, 8, b(7)); Set(m, fn, 7, 8, b(8));
            for (int i = 9; i < 15; i++) Set(m, fn, 14 - i, 8, b(i));
            for (int i = 0; i < 8; i++) Set(m, fn, n - 1 - i, 8, b(i));
            for (int i = 8; i < 15; i++) Set(m, fn, 8, n - 15 + i, b(i));
            Set(m, fn, 8, n - 8, true);
        }

        static void Place(bool[,] m, bool[,] fn, int[] cw, int n)
        {
            int i = 0;
            for (int right = n - 1; right >= 1; right -= 2)
            {
                if (right == 6) right = 5;
                for (int vert = 0; vert < n; vert++) for (int j = 0; j < 2; j++)
                {
                    int x = right - j; bool up = ((right + 1) & 2) == 0; int y = up ? n - 1 - vert : vert;
                    if (!fn[y, x] && i < cw.Length * 8) { m[y, x] = ((cw[i >> 3] >> (7 - (i & 7))) & 1) != 0; i++; }
                }
            }
        }

        static void Mask(bool[,] m, bool[,] fn, int k, int n)
        {
            for (int y = 0; y < n; y++) for (int x = 0; x < n; x++)
            {
                if (fn[y, x]) continue;
                bool f;
                switch (k)
                {
                    case 0: f = (x + y) % 2 == 0; break;
                    case 1: f = y % 2 == 0; break;
                    case 2: f = x % 3 == 0; break;
                    case 3: f = (x + y) % 3 == 0; break;
                    case 4: f = (x / 3 + y / 2) % 2 == 0; break;
                    case 5: f = x * y % 2 + x * y % 3 == 0; break;
                    case 6: f = (x * y % 2 + x * y % 3) % 2 == 0; break;
                    default: f = ((x + y) % 2 + x * y % 3) % 2 == 0; break;
                }
                if (f) m[y, x] = !m[y, x];
            }
        }

        static int Score(bool[,] m, int n)
        {
            int s = 0, dark = 0;
            for (int y = 0; y < n; y++)
            {
                int rh = 0, rv = 0;
                for (int x = 0; x < n; x++)
                {
                    if (m[y, x]) dark++;
                    rh = x > 0 && m[y, x] == m[y, x - 1] ? rh + 1 : 1; if (rh == 5) s += 3; else if (rh > 5) s++;
                    rv = x > 0 && m[x, y] == m[x - 1, y] ? rv + 1 : 1; if (rv == 5) s += 3; else if (rv > 5) s++;
                    if (x > 0 && y > 0 && m[y, x] == m[y - 1, x] && m[y, x] == m[y, x - 1] && m[y, x] == m[y - 1, x - 1]) s += 3;
                }
            }
            return s + Math.Abs(dark * 20 - n * n * 10) / (n * n) * 10;
        }
    }
}
