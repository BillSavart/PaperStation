"use strict";

const byId = id => document.getElementById(id);
const paperById = new Map(papers.map(paper => [paper.id, paper]));
const localFilesAvailable = location.protocol === "file:" || ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
const collectionLabel = localFilesAvailable ? "本地 PDF" : "原始收藏";
const corePaperIds = readingRoute.flatMap(stage => stage.papers);
const records = new Map();
const recordPrefix = "paperstation:paper:v1:";
const pageSize = 9;
const filters = { category: "all", limit: pageSize };
const dialog = byId("paper-dialog");
let activePaperId = null;
let detailTrigger = null;

function escapeText(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function readRecord(value) {
  try {
    const record = JSON.parse(value) || {};
    return { saved: record.saved === true, read: record.read === true, note: typeof record.note === "string" ? record.note : "" };
  } catch {
    return { saved: false, read: false, note: "" };
  }
}

function updateRecord(id, patch) {
  try {
    const key = recordPrefix + id;
    const next = { ...readRecord(localStorage.getItem(key)), ...patch };
    records.set(id, next);
    localStorage.setItem(key, JSON.stringify(next));
    return true;
  } catch {
    records.set(id, { ...records.get(id), ...patch });
    byId("app-status").textContent = "目前瀏覽器無法儲存這次變更。";
    return false;
  }
}

for (const { id } of papers) {
  try {
    records.set(id, readRecord(localStorage.getItem(recordPrefix + id)));
  } catch {
    records.set(id, readRecord(null));
  }
}

const searchIndex = new Map(papers.map(paper => [
  paper.id,
  [paper.name, paper.title, paper.authors, paper.year, paper.venue, paper.doi, categories[paper.group],
    ...paper.tags, paper.summary, paper.method, paper.evaluation, paper.takeaway].join(" ").normalize("NFKC").toLowerCase(),
]));

function paperLink(id, label = paperById.get(id).name, className = "text-button") {
  return '<button type="button" class="' + className + '" data-paper="' + id + '">' + escapeText(label) + '</button>';
}

function renderProgress() {
  const done = papers.filter(paper => records.get(paper.id).read).length;
  const coreDone = corePaperIds.filter(id => records.get(id).read).length;
  byId("progress-label").textContent = "核心已讀 " + coreDone + " / " + corePaperIds.length;
  byId("reading-progress").max = corePaperIds.length;
  byId("reading-progress").value = coreDone;
  byId("all-read-count").textContent = "已讀 " + done + " / " + papers.length;
  byId("saved-count").textContent = papers.filter(paper => records.get(paper.id).saved).length;
  byId("route-grid").querySelectorAll("[data-paper]").forEach(button => {
    const id = button.dataset.paper;
    const read = records.get(id).read;
    const status = button.querySelector("small");
    status.textContent = read ? "已讀" : paperById.get(id).year;
    status.classList.toggle("route-read", read);
  });
}

function renderRoadmap() {
  byId("route-grid").innerHTML = readingRoute.map((stage, index) => {
    const items = stage.papers.map(id => {
      const paper = paperById.get(id);
      return `<li><button class="route-paper" data-paper="${id}" type="button">
        <span>${escapeText(paper.name)}</span><small>${paper.year}</small>
      </button></li>`;
    }).join("");
    return `<article class="route-card" data-color="${stage.color}">
      <div class="route-heading"><span class="route-number" aria-label="閱讀階段 ${index + 1}">${String(index + 1).padStart(2, "0")}</span><h3>${stage.name}</h3></div>
      <p>${stage.description}</p>
      <ul class="route-papers">${items}</ul>
    </article>`;
  }).join("");
}

const comparisonRows = [
  { id: "mdm", space: "feature", mechanism: "DDPM · 預測乾淨動作 x̂₀", conditions: "文字／動作類別，補幀時保留已知區域", data: "HumanML3D、KIT-ML", metric: "生成 FID、R-Precision", meaning: "原始動作特徵去噪與幾何損失基線" },
  { id: "mld", space: "latent", mechanism: "VAE + latent DDPM", conditions: "文字／動作類別", data: "HumanML3D、KIT-ML", metric: "生成、VAE 重建與效率", meaning: "連續潛空間生成起點" },
  { id: "salad", space: "latent", mechanism: "骨架感知 latent diffusion", conditions: "生成文字與編輯提示的 attention", data: "HumanML3D、KIT-ML", metric: "文字對齊、生成品質、零樣本編輯", meaning: "關節結構及零樣本操作" },
  { id: "mola", space: "latent", mechanism: "對抗式 VAE + latent diffusion", conditions: "生成文字，採樣時加入姿勢或軌跡目標", data: "HumanML3D", metric: "生成指標、路徑誤差與重建消融", meaning: "採樣時的連續 latent 編輯控制" },
  { id: "bpphase", space: "latent", mechanism: "部位相位擷取 + Phase ControlNet 殘差注入", conditions: "文字 + 部位振幅／頻率／相位純量", data: "HumanML3D", metric: "FID、R-Precision、控制響應曲線", meaning: "文字之外的低維局部編輯介面" },
  { id: "frequencyt2m", space: "latent", mechanism: "骨架 latent + DCT 增強與頻率 attention", conditions: "文字條件", data: "HumanML3D、KIT-ML", metric: "VAE 重建、生成與頻率模組消融", meaning: "直接對照 SALAD 的頻率設計" },
  { id: "momo", space: "feature", mechanism: "預訓練 MDM + self-attention 混合（leader Q、follower K／V）", conditions: "leader 與 follower 動作（文字取樣或反演）", data: "MTB（HumanML3D 測試子集）", metric: "FID 等品質與遷移指標、消融", meaning: "免訓練 self-attention 動作遷移對照" },
  { id: "motionclr", space: "feature", mechanism: "Attention 擴散 + 免訓練注意力操控", conditions: "文字與 self-/cross-attention 權重調整", data: "HumanML3D、MotionFix 替換測項", metric: "生成品質、動作計數、未編輯區保留", meaning: "免訓練詞級與順序編輯對照" },
  { id: "motionfix", space: "feature", mechanism: "TMED · 條件式擴散", conditions: "來源動作 + 修改指令，雙條件 CFG", data: "MotionFix", metric: "G2T、G2S、AvgR", meaning: "最直接的監督式編輯基線" },
  { id: "simmotionedit", space: "feature", mechanism: "動作擴散 + 逐幀相似度", conditions: "來源動作 + 修改指令", data: "MotionFix", metric: "G2T、G2S 與相似度消融", meaning: "編輯時間定位的對照" },
  { id: "tmedit", space: "feature", mechanism: "Diffusion Transformer + 逐幀 soft mask", conditions: "來源動作 + 修改指令", data: "MotionFix", metric: "期刊摘要報告編輯評估", meaning: "以編輯強度調節來源特徵" },
  { id: "tanm", space: "feature", mechanism: "擴散 + 速度自適應 soft mask 與 SNR 噪聲衰減", conditions: "來源動作 + 局部編輯區域（摘要未明說文字條件）", data: "HumanML3D、KIT-ML", metric: "摘要報告多項核心指標", meaning: "從噪聲排程處理保留／改動邊界" },
  { id: "partmotionedit", space: "feature", mechanism: "五部位時變調節（PMM）+ 雙向交互", conditions: "來源動作 + 修改指令", data: "MotionFix", metric: "G2T、G2S、AvgR 與部位消融", meaning: "幀級與關節級之間的部位定位對照" },
  { id: "motionrefit", space: "feature", mechanism: "滑動視窗擴散 + 部位協調引導", conditions: "來源關鍵點 + 編輯文字 + 歷史幀", data: "STANCE、MotionFix", metric: "動作品質、足部指標、檢索", meaning: "編輯資料增補和部位協調" },
  { id: "jointwise", space: "feature", mechanism: "跨時間／關節軸擴散 + Soft-DTW", conditions: "來源動作 + 修改指令", data: "MotionFix", metric: "檢索、關節差異預測消融", meaning: "部位與時間定位的對照" },
  { id: "omnime", space: "feature", mechanism: "DiT + 分層、保留與語意監督", conditions: "來源動作 + 修改指令，訓練另用負指令", data: "MotionFix、STANCE Adjustment", metric: "G2T 檢索、監督消融", meaning: "變更對齊與來源保留的損失設計" },
  { id: "cime", space: "feature", mechanism: "空間正負學習 + RNIMM 非均勻時間流形", conditions: "來源動作 + 修改指令 + 變長節奏對齊", data: "MotionFix、STANCE Adjustment", metric: "編輯對齊、結構保真與變長節奏消融", meaning: "兼顧空間保留與變速／變長節拍" },
  { id: "supermotion", space: "feature", mechanism: "來源保留門控去噪", conditions: "來源動作 + 修改指令，逐步注入來源", data: "MotionFix", metric: "G2T、G2S 與門控消融", meaning: "去噪時直接保留原動作" },
  { id: "motionlab", space: "feature", mechanism: "多模態 Transformer + rectified flow", conditions: "任務指令 + 選用的來源／文字／軌跡／風格", data: "HumanML3D、MotionFix 等", metric: "生成品質、編輯檢索、約束誤差", meaning: "共用模型和時序對齊" },
  { id: "unimoflow", space: "latent", mechanism: "統一 latent flow matching + SAFE", conditions: "文字，編輯時加上來源錨定", data: "Omni-MoEdit、MotionFix 等", metric: "目標語意、編輯有效性、往返一致性", meaning: "連續潛空間的生成與編輯對照" },
  { id: "unimotion", space: "latent", mechanism: "跨模態 motion VAE + flow head", conditions: "文字，編輯時加上來源動作的雙路徑特徵", data: "HumanML3D、MotionFix", metric: "文字生成、G2T、FID 與 LRA 消融", meaning: "共用連續表徵和來源時序資訊" },
  { id: "unitmge", space: "latent", mechanism: "對比式文字–動作 VAE + latent 擴散", conditions: "CLIP 化的多模態條件，編輯以線性運算調整", data: "HumanML3D、KIT、Motion-X 子集", metric: "FID、R-Precision、MM-Dist 與編輯示例", meaning: "共享文字–動作 latent 的統一生成與編輯" },
  { id: "mobius", space: "feature", mechanism: "Qwen3 統一骨幹 + 原始動作 flow", conditions: "文字指令 + 來源動作（同一模型做描述、生成、補全、編輯）", data: "HumanML3D、MotionFix", metric: "FID、R@k、AvgR、MMDist", meaning: "免 VAE 的統一理解與編輯對照" },
  { id: "unifiedflow", space: "feature", mechanism: "逐關節 rectified flow + FlowEdit 傳輸", conditions: "文字 + 骨架條件（切換單一條件即編輯或重定向）", data: "SnapMoGen、Mixamo 多角色子集", metric: "FID、R-Precision、零樣本編輯與重定向", meaning: "免配對三元組的統一條件傳輸對照" },
  { id: "umo", space: "feature", mechanism: "微調 HY-Motion DiT + Temporal Fusion", conditions: "文字 + 來源動作 + 逐幀操作", data: "HumanML3D、MotionFix、Inter-X 等", metric: "生成品質、編輯檢索、保留幀誤差", meaning: "統一逐幀任務與預訓練模型微調" },
  { id: "molingo", space: "latent", mechanism: "語意對齊 encoder + 自回歸 flow", conditions: "多 token 文字 cross-attention", data: "HumanML3D 等", metric: "生成與文字一致性、使用者研究", meaning: "改善文字條件與 latent 語意" },
  { id: "vqmuse", space: "token", mechanism: "多尺度 RVQ + masked Transformer", conditions: "文字，編輯時加上來源動作", data: "HumanML3D、改編的 MotionFix", metric: "生成指標、G2T／G2S、消融", meaning: "生成／編輯的離散表徵對照" },
  { id: "maskcontrol", space: "token", mechanism: "Masked model + Logits 正則／最佳化 + DES", conditions: "文字 + 任意關節／時間軸或自訂目標", data: "HumanML3D", metric: "FID、關節位置誤差、上半身編輯", meaning: "讓關節空間損失反向傳播回離散 token" },
  { id: "omnimogen", space: "token", mechanism: "RVQ-VAE + 自回歸 Transformer + GRPO", conditions: "交錯的文字 token 和多個參考動作", data: "HumanML3D、MotionFix、AnyContext", metric: "生成與編輯對齊、指定屬性遵循", meaning: "多來源條件與離散生成／編輯對照" },
  { id: "como", space: "token", mechanism: "語意 Pose Codes + 自回歸模型 + LLM", conditions: "文字與 LLM 直接修改的部位姿勢碼", data: "HumanML3D、KIT-ML、人評編輯", metric: "生成指標與使用者編輯偏好", meaning: "可解釋離散碼與 LLM 迭代編輯對照" },
  { id: "pgr2m", space: "token", mechanism: "Pose codes + RVQ 殘差 tokenizer", conditions: "文字，編輯時修改 pose codes", data: "HumanML3D、KIT-ML", metric: "重建、生成指標與使用者偏好", meaning: "可解釋碼與殘差細節的取捨" },
  { id: "smdedit", space: "token", mechanism: "LLM 改寫結構化動作描述 + flow 雙向轉換 + GRPO", conditions: "來源動作轉成的 SMD + 修改指令", data: "MotionFix", metric: "摘要宣稱 MotionFix 最佳（ICLR 2027 撤稿）", meaning: "可讀表示上的可解釋編輯" },
  { id: "dno", space: "feature", mechanism: "反演 + 推論期初始擴散噪聲最佳化", conditions: "預訓練 MDM／MLD + 動作空間可微目標", data: "HumanML3D 測試子集", metric: "FID、MPJPE、目標誤差與內容保留", meaning: "免微調最佳化型通用編輯先驗" },
  { id: "interedit", space: "feature", mechanism: "同步雙人擴散 + 計畫／DCT 頻域對齊", conditions: "雙人來源動作 + 互動修改指令", data: "InterEdit3D", metric: "FID、G2T、G2S（TMME 基準）", meaning: "由單人拓展至雙人互動的編輯對照" },
];

function renderComparison(view) {
  const spaces = { feature: "動作特徵", latent: "連續 latent", token: "離散 token" };
  const columns = view === "eval"
    ? ["論文", "評估資料", "主要指標／分析", "對照用途"]
    : ["論文", "表徵空間", "生成機制", "條件或編輯輸入"];
  byId("comparison-head").innerHTML = "<tr>" + columns.map(label => '<th scope="col">' + label + "</th>").join("") + "</tr>";
  byId("comparison-body").innerHTML = comparisonRows.map(row => {
    const cells = view === "eval"
      ? [row.data, row.metric, row.meaning].map(escapeText)
      : ['<span class="space-label" data-space="' + row.space + '">' + spaces[row.space] + "</span>", escapeText(row.mechanism), escapeText(row.conditions)];
    return '<tr><th scope="row">' + paperLink(row.id) + "</th>" + cells.map(value => "<td>" + value + "</td>").join("") + "</tr>";
  }).join("");
}

const phaseContent = [
  {
    title: "從動作特徵得到壓縮表徵",
    description: "訓練時，自編碼器 E 將關節、速度與根軌跡等逐幀特徵轉成連續 latent z₀，解碼器再重建動作。",
    generate: "描述文字，例如「向前走四步」",
    edit: "來源動作 xₛ + 指令，例如「走路時抬起右手」",
    read: ["mld", "salad"],
  },
  {
    title: "用已知的高斯分布加噪",
    description: "對訓練用的目標 latent z₀ 隨機選時間步 t，加上高斯噪聲。訊號係數由噪聲 schedule 決定，時間步愈大，結構愈模糊。",
    generate: "文字條件 c，與帶噪動作一起交給去噪器",
    edit: "來源動作與指令保留作條件，對目標 latent 加噪",
    read: ["ddpm", "mld"],
  },
  {
    title: "在 latent 內預測噪聲",
    description: "去噪器根據 zₜ、時間步與條件 c 預測 ε。推論時由 sampler 重複更新帶噪 latent，直到得到可解碼的 ẑ₀。",
    generate: "描述文字，從高斯噪聲開始取樣",
    edit: "來源動作 + 編輯指令，引導目標 latent 的復原",
    read: ["mld", "motionfix", "salad"],
  },
  {
    title: "解碼回可播放的骨架序列",
    description: "解碼器 D 將 ẑ₀ 轉回逐幀動作表示，再依表示方式還原關節位置、旋轉和全局根軌跡。",
    generate: "輸出動作應符合描述，並保有節奏與自然接觸",
    edit: "輸出應完成指令、保留其他動作並在時間上銜接",
    read: ["mld", "jointwise"],
  },
];
const preservePoints = [
  { label: "右手腕", key: "rightWrist" }, { label: "右手肘", key: "rightElbow" },
  { label: "軀幹", key: "chest" }, { label: "骨盆", key: "pelvis" },
  { label: "左腳", key: "leftAnkle" }, { label: "右腳", key: "rightAnkle" },
];
const lab = { mode: "generate", phase: 2, t: 72, preset: "arm", animation: 0 };
const cellCount = 12;
let noiseSeed = 17;

function noiseUniform() {
  noiseSeed = (Math.imul(1664525, noiseSeed) + 1013904223) >>> 0;
  return (noiseSeed + 1) / 4294967297;
}

const heatmapNoise = Array.from({ length: preservePoints.length * cellCount }, () =>
  Math.sqrt(-2 * Math.log(noiseUniform())) * Math.cos(tau * noiseUniform()),
);

function latentColor(value) {
  const magnitude = Math.round(clamp(Math.abs(value) / 1.7, 0, 1) * 95);
  const hue = value >= 0 ? "#26724e" : "#7653a4";
  return "color-mix(in srgb, " + hue + " " + magnitude + "%, #e8eef2)";
}

function chartUsesMask() {
  return lab.mode === "edit" && lab.phase === 0;
}

function heatmapValue(row, column) {
  if (chartUsesMask()) {
    const time = (column + 0.5) / cellCount * clipDuration;
    const joint = preservePoints[row].key;
    const start = getMotionPose(time)[joint];
    const edited = getMotionPose(time, lab.preset)[joint];
    const delta = Math.hypot(...edited.map((value, axis) => value - start[axis]));
    return "color-mix(in srgb, #26724e " + Math.round(clamp(delta * 115, 0, 95)) + "%, #e8eef2)";
  }
  const clean = Math.sin(column * 0.5 + row * 0.98) * 0.77 + Math.cos(column * 0.21 - row * 1.7) * 0.44;
  const time = lab.phase === 1 || lab.phase === 2 ? lab.t : 0;
  const angle = time / 100 * Math.PI / 2;
  return latentColor(Math.cos(angle) * clean + Math.sin(angle) * heatmapNoise[row * cellCount + column]);
}

function paintChart() {
  const cells = byId("heatmap").querySelectorAll(".heatmap-cell");
  cells.forEach((cell, index) => {
    cell.style.backgroundColor = heatmapValue(Math.floor(index / cellCount), index % cellCount);
  });
  byId("noise-slider").value = lab.t;
  byId("noise-slider").style.setProperty("--range-value", lab.t + "%");
  byId("noise-value").value = "t = " + lab.t;
  byId("chart-value").textContent = chartUsesMask() ? "Δ 關節" : (lab.phase === 1 || lab.phase === 2 ? "zₜ" : "z₀");
}

function renderLab() {
  const phase = phaseContent[lab.phase];
  const isEditing = lab.mode === "edit";
  const usesMask = chartUsesMask();
  const noisy = lab.phase === 1 || lab.phase === 2;
  byId("lab-phase-title").textContent = phase.title;
  byId("lab-description").textContent = phase.description;
  byId("lab-condition").textContent = lab.phase === 0 && isEditing
    ? "來源動作 xₛ +「" + motionPresets[lab.preset].label + "」"
    : phase[lab.mode];
  const observations = [
    isEditing ? "熱圖來自上方的骨架示範。深色格代表該關節在該時刻的位移較大，淺色格代表接近來源。" : "每欄是一個抽象 motion token。壓縮過深時，手腳與接觸細節可能在生成前就已經流失。",
    "前向關係 zₜ = √ᾱₜ z₀ + √(1 − ᾱₜ) ε。拖曳時間步 t 觀察結構如何被噪聲蓋過。",
    isEditing ? "來源條件可在注意力、額外分支或去噪門控中注入。對照 TMED 的雙條件 CFG 與 SALAD 的 attention 編輯。" : "這個圖解示範 MLD 類型的 ε 預測，也可對照 MDM 的 x̂₀ 預測和 MotionLab 的速度場。",
    isEditing ? "逐段檢查指令成功、未改關節與根軌跡，再觀察編輯起迄附近是否出現速度跳變。" : "先測 VAE 使用真實 z₀ 時的重建上限，再評估去噪生成，以定位誤差來源。",
  ];
  byId("lab-observation").textContent = observations[lab.phase];
  byId("lab-reading").innerHTML = "<span>對照閱讀</span>" + phase.read.map(id => paperLink(id)).join("");
  byId("chart-title").textContent = usesMask ? "關節 × 時間的變化" : "潛在 token × 通道";
  byId("chart-subtitle").textContent = usesMask ? "逐格比較來源動作與編輯結果" : "紫色為負、綠色為正，顏色愈深代表絕對值愈大";
  byId("noise-controls").hidden = !noisy;
  byId("play-denoise").hidden = lab.phase !== 2;
  byId("chart-note").textContent = usesMask ? "關節位移以骨架示範的共同座標計算。" : (noisy ? "數值由固定的示意 latent 與噪聲計算，動畫展示時間步的變化。" : "以示意陣列表示編碼後的連續值。");
  const rows = preservePoints.map((point, row) =>
    '<span class="heatmap-label heatmap-y" aria-hidden="true">' + (usesMask ? point.label : "C" + (row + 1)) + "</span>"
    + '<span class="heatmap-cell" aria-hidden="true"></span>'.repeat(cellCount),
  );
  const axis = ["", ...(usesMask ? ["0.2s", "", "", "1.2s", "", "", "", "2.5s", "", "", "", "3.8s"] : ["1", "", "", "4", "", "", "", "8", "", "", "", "12"])];
  byId("heatmap").innerHTML = rows.join("") + axis.map(label => '<span class="heatmap-label heatmap-x" aria-hidden="true">' + label + "</span>").join("");
  paintChart();
}

function stopDenoise() {
  if (lab.animation) cancelAnimationFrame(lab.animation);
  lab.animation = 0;
  byId("play-denoise").textContent = "播放去噪";
}

function playDenoise() {
  if (lab.animation) {
    stopDenoise();
    return;
  }
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    lab.t = 0;
    paintChart();
    return;
  }
  const started = performance.now();
  const initial = lab.t || 100;
  lab.t = initial;
  byId("play-denoise").textContent = "暫停去噪";
  function tick(now) {
    const t = Math.max(0, Math.round(initial - (now - started) / 28));
    if (t !== lab.t) {
      lab.t = t;
      paintChart();
    }
    if (t > 0) lab.animation = requestAnimationFrame(tick);
    else stopDenoise();
  }
  paintChart();
  lab.animation = requestAnimationFrame(tick);
}

