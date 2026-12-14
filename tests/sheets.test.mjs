import test from "node:test";
import assert from "node:assert/strict";
import { _setTokenForTest } from "../js/authentication.js";
import { cloudBackend } from "../js/google-sheets.js";
import { Game } from "../js/core/game.js";

// 假的 Google Sheets API：只實作用到的幾個端點
function installFakeSheets() {
  const sheets = new Map();   // title -> rows
  const calls = [];
  globalThis.fetch = async (url, opt = {}) => {
    const u = new URL(url); const method = opt.method || "GET";
    calls.push(`${method} ${decodeURIComponent(u.pathname)}`);
    assert.equal(opt.headers.Authorization, "Bearer tok");
    const json = (o) => ({ ok: true, status: 200, json: async () => o });
    const path = decodeURIComponent(u.pathname).replace("/v4/spreadsheets/ID", "");
    if (method === "GET" && path === "") return json({ properties: { title: "T" }, sheets: [...sheets.keys()].map((t) => ({ properties: { title: t } })) });
    if (path === ":batchUpdate") { sheets.set(JSON.parse(opt.body).requests[0].addSheet.properties.title, []); return json({}); }
    const m = path.match(/^\/values\/'(.+)'!(.+?)(:clear)?$/);
    const [, title, a1, clear] = m || [];
    const startRow = Number(a1.match(/^[A-Z]+(\d+)/)[1]);
    if (clear) { const rows = sheets.get(title); sheets.set(title, rows.slice(0, startRow - 1)); return json({}); }
    if (method === "PUT") {
      assert.equal(u.searchParams.get("valueInputOption"), "RAW");
      const vals = JSON.parse(opt.body).values; const rows = sheets.get(title);
      vals.forEach((v, i) => { rows[startRow - 1 + i] = v.map(String); });
      return json({});
    }
    // 讀取：和真的一樣，尾端空儲存格被省略
    return json({ values: sheets.get(title).map((r) => { const c = [...r]; while (c.length && c.at(-1) === "") c.pop(); return c; }) });
  };
  return { sheets, calls };
}

test("寫入再讀回：長資料分段、_meta 不混進資料、多餘舊列被清掉", async () => {
  const f = installFakeSheets(); _setTokenForTest("tok");
  const be = cloudBackend("ID");
  const big = "測".repeat(95000);
  const map = { game: "", archive: big, roster: "小明\n小華", rules: '{"base":100}', tai_table: "[]" };
  await be.writeState(map, { rev: 1, updatedAt: "t", deviceId: "d" });
  const rows = f.sheets.get("mahjong_state");
  assert.deepEqual(rows[0], ["key", "chunk", "data"]);
  assert.equal(rows.filter((r) => r[0] === "archive").length, 3);
  const r1 = await be.readState();
  assert.equal(r1.exists, true); assert.equal(r1.rev, 1); assert.equal(r1.map.archive, big); assert.equal(r1.map.roster, "小明\n小華");
  assert.ok(!("_meta" in r1.map));
  // 再寫較短的資料：舊的多餘列要消失
  await be.writeState({ ...map, archive: "[]" }, { rev: 2 });
  const rows2 = f.sheets.get("mahjong_state");
  assert.equal(rows2.filter((r) => r[0] === "archive").length, 1);
  assert.equal((await be.readState()).rev, 2);
});

test("相容舊 Python 版寫的資料（沒有 _meta、空字串列）", async () => {
  const f = installFakeSheets(); _setTokenForTest("tok");
  f.sheets.set("mahjong_state", [["key", "chunk", "data"], ["game", "0", ""], ["archive", "0", "[]"], ["roster", "0", "a"], ["rules", "0", "{}"], ["tai_table", "0", "[]"]]);
  const r = await cloudBackend("ID").readState();
  assert.equal(r.exists, true); assert.equal(r.rev, 0); assert.equal(r.map.archive, "[]"); assert.equal(r.map.game, "");
});

test("空試算表 → exists=false；沒有分頁會自動建立", async () => {
  installFakeSheets(); _setTokenForTest("tok");
  const r = await cloudBackend("ID").readState();
  assert.equal(r.exists, false);
});

test("報表分頁：每位玩家一列、每把一列", async () => {
  const f = installFakeSheets(); _setTokenForTest("tok");
  const g = new Game({ players: ["甲", "乙", "丙", "丁"], rules: {}, dealer: 0, no: 1, created: "2026-01-01" });
  g.applyWin(1, "自摸", 3);
  const map = { game: g.toJsonText(null), archive: JSON.stringify([{ no: 1, created: "2026-01-01", ended: "x", players: g.players, scores: g.scores, hands: 1, game: g.toJsonText(null) }]) };
  await cloudBackend("ID").writeViews(map);
  assert.equal(f.sheets.get("過去牌局").length, 5);   // 表頭 + 4 位
  assert.equal(f.sheets.get("過去明細").length, 2);
  assert.equal(f.sheets.get("牌局紀錄")[0][5], "甲");
  _setTokenForTest(null);
});
