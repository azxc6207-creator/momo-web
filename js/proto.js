import { CONFIG } from "./config.js";
import { db, requestPersistence } from "./database.js";
import { hasValidToken, preloadGsi, signIn, signOut } from "./authentication.js";
import { appendRow, ensureSheet, listSheetTitles, parseSpreadsheetId, readRows } from "./google-sheets.js";
import { downloadText, environmentReport, shareFile } from "./diagnostics.js";

const $ = (id) => document.getElementById(id);
const logEl = $("log");

function log(msg, cls = "") {
  const time = new Date().toLocaleTimeString("zh-TW", { hour12: false });
  const line = document.createElement("span");
  if (cls) line.className = cls;
  line.textContent = `[${time}] ${msg}\n`;
  logEl.appendChild(line);
  logEl.scrollTop = logEl.scrollHeight;
}

async function guarded(label, fn) {
  try {
    await fn();
  } catch (e) {
    log(`${label}失敗：${e.message || e}`, "bad");
  }
}

function renderEnv() {
  $("env").innerHTML = "";
  for (const [k, v] of Object.entries(environmentReport())) {
    const tr = document.createElement("tr");
    const a = document.createElement("td"); a.textContent = k;
    const b = document.createElement("td"); b.textContent = v;
    tr.append(a, b);
    $("env").appendChild(tr);
  }
}

// ---------- 設定（存在本機，不進 GitHub）
async function loadSettings() {
  const s = (await db.get("meta", "settings")) || {};
  $("client-id").value = s.clientId || CONFIG.clientId || "";
  $("sheet-id").value = s.sheetId || "";
}
async function saveSettings() {
  await db.set("meta", "settings", { clientId: $("client-id").value.trim(), sheetId: $("sheet-id").value.trim() });
}

function sheetIdOrThrow() {
  const id = parseSpreadsheetId($("sheet-id").value);
  if (!id) throw new Error("試算表網址或 ID 格式不正確");
  return id;
}

// ---------- Google
$("btn-login").onclick = () => {
  // 注意：這裡不可以先 await 任何東西，signIn 必須在點擊的當下同步開啟登入視窗
  const clientId = $("client-id").value.trim();
  const pending = signIn(clientId);
  saveSettings().catch(() => {});
  guarded("登入", async () => {
    const r = await pending;
    log(`登入成功，權杖約 ${Math.round(r.expiresIn / 60)} 分鐘後到期`, "ok");
  });
};
$("btn-logout").onclick = () => { signOut(); log("已登出（權杖已丟棄）"); };

$("btn-read").onclick = () => guarded("讀取", async () => {
  await saveSettings();
  const id = sheetIdOrThrow();
  const info = await listSheetTitles(id);
  log(`試算表「${info.title}」，工作表：${info.sheets.join("、")}`);
  if (await ensureSheet(id, CONFIG.testSheetTitle)) log(`已建立工作表 ${CONFIG.testSheetTitle}`);
  const rows = await readRows(id, CONFIG.testSheetTitle);
  log(`讀到 ${rows.length} 列：\n${rows.slice(-5).map((r) => r.join(" | ")).join("\n") || "（空）"}`, "ok");
});

$("btn-write").onclick = () => guarded("寫入", async () => {
  await saveSettings();
  const id = sheetIdOrThrow();
  await ensureSheet(id, CONFIG.testSheetTitle);
  const mode = (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) ? "主畫面App" : "瀏覽器";
  await appendRow(id, CONFIG.testSheetTitle, [new Date().toISOString(), `中文測試：鼠家麻將 ✓ ${mode}`, self.APP_VERSION]);
  log("已寫入一列（含中文）", "ok");
});

// ---------- IndexedDB
$("btn-db-write").onclick = () => guarded("本機寫入", async () => {
  const n = ((await db.get("state", "counter")) || 0) + 1;
  await db.set("state", "counter", n);
  log(`本機計數已寫成 ${n}`, "ok");
});
$("btn-db-read").onclick = () => guarded("本機讀取", async () => {
  log(`本機計數 = ${(await db.get("state", "counter")) || 0}`);
});

// ---------- 下載與分享
const sample = () => JSON.stringify({ app: "momo-web-proto", version: self.APP_VERSION,
  createdAt: new Date().toISOString(), text: "中文與特殊字元：鼠家麻將欸波 ✓ “引號” 🀄" }, null, 2);
$("btn-download").onclick = () => guarded("下載", async () => {
  downloadText("momo-proto.json", sample());
  log("已觸發下載（請確認檔案真的存到手機）");
});
$("btn-share").onclick = () => guarded("分享", async () => {
  const ok = await shareFile("momo-proto.json", sample());
  log(ok ? "已開啟分享選單" : "這個環境不支援分享檔案", ok ? "ok" : "bad");
});
$("btn-clear-log").onclick = () => { logEl.textContent = ""; };

// ---------- Service Worker 與更新提示
async function setupServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.register("service-worker.js");
  const offer = (worker) => {
    $("update-bar").classList.add("show");
    $("btn-update").onclick = () => worker.postMessage("SKIP_WAITING");
  };
  if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
  reg.addEventListener("updatefound", () => {
    const w = reg.installing;
    w.addEventListener("statechange", () => {
      if (w.state === "installed" && navigator.serviceWorker.controller) offer(w);
    });
  });
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!reloaded) { reloaded = true; location.reload(); }
  });
  log("Service Worker 已註冊（離線可開啟）", "ok");
}

window.addEventListener("online", () => { renderEnv(); log("網路已恢復"); });
window.addEventListener("offline", () => { renderEnv(); log("網路中斷"); });

(async function init() {
  $("version").textContent = self.APP_VERSION;
  renderEnv();
  preloadGsi().then(() => log("Google 登入元件已載入", "ok"), (e) => log(e.message, "bad"));
  await guarded("讀取本機設定", loadSettings);
  const persisted = await requestPersistence();
  log(`持久儲存要求：${persisted ? "已允許" : "未允許或不支援"}`);
  await guarded("註冊 Service Worker", setupServiceWorker);
  log(hasValidToken() ? "已登入" : "尚未登入");
})();