function bindSelection(attribute, onSelect) {
  const buttons = [...document.querySelectorAll("[data-" + attribute + "]")];
  buttons.forEach(button => button.addEventListener("click", () => {
    buttons.forEach(choice => choice.setAttribute("aria-pressed", String(button === choice)));
    onSelect(button.dataset[attribute]);
  }));
}

function renderCategoryFilters() {
  const categoryOptions = { all: "全部", ...categories };
  byId("category-filters").innerHTML = Object.entries(categoryOptions).map(([id, label]) =>
    `<button type="button" data-category="${id}" aria-pressed="${String(filters.category === id)}">${label}</button>`,
  ).join("");
}

function matchingPapers() {
  const tokens = byId("paper-search").value.normalize("NFKC").toLowerCase().trim().split(/\s+/).filter(Boolean);
  const source = byId("source-filter").value;
  const reading = byId("reading-filter").value;
  const sort = byId("paper-sort").value;
  const results = papers.filter(paper => {
    const record = records.get(paper.id);
    return (filters.category === "all" || filters.category === paper.group)
      && (source === "all" || Boolean(paper.pdf) === (source === "local"))
      && (reading === "all" || (reading === "unread" && !record.read) || (reading === "read" && record.read) || (reading === "saved" && record.saved))
      && tokens.every(token => searchIndex.get(paper.id).includes(token));
  });
  if (sort === "recent") results.sort((a, b) => b.year - a.year);
  if (sort === "early") results.sort((a, b) => a.year - b.year);
  return results;
}

