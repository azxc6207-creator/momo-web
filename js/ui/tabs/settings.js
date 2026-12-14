import { DEFAULT_RULES } from "../../core/rules.js";
import { Game } from "../../core/game.js";
import { backupText, commit, flash, getState, resetTaiTable, restoreBackupText, todayStr, TAI_COLUMNS } from "../../store.js";
import { download, h, stepper } from "../dom.js";

const PRESETS = [[100, 20], [300, 100], [50, 10]];
const openState = {};   // 記住各區塊展開與否（重繪不收合）

function section(key, title, ...kids) {
  return h("details", { class: "fold", open: !!openState[key], ontoggle: (e) => { openState[key] = e.target.open; } },
    h("summary", { text: title }), h("div", { class: "fold-body" }, kids));
}

const readFile = (accept, cb) => {
  const inp = h("input", { type: "file", accept, onchange: async () => {
    const f = inp.files[0];
    if (f) cb(await f.text(), f.name);
  } });
  inp.click();
};

export function renderSettings() {
  const s = getState();
  const r = s.rules;
  const setRule = (k, v) => commit((st) => { st.rules = { ...st.rules, [k]: v }; });
  const lock = s.game ? h("p", { class: "hint", text: "進行中的牌局沿用開局時的規則；修改只影響之後新開的牌局。" }) : null;

  const roster = section("roster", "👥 玩家名單",
    h("p", { class: "hint", text: "一行一位（也可用逗號分隔）。開局時可從名單選人。" }),
    h("textarea", { rows: 5, value: s.roster_text, onchange: (e) => commit((st) => { st.roster_text = e.target.value; }) }));

  const money = section("money", "💰 底與台",
    h("div", { class: "chips" }, PRESETS.map(([b, t]) => h("button", { type: "button",
      class: "chip" + (r.base === b && r.tai_value === t ? " on" : ""), text: `${b}/${t}`,
      onclick: () => commit((st) => { st.rules = { ...st.rules, base: b, tai_value: t }; }) }))),
    h("div", { class: "label", text: "底（元）" }), stepper(r.base, { min: 0, step: 10 }, (v) => setRule("base", v)),
    h("div", { class: "label", text: "每一台（元）" }), stepper(r.tai_value, { min: 0, step: 5 }, (v) => setRule("tai_value", v)), lock);

  const dealer = section("dealer", "🀄 莊家與連莊",
    h("div", { class: "label", text: "莊家台數" }), stepper(r.dealer_tai, { min: 0, max: 20 }, (v) => setRule("dealer_tai", v)),
    h("div", { class: "label", text: "每連莊一次加幾台（連 n 拉 n ＝ 2）" }), stepper(r.streak_tai, { min: 0, max: 20 }, (v) => setRule("streak_tai", v)),
    h("div", { class: "label", text: "連莊最多計幾次（0＝不設上限）" }), stepper(r.streak_cap, { min: 0, max: 50 }, (v) => setRule("streak_cap", v)),
    h("label", { class: "check" }, h("input", { type: "checkbox", checked: r.draw_keep_dealer,
      onchange: (e) => setRule("draw_keep_dealer", e.target.checked) }), " 流局由原莊家續莊"),
    h("label", { class: "check" }, h("input", { type: "checkbox", checked: r.draw_count_streak,
      onchange: (e) => setRule("draw_count_streak", e.target.checked) }), " 流局累計連莊數"),
    h("button", { text: "規則恢復預設", onclick: () => commit((st) => { st.rules = { ...DEFAULT_RULES }; }) }), lock);

  const tai = section("tai", "📋 台數表",
    h("p", { class: "hint", text: "可直接修改名稱、台數與說明；名稱不可重複、不可空白。" }),
    s.tai_table.map((row, i) => h("div", { class: "tai-row" },
      h("input", { type: "text", value: row["名稱"], "aria-label": "名稱", onchange: (e) => commit((st) => { st.tai_table[i]["名稱"] = e.target.value.trim(); }) }),
      h("input", { type: "number", inputmode: "numeric", value: String(row["台數"]), "aria-label": "台數",
        onchange: (e) => commit((st) => { st.tai_table[i]["台數"] = Math.trunc(Number(e.target.value) || 0); }) }),
      h("input", { type: "text", value: row["說明"] ?? "", "aria-label": "說明", onchange: (e) => commit((st) => { st.tai_table[i]["說明"] = e.target.value; }) }),
      h("button", { class: "mini", text: "✕", "aria-label": `刪除 ${row["名稱"]}`, onclick: () => commit((st) => { st.tai_table.splice(i, 1); }) }))),
    h("div", { class: "row" },
      h("button", { text: "＋ 新增一列", onclick: () => commit((st) => { st.tai_table.push(Object.fromEntries(TAI_COLUMNS.map((c) => [c, c === "台數" ? 1 : ""]))); }) }),
      h("button", { text: "恢復預設台數表", onclick: () => { if (confirm("確定恢復預設台數表？目前的修改會消失。")) resetTaiTable(); } })));

  const sure = { v: false };
  const restoreBtn = h("button", { disabled: true, text: "選擇備份檔並還原", onclick: () => readFile(".json,application/json", (text) => {
    try { restoreBackupText(text); flash("ok", "已還原備份。"); commit(() => {}); }
    catch (e) { flash("err", `還原失敗：${e.message}`); commit(() => {}, { persist: false }); }
  }) });
  const backup = section("backup", "💾 備份與還原",
    h("p", { class: "hint", text: "備份檔包含所有牌局、玩家名單、規則與台數表。請自行保管，不要放進公開的 GitHub。" }),
    h("button", { class: "primary", text: "下載全部備份", onclick: () => download(`mahjong_backup_${todayStr()}.json`, backupText()) }),
    s.game ? h("button", { text: "只下載目前牌局", onclick: () => download(`mahjong_game_${s.game.no}.json`, s.game.toJsonText()) }) : null,
    h("hr"),
    h("label", { class: "check" }, h("input", { type: "checkbox", onchange: (e) => { restoreBtn.disabled = !e.target.checked; } }),
      " 我了解還原會覆蓋目前所有資料"),
    restoreBtn,
    h("button", { disabled: !!s.game, text: "上傳單一牌局檔", title: "目前沒有進行中牌局時才能匯入", onclick: () => readFile(".json,application/json", (text) => {
      try { const g = Game.fromJsonText(text); commit((st) => { st.game = g; st.ui.tab = "game"; flash("ok", `已載入牌局 ${g.no}。`); }); }
      catch (e) { flash("err", `載入失敗：${e.message}`); commit(() => {}, { persist: false }); }
    }) }));

  const cloud = section("cloud", "☁️ 雲端存檔",
    h("p", { class: "info", text: "Google 試算表同步將在下一階段加入。目前資料只存在這支手機的本機資料庫，請定期「下載全部備份」。" }),
    h("a", { href: "proto.html", class: "link", text: "開啟診斷頁（測試 Google 登入）" }));

  return h("div", {}, roster, money, dealer, tai, backup, cloud);
}
