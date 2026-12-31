using System;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;

namespace Podium
{
    // 配對碼 -> 頻道名稱、加密金鑰、驗證金鑰。
    // 封包格式：IV(16) + AES-256-CBC 密文 + HMAC-SHA256(32)，先加密再驗證。
    // 方向字元（P=電腦送出、C=手機送出）也算進 HMAC，避免把訊息原封不動送回去騙過對方。
    public class Secure
    {
        const string Alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
        readonly byte[] encKey, macKey;
        public readonly string Room;

        public Secure(string code)
        {
            byte[] secret = Encoding.ASCII.GetBytes(code);
            encKey = Hmac(secret, Encoding.ASCII.GetBytes("podium-v1-enc"));
            macKey = Hmac(secret, Encoding.ASCII.GetBytes("podium-v1-mac"));
            byte[] room = Hmac(secret, Encoding.ASCII.GetBytes("podium-v1-room"));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 10; i++) sb.Append(room[i].ToString("x2"));
            Room = sb.ToString();
        }

        public static byte[] RandomBytes(int n)
        {
            byte[] b = new byte[n];
            using (RandomNumberGenerator r = RandomNumberGenerator.Create()) r.GetBytes(b);
            return b;
        }

        public static string NewCode() // 16 字，共 80 bits
        {
            byte[] b = RandomBytes(16);
            char[] c = new char[16];
            for (int i = 0; i < 16; i++) c[i] = Alphabet[b[i] & 31];
            return new string(c);
        }

        public static bool ValidCode(string s)
        {
            if (s == null || s.Length != 16) return false;
            foreach (char c in s) if (Alphabet.IndexOf(c) < 0) return false;
            return true;
        }

        static byte[] Hmac(byte[] key, byte[] data)
        {
            using (HMACSHA256 h = new HMACSHA256(key)) return h.ComputeHash(data);
        }

        byte[] Mac(char dir, byte[] buf, int len)
        {
            byte[] m = new byte[len + 1];
            m[0] = (byte)dir;
            Buffer.BlockCopy(buf, 0, m, 1, len);
            return Hmac(macKey, m);
        }

        public byte[] Seal(char dir, string text)
        {
            byte[] iv = RandomBytes(16), plain = Encoding.UTF8.GetBytes(text), ct;
            using (Aes aes = Aes.Create())
            {
                aes.Mode = CipherMode.CBC; aes.Padding = PaddingMode.PKCS7;
                using (ICryptoTransform t = aes.CreateEncryptor(encKey, iv))
                    ct = t.TransformFinalBlock(plain, 0, plain.Length);
            }
            byte[] o = new byte[16 + ct.Length + 32];
            Buffer.BlockCopy(iv, 0, o, 0, 16);
            Buffer.BlockCopy(ct, 0, o, 16, ct.Length);
            Buffer.BlockCopy(Mac(dir, o, 16 + ct.Length), 0, o, 16 + ct.Length, 32);
            return o;
        }

        // 驗證失敗回傳 null
        public string Open(char dir, byte[] p)
        {
            if (p == null || p.Length < 64 || (p.Length - 48) % 16 != 0) return null;
            int body = p.Length - 32;
            byte[] mac = Mac(dir, p, body);
            int diff = 0;
            for (int i = 0; i < 32; i++) diff |= mac[i] ^ p[body + i];
            if (diff != 0) return null;
            byte[] iv = new byte[16];
            Buffer.BlockCopy(p, 0, iv, 0, 16);
            try
            {
                using (Aes aes = Aes.Create())
                {
                    aes.Mode = CipherMode.CBC; aes.Padding = PaddingMode.PKCS7;
                    using (ICryptoTransform t = aes.CreateDecryptor(encKey, iv))
                        return Encoding.UTF8.GetString(t.TransformFinalBlock(p, 16, body - 16));
                }
            }
            catch (CryptographicException) { return null; }
        }
    }
}