function tagsMarkup(paper) {
  return '<ul class="tag-list" aria-label="關鍵字">' +
    paper.tags.map(tag => '<li class="tag">' + escapeText(tag) + "</li>").join("") + "</ul>";
}

function paperCard(paper) {
  const record = records.get(paper.id);
  const source = paper.pdf ? collectionLabel : "延伸閱讀";
  return `<article class="paper-card">
    <div class="paper-meta-row">
      <div class="paper-meta"><span class="paper-source ${paper.pdf ? "" : "added"}">${source}</span> · ${paper.year} · ${escapeText(paper.venue)}</div>
      <button class="bookmark-switch" type="button" data-bookmark="${paper.id}" aria-label="收藏 ${escapeText(paper.name)}" aria-pressed="${record.saved}"><span class="icon-bookmark" aria-hidden="true"></span></button>
    </div>
    <h3>${paperLink(paper.id, paper.name, "paper-name")}</h3>
    ${paper.title ? '<p class="paper-full-name" lang="en">' + escapeText(paper.title) + '</p>' : ""}
    <p class="paper-summary">${escapeText(paper.summary)}</p>
    ${tagsMarkup(paper)}
    <div class="card-footer">${paperLink(paper.id, "閱讀導讀")} ${record.read ? "<span>已讀</span>" : ""}</div>
  </article>`;
}

