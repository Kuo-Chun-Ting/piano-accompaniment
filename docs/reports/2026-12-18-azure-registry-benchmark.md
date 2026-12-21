# Azure 映像拉取時間比較

2026-12-19 的 `fc7da59` 將[部署流程](../../.github/workflows/deploy.yml)改為把通過測試的 GitHub Container Registry（GHCR）映像匯入 Azure Container Registry（ACR）。兩邊的映像摘要相符後，才讓 Azure Container Apps 從 ACR 部署。

## 已取得的數據

[正式站計時紀錄](2026-12-17-azure-model-storage-benchmark.md#acr-映像拉取)顯示，12 月 18 日從 GHCR 拉取映像三次，平均 58.69 秒。12 月 19 日從 ACR 拉取一次，耗時 22.70 秒。兩者相差 35.99 秒。測量日期、樣本數和快取條件不同，無法由此推估每次啟動能省多少時間。

## 同一映像的對照方法

要單獨比較兩個倉庫的速度，需在相同條件下重測。上述正式站紀錄沒有這組對照數據。

1. 用[映像匯入](https://learn.microsoft.com/en-us/azure/container-registry/container-registry-import-images)複製同一份 Linux amd64 映像，核對平台和摘要。維持私有存取。
2. 在同一個東亞區環境建立兩個[手動 Job](https://learn.microsoft.com/en-us/azure/container-apps/jobs)，各用 4 vCPU、8 GiB、單副本、無重試。只改映像來源與讀取權限。容器啟動後立即退出，不掛載模型或執行推論。
3. 依 GHCR → ACR、ACR → GHCR、GHCR → ACR 的順序逐一執行。記錄每次的執行編號、副本、排程至啟動時間及 `PulledImage` 回報的拉取秒數。缺少事件時保留缺值。
4. 分開列出已知命中快取和快取狀態不明的結果。比較同條件下每輪拉取時間的差值、中位數和範圍。
5. 測試完成或中止後，刪除臨時 Job 並移除測試專用權限與憑證。
