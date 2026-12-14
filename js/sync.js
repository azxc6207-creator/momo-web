// 雲端同步的決策與流程。與 Google／IndexedDB 完全分開（以參數注入），所以可以在 Node 測試。
//
// 規則（本機優先、整份覆蓋）：
//   雲端的 mahjong_state 分頁多一列 `_meta`（rev、updatedAt、deviceId）。
//   本機記住「上次同步到的 rev」與「上次同步時的資料簽章」。
//   - 本機沒改、雲端沒變 → 什麼都不做
//   - 本機有改、雲端沒變 → 推上雲端（rev+1）
//   - 本機沒改、雲端較新 → 先做本機快照，再拉下來
//   - 兩邊都改 / 第一次同步兩邊都有資料 / 雲端被重設 → 衝突，交給使用者選，絕不自動覆蓋

export const META_KEY = "_meta";
export const STATE_KEYS = ["game", "archive", "roster", "rules", "tai_table"];

export class RaceError extends Error {}

/** 純函式：決定下一步。 */
export function decide({ localSig, syncedSig, lastRev, localEmpty, cloud }) {
  if (!cloud.exists) return "push";
  if (cloud.sig === localSig) return "record";            // 內容一致，只要記錄 rev
  const dirty = syncedSig !== localSig;
  if (lastRev === null || lastRev === undefined) return localEmpty ? "pull" : "conflict";
  if (cloud.rev === lastRev) return dirty ? "push" : "noop";
  if (cloud.rev > lastRev) return dirty ? "conflict" : "pull";
  return "conflict";                                       // 雲端 rev 倒退：被重設或被別的程式覆蓋
}

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const sigOfMap = (map) => sha256Hex(JSON.stringify(STATE_KEYS.map((k) => map[k] ?? "")));

/**
 * deps = { cloud:{readState, writeState, writeViews?}, local:{map, isEmpty, apply},
 *          meta:{load, save}, snapshot, deviceId, now }
 * force: undefined | "cloud" | "local"（衝突時由使用者決定）
 */
export async function runSync(deps, { force } = {}) {
  const { cloud, local, meta, snapshot, deviceId } = deps;
  const m = await meta.load();
  const lastRev = m.lastRev ?? null;
  const c = await cloud.readState();
  c.sig = c.exists ? await sigOfMap(c.map) : null;
  const lmap = local.map();
  const localSig = await sigOfMap(lmap);

  let action = decide({ localSig, syncedSig: m.syncedSig ?? null, lastRev, localEmpty: local.isEmpty(), cloud: c });
  if (action === "conflict" && force === "cloud") action = "pull";
  else if (action === "conflict" && force === "local") action = "push";
  else if (action === "conflict") {
    return { result: "conflict", conflict: { cloudRev: c.rev, cloudMeta: c.meta, cloudMap: c.map, localMap: lmap, lastRev } };
  }

  if (action === "noop") return { result: "noop", rev: c.rev };

  if (action === "record") {
    await meta.save({ lastRev: c.rev, syncedSig: localSig, lastAt: deps.now() });
    return { result: "noop", rev: c.rev };
  }

  if (action === "pull") {
    await snapshot("同步前（拉取雲端資料）");
    await local.apply(c.map);
    const after = await sigOfMap(local.map());
    await meta.save({ lastRev: c.rev, syncedSig: after, lastAt: deps.now() });
    return { result: "pulled", rev: c.rev };
  }

  // push：寫入前再讀一次，雲端若在這段時間被別人改過就放棄
  const again = await cloud.readState();
  if ((again.exists ? again.rev : 0) !== (c.exists ? c.rev : 0)) throw new RaceError("雲端剛剛被更新了，請再同步一次");
  const rev = Math.max(c.exists ? c.rev : 0, lastRev ?? 0) + 1;
  await cloud.writeState(lmap, { rev, updatedAt: new Date(deps.now()).toISOString(), deviceId });
  const notes = [];
  if (cloud.writeViews) {
    try { await cloud.writeViews(lmap); } catch (e) { notes.push(`報表分頁更新失敗：${e.message}`); }
  }
  await meta.save({ lastRev: rev, syncedSig: localSig, lastAt: deps.now() });
  return { result: "pushed", rev, notes };
}
