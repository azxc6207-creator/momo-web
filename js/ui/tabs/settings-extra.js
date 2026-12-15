import { listSnapshots, applyStateMap, takeSnapshot, flash, commit } from "../../store.js";
import { getFx, setFx } from "../../effects.js";
import { openDialog } from "../dialog.js";
import { h } from "../dom.js";

let snaps = null;   // 已讀入的快照清單；null＝尚未讀取
export const forgetSnapshots = () => { snaps = null; };
const refresh = () => commit(() => {}, { persist: false });

export function snapshotBlock() {
  if (snaps === null) {
    listSnapshots().then((l) => { snaps = l; refresh(); });
    return h("p", { class: "hint", text: "讀取中…" });
  }
  return h("div", { class: "stack" },
    h("p", { class: "hint", text: "從雲端拉取資料或還原備份前，會自動留一份本機快照（最多 10 份），萬一弄錯可以還原。" }),
    snaps.length ? snaps.map(([key, v]) => h("div", { class: "card" },
      h("div", { text: new Date(v.at).toLocaleString("zh-TW", { hour12: false }) }),
      h("div", { class: "hint", text: v.reason }),
      h("button", { text: "還原到這份", onclick: async () => {
        if (!confirm("確定還原到這份快照？目前資料會先另存一份快照。")) return;
        try {
          await takeSnapshot("還原快照前");
          applyStateMap(v.map);
          snaps = null;
          flash("ok", "已還原快照。");
          refresh();
        } catch (e) { alert(`還原失敗：${e.message}`); }
      } }))) : h("p", { class: "hint", text: "目前沒有快照。" }),
    h("button", { text: "重新整理清單", onclick: () => { snaps = null; refresh(); } }));
}

function viewportInfo() {
  const vv = window.visualViewport;
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)";
  document.body.append(probe);
  const cs = getComputedStyle(probe);
  const top = cs.paddingTop; const bottom = cs.paddingBottom;
  probe.remove();
  const nav = document.getElementById("tabs")?.getBoundingClientRect();
  return [
    `視窗高 innerHeight：${window.innerHeight}`,
    `可視高 visualViewport：${vv ? Math.round(vv.height) : "?"}`,
    `螢幕高 screen：${screen.height}`,
    `安全區 上/下：${top} / ${bottom}`,
    `分頁列底邊：${nav ? Math.round(nav.bottom) : "?"}`,
    `主畫面模式 standalone：${navigator.standalone ?? "?"}`,
  ].join("\n");
}

export function aboutBlock() {
  const ver = self.APP_VERSION || "?";
  return h("div", { class: "stack" },
    h("p", { text: `目前版本：${ver}` }),
    h("p", { class: "hint", text: "如果畫面沒有跳出新版提示，按下面的按鈕會清除程式快取並重新載入最新版；你的牌局資料不會被刪除。" }),
    h("button", { class: "primary", text: "🔄 更新到最新版", onclick: forceUpdate }),
    h("p", { class: "hint", text: "螢幕資訊（回報版面問題時請附上截圖）：" }),
    h("pre", { class: "info mono", text: viewportInfo() }));
}

export async function forceUpdate() {
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if (window.caches) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("momo-web-")).map((k) => caches.delete(k)));
    }
  } catch (e) { /* 失敗也照樣重新載入 */ }
  location.reload();
}

let fxDraft = null;
export const forgetFxDraft = () => { fxDraft = null; };

export function effectsBlock() {
  fxDraft ??= getFx();
  const box = (key, label, hint) => h("label", { class: "check" },
    h("input", { type: "checkbox", checked: fxDraft[key], onchange: (e) => { fxDraft[key] = e.target.checked; } }),
    h("span", {}, label, h("small", { class: "hint", text: `　${hint}` })));
  return h("div", { class: "stack" },
    box("bg", "背景動態", "飄落的竹葉、光點與薄霧"),
    box("anim", "按鈕與方框動畫", "點擊縮放、展開收合"),
    h("p", { class: "hint", text: "手機系統若開啟「減少動態效果」，會自動關閉動畫。這個設定只存在這支手機。" }),
    h("button", { class: "primary", text: "💾 儲存", onclick: () => {
      setFx(fxDraft);
      openDialog("已儲存", (api) => h("div", { class: "stack" }, h("p", { text: "介面效果設定已儲存。" }),
        h("button", { class: "primary", text: "好", onclick: api.close })));
    } }));
}