function renderLibrary() {
  const results = matchingPapers();
  const visible = results.slice(0, filters.limit);
  byId("paper-grid").innerHTML = visible.map(paperCard).join("");
  byId("result-count").textContent = results.length > visible.length
    ? "顯示 " + visible.length + " / " + results.length + " 篇"
    : results.length + " 篇文獻";
  byId("result-count").title = "論文庫共有 " + papers.length + " 篇";
  byId("show-more").hidden = visible.length >= results.length;
  byId("show-more").textContent = "再顯示 " + Math.min(pageSize, results.length - visible.length) + " 篇";
  byId("empty-state").hidden = results.length > 0;
  byId("empty-title").textContent = byId("reading-filter").value === "saved" && !papers.some(paper => records.get(paper.id).saved)
    ? "目前沒有收藏的論文" : "找不到符合條件的論文";
  byId("saved-view").setAttribute("aria-pressed", String(byId("reading-filter").value === "saved"));
}

function clearFilters() {
  filters.category = "all";
  filters.limit = pageSize;
  byId("paper-search").value = "";
  byId("source-filter").value = "all";
  byId("reading-filter").value = "all";
  byId("paper-sort").value = "priority";
  renderCategoryFilters();
  renderLibrary();
}

function factBlock(title, body, extra = "") {
  return '<section class="detail-block"><h3>' + title + "</h3><p>" + escapeText(body) + "</p>" + extra + "</section>";
}

