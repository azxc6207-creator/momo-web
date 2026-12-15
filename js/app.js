import { flash as _f, getState, loadFromDb, subscribe, commit } from "./store.js";
import { requestPersistence } from "./database.js";
import { h } from "./ui/dom.js";
import { getStatus, isConfigured, loadCloudConfig, loginAndSync, onStatus, setConflictHandler, startAutoSync, syncNow } from "./cloud.js";
import { hasValidToken } from "./authentication.js";
import { conflictDialog } from "./ui/dialogs/conflict.js";
import { renderGame } from "./ui/tabs/game.js";
import { renderHistory } from "./ui/tabs/history.js";
import { renderStats } from "./ui/tabs/stats.js";
import { renderSettings, resetSettingsDrafts } from "./ui/tabs/settings.js";
import { initEffects } from "./effects.js";
import { forceUpdate } from "./ui/tabs/settings-extra.js";

const TABS = [
  ["game", "🀄", "牌局", renderGame],
  ["history", "📜", "紀錄", renderHistory],
  ["stats", "📊", "統計", renderStats],
  ["settings", "⚙️", "設定", renderSettings],
];

const view = document.getElementById("view");
const nav = document.getElementById("tabs");

let lastTab = null;
function render() {
  const s = getState();
  const active = document.activeElement;
  // 正在輸入文字時不重繪，避免鍵盤被收起；change 事件送出後才會 commit
  const [, , , fn] = TABS.find((t) => t[0] === s.ui.tab) || TABS[0];
  const scroll = view.scrollTop;
  const wasOpen = new Set([...view.querySelectorAll("details[open] > summary")].map((x) => x.textContent));
  const kids = [];
  if (s.flash) {
    kids.push(h("div", { class: "flash " + s.flash[0], role: "status", text: s.flash[1] }));
    s.flash = null;
  }
  kids.push(cloudBar());
  kids.push(fn());
  const tabChanged = s.ui.tab !== lastTab;
  lastTab = s.ui.tab;
  view.classList.toggle("enter", tabChanged);
  view.replaceChildren(...kids.filter(Boolean));
  view.querySelectorAll("details.fold").forEach((d) => { if (wasOpen.has(d.firstChild.textContent)) d.open = true; });
  view.scrollTop = scroll;
  nav.replaceChildren(...TABS.map(([id, icon, label]) => h("button", {
    class: "nav-btn" + (id === s.ui.tab ? " on" : ""), "aria-current": id === s.ui.tab ? "page" : false,
    onclick: () => { resetSettingsDrafts(); commit((st) => { st.ui.tab = id; }, { persist: false }); view.scrollTop = 0; } },
    h("span", { class: "ic", text: icon }), h("span", { text: label }))));
  void active;
}

function cloudBar() {
  const st = getStatus();
  if (!isConfigured() || st.state === "ok" || st.state === "syncing") return null;
  const label = { needLogin: "🟡 雲端尚未登入", dirty: "🟠 有變更尚未同步", conflict: "🔴 雲端與本機不同", error: "🔴 " + st.msg, off: "" }[st.state];
  if (!label) return null;
  const btn = st.state === "conflict" ? h("button", { text: "處理", onclick: () => conflictDialog(st.conflict) })
    : st.state === "needLogin" ? h("button", { class: "primary", text: "登入並同步", onclick: () => { loginAndSync(); } })
    : h("button", { text: "同步", onclick: () => syncNow() });
  return h("div", { class: "cloud-bar" }, h("span", { text: label }), btn);
}

async function setupServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.register("service-worker.js");
  const bar = document.getElementById("update-bar");
  const offer = (worker) => {
    bar.classList.add("show");
    document.getElementById("btn-update").onclick = () => worker.postMessage("SKIP_WAITING");
  };
  if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
  reg.addEventListener("updatefound", () => {
    const w = reg.installing;
    w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) offer(w); });
  });
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
}

/** 不靠背景程式：直接問伺服器最新版本號，不同就顯示更新按鈕（防止背景程式卡住）。 */
async function checkVersion() {
  try {
    const text = await (await fetch(`js/version.js?t=${Date.now()}`, { cache: "no-store" })).text();
    const latest = (text.match(/APP_VERSION\s*=\s*"([^"]+)"/) || [])[1];
    if (latest && latest !== self.APP_VERSION) {
      const bar = document.getElementById("update-bar");
      const btn = document.getElementById("btn-update");
      btn.textContent = `有新版本 ${latest}，點此更新`;
      btn.onclick = forceUpdate;
      bar.classList.add("show");
    }
  } catch (e) { /* 離線時略過 */ }
}

async function main() {
  initEffects();
  try { await loadFromDb(); } catch (e) { _f("err", `讀取本機資料失敗：${e.message}`); }
  await loadCloudConfig().catch((e) => console.warn("cloud cfg", e.message));
  subscribe(render);
  onStatus(render);
  setConflictHandler(conflictDialog);
  startAutoSync();
  render();
  requestPersistence?.().catch(() => {});
  checkVersion();
  setupServiceWorker().catch((e) => console.warn("SW", e.message));
}
main();
