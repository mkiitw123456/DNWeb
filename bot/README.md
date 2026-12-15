# DDStar Discord 活躍度統計

Bot 將文字訊息數量和語音毫秒數寫入本機 `.local/discord-activity.json`，每天台灣時間 09:00 起（每 15 秒檢查一次，離線則重啟後補傳）透過網站簽章 API 批次同步到 Supabase。網站後台顯示最近一次同步的數字。計時日以台灣時間 09:00 為界；同一非 AFK 語音頻道內有至少兩位非 Bot 成員才計時。統計不發星星。

在根目錄的 `.env` 設定 `DISCORD_BOT_TOKEN`、`DISCORD_GUILD_ID` 和 `DDSTAR_SITE_URL`。網站需設定相同的 Token 和伺服器 ID。Bot 需要能看到對應頻道，只保存成員 ID、日期及數量。保留本機統計檔可在斷線或重啟後續傳，網站會忽略已收到的批次。

Windows 使用 Node.js 22.12 以上。在系統管理員 PowerShell 執行 `.\bot\install-startup.ps1`，再執行 `Start-ScheduledTask -TaskName "DDStar Discord Activity"`。排程在開機後以安裝者的一般使用者權限啟動，失敗時每分鐘重試。安裝後可在工作排程器檢查狀態，或查看 `.local/discord-worker.log`。電腦關機或 Bot 斷線期間不計時。手動測試前先停止現有服務以免重複啟動。