function renderDetailStates() {
  if (!activePaperId || !dialog.open) return;
  const record = records.get(activePaperId);
  const bookmark = dialog.querySelector("[data-bookmark]");
  const read = dialog.querySelector("[data-read]");
  bookmark.setAttribute("aria-pressed", String(record.saved));
  bookmark.querySelector(".bookmark-label").textContent = record.saved ? "已收藏" : "收藏";
  read.setAttribute("aria-pressed", String(record.read));
  read.textContent = record.read ? "已讀" : "標記已讀";
}

function openPaper(id, trigger) {
  const paper = paperById.get(id);
  if (!paper) return;
  if (!dialog.open) detailTrigger = trigger;
  activePaperId = id;
  byId("detail-meta").textContent = [paper.pdf ? collectionLabel : "延伸閱讀", paper.venue, paper.year, categories[paper.group]].join(" · ");
  const showPdf = localFilesAvailable && Boolean(paper.pdf);
  const pdfLink = showPdf
    ? '<a class="button button-primary" href="./' + encodeURIComponent(paper.pdf) + '" target="_blank" rel="noopener">開啟本地 PDF</a>'
    : "";
  const sourceUrl = paper.source || (!showPdf && paper.doi ? "https://doi.org/" + paper.doi : "");
  const sourceLink = sourceUrl
    ? '<a class="button ' + (showPdf ? "button-outline" : "button-primary") + '" href="' + escapeText(sourceUrl) + '" target="_blank" rel="noopener">' + (paper.source ? "原始來源" : "論文 DOI") + "</a>"
    : "";
  const reviewLink = paper.reviewSource
    ? '<a class="button button-outline" href="' + escapeText(paper.reviewSource) + '" target="_blank" rel="noopener">審稿紀錄</a>'
    : "";
  byId("paper-detail").innerHTML = `<h2 id="detail-title" lang="en">${escapeText(paper.name)}</h2>
    ${paper.title ? '<p class="detail-title-en" lang="en">' + escapeText(paper.title) + "</p>" : ""}
    <p class="detail-authors">${escapeText(paper.authors)}${paper.doi ? " · DOI " + escapeText(paper.doi) : ""}${paper.pdfNote ? "<br>" + escapeText(paper.pdfNote) : ""}</p>
    ${tagsMarkup(paper)}
    <div class="detail-actions">
      ${pdfLink}${sourceLink}${reviewLink}
      <button type="button" class="button button-outline" data-bookmark="${id}" aria-pressed="false"><span class="icon-bookmark" aria-hidden="true"></span><span class="bookmark-label">收藏</span></button>
      <button type="button" class="button button-outline button-read" data-read="${id}" aria-pressed="false">標記已讀</button>
    </div>
    ${factBlock("方法摘要", paper.method)}
    ${factBlock("資料與評估", paper.evaluation)}
    ${factBlock("碩論用途", paper.takeaway, '<p class="detail-reading">閱讀重點 · ' + escapeText(paper.reading) + "</p>")}
    <section class="detail-question"><h3>讀後自測</h3><p>${escapeText(paper.question)}</p></section>
    <section class="detail-block">
      <h3>閱讀筆記</h3>
      <label class="notes-field" for="paper-note"><span class="sr-only">這篇論文的個人筆記</span><textarea id="paper-note" maxlength="12000" placeholder="用自己的話回答自測題，或記下可重現的實驗。"></textarea></label>
      <span class="note-status" id="note-status" role="status">筆記會自動儲存</span>
    </section>
    <section class="detail-block"><h3>關聯文獻</h3><div class="detail-related">${paper.related.map(related => paperLink(related, paperById.get(related).name, "button button-small button-outline")).join("")}</div></section>`;
  const notes = byId("paper-note");
  notes.value = records.get(id).note;
  notes.addEventListener("input", () => {
    const success = updateRecord(id, { note: notes.value });
    byId("note-status").textContent = success ? "已儲存到此瀏覽器" : "瀏覽器無法儲存，筆記目前只保留在此頁。";
  });
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  dialog.querySelector(".close-button").focus({ preventScroll: true });
  renderDetailStates();
}

