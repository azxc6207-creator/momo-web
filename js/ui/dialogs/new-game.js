import { Game } from "../../core/game.js";
import { commit, flash, getState, nextGameNo, rosterList, todayStr } from "../../store.js";
import { openDialog } from "../dialog.js";
import { h, pickChoice } from "../dom.js";

export const POS_NAMES = ["下", "右", "上", "左"];   // 座位編號＝輪莊順序，畫面位置逆時針

/** 十字座位：cell(pos) 畫畫面位置 pos（0 下 1 右 2 上 3 左）。 */
export function seatCross(cell, center = null, corner = null, cls = "") {
  return h("div", { class: `cross ${cls}` },
    h("div", { class: "pos-top" }, cell(2)),
    h("div", { class: "pos-left" }, cell(3)),
    h("div", { class: "pos-mid" }, center ? center() : null),
    h("div", { class: "pos-right" }, cell(1)),
    h("div", { class: "pos-corner" }, corner ? corner() : null),
    h("div", { class: "pos-bottom" }, cell(0)));
}

export function newGameDialog() {
  const roster = rosterList();
  const choice = { names: [0, 1, 2, 3].map((i) => roster[i]), first: 0 };
  openDialog("開始新牌局", (api) => {
    if (roster.length < 4) {
      return h("div", {}, h("p", { class: "warn", text: "玩家名單不足 4 人，請先到「設定」分頁新增玩家名稱。" }),
        h("button", { class: "primary", text: "知道了", onclick: api.close }));
    }
    const preview = (pos) => h("div", { class: "preview" + (pos === choice.first ? " dealer" : "") },
      (pos === choice.first ? "🔴 " : "") + choice.names[pos]);
    return h("div", {},
      h("p", { class: "hint", text: "依玩家在桌上的位置選擇（輪莊順序：下 → 右 → 上 → 左）。" }),
      POS_NAMES.map((p, i) => pickChoice(`${p}位`, roster, choice.names[i], (v) => { choice.names[i] = v; api.refresh(); })),
      pickChoice("起莊位置", POS_NAMES.map((p) => `${p}位`), `${POS_NAMES[choice.first]}位`,
        (v) => { choice.first = POS_NAMES.indexOf(v[0]); api.refresh(); }),
      seatCross(preview, null, null, "small"),
      h("div", { class: "row" },
        h("button", { text: "取消", onclick: api.close }),
        h("button", { class: "primary", text: "開始", onclick: () => {
          if (new Set(choice.names).size < 4) { alert("四個位置的玩家不能重複。"); return; }
          commit((s) => {
            s.game = new Game({ players: [...choice.names], rules: { ...s.rules }, dealer: choice.first,
              no: nextGameNo(), created: todayStr() });
            s.ui.view_rot = 0;
            s.ui.display_mode = "累計";
            flash("ok", "牌局開始。點選玩家即可記錄自摸或胡牌。");
          });
          api.close();
        } })));
  });
}
