// 雲端同步的「接線」：把 sync.js 的流程接到 IndexedDB、Google 登入與畫面。
import { db } from "./database.js";
import { signIn, hasValidToken, preloadGsi, signOut } from "./authentication.js";
import { cloudBackend, parseSpreadsheetId } from "./google-sheets.js";
import { RaceError, runSync, sigOfMap } from "./sync.js";
import { applyStateMap, collectState, commit, getState, subscribe, takeSnapshot } from "./store.js";

let cfg = { clientId: "", sheetId: "", deviceId: "", lastRev: null, syncedSig: null, lastAt: null };
const status = { state: "off", msg: "", conflict: null };
const listeners = new Set();
let busy = false;
let conflictHandler = null;
export const setConflictHandler = (fn) => { conflictHandler = fn; };
let timer = null;

export const getCloudConfig = () => ({ ...cfg });
export const getStatus = () => status;
export const onStatus = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

function setStatus(state, msg = "", conflict = null) {
  status.state = state; status.msg = msg; status.conflict = conflict;
  listeners.forEach((fn) => fn());
}

async function saveCfg(patch) {
  cfg = { ...cfg, ...patch };
  await db.set("meta", "cloud", cfg);
}

export async function loadCloudConfig() {
  const saved = (await db.get("meta", "cloud")) || {};
  // 診斷頁（proto）存過的 Client ID 與試算表也一併沿用
  const proto = (await db.get("meta", "settings")) || {};
  cfg = { ...cfg, clientId: proto.clientId || "", sheetId: parseSpreadsheetId(proto.sheetId) || "", ...saved };
  if (!cfg.deviceId) await saveCfg({ deviceId: crypto.randomUUID() });
  refreshIdleStatus();
  if (cfg.clientId) preloadGsi().catch(() => {});
}

export const isConfigured = () => !!(cfg.clientId && cfg.sheetId);

export async function saveCloudSettings(clientId, sheetInput) {
  const sheetId = parseSpreadsheetId(sheetInput);
  if (!clientId.trim()) throw new Error("請填入 OAuth Client ID");
  if (!sheetId) throw new Error("試算表網址或 ID 格式不正確");
  const changed = sheetId !== cfg.sheetId;
  await saveCfg({ clientId: clientId.trim(), sheetId, ...(changed ? { lastRev: null, syncedSig: null, lastAt: null } : {}) });
  preloadGsi().catch(() => {});
  refreshIdleStatus();
}

async function isDirty() {
  return (await sigOfMap(collectState())) !== cfg.syncedSig;
}

export async function refreshIdleStatus() {
  if (busy) return;
  if (!isConfigured()) return setStatus("off", "尚未設定雲端存檔");
  if (!hasValidToken()) return setStatus("needLogin", "尚未登入 Google，資料只存在這支手機");
  setStatus((await isDirty()) ? "dirty" : "ok", (await isDirty()) ? "有變更尚未同步" : "已同步");
}

function deps() {
  return {
    cloud: cloudBackend(cfg.sheetId),
    local: {
      map: collectState,
      isEmpty: () => { const s = getState(); return !s.game && !s.archive.length && !s.roster_text.trim(); },
      apply: (map) => applyStateMap(map),
    },
    meta: { load: async () => ({ lastRev: cfg.lastRev, syncedSig: cfg.syncedSig }), save: (p) => saveCfg(p) },
    snapshot: takeSnapshot,
    deviceId: cfg.deviceId,
    now: () => Date.now(),
  };
}

/** 同步一次。auto=true（背景自動）時遇到衝突不彈視窗，只顯示提示。 */
export async function syncNow({ force, auto = false } = {}) {
  if (busy) return null;
  if (!isConfigured()) { setStatus("off", "尚未設定雲端存檔"); return null; }
  if (!hasValidToken()) { setStatus("needLogin", "登入已逾時或尚未登入，請按「登入並同步」"); return null; }
  busy = true;
  setStatus("syncing", "同步中…");
  try {
    const r = await runSync(deps(), { force });
    busy = false;
    if (r.result === "conflict") {
      setStatus("conflict", "本機與雲端都有不同的變更，需要你決定", r.conflict);
      if (!auto && conflictHandler) conflictHandler(r.conflict);
    } else {
      const text = r.result === "pushed" ? `已上傳到雲端（版本 ${r.rev}）` : r.result === "pulled" ? `已從雲端更新（版本 ${r.rev}）` : "已同步";
      setStatus("ok", r.notes?.length ? `${text}；${r.notes.join("；")}` : text);
    }
    return r;
  } catch (e) {
    busy = false;
    const msg = e instanceof RaceError ? e.message : `同步失敗：${e.message}`;
    setStatus(/登入|401/.test(e.message) ? "needLogin" : "error", msg);
    return null;
  }
}

/** 按鈕點擊時呼叫：同步登入（不可有 await 在 signIn 前）→ 同步。 */
export function loginAndSync() {
  if (!cfg.clientId) { setStatus("off", "請先在設定填入 Client ID 與試算表"); return Promise.resolve(null); }
  return signIn(cfg.clientId).then(() => syncNow()).catch((e) => { setStatus("needLogin", e.message); return null; });
}

export function logout() { signOut(); refreshIdleStatus(); }

/** 資料有變動後排程自動上傳（僅在已登入時）。 */
export function startAutoSync() {
  subscribe(() => {
    if (!getState().dirty) return;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (!isConfigured() || !hasValidToken() || busy) return refreshIdleStatus();
      if (status.state === "conflict") return;
      getState().dirty = false;
      await syncNow({ auto: true });
    }, 4000);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && isConfigured() && hasValidToken() && status.state !== "conflict") syncNow({ auto: true });
  });
}
