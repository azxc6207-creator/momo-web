import { settlement } from "../../core/rules.js";
import { DISPLAY_MODES, archiveEntry, commit, flash, getState } from "../../store.js";
import { openDialog } from "../dialog.js";
import { h, money, num } from "../dom.js";

export function settleDialog() {
  const g = getState().game;
  const form = { scope: DISPLAY_MODES[0], sure: false };
  openDialog("統計／結算", (api) => {
    const jiang = form.scope === DISPLAY_MODES[0] ? null : g.jiang;
    const scores = g.scopeScores(jiang);
    const stats = g.stats(jiang);
    const transfers = settlement(scores);
    const sum = scores.reduce((a, b) => a + b, 0);
    return h("div", {},
      h("div", { class: "seg" }, DISPLAY_MODES.map((m) => h("button", {
        type: "button", class: "seg-btn" + (m === form.scope ? " on" : ""), text: m,
        onclick: () => { form.scope = m; api.refresh(); } }))),
      jiang !== null ? h("p", { class: "hint", text: `第 ${g.jiang} 將` }) : null,
      [0, 1, 2, 3].map((i) => h("div", { class: "line" }, h("strong", { text: g.players[i] }), "　", num(scores[i]),
        `　（摸 ${stats[i].zimo}　胡 ${stats[i].ron}　槍 ${stats[i].discard}）`)),
      h("p", { class: "strong", text: "結算（最少轉帳）" }),
      transfers.length ? h("ul", {}, transfers.map(([a, b, amt]) =>
        h("li", {}, `${g.players[a]} → ${g.players[b]}：`, h("strong", { text: amt.toLocaleString("en-US") }))))
        : h("p", { class: "hint", text: "目前沒有需要轉帳的款項。" }),
      sum !== 0 ? h("p", { class: "warn", text: `各家積分加總為 ${money(sum, true)}，不為 0（可能手動調整過），差額無法轉帳。` }) : null,
      h("hr"),
      h("p", { class: "hint", text: "結束牌局會把這局收進「牌局紀錄」，之後仍可從那裡繼續。" }),
      h("label", { class: "check" },
        h("input", { type: "checkbox", checked: form.sure, onchange: (e) => { form.sure = e.target.checked; api.refresh(); } }),
        " 我確定要結束這局"),
      h("div", { class: "row" },
        h("button", { text: "關閉", onclick: api.close }),
        h("button", { class: "primary", text: "結束牌局並歸檔", disabled: !form.sure, onclick: () => {
          commit((s) => {
            s.archive.push(archiveEntry(g));
            s.game = null;
            flash("ok", `牌局 ${g.no} 已結束並收進「牌局紀錄」。`);
          });
          api.close();
        } })));
  });
}