dialog.addEventListener("close", () => {
  activePaperId = null;
  const replacement = detailTrigger && byId("paper-grid").querySelector(
    '[data-paper="' + detailTrigger.dataset.paper + '"].' + (detailTrigger.classList.contains("paper-name") ? "paper-name" : "text-button"),
  );
  const target = detailTrigger?.isConnected ? detailTrigger : replacement || byId("reading-filter");
  target.focus({ preventScroll: true });
  detailTrigger = null;
});

function refreshReadingViews() {
  renderProgress();
  renderLibrary();
  renderDetailStates();
}

document.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  const { paper, bookmark, read, category } = button.dataset;
  if (paper) openPaper(paper, button);
  if (bookmark || read) {
    const id = bookmark || read;
    const key = bookmark ? "saved" : "read";
    const next = !records.get(id)[key];
    const success = updateRecord(id, { [key]: next });
    refreshReadingViews();
    if (!button.isConnected && bookmark) {
      const replacement = byId("paper-grid").querySelector('[data-bookmark="' + id + '"]');
      (replacement || byId("reading-filter")).focus({ preventScroll: true });
    }
    if (success) byId("app-status").textContent = paperById.get(id).name + (key === "saved" ? (next ? " 已收藏" : " 已取消收藏") : (next ? " 已標記已讀" : " 已改為未讀"));
  }
  if (category) {
    filters.category = category;
    filters.limit = pageSize;
    byId("category-filters").querySelectorAll("button").forEach(choice =>
      choice.setAttribute("aria-pressed", String(choice === button)),
    );
    renderLibrary();
  }
});

