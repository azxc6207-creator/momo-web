import { Game } from "../../core/game.js";
import { adoptRulesFrom, commit, flash, getState } from "../../store.js";
import { download, h, num } from "../dom.js";

const csvCell = (v) => `"${String(v).replaceAll('"', '""')}"`;

function csvOf(rows) {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  return "﻿" + [cols, ...rows.map((r) => cols.map((c) => r[c]))].map((r) => r.map(csvCell).join(",")).join("\n");
}

function archiveItem(e, idx, hasGame) {
  let ag = null;
  try { ag = Game.fromJsonText(e.game); } catch (err) { /* 損毀 */ }
  const state = { sure: false };
  const box = h("details", { class: "fold" });
  const body = h("div", { class: "fold-body" });
  const draw = () => {
    body.replaceChildren(
      ag ? h("table", { class: "tbl" },
        h("thead", {}, h("tr", {}, ["玩家", "自摸", "胡牌", "放槍", "淨額"].map((t) => h("th", { text: t })))),
        h("tbody", {}, ag.players.map((p, i) => {
          const st = ag.stats(null)[i];
          return h("tr", {}, h("td", { text: p }), h("td", { text: String(st.zimo) }), h("td", { text: String(st.ron) }),
            h("td", { text: String(st.discard) }), h("td", {}, num(ag.scores[i])));
        }))) : h("p", { class: "warn", text: "這局的資料損毀。" }),
      h("p", { class: "hint", text: `結束於 ${e.ended ?? ""}` }),
      h("button", { disabled: hasGame || !ag, text: "繼續這局", title: "要先結束目前進行中的牌局", onclick: () => {
        commit((s) => {
          s.game = Game.fromJsonText(e.game);
          s.archive.splice(idx, 1);
          adoptRulesFrom(s, s.game);
          s.ui.view_rot = 0;
          s.ui.tab = "game";
          flash("ok", `已繼續牌局 ${s.game.no}。`);
        });
      } }),
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: state.sure,
        onchange: (ev) => { state.sure = ev.target.checked; draw(); } }), " 確認刪除"),
      h("button", { disabled: !state.sure, text: "刪除這局", onclick: () => commit((s) => { s.archive.splice(idx, 1); }) }));
  };
  box.append(h("summary", { text: `牌局 ${e.no ?? "?"}｜${e.created ?? ""}｜${e.hands ?? 0} 局` }), body);
  draw();
  return box;
}

export function renderHistory() {
  const s = getState();
  const g = s.game;
  const out = [];
  if (g) {
    const rows = g.historyRows();
    out.push(h("h2", { text: `牌局 ${g.no}（進行中）` }));
    if (rows.length) {
      out.push(h("div", { class: "card log" }, [...rows].reverse().map((r) => h("div", { class: "log-item" },
        h("strong", { text: `第 ${r["把"]} 局｜${r["局"]}｜莊 ${r["莊家"]}${r["連莊"] ? `　連${r["連莊"]}` : ""}` }),
        h("div", { text: r["結果"] }),
        h("div", {}, g.players.map((n) => h("span", {}, `${n} `, num(r[n]), "　")))))),
      h("button", { text: "下載每把紀錄 CSV", onclick: () => download(`mahjong_history_${g.no}.csv`, csvOf(rows), "text/csv") }));
    } else out.push(h("p", { class: "hint", text: "還沒有任何紀錄。" }));
  }
  out.push(h("h2", { text: "過去牌局" }));
  if (!s.archive.length) out.push(h("p", { class: "hint", text: "還沒有結束的牌局。在「統計/結算」按「結束牌局並歸檔」後會出現在這裡。" }));
  for (let idx = s.archive.length - 1; idx >= 0; idx--) out.push(archiveItem(s.archive[idx], idx, !!g));
  return h("div", {}, out);
}
