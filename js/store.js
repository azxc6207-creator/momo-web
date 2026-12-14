// 應用程式資料與本機儲存。
// 存到 IndexedDB 的格式與舊版「雲端存檔」「備份」完全相同：每個項目都是文字
// （game／archive／roster／rules／tai_table），所以舊備份與試算表資料可直接使用。
import { db } from "./database.js";
import { Game } from "./core/game.js";
import { DEFAULT_RULES } from "./core/rules.js";
import { DEFAULT_TAI_TABLE } from "./core/tai-table.js";

export const BACKUP_APP = "taiwan-mahjong-scorer";
export const DISPLAY_MODES = ["累計", "本將"];
export const TAI_COLUMNS = ["名稱", "台數", "說明"];

const clone = (o) => JSON.parse(JSON.stringify(o));

const state = {
  game: null,                       // Game 或 null
  archive: [],                      // [{no, created, ended, players, scores, hands, game(JSON 文字)}]
  roster_text: "",
  rules: { ...DEFAULT_RULES },
  tai_table: clone(DEFAULT_TAI_TABLE),   // [{名稱, 台數, 說明}]
  ui: { view_rot: 0, display_mode: DISPLAY_MODES[0], tab: "game" },   // 畫面狀態，不存檔
  flash: null,                      // [類型, 訊息]
  dirty: false,                     // 有尚未同步到雲端的變更
};

const listeners = new Set();
let saveTimer = null;
const lastSaved = {};

export const getState = () => state;
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export function todayStr() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);   // 台灣時間
  return d.toISOString().slice(0, 10);
}

export function flash(kind, msg) { state.flash = [kind, msg]; }

/** 修改資料：執行 mutator(state) → 排程存檔 → 通知畫面更新。 */
export function commit(mutator, { persist = true } = {}) {
  mutator(state);
  if (persist) { state.dirty = true; scheduleSave(); }
  listeners.forEach((fn) => fn());
}

// ---------- 輔助
export function parseRoster(text) {
  const names = [];
  for (const part of String(text).replaceAll("，", "\n").replaceAll(",", "\n").split(/\r?\n/)) {
    const n = part.trim();
    if (n && !names.includes(n)) names.push(n);
  }
  return names;
}
export const rosterList = () => parseRoster(state.roster_text);

export function taiTable() {
  const t = {};
  for (const r of state.tai_table) {
    const name = String(r["名稱"] ?? "").trim();
    const tai = Number(r["台數"]);
    if (name && Number.isFinite(tai)) t[name] = Math.trunc(tai);
  }
  return t;
}

export function nextGameNo() {
  return Math.max(0, ...state.archive.map((e) => Number(e.no) || 0)) + 1;
}

export function archiveEntry(g) {
  return { no: g.no, created: g.created, ended: todayStr(), players: [...g.players],
    scores: [...g.scores], hands: g.handsPlayed(), game: g.toJsonText(null) };
}

/** 所有牌局（進行中＋已結束；讀不出來的略過）。 */
export function allGames() {
  const out = state.game ? [state.game] : [];
  for (const e of state.archive) {
    try { out.push(Game.fromJsonText(e.game)); } catch (err) { /* 損毀的略過 */ }
  }
  return out;
}

// ---------- 序列化（與舊版相同的文字格式）
export function collectState() {
  return {
    game: state.game ? state.game.toJsonText(null) : "",
    archive: JSON.stringify(state.archive),
    roster: state.roster_text,
    rules: JSON.stringify(state.rules),
    tai_table: JSON.stringify(state.tai_table),
  };
}

/** 還原資料。先完整驗證，任何一項損毀就丟出例外，且不會動到目前資料。 */
export function parseStateMap(map) {
  const next = {};
  if (map.roster) next.roster_text = String(map.roster);
  if (map.rules) {
    const saved = JSON.parse(map.rules);
    next.rules = { ...DEFAULT_RULES };
    for (const k of Object.keys(DEFAULT_RULES)) if (k in saved) next.rules[k] = saved[k];
  }
  if (map.tai_table) {
    const rows = JSON.parse(map.tai_table);
    if (!Array.isArray(rows)) throw new Error("台數表格式不正確");
    next.tai_table = rows.map((r) => ({ 名稱: String(r["名稱"] ?? ""), 台數: Number(r["台數"] ?? 0), 說明: String(r["說明"] ?? "") }));
  }
  if (map.archive) {
    const arc = JSON.parse(map.archive);
    if (!Array.isArray(arc)) throw new Error("牌局紀錄格式不正確");
    next.archive = arc;
  }
  next.game = map.game ? Game.fromJsonText(map.game) : null;
  return next;
}

export function applyStateMap(map, { replaceAll = true } = {}) {
  const next = parseStateMap(map);
  commit((s) => {
    if (replaceAll) { s.game = null; s.archive = []; }
    if ("roster_text" in next) s.roster_text = next.roster_text;
    if ("rules" in next) s.rules = next.rules;
    if ("tai_table" in next) s.tai_table = next.tai_table;
    if ("archive" in next) s.archive = next.archive;
    s.game = next.game;
    s.ui.view_rot = 0;
  });
}

export function backupText() {
  return JSON.stringify({ app: BACKUP_APP, version: 1, saved: todayStr(), ...collectState() }, null, 2);
}

/** 驗證並還原備份檔文字；失敗丟出例外且不改動資料。 */
export async function restoreBackupText(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== "object" || data.app !== BACKUP_APP) throw new Error("不是本程式的備份檔");
  const map = {};
  for (const k of ["game", "archive", "roster", "rules", "tai_table"]) if (data[k]) map[k] = data[k];
  parseStateMap(map);   // 先驗證，壞檔不會留下多餘快照
  await takeSnapshot("還原備份前");
  applyStateMap(map);
}

// ---------- 本機資料庫
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 150);
}

export async function saveNow() {
  clearTimeout(saveTimer);
  const map = collectState();
  for (const [k, v] of Object.entries(map)) {
    if (lastSaved[k] !== v) {
      await db.set("state", k, v);
      lastSaved[k] = v;
    }
  }
}

export async function loadFromDb() {
  const map = {};
  for (const k of ["game", "archive", "roster", "rules", "tai_table"]) {
    const v = await db.get("state", k);
    if (typeof v === "string") { map[k] = v; lastSaved[k] = v; }
  }
  if (!Object.keys(map).length) return false;
  const next = parseStateMap(map);
  if ("roster_text" in next) state.roster_text = next.roster_text;
  if ("rules" in next) state.rules = next.rules;
  if ("tai_table" in next) state.tai_table = next.tai_table;
  if ("archive" in next) state.archive = next.archive;
  state.game = next.game;
  return true;
}

/** 繼續舊牌局時，把該局的規則帶回設定。 */
export function adoptRulesFrom(s, g) { s.rules = { ...DEFAULT_RULES, ...g.rules }; }

// ---------- 本機快照（拉取雲端／還原前自動留一份，最多保留 10 份）
export async function takeSnapshot(reason) {
  await db.add("snapshots", { at: Date.now(), reason, map: collectState() });
  const all = await db.entries("snapshots");
  for (const [k] of all.slice(0, Math.max(0, all.length - 10))) await db.del("snapshots", k);
}

export async function listSnapshots() {
  return (await db.entries("snapshots")).reverse();   // 新的在前
}

export function resetTaiTable() {
  commit((s) => { s.tai_table = clone(DEFAULT_TAI_TABLE); });
}
