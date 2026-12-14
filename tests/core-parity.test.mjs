// 與 Python 版逐項比對（對照資料由 tests/gen_fixtures.py 用舊版 mahjong_core.py 產生）。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Game, aggregatePlayers } from "../js/core/game.js";
import { checkConflicts, computeHandTai, settlement } from "../js/core/rules.js";
import { DEFAULT_TAI_TABLE } from "../js/core/tai-table.js";

const fx = JSON.parse(readFileSync(new URL("./fixtures/core-parity.json", import.meta.url), "utf8"));
const norm = (x) => JSON.parse(JSON.stringify(x));      // 抹平 undefined／-0 等無關差異

function applyOp(g, op) {
  switch (op.op) {
    case "win": return g.applyWin(op.winner, op.kind, op.hand_tai, op.discarder, op.items, op.override);
    case "draw": return g.applyDraw();
    case "adjust": return g.applyAdjust(op.deltas, op.note);
    case "reseat": return g.reseat(op.order);
    case "set_dealer": return g.setDealer(op.i, op.streak);
    case "undo": return g.undo();
    default: throw new Error(op.op);
  }
}

const snap = (g) => ({ scores: g.scores, dealer: g.dealer, streak: g.streak, wind_round: g.wind_round,
  dealer_turns: g.dealer_turns, hand_no: g.hand_no, jiang: g.jiang, label: g.roundLabel(),
  players: g.players, hist: g.history.length });

const replayed = fx.games.map((data) => {
  const g = new Game({ players: [...data.players], rules: data.rules, no: data.no, created: "2026-01-01" });
  data.ops.forEach((o, k) => {
    let err = null;
    let res = null;
    try { res = applyOp(g, o.op); } catch (e) { err = e.message; }
    assert.equal(err, o.error, `牌局 ${data.no} 第 ${k} 步的錯誤訊息不同（${o.op.op}）`);
    if (o.op.op === "undo") assert.equal(res, o.result, `牌局 ${data.no} 第 ${k} 步 undo 結果不同`);
    assert.deepEqual(norm(snap(g)), o.after, `牌局 ${data.no} 第 ${k} 步（${o.op.op}）之後的狀態不同`);
  });
  return g;
});

test("每一步操作後的狀態與 Python 完全相同", () => {
  assert.equal(replayed.length, fx.games.length);
});

test("最終存檔 JSON、統計、走勢、紀錄表、結算與 Python 完全相同", () => {
  fx.games.forEach((data, idx) => {
    const g = replayed[idx];
    const e = data.expected;
    assert.deepEqual(norm(g.toObject()), e.json, `牌局 ${data.no}：JSON`);
    for (const j of Object.keys(e.stats)) {
      const jiang = j === "None" ? null : Number(j);
      assert.deepEqual(norm(g.stats(jiang)), e.stats[j], `牌局 ${data.no} 將 ${j}：stats`);
      assert.deepEqual(g.scopeScores(jiang), e.scope_scores[j], `scope_scores ${j}`);
      assert.equal(g.handsPlayed(jiang), e.hands[j], `hands ${j}`);
      assert.deepEqual(g.trend(jiang), e.trend[j], `trend ${j}`);
    }
    assert.deepEqual(norm(g.historyRows()), e.history_rows, `牌局 ${data.no}：紀錄表`);
    assert.deepEqual(settlement(g.scores), e.settlement, `牌局 ${data.no}：結算`);
    assert.deepEqual([0, 1, 2, 3].map((i) => g.seatWind(i)), e.seat_winds);
    assert.deepEqual([g.effectiveStreak(), g.dealerBonusTai()], e.bonus);
  });
});

test("JSON 讀寫來回一致（含中文與特殊字元）", () => {
  for (const g of replayed) {
    const again = Game.fromJsonText(g.toJsonText(null));
    assert.deepEqual(norm(again.toObject()), norm(g.toObject()));
    assert.equal(g.toJsonText(2), JSON.stringify(g.toObject(), null, 2));
  }
});

test("跨牌局合併統計與 Python 相同", () => {
  for (const a of fx.aggregates) {
    assert.deepEqual(norm(aggregatePlayers(a.games.map((k) => replayed[k]))), a.expected);
  }
  assert.deepEqual(aggregatePlayers([]), []);
  assert.deepEqual(aggregatePlayers([null]), []);
});

test("台數計算與提示訊息與 Python 相同", () => {
  for (const c of fx.tai) {
    const [total, breakdown] = computeHandTai(c.table, c.sel, c.kind, c.extra);
    assert.equal(total, c.total);
    assert.deepEqual(breakdown, c.breakdown);
    assert.deepEqual(checkConflicts(c.sel, c.kind), c.conflicts);
  }
});

test("最少轉帳結算與 Python 相同", () => {
  for (const c of fx.settlement) assert.deepEqual(settlement(c.scores), c.expected);
});

test("預設台數表與 Python 相同", () => {
  assert.deepEqual(DEFAULT_TAI_TABLE, fx.default_tai_table);
});

test("舊存檔（沒有 jiang 欄位）仍可載入、統計與復原", () => {
  const l = fx.legacy;
  const g = Game.fromObject(l.input);
  assert.deepEqual(norm(g.stats(null)), l.stats);
  assert.deepEqual(norm(g.stats(1)), l.stats_j1);
  assert.deepEqual(g.scopeScores(1), l.scores_j1);
  g.undo();
  assert.deepEqual(norm(g.toObject()), l.after_undo);
});

test("基本防呆", () => {
  assert.throws(() => new Game({ players: ["a", "b"] }), /需要 4 位玩家/);
  const g = new Game({ players: ["a", "b", "c", "d"] });
  assert.throws(() => g.applyWin(0, "放槍", 1, 0), /放槍需指定放槍者/);
  assert.throws(() => g.applyAdjust([0, 0, 0, 0]), /調整值全為 0/);
  assert.equal(g.undo(), false);
});
