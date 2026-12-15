import { WINDS } from "../../core/rules.js";
import { DISPLAY_MODES, commit, flash, getState, rosterList } from "../../store.js";
import { h, money, num } from "../dom.js";
import { adjustDialog } from "../dialogs/adjust.js";
import { newGameDialog, seatCross } from "../dialogs/new-game.js";
import { seatDialog } from "../dialogs/seat.js";
import { settleDialog } from "../dialogs/settle.js";
import { winDialog } from "../dialogs/win.js";

function doUndo(g) {
  if (!g.history.length) return;
  const what = { win: "胡牌", draw: "流局", adjust: "分數調整" }[g.history.at(-1).type];
  commit(() => { g.undo(); flash("ok", `已復原上一筆（${what}）。`); });
}

export function renderGame() {
  const s = getState();
  const g = s.game;
  if (!g) {
    const roster = rosterList();
    return h("div", {},
      roster.length < 4 ? h("p", { class: "info", text: "先到「設定」分頁新增至少 4 位玩家名稱，開局時就能用折疊選單選人。" }) : null,
      h("button", { class: "primary big", text: "➕ 開始新牌局", onclick: newGameDialog }));
  }
  const rot = s.ui.view_rot;
  const jiang = s.ui.display_mode === DISPLAY_MODES[0] ? null : g.jiang;
  const scores = g.scopeScores(jiang);
  const stats = g.stats(jiang);

  const tool = (icon, label, fn, disabled = false) =>
    h("button", { class: "tool", disabled, onclick: fn }, h("span", { text: icon }), h("span", { text: label }));

  const cell = (pos) => {
    const i = (pos + rot) % 4;
    const isDealer = i === g.dealer;
    const head = (isDealer ? "🔴莊 " : "") + g.players[i] + (isDealer && g.streak ? ` 連${g.streak}` : "");
    const r = stats[i];
    return h("button", { class: "seat" + (isDealer ? " dealer" : ""), onclick: () => winDialog(i) },
      h("span", { class: "seat-name", text: head }),
      h("span", { class: "seat-score" }, num(scores[i], false)),
      h("span", { class: "seat-stat", text: `摸 ${r.zimo}　胡 ${r.ron}　槍 ${r.discard}` }));
  };
  const center = () => h("div", { class: "center" },
    h("div", { class: "wind-box", text: WINDS[g.wind_round] }),
    h("div", { class: "wind-sub", text: `加成 ${g.dealerBonusTai()} 台` }),
    h("button", { text: "流局", onclick: () => commit(() => { g.applyDraw(); flash("ok", "已登記流局。"); }) }));
  const corner = () => h("button", { class: "mode", onclick: () =>
    commit((st) => { st.ui.display_mode = st.ui.display_mode === DISPLAY_MODES[0] ? DISPLAY_MODES[1] : DISPLAY_MODES[0]; }, { persist: false }) },
  "顯示模式", h("br"), s.ui.display_mode);

  const drawNote = g.rules.draw_keep_dealer ? (g.rules.draw_count_streak ? "莊家連莊 +1" : "莊家續莊、連莊數不變") : "換下一位做莊";
  return h("div", { class: "game-view" },
    h("div", { class: "game-header" },
      h("div", { class: "gh-title", text: `牌局 ${g.no}` }),
      h("div", { class: "gh-sub", text: `第 ${g.jiang} 將　${g.roundLabel()}（第 ${g.hand_no} 局）` })),
    h("div", { class: "toolbar" },
      tool("↩️", "復原操作", () => doUndo(g), !g.history.length),
      tool("✏️", "調整分數", adjustDialog),
      tool("🧮", "統計/結算", settleDialog),
      tool("🔄", "旋轉視角", () => commit((st) => { st.ui.view_rot = (st.ui.view_rot + 1) % 4; }, { persist: false })),
      tool("🔀", "調整位置", seatDialog)),
    seatCross(cell, center, corner),
    h("p", { class: "hint", text: `👆 點選玩家記錄自摸／胡牌。流局：${drawNote}。顯示：${s.ui.display_mode}（摸＝自摸、胡＝胡牌、槍＝放槍）` }));
}
