# 簡報神器

用手機翻 PowerPoint，投影布幕同步換頁，手機同時顯示那一頁的講稿。

- **影片、試用與下載**：<https://yoyo60504-glitch.github.io/Zeo/demo.html>
- **手機端**：這個 repository 的根目錄，用 GitHub Pages 開啟（Settings → Pages → Branch 選 `main`、`/(root)`）。
- **電腦端**：下載 [`pc/PPTRemote.exe`](pc/PPTRemote.exe)，需要 Windows 和桌面版 PowerPoint。原始碼在 `pc/src`，按兩下 `pc/build.bat` 可以自己編譯。
- **完整說明**：[`pc/README.txt`](pc/README.txt)

電腦和手機透過公開的 MQTT broker 傳訊息，內容以 AES-256 加密、HMAC-SHA256 驗證。講稿只存在手機裡。

> 不要上傳 `podium-settings.json`，裡面有配對碼。

QR 碼掃描使用 [jsQR](https://github.com/cozmo/jsQR)（Apache License 2.0）。
