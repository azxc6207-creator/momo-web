import { DEFAULT_RULES } from "../../core/rules.js";
import { Game } from "../../core/game.js";
import { backupText, commit, flash, getState, resetTaiTable, restoreBackupText, todayStr, TAI_COLUMNS } from "../../store.js";
import { openDialog } from "../dialog.js";
import { cloudBlock } from "./settings-cloud.js";
import { aboutBlock, effectsBlock, forgetFxDraft, forgetSnapshots, snapshotBlock } from "./settings-extra.js";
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

// 設定頁採「草稿＋儲存」：修改只改草稿，按該區塊的「儲存」才寫入並套用。
let drafts = {};
export function resetSettingsDrafts() { drafts = {}; forgetSnapshots(); forgetFxDraft(); }
const rerender = () => commit(() => {}, { persist: false });

function savedDialog(msg) {
  openDialog("已儲存", (api) => h("div", { class: "stack" },
    h("p", { text: msg }),
    h("button", { class: "primary", text: "好", onclick: api.close })));
}

function errorDialog(msg) {
  openDialog("無法儲存", (api) => h("div", { class: "stack" },
    h("p", { class: "warn", text: msg }),
    h("button", { class: "primary", text: "好", onclick: api.close })));
}

const saveBtn = (fn) => h("button", { class: "primary", text: "💾 儲存", onclick: fn });

export function renderSettings() {
  const s = getState();
  const clone = (o) => JSON.parse(JSON.stringify(o));
  drafts.roster ??= s.roster_text;
  drafts.rules ??= { ...s.rules };
  drafts.tai ??= clone(s.tai_table);
  const r = drafts.rules;
  const setRule = (k, v) => { r[k] = v; rerender(); };

  const roster = section("roster", "👥 玩家名單",
    h("p", { class: "hint", text: "一行一位（也可用逗號分隔）。開局時可從名單選人。" }),
    h("textarea", { rows: 5, value: drafts.roster, oninput: (e) => { drafts.roster = e.target.value; } }),
    saveBtn(() => {
      commit((st) => { st.roster_text = drafts.roster; });
      savedDialog("玩家名單已儲存。");
    }));

  const applyNote = s.game ? "儲存後會立刻套用到進行中的牌局（之後新記的每一把以新金額計算，已記錄的不變）。" : "儲存後，新開的牌局會使用這組金額。";
  const rulesSave = () => saveBtn(() => {
    commit((st) => { st.rules = { ...drafts.rules }; if (st.game) st.game.rules = { ...drafts.rules }; });
    savedDialog(s.game ? "已儲存，並套用到進行中的牌局。" : "已儲存。");
  });

  const money = section("money", "💰 底與台",
    h("div", { class: "chips" }, PRESETS.map(([b, t]) => h("button", { type: "button",
      class: "chip" + (r.base === b && r.tai_value === t ? " on" : ""), text: `${b}/${t}`,
      onclick: () => { r.base = b; r.tai_value = t; rerender(); } }))),
    h("div", { class: "label", text: "底（元）" }), stepper(r.base, { min: 0, step: 10 }, (v) => setRule("base", v)),
    h("div", { class: "label", text: "每一台（元）" }), stepper(r.tai_value, { min: 0, step: 5 }, (v) => setRule("tai_value", v)),
    h("p", { class: "hint", text: applyNote }), rulesSave());

  const dealer = section("dealer", "🀄 莊家與連莊",
    h("div", { class: "label", text: "莊家台數" }), stepper(r.dealer_tai, { min: 0, max: 20 }, (v) => setRule("dealer_tai", v)),
    h("div", { class: "label", text: "每連莊一次加幾台（連 n 拉 n ＝ 2）" }), stepper(r.streak_tai, { min: 0, max: 20 }, (v) => setRule("streak_tai", v)),
    h("div", { class: "label", text: "連莊最多計幾次（0＝不設上限）" }), stepper(r.streak_cap, { min: 0, max: 50 }, (v) => setRule("streak_cap", v)),
    h("label", { class: "check" }, h("input", { type: "checkbox", checked: r.draw_keep_dealer,
      onchange: (e) => setRule("draw_keep_dealer", e.target.checked) }), " 流局由原莊家續莊"),
    h("label", { class: "check" }, h("input", { type: "checkbox", checked: r.draw_count_streak,
      onchange: (e) => setRule("draw_count_streak", e.target.checked) }), " 流局累計連莊數"),
    h("button", { text: "規則恢復預設值（需再按儲存）", onclick: () => { drafts.rules = { ...DEFAULT_RULES }; rerender(); } }),
    h("p", { class: "hint", text: applyNote }), rulesSave());

  const tai = section("tai", "📋 台數表",
    h("p", { class: "hint", text: "可直接修改名稱、台數與說明；名稱不可重複、不可空白。" }),
    drafts.tai.map((row, i) => h("div", { class: "tai-row" },
      h("input", { type: "text", value: row["名稱"], "aria-label": "名稱", oninput: (e) => { row["名稱"] = e.target.value; } }),
      h("input", { type: "number", inputmode: "numeric", value: String(row["台數"]), "aria-label": "台數",
        oninput: (e) => { row["台數"] = Math.trunc(Number(e.target.value) || 0); } }),
      h("input", { type: "text", value: row["說明"] ?? "", "aria-label": "說明", oninput: (e) => { row["說明"] = e.target.value; } }),
      h("button", { class: "mini", text: "✕", "aria-label": `刪除 ${row["名稱"]}`, onclick: () => { drafts.tai.splice(i, 1); rerender(); } }))),
    h("div", { class: "row" },
      h("button", { text: "＋ 新增一列", onclick: () => { drafts.tai.push(Object.fromEntries(TAI_COLUMNS.map((c) => [c, c === "台數" ? 1 : ""]))); rerender(); } }),
      h("button", { text: "恢復預設台數表", onclick: () => {
        if (confirm("確定恢復預設台數表？目前的修改會消失。")) { resetTaiTable(); drafts.tai = clone(getState().tai_table); rerender(); savedDialog("已恢復預設台數表並儲存。"); }
      } })),
    saveBtn(() => {
      const names = drafts.tai.map((row) => String(row["名稱"]).trim());
      if (names.some((n) => !n)) return errorDialog("有名稱是空白的，請填寫或刪除該列。");
      if (new Set(names).size !== names.length) return errorDialog("台數表中有重複的名稱。");
      commit((st) => { st.tai_table = drafts.tai.map((row, i) => ({ ...row, "名稱": names[i] })); });
      drafts.tai = clone(getState().tai_table);
      savedDialog("台數表已儲存。");
    }));

  const sure = { v: false };
  const restoreBtn = h("button", { disabled: true, text: "選擇備份檔並還原", onclick: () => readFile(".json,application/json", async (text) => {
    try { await restoreBackupText(text); drafts = {}; flash("ok", "已還原備份。"); commit(() => {}); }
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

  const cloud = section("cloud", "☁️ 雲端存檔（Google 試算表）", cloudBlock(s));
  const snaps = section("snaps", "🕘 自動快照", snapshotBlock());
  const fxSec = section("fx", "✨ 介面效果", effectsBlock());
  const about = section("about", "ℹ️ 版本與更新", aboutBlock());

  return h("div", {}, roster, money, dealer, tai, backup, cloud, snaps, fxSec, about);
}
