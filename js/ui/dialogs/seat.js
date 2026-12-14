import { Game } from "../../core/game.js";
import { commit, flash, getState, rosterList } from "../../store.js";
import { openDialog } from "../dialog.js";
import { h, pickChoice, stepper } from "../dom.js";
import { seatCross } from "./new-game.js";

/** 調整位置設定：在副本上修改（設為莊家、交換座位、更換玩家），按「儲存變更」才套用。 */
export function seatDialog() {
  const orig = getState().game;
  const draft = Game.fromJsonText(orig.toJsonText(null));
  const rot = getState().ui.view_rot;
  const form = { pick: null, mode: null, streak: 0 };

  openDialog("調整位置設定", (api) => {
    const cell = (pos) => {
      const i = (pos + rot) % 4;
      const mark = (form.pick === i ? "🔸 " : "") + (draft.dealer === i ? "🔴莊 " : "");
      return h("button", { type: "button", class: "seat-pick" + (form.pick === i ? " on" : ""), text: `${mark}${draft.players[i]}`,
        onclick: () => {
          if (form.mode === "swap" && form.pick !== null && form.pick !== i) {
            const order = [0, 1, 2, 3];
            [order[form.pick], order[i]] = [order[i], order[form.pick]];
            const a = draft.players[form.pick];
            const b = draft.players[i];
            draft.reseat(order);
            form.pick = null; form.mode = null;
            commit(() => flash("ok", `已互換 ${a} 與 ${b} 的位置。`), { persist: false });
          } else {
            form.pick = form.pick === i ? null : i;
            form.mode = null;
          }
          api.refresh();
        } });
    };
    let panel;
    if (form.pick === null) {
      panel = h("p", { class: "hint", text: "點一位玩家，可設為莊家、交換座位或更換玩家。" });
    } else {
      const free = rosterList().filter((n) => !draft.players.includes(n));
      panel = h("div", {},
        h("p", { class: "strong", text: `正在調整：${draft.players[form.pick]}` }),
        h("div", { class: "row3" },
          h("button", { text: "設為莊家", disabled: draft.dealer === form.pick, onclick: () => {
            draft.dealer = form.pick; draft.streak = Math.max(0, form.streak); form.mode = null; api.refresh(); } }),
          h("button", { text: "交換座位", onclick: () => { form.mode = "swap"; api.refresh(); } }),
          h("button", { text: "更換玩家", onclick: () => { form.mode = "replace"; api.refresh(); } })),
        h("div", { class: "label", text: "設為莊家後的連莊數" }),
        stepper(form.streak, { min: 0, max: 20 }, (v) => { form.streak = v; api.refresh(); }),
        form.mode === "swap" ? h("p", { class: "hint", text: "再點要互換的另一位玩家。" }) : null,
        form.mode === "replace" ? (free.length
          ? h("div", {}, pickChoice("換成", free, free[0], (v) => {
            draft.players[form.pick] = v; form.mode = null; api.refresh(); }),
          h("p", { class: "hint", text: "選一位名單裡還沒入座的玩家，立即替換。" }))
          : h("p", { class: "hint", text: "玩家名單裡沒有其他人可換，請先到「設定 → 玩家名單」新增。" })) : null);
    }
    return h("div", {},
      seatCross(cell, null, null, "small"),
      h("div", { class: "card" }, panel),
      h("p", { class: "hint", text: "座位順序就是輪莊順序，積分與紀錄跟著座位走。" }),
      h("div", { class: "row" },
        h("button", { text: "取消", onclick: api.close }),
        h("button", { class: "primary", text: "儲存變更", onclick: () => {
          commit((s) => { s.game = draft; flash("ok", "已儲存位置調整。"); });
          api.close();
        } })));
  });
}
