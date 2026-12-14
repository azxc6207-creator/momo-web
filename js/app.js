import { flash as _f, getState, loadFromDb, subscribe, commit } from "./store.js";
import { requestPersistence } from "./database.js";
import { h } from "./ui/dom.js";
import { renderGame } from "./ui/tabs/game.js";
import { renderHistory } from "./ui/tabs/history.js";
import { renderStats } from "./ui/tabs/stats.js";
import { renderSettings, resetSettingsDrafts } from "./ui/tabs/settings.js";

const TABS = [
  ["game", "🀄", "牌局", renderGame],
  ["history", "📜", "紀錄", renderHistory],
  ["stats", "📊", "統計", renderStats],
  ["settings", "⚙️", "設定", renderSettings],
];

const view = document.getElementById("view");
const nav = document.getElementById("tabs");

function render() {
  const s = getState();
  const active = document.activeElement;
  // 正在輸入文字時不重繪，避免鍵盤被收起；change 事件送出後才會 commit
  const [, , , fn] = TABS.find((t) => t[0] === s.ui.tab) || TABS[0];
  const scroll = window.scrollY;
  const kids = [];
  if (s.flash) {
    kids.push(h("div", { class: "flash " + s.flash[0], role: "status", text: s.flash[1] }));
    s.flash = null;
  }
  kids.push(fn());
  view.replaceChildren(...kids);
  window.scrollTo(0, scroll);
  nav.replaceChildren(...TABS.map(([id, icon, label]) => h("button", {
    class: "nav-btn" + (id === s.ui.tab ? " on" : ""), "aria-current": id === s.ui.tab ? "page" : false,
    onclick: () => { resetSettingsDrafts(); commit((st) => { st.ui.tab = id; }, { persist: false }); window.scrollTo(0, 0); } },
    h("span", { class: "ic", text: icon }), h("span", { text: label }))));
  void active;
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

async function main() {
  try { await loadFromDb(); } catch (e) { _f("err", `讀取本機資料失敗：${e.message}`); }
  subscribe(render);
  render();
  requestPersistence?.().catch(() => {});
  setupServiceWorker().catch((e) => console.warn("SW", e.message));
}
main();
