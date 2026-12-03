# PaperStation

3D 人體動作研究工作台，整理 19 篇原始收藏與 12 篇延伸文獻。從核心閱讀路線進入論文導讀，再用骨架動畫、潛空間熱圖和方法對照理解生成與編輯。

[開啟 GitHub Pages 線上版](https://billsavart.github.io/PaperStation/)

線上版提供原始來源連結。本機版可開啟放在專案根目錄的 PDF。

在 macOS 開啟網頁。

```sh
open index.html
```

也可在此資料夾啟動本機伺服器，然後開啟 `http://127.0.0.1:8765/`。需要固定網址來保留閱讀紀錄時，請使用同一個瀏覽器和網址。

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

收藏、已讀進度與筆記存於目前的瀏覽器與站址。新增文獻時編輯 `assets/papers.js`，本地 PDF 的檔名須和根目錄一致。動畫及熱圖用於解釋概念，文獻評估以各原始來源為準。