window.addEventListener("storage", event => {
  if (!event.key?.startsWith(recordPrefix)) return;
  const id = event.key.slice(recordPrefix.length);
  if (!paperById.has(id)) return;
  records.set(id, readRecord(event.newValue));
  if (dialog.open && activePaperId === id && document.activeElement !== byId("paper-note")) {
    byId("paper-note").value = records.get(id).note;
  }
  refreshReadingViews();
});

for (const id of ["paper-search", "source-filter", "reading-filter", "paper-sort"]) {
  byId(id).addEventListener(id === "paper-search" ? "input" : "change", () => {
    filters.limit = pageSize;
    renderLibrary();
  });
}

byId("reset-filters").addEventListener("click", () => {
  clearFilters();
  byId("paper-search").focus();
});
byId("saved-view").addEventListener("click", () => {
  const wasSaved = byId("reading-filter").value === "saved";
  clearFilters();
  if (!wasSaved) byId("reading-filter").value = "saved";
  renderLibrary();
  byId("library").scrollIntoView();
});
byId("show-more").addEventListener("click", () => {
  const previousCount = filters.limit;
  filters.limit += pageSize;
  renderLibrary();
  const firstNewCard = byId("paper-grid").children[previousCount];
  firstNewCard?.querySelector(".paper-name").focus();
});

