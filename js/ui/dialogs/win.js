import { ZIMO, checkConflicts, computeHandTai } from "../../core/rules.js";
import { commit, flash, getState, taiTable } from "../../store.js";
import { openDialog } from "../dialog.js";
import { h, money, num, pickMulti, stepper } from "../dom.js";

export function winDialog(winner) {
  const g = getState().game;
  const table = taiTable();
  const others = [0, 1, 2, 3].filter((i) => i !== winner);
  const labels = ["自摸", ...others.map((i) => `${g.players[i]} 放槍`)];
  const form = { way: labels[1], picked: [], extra: 0, manual: false, override: {} };

  openDialog("記錄胡牌", (api) => {
    const kind = form.way === "自摸" ? "自摸" : "放槍";
    const discarder = kind === "自摸" ? null : others[labels.indexOf(form.way) - 1];
    const choices = Object.keys(table).filter((n) => n !== ZIMO);
    form.picked = form.picked.filter((n) => choices.includes(n));
    const [handTai, breakdown] = computeHandTai(table, form.picked, kind, form.extra);
    const calc = g.calcWin(winner, kind, handTai, discarder);

    let overrideArg = null;
    if (form.manual) {
      overrideArg = {};
      for (const p of calc.payments) overrideArg[p.payer] = form.override[p.payer] ?? p.amount;
    }
    const final = g.calcWin(winner, kind, handTai, discarder, overrideArg);
    const total = final.payments.reduce((s, p) => s + p.amount, 0);
    const detail = breakdown.map(([n, t]) => `${n} ${t}`).join("、") || "無";

    return h("div", {},
      h("p", { class: "strong", text: `胡牌玩家：${g.players[winner]}（${g.seatWind(winner)}家）` }),
      h("div", { class: "label", text: "胡牌方式（自摸，或選誰放槍）" }),
      h("div", { class: "seg" }, labels.map((l) => h("button", {
        type: "button", class: "seg-btn" + (l === form.way ? " on" : ""), text: l,
        onclick: () => { form.way = l; form.override = {}; api.refresh(); } }))),
      h("div", { class: "split" },
        h("div", {}, pickMulti("牌型", choices, form.picked, (v) => { form.picked = v; form.override = {}; api.refresh(); })),
        h("div", {}, h("div", { class: "label", text: "額外台數" }),
          stepper(form.extra, { min: 0 }, (v) => { form.extra = v; form.override = {}; api.refresh(); }))),
      checkConflicts(form.picked, kind).map((m) => h("p", { class: "warn", text: m })),
      h("label", { class: "check" },
        h("input", { type: "checkbox", checked: form.manual, onchange: (e) => { form.manual = e.target.checked; form.override = {}; api.refresh(); } }),
        " 手動修改金額"),
      form.manual ? calc.payments.map((p) => h("label", { class: "field" }, `${g.players[p.payer]} 付`,
        h("input", { type: "number", inputmode: "numeric", min: "0", step: "10", value: String(form.override[p.payer] ?? p.amount),
          onchange: (e) => { form.override[p.payer] = Math.max(0, Math.trunc(Number(e.target.value) || 0)); api.refresh(); } }))) : null,
      h("div", { class: "card" },
        h("div", { class: "formula" }, "底 ", num(g.rules.base, false), " ＋ 台 ", num(handTai, false),
          ` × ${g.rules.tai_value.toLocaleString("en-US")} ＝ `, num(g.rules.base + handTai * g.rules.tai_value, false),
          `　（${detail}）`),
        h("div", { class: "pays" },
          final.payments.map((p) => h("span", {}, `${g.players[p.payer]} `, num(-p.amount), "　")),
          h("strong", { text: g.players[winner] }), " ", num(total))),
      h("div", { class: "row" },
        h("button", { text: "取消", onclick: api.close }),
        h("button", { class: "primary", text: "確定", onclick: () => {
          try {
            commit(() => g.applyWin(winner, kind, handTai, discarder, breakdown.map(([n]) => n), overrideArg));
          } catch (e) { alert(e.message); return; }
          commit((s) => flash("ok", `已登記：${g.players[winner]} ${kind === "自摸" ? "自摸" : "胡牌"}。填錯可按「復原操作」。`));
          api.close();
        } })));
  });
}
