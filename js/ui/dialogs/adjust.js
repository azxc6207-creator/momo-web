import { commit, flash, getState } from "../../store.js";
import { openDialog } from "../dialog.js";
import { h, money, stepper } from "../dom.js";

export function adjustDialog() {
  const g = getState().game;
  const form = { deltas: [0, 0, 0, 0], note: "" };
  openDialog("調整分數", (api) => {
    const total = form.deltas.reduce((a, b) => a + b, 0);
    return h("div", {},
      h("p", { class: "hint", text: "輸入每位玩家要增減的金額（可為負數）。調整不影響莊家、連莊與局數，也可以用「復原操作」取消。" }),
      [0, 1, 2, 3].map((i) => h("div", {},
        h("div", { class: "label", text: `${g.players[i]}（目前 ${money(g.scores[i], true)}）` }),
        stepper(form.deltas[i], { step: 10 }, (v) => { form.deltas[i] = v; api.refresh(); }))),
      h("label", { class: "field" }, "備註（選填）",
        h("input", { type: "text", value: form.note, onchange: (e) => { form.note = e.target.value; } })),
      total !== 0 ? h("p", { class: "warn", text: `調整合計 ${money(total, true)}，不為 0，全桌總積分將不再平衡。` }) : null,
      form.deltas.some((d) => d) ? h("p", { class: "hint", text: "調整後：" + [0, 1, 2, 3].map((i) =>
        `${g.players[i]} ${money(g.scores[i] + form.deltas[i], true)}`).join("、") }) : null,
      h("div", { class: "row" },
        h("button", { text: "取消", onclick: api.close }),
        h("button", { class: "primary", text: "套用調整", onclick: () => {
          try { commit(() => g.applyAdjust(form.deltas, form.note.trim())); } catch (e) { alert(e.message); return; }
          commit(() => flash("ok", "已調整分數。"));
          api.close();
        } })));
  });
}