bindSelection("compare", renderComparison);
bindSelection("mode", mode => {
  stopDenoise();
  lab.mode = mode;
  renderLab();
});
bindSelection("phase", phase => {
  stopDenoise();
  lab.phase = Number(phase);
  if (lab.phase === 1 || lab.phase === 2) lab.t = 72;
  renderLab();
});
byId("joint-chart-link").addEventListener("click", () => {
  document.querySelector('[data-mode="edit"]').click();
  document.querySelector('[data-phase="0"]').click();
});
byId("noise-slider").addEventListener("input", event => {
  stopDenoise();
  lab.t = Number(event.target.value);
  paintChart();
});
byId("play-denoise").addEventListener("click", playDenoise);

function updateNavigation() {
  document.querySelectorAll(".primary-nav a").forEach(link => {
    if (link.hash === location.hash) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
}

const localCount = papers.filter(paper => paper.pdf).length;
const addedCount = papers.length - localCount;
const editingCount = papers.filter(paper => paper.group === "editing").length;
byId("paper-total").textContent = papers.length;
byId("local-total").textContent = localCount;
byId("collection-stat-label").textContent = "篇" + collectionLabel;
if (addedCount > 0) {
  byId("added-total").textContent = addedCount;
  if (byId("added-stat-label")) byId("added-stat-label").textContent = "篇延伸閱讀";
} else {
  byId("added-total").textContent = editingCount;
  if (byId("added-stat-label")) byId("added-stat-label").textContent = "篇動作編輯";
}
byId("source-filter").querySelector('option[value="local"]').textContent = collectionLabel;
renderCategoryFilters();
renderRoadmap();
refreshReadingViews();
renderComparison("method");
renderLab();
initializeMotionDemo(preset => {
  lab.preset = preset;
  if (chartUsesMask()) renderLab();
});
updateNavigation();
window.addEventListener("hashchange", updateNavigation);
