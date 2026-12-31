簡報神器：使用說明
====================

資料夾
  PPTRemote.exe      電腦端程式
  src, build.bat         電腦端原始碼；按兩下 build.bat 可用 Windows 內建的編譯器自己重編
  （上一層資料夾）               手機端網頁，要放到網路上（只需做一次）


一、把手機網頁放上網（只做一次）
  手機的離線和相機功能需要 https 網址，用 GitHub Pages 免費就能有。
  1. 登入 github.com，新增一個 Public 的 repository，名稱例如 podium。
  2. 按 uploading an existing file，把 podium-github 資料夾「裡面」的所有檔案和資料夾拖進去，按 Commit changes。
  3. 到 Settings > Pages，Branch 選 main 和 /(root)，按 Save。
  4. 等一兩分鐘，網址會是 https://yoyo60504-glitch.github.io/Zeo/
  放上去的只有程式。講稿和配對碼都存在你的手機和電腦裡，不會上傳到 GitHub。


二、配對
  1. 電腦打開 PPTRemote.exe，把上面的網址貼到下方欄位，按儲存。
  2. 手機先用瀏覽器打開網址，加到主畫面：
       iPhone  Safari > 分享 > 加入主畫面
       Android Chrome > 選單 > 新增至主畫面
  3. 從主畫面打開「簡報神器」，按右上角「未配對」> 掃描配對，掃電腦上的 QR 碼。
  iPhone 請用簡報神器裡面的掃描。用系統相機掃會開到 Safari，它和主畫面的簡報神器各存各的資料。
  配對會記住，之後不用再掃。


三、放講稿
  方法 A：講稿寫在 PowerPoint 的備忘稿，手機按左上角講稿名稱 >「從電腦抓備忘稿」。
  方法 B：「新增講稿」後整份貼上，用這種格式分頁：
       # 1 封面
       各位老師、同學好……
       # 2 研究動機
       為什麼會想做這個題目……
  從電腦抓的稿會另存一份新的，不會蓋掉你在手機上改過的。


四、報告時
  開始放映／下一步   會照順序播動畫，不會跳過
  跳頁               直接跳到指定頁
  黑畫面             讓投影幕變黑，再按一次恢復
  計時               點一下開始，再點一下暫停；剩 3 分鐘變黃，超時變紅
  進度線             白線是頁數進度，黃色刻度是時間進度；黃色跑到白線前面，就是講太慢了
  手機斷線時講稿照樣能看、能翻，只是不會動到電腦。連回來會自動對到目前的頁面。


五、常見狀況
  Windows 顯示「已保護您的電腦」
    因為 exe 沒有購買數位簽章。可以按「其他資訊 > 仍要執行」，或用 build.bat 自己編譯。
  手機顯示「PowerPoint 沒開」，但其實開著
    PowerPoint 和簡報神器要用同樣的權限開。兩個都不要用「以系統管理員身分執行」。
  「網路中繼」一直連線中
    學校可能擋了 8884 和 8084 埠。電腦改連手機熱點通常可以解決。
  只支援 Windows 桌面版 PowerPoint
    Canva、Google 簡報、PowerPoint 網頁版和 Mac 都不能遙控。
  想先練習
    在命令提示字元執行 PPTRemote.exe --demo，會用 8 頁假簡報，不需要 PowerPoint。


六、安全
  訊息走公開的 broker，所以全部用 AES-256 加密，再加 HMAC-SHA256 驗證，並擋掉重播的舊訊息。
  別人看不到講稿，也不能控制你的簡報。
  配對碼等於鑰匙。QR 碼不要投影出去；如果被拍到，按「換一組配對碼」。
  exe 旁邊的 podium-settings.json 裡有配對碼，在公用電腦用完記得一起刪掉。


第三方元件：jsQR（Apache License 2.0，授權全文在 上一層的 jsQR-LICENSE.txt）
