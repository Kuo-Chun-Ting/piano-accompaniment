# GitHub Actions 升級至 Node.js 24

部署 #25 的測試工作出現 Node.js 20 警告。2026-12-20 的 `174e944` 更新了[部署流程](../.github/workflows/deploy.yml)使用的六個 Action。這次只改版本，保留原有參數、權限和部署順序。

| Action | 升級前 | 升級後 |
| --- | --- | --- |
| `actions/checkout` | v4 | v7 |
| `actions/setup-node` | v4 | v7 |
| `docker/setup-buildx-action` | v3 | v4 |
| `docker/build-push-action` | v6 | v7 |
| `docker/login-action` | v3 | v4 |
| `azure/login` | v2 | v3 |

`actions/upload-artifact@v7`、`actions/download-artifact@v8` 和 `Azure/static-web-apps-deploy@v1` 沿用原版本。

## 部署驗證

在 GitHub Actions 的執行紀錄檢查 Node.js 20 警告是否消失，並確認測試、映像發布與 Azure 部署成功。另檢查 npm 與 Docker 的快取紀錄，以及 Azure 的登入結果。
