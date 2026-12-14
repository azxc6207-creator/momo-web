import { aggregatePlayers } from "../../core/game.js";
import { barChart, pieChart } from "../../charts.js";
import { allGames } from "../../store.js";
import { h, money, num } from "../dom.js";

export function renderStats() {
  const games = allGames();
  const agg = aggregatePlayers(games);
  if (!agg.length) return h("p", { class: "info", text: "還沒有牌局資料。開始並記錄牌局後，這裡會顯示每位玩家所有牌局的合計。" });

  const th = (t) => h("th", { text: t });
  const pies = agg.map((a) => ({ a, svg: pieChart(a.name, { zimo: a.zimo, ron: a.ron, discard: a.discard }) }));
  return h("div", {},
    h("p", { class: "hint", text: `合計 ${games.length} 場牌局（含進行中），共 ${agg.length} 位玩家；各場依玩家名稱合併。` }),
    h("div", { class: "scroll-x" }, h("table", { class: "tbl" },
      h("thead", {}, h("tr", {}, ["玩家", "場數", "自摸", "胡牌", "放槍", "流局", "總金額"].map(th))),
      h("tbody", {}, agg.map((a) => h("tr", {}, h("td", { text: a.name }),
        [a.games, a.zimo, a.ron, a.discard, a.draws].map((v) => h("td", {}, num(v, false))),
        h("td", {}, num(a.net))))))),
    h("p", { class: "hint", text: "自摸＝自己摸牌胡；胡牌＝別人放槍給你胡；放槍＝你放槍給別人胡；流局＝你參與的牌局中流局的次數。" }),
    h("h2", { text: "自摸／胡牌／放槍比率" }),
    h("div", { class: "pies" }, pies.map(({ a, svg }) => h("div", { class: "pie" },
      svg || [h("strong", { text: a.name }), h("p", { class: "hint", text: "尚無自摸、胡牌或放槍" })]))),
    h("h2", { text: "玩家總金額" }),
    h("div", { class: "card" }, barChart(agg.map((a) => a.name), agg.map((a) => a.net))),
    h("h2", { text: "玩家明細" }),
    agg.map((a) => h("div", { class: "card" },
      h("p", {}, h("strong", { text: a.name }), "　總金額 ", num(a.net)),
      h("ul", {},
        h("li", { text: `自摸 ${a.zimo} 次，共贏 ${money(a.zimo_amt)}` }),
        h("li", { text: `胡牌 ${a.ron} 次，共贏 ${money(a.ron_amt)}` }),
        h("li", { text: `放槍 ${a.discard} 次，共輸 ${money(a.discard_amt)}` }),
        h("li", { text: `被自摸 ${a.zimo_paid} 次，共輸 ${money(a.zimo_paid_amt)}` }),
        h("li", { text: `流局 ${a.draws} 次` }),
        a.adjust ? h("li", { text: `手動調整 ${money(a.adjust, true)}` }) : null,
        a.hands ? h("li", { text: `胡牌率 ${Math.round(((a.zimo + a.ron) / a.hands) * 100)}%　放槍率 ${Math.round((a.discard / a.hands) * 100)}%` }) : null))));
}
