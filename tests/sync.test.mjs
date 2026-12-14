import test from "node:test";
import assert from "node:assert/strict";
import { decide, runSync, sigOfMap, RaceError } from "../js/sync.js";

const mk = (over = {}) => ({ localSig: "L", syncedSig: "L", lastRev: 3, localEmpty: false, cloud: { exists: true, rev: 3, sig: "C" }, ...over });

test("decide：各種情況", () => {
  assert.equal(decide(mk()), "noop");
  assert.equal(decide(mk({ syncedSig: "old" })), "push");
  assert.equal(decide(mk({ cloud: { exists: true, rev: 5, sig: "C" } })), "pull");
  assert.equal(decide(mk({ syncedSig: "old", cloud: { exists: true, rev: 5, sig: "C" } })), "conflict");
  assert.equal(decide(mk({ cloud: { exists: true, rev: 1, sig: "C" } })), "conflict");     // 雲端 rev 倒退
  assert.equal(decide(mk({ lastRev: null })), "conflict");                                  // 第一次且兩邊都有
  assert.equal(decide(mk({ lastRev: null, localEmpty: true })), "pull");
  assert.equal(decide(mk({ cloud: { exists: false, rev: 0, sig: null } })), "push");
  assert.equal(decide(mk({ cloud: { exists: true, rev: 9, sig: "L" } })), "record");
});

// ---- 假雲端與假本機
function fake({ cloudMap = null, cloudRev = 0, local = {}, meta = {} } = {}) {
  const cloud = { map: cloudMap, rev: cloudRev, writes: [], views: 0 };
  const loc = { map: { game: "", archive: "[]", roster: "a", rules: "{}", tai_table: "[]", ...local }, snaps: [] };
  const m = { lastRev: null, syncedSig: null, ...meta };
  return { cloud, loc, m, deps: {
    cloud: {
      readState: async () => ({ exists: !!cloud.map, rev: cloud.rev, meta: null, map: cloud.map ? { ...cloud.map } : {} }),
      writeState: async (map, mt) => { cloud.writes.push(mt); cloud.map = { ...map }; cloud.rev = mt.rev; },
      writeViews: async () => { cloud.views++; },
    },
    local: { map: () => ({ ...loc.map }), isEmpty: () => !loc.map.roster, apply: async (map) => { loc.map = { ...loc.map, ...map }; } },
    meta: { load: async () => m, save: async (p) => Object.assign(m, p) },
    snapshot: async (why) => loc.snaps.push(why), deviceId: "dev", now: () => 1000,
  } };
}

test("首次同步：雲端沒資料 → 推上去 rev=1，並寫報表", async () => {
  const f = fake();
  const r = await runSync(f.deps);
  assert.equal(r.result, "pushed"); assert.equal(r.rev, 1); assert.equal(f.cloud.views, 1);
  assert.equal(f.m.lastRev, 1);
  assert.equal((await runSync(f.deps)).result, "noop");
});

test("本機有改 → 推；雲端被別台改 → 本機沒改就拉並留快照", async () => {
  const f = fake();
  await runSync(f.deps);
  f.loc.map.roster = "b";
  assert.equal((await runSync(f.deps)).result, "pushed");
  assert.equal(f.cloud.rev, 2);
  // 另一台改雲端
  f.cloud.map = { ...f.cloud.map, roster: "from-other" }; f.cloud.rev = 3;
  const r = await runSync(f.deps);
  assert.equal(r.result, "pulled"); assert.equal(f.loc.map.roster, "from-other"); assert.equal(f.loc.snaps.length, 1);
});

test("兩邊都改 → 衝突，不寫任何東西；選本機/雲端才動作", async () => {
  const f = fake();
  await runSync(f.deps);
  f.loc.map.roster = "local-edit";
  f.cloud.map = { ...f.cloud.map, roster: "cloud-edit" }; f.cloud.rev = 2;
  const writes = f.cloud.writes.length;
  const r = await runSync(f.deps);
  assert.equal(r.result, "conflict"); assert.equal(f.cloud.writes.length, writes); assert.equal(f.loc.map.roster, "local-edit");
  const pushed = await runSync(f.deps, { force: "local" });
  assert.equal(pushed.result, "pushed"); assert.equal(f.cloud.rev, 3); assert.equal(f.cloud.map.roster, "local-edit");
  // 再來一次衝突，選雲端
  f.loc.map.roster = "x"; f.cloud.map = { ...f.cloud.map, roster: "y" }; f.cloud.rev = 9;
  const pulled = await runSync(f.deps, { force: "cloud" });
  assert.equal(pulled.result, "pulled"); assert.equal(f.loc.map.roster, "y"); assert.ok(f.loc.snaps.length >= 1);
});

test("第一次同步兩邊都有不同資料 → 衝突；本機空 → 直接拉", async () => {
  const f = fake({ cloudMap: { game: "", archive: "[]", roster: "cloud", rules: "{}", tai_table: "[]" }, cloudRev: 4 });
  assert.equal((await runSync(f.deps)).result, "conflict");
  const g = fake({ cloudMap: { game: "", archive: "[]", roster: "cloud", rules: "{}", tai_table: "[]" }, cloudRev: 4, local: { roster: "" } });
  assert.equal((await runSync(g.deps)).result, "pulled");
  assert.equal(g.loc.map.roster, "cloud");
});

test("寫入前雲端剛好變了 → 放棄，不覆蓋", async () => {
  const f = fake();
  await runSync(f.deps);
  f.loc.map.roster = "b";
  let n = 0;
  const orig = f.deps.cloud.readState;
  f.deps.cloud.readState = async () => { const s = await orig(); if (++n === 2) s.rev += 1; return s; };
  await assert.rejects(runSync(f.deps), RaceError);
  assert.equal(f.cloud.rev, 1);
});

test("雲端讀取失敗 → 丟出例外，不寫入", async () => {
  const f = fake();
  f.deps.cloud.readState = async () => { throw new Error("offline"); };
  await assert.rejects(runSync(f.deps), /offline/);
  assert.equal(f.cloud.writes.length, 0);
});

test("sigOfMap 對相同內容相同、不同內容不同", async () => {
  assert.equal(await sigOfMap({ roster: "a" }), await sigOfMap({ roster: "a" }));
  assert.notEqual(await sigOfMap({ roster: "a" }), await sigOfMap({ roster: "b" }));
});
