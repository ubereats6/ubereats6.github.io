# v22 測試原始碼
Windows 安裝 Node.js 22 後，執行 BUILD-v22.cmd（需要網路）。輸出 dist/AniimoEggMapHUD-Portable-v0.22.0.exe。測試版尚未實機打包驗證。先從系統匣完全退出 v21。此版使用原本 appId 與設定位置，測試前建議備份使用者設定。

分類設定可透過 maps.json 的 uiCategories 陣列提供，例如 [{"id":"normal","label":"一般地宮","hasTide":false},{"id":"tidal","label":"潮汐地宮","hasTide":true}]；未提供時使用內建預設。新增分類可用 mapCategory 字串匹配每張地圖的 mapCategory。修改線上 maps.json 時仍需重新生成 database-version.json；本測試不需要修改線上資料。

版本檢查只通知並開啟 Releases，尚未實作 EXE 自動安裝、簽章及復原。不得當成正式自動更新版發布。
