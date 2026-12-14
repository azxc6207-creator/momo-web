import { syncNow } from "../../cloud.js";
import { todayStr } from "../../store.js";
import { openDialog } from "../dialog.js";
import { download, h } from "../dom.js";

function summary(map) {
  let games = 0; let game = "無";
  try { const a = JSON.parse(map.archive || "[]"); games = a.length; } catch (e) { /* ignore */ }
  try { if (map.game) { const g = JSON.parse(map.game); game = `牌局 ${g.no}（${(g.history || []).length} 筆）`; } } catch (e) { /* ignore */ }
  return `進行中：${game}；已結束 ${games} 局`;
}

export function conflictDialog(conflict) {
  openDialog("雲端與本機資料不同", (api) => h("div", { class: "stack" },
    h("p", { text: "兩邊都有不同的內容，不會自動覆蓋。請選擇要保留哪一份（建議先下載兩份備份）。" }),
    h("div", { class: "card" }, h("strong", { text: "本機（這支手機）" }), h("div", { class: "hint", text: summary(conflict.localMap) })),
    h("div", { class: "card" }, h("strong", { text: "雲端" }), h("div", { class: "hint", text: summary(conflict.cloudMap) }),
      conflict.cloudMeta ? h("div", { class: "hint", text: `最後更新：${conflict.cloudMeta.updatedAt ?? "?"}` }) : h("div", { class: "hint", text: "（舊版 Python 程式寫入的資料）" })),
    h("button", { text: "⬇️ 下載兩份備份", onclick: () => {
      const wrap = (map) => JSON.stringify({ app: "taiwan-mahjong-scorer", version: 1, saved: todayStr(), ...map }, null, 2);
      download(`mahjong_local_${todayStr()}.json`, wrap(conflict.localMap));
      setTimeout(() => download(`mahjong_cloud_${todayStr()}.json`, wrap(conflict.cloudMap)), 600);
    } }),
    h("button", { class: "primary", text: "使用雲端的（取代本機）", onclick: () => { if (confirm("本機的內容會被雲端取代（會先留一份快照）。確定？")) { api.close(); syncNow({ force: "cloud" }); } } }),
    h("button", { class: "primary", text: "使用本機的（取代雲端）", onclick: () => { if (confirm("雲端的內容會被本機取代。確定？")) { api.close(); syncNow({ force: "local" }); } } }),
    h("button", { text: "稍後再說", onclick: api.close })));
}
