# Photo Lab ｜ 離線照片調色台

線上使用：<https://charlie0213.github.io/photo-color-lab/>。照片只在你的裝置上處理，不會上傳。

## 開始使用

1. **開啟照片**。用新版 Chrome 或 Edge 開啟 [index.html](index.html)，按「開啟照片」或把檔案拖進來。支援 JPG、PNG 與多數相機 RAW（依檔案內容判斷，不只看副檔名）。一次選多張會排在照片下方，每張各自保留調整與復原紀錄。
2. **調整**。右側（手機直拿在下方，橫放在右側）有濾鏡、光影、色彩、細節、局部、裁切。點兩下滑桿名稱可歸零。
3. **看清楚畫質**。「符合」顯示整張，「1:1」是一個照片像素對一個螢幕像素。點兩下照片可在兩者間切換。停止操作後，畫面會自動換成原始解析度。
4. **對照**。「對照」可拖動分割線，左邊是原圖；「按住看原圖」可快速比較。照片周圍底色可選白、淺灰、中灰。
5. **匯出**。可選 TIFF、PNG、JPG。「批量」可一次處理多張並打包成 ZIP，超過 4 GB 會自動分成多個。iPhone 匯出後會叫出分享選單，點「儲存影像」就進「照片」，批量也可一次存多張。

## 畫質規則

- 沒有任何調整、格式與尺寸也沒改時，JPG 與 PNG 直接交付原檔，位元組完全相同。
- RAW 以 16 位元、Display P3 色域、相機白平衡解碼，不自動增亮，所以一開啟可能偏暗。可按「光影」裡的「自動曝光」。超出 Display P3 的顏色仍會被收進 P3。
- 16 位元 PNG 以 16 位元讀入與輸出。TIFF 一律 16 位元。
- JPG 只要調整過就必須重新編碼，會用最高品質、4:4:4。要避免壓縮損失請選 TIFF 或 PNG。
- 保留色彩描述檔。JPG 與 PNG 保留原有 EXIF；RAW 與 TIFF 寫入相機、鏡頭、光圈、快門、ISO、焦段、日期等主要欄位。
- 裁切、90 度旋轉與翻轉不重新取樣。水平校正必須內插。

## 降噪

- **手動降噪**：分亮度與色彩，依照片實際雜訊調整，預設 0。
- **AI 降噪**：FFDNet 模型，在本機顯示卡執行，照片不上傳，預設 0，建議從 50 開始。需要 WebGPU，透過區網 http 網址開啟時不能用。手機會慢很多，也可能記憶體不足。

## 實測過的 RAW

每個機型只測過一兩個檔案，不代表涵蓋所有壓縮設定。

- **可開**：Fujifilm X-T30 II、X-T30、X-T3、X-T5、GFX50S II；Nikon Z30；Sony A7 IV；Canon R5、6D；Olympus E-M10 IV、OM-1；Panasonic S5；Pentax K-3 III；Ricoh GR IIIx；Leica SL2；Hasselblad X1D II；Phase One IQ180；Leaf Aptus 22；DJI FC4382；iPhone 12 Pro、Samsung S23 Ultra、Pixel 7 Pro。
- **打不開**：見下方限制。

## 限制

- 最大 2.68 億像素，實際上限受記憶體影響。RAW 解碼器最多使用 2 GB 記憶體，1.5 億像素等級的中片幅 RAW 很可能無法開啟。
- 實測打不開的 RAW：GoPro GPR、Sigma X3F（sd Quattro）、Nikon Z8 高效率壓縮 NEF。可先試 Adobe DNG Converter 或原廠軟體，Nikon 也可在相機改用無損壓縮。Insta360 沒有樣本，未測。
- 不支援 HEIC。交錯式 PNG 由瀏覽器解碼為 8 位元。
- 需要 iOS 16.4 以上的 Safari，或新版 Chrome、Edge、Firefox。尚未用實機 iPhone 與 Android 測試。
- 預設與收藏只存在瀏覽器，清除瀏覽資料前請先匯出備份。

## 安裝成手機 App

開啟上面的線上網址，Android Chrome 會出現「安裝」按鈕，iPhone 用 Safari 的「分享」→「加入主畫面」。安裝後可離線使用。直接開檔案或用區網網址時不能安裝。

## 在手機開啟

電腦安裝 Node.js 後雙擊「手機開啟.cmd」，手機與電腦連同一個可信任的私人 Wi-Fi，再掃 QR Code。15 分鐘後自動停止提供網頁，已開啟的頁面可繼續使用。這個入口使用未加密的區網 http，請勿對公網開放。

## 原始碼

修改 `source/` 後執行 `node source/build.cjs` 重建 index.html。第三方來源見 [來源與授權](來源與授權.md)。
