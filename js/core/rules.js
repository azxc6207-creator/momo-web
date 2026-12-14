// 規則、台數計算、最少轉帳結算。由 mahjong_core.py 一對一移植，欄位名稱與 JSON 格式相同。
export const WINDS = ["東", "南", "西", "北"];

export const ZIMO = "自摸";
export const MENQING = "門清";
export const BUQIUREN = "不求人";
export const QUANQIU = "全求人";

export const DEFAULT_RULES = Object.freeze({
  base: 100,               // 底（元）
  tai_value: 20,           // 每一台（元）
  dealer_tai: 1,           // 莊家身分台數
  streak_tai: 2,           // 每一次連莊加的台數（2 = 連 n 拉 n）
  streak_cap: 0,           // 連莊最多計到幾次，0 = 不設上限
  draw_keep_dealer: true,  // 流局是否由原莊家繼續做莊
  draw_count_streak: true, // 流局是否累計連莊數
});

/** 缺欄位時用預設值補齊（舊存檔相容）。Python 版遇到未知欄位會報錯，這裡一併保持。 */
export function makeRules(obj = {}) {
  for (const k of Object.keys(obj)) {
    if (!(k in DEFAULT_RULES)) throw new Error(`未知的規則欄位：${k}`);
  }
  return { ...DEFAULT_RULES, ...obj };
}

const has = (table, name) => Object.prototype.hasOwnProperty.call(table, name);

/** 計算牌型台數（不含莊家與連莊）。回傳 [總台數, 明細 [[名稱, 台數], ...]]。 */
export function computeHandTai(table, selected, kind, extra = 0) {
  let sel = selected.filter((s) => has(table, s));
  if (kind === "自摸") {
    if (sel.includes(BUQIUREN)) {
      sel = sel.filter((s) => s !== MENQING && s !== ZIMO);
    } else if (has(table, ZIMO) && !sel.includes(ZIMO)) {
      sel = [ZIMO, ...sel];
    }
  } else {
    sel = sel.filter((s) => s !== ZIMO && s !== BUQIUREN);
  }
  const breakdown = sel.map((s) => [s, Math.trunc(Number(table[s]))]);
  if (extra) breakdown.push(["額外台數", Math.trunc(Number(extra))]);
  return [breakdown.reduce((sum, [, t]) => sum + t, 0), breakdown];
}

/** 回傳提示訊息（不阻擋登記，僅提醒）。 */
export function checkConflicts(selected, kind) {
  const msgs = [];
  if (kind === "放槍" && selected.includes(BUQIUREN)) msgs.push("不求人必須自摸，放槍時此項不計。");
  if (kind === "自摸" && selected.includes(QUANQIU)) msgs.push("全求人通常為放槍胡，自摸時請確認是否要計。");
  if (selected.includes(BUQIUREN) && selected.includes(MENQING)) msgs.push("不求人已含門清與自摸，門清不重複計算。");
  return msgs;
}

/** 最少轉帳次數的結算：回傳 [[付款人座位, 收款人座位, 金額], ...]。 */
export function settlement(scores) {
  const creditors = scores.map((s, i) => [i, s]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]);
  const debtors = scores.map((s, i) => [i, s]).filter(([, s]) => s < 0).map(([i, s]) => [i, -s])
    .sort((a, b) => b[1] - a[1]);
  const out = [];
  let ci = 0;
  let di = 0;
  while (ci < creditors.length && di < debtors.length) {
    const pay = Math.min(creditors[ci][1], debtors[di][1]);
    out.push([debtors[di][0], creditors[ci][0], pay]);
    creditors[ci][1] -= pay;
    debtors[di][1] -= pay;
    if (creditors[ci][1] === 0) ci += 1;
    if (debtors[di][1] === 0) di += 1;
  }
  return out;
}
