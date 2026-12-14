// Google Sheets API v4 的最小封裝（原型：只讀寫測試工作表）。
import { getToken } from "./authentication.js";

const BASE = "https://sheets.googleapis.com/v4/spreadsheets";

export function parseSpreadsheetId(input) {
  const s = String(input || "").trim();
  const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : "";
}

async function call(path, options = {}) {
  const token = getToken();
  if (!token) throw new Error("尚未登入或登入已逾時，請按「登入 Google」");
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(options.headers || {}) },
  });
  if (!res.ok) {
    let detail = "";
    try { detail = (await res.json()).error.message; } catch (e) { /* 忽略 */ }
    throw new Error(`Google 回應 ${res.status}${detail ? "：" + detail : ""}`);
  }
  return res.json();
}

export async function listSheetTitles(id) {
  const data = await call(`/${id}?fields=properties.title,sheets.properties.title`);
  return { title: data.properties.title, sheets: data.sheets.map((s) => s.properties.title) };
}

export async function ensureSheet(id, title) {
  const { sheets } = await listSheetTitles(id);
  if (sheets.includes(title)) return false;
  await call(`/${id}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({ requests: [{ addSheet: { properties: { title } } }] }),
  });
  return true;
}

const range = (title, a1) => encodeURIComponent(`'${title}'!${a1}`);

export async function readRows(id, title, a1 = "A1:C20") {
  const data = await call(`/${id}/values/${range(title, a1)}`);
  return data.values || [];
}

export async function appendRow(id, title, row) {
  return call(`/${id}/values/${range(title, "A1")}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: "POST",
    body: JSON.stringify({ values: [row] }),
  });
}

// ---------- 雲端存檔（與舊 Python 版相同的 mahjong_state 格式：key, chunk, data）
import { Game } from "./core/game.js";
import { META_KEY, STATE_KEYS } from "./sync.js";

export const STATE_SHEET = "mahjong_state";
const CHUNK = 40000;
const HEADER = ["key", "chunk", "data"];

async function putValues(id, title, rows) {
  await call(`/${id}/values/${range(title, "A1")}?valueInputOption=RAW`, {
    method: "PUT", body: JSON.stringify({ values: rows }),
  });
}

async function clearRange(id, title, a1) {
  await call(`/${id}/values/${range(title, a1)}:clear`, { method: "POST", body: "{}" });
}

export function cloudBackend(id) {
  return {
    async readState() {
      await ensureSheet(id, STATE_SHEET);
      const rows = await readRows(id, STATE_SHEET, "A1:C100000");
      const parts = {};
      for (const row of rows.slice(1)) {
        if (row.length < 2 || !row[0]) continue;
        const n = Number.parseInt(row[1], 10);
        if (Number.isNaN(n)) continue;
        (parts[row[0]] ??= {})[n] = row[2] ?? "";
      }
      const joined = {};
      for (const [k, p] of Object.entries(parts)) joined[k] = Object.keys(p).map(Number).sort((a, b) => a - b).map((i) => p[i]).join("");
      let meta = null;
      try { meta = joined[META_KEY] ? JSON.parse(joined[META_KEY]) : null; } catch (e) { /* 損毀視為沒有 */ }
      const map = {};
      for (const k of STATE_KEYS) if (k in joined) map[k] = joined[k];
      return { exists: Object.keys(map).length > 0, rev: Number(meta?.rev) || 0, meta, map };
    },

    async writeState(map, meta) {
      await ensureSheet(id, STATE_SHEET);
      const rows = [HEADER];
      const add = (key, text) => {
        const t = text || "";
        const chunks = [];
        for (let i = 0; i < t.length; i += CHUNK) chunks.push(t.slice(i, i + CHUNK));
        (chunks.length ? chunks : [""]).forEach((c, n) => rows.push([key, n, c]));
      };
      for (const k of STATE_KEYS) add(k, map[k]);
      add(META_KEY, JSON.stringify(meta));
      await putValues(id, STATE_SHEET, rows);                       // 先寫入新資料
      await clearRange(id, STATE_SHEET, `A${rows.length + 1}:C100000`);   // 再清掉多餘的舊列
    },

    /** 給人看的報表分頁（在試算表修改不會回到 app）。 */
    async writeViews(map) {
      let game = null;
      let archive = [];
      try { game = map.game ? Game.fromJsonText(map.game) : null; } catch (e) { /* 略過 */ }
      try { archive = map.archive ? JSON.parse(map.archive) : []; } catch (e) { /* 略過 */ }
      const { logTable, archiveTables } = viewTables(game, archive);
      for (const [title, rows] of [["牌局紀錄", logTable], ["過去牌局", archiveTables[0]], ["過去明細", archiveTables[1]]]) {
        await ensureSheet(id, title);
        await clearRange(id, title, "A1:Z100000");
        if (rows.length) await putValues(id, title, rows);
      }
    },
  };
}

export function viewTables(game, archive) {
  const ARCHIVE_HEADER = ["牌局", "日期", "局數", "玩家", "淨額", "自摸", "胡牌", "放槍", "自摸金額", "胡牌金額", "放槍金額"];
  const DETAIL_HEADER = ["牌局", "把", "局", "莊家", "連莊", "結果", ...[1, 2, 3, 4].flatMap((i) => [`玩家${i}`, `輸贏${i}`])];
  const perPlayer = [ARCHIVE_HEADER];
  const perHand = [DETAIL_HEADER];
  for (const e of archive) {
    let g;
    try { g = Game.fromJsonText(e.game); } catch (err) { continue; }
    const no = e.no ?? g.no;
    const stats = g.stats();
    g.players.forEach((name, i) => {
      const s = stats[i];
      perPlayer.push([no, e.created ?? g.created, s.hands, name, g.scores[i], s.zimo, s.ron, s.discard, s.zimo_amt, s.ron_amt, s.discard_amt]);
    });
    for (const r of g.historyRows()) {
      const row = [no, r["把"], r["局"], r["莊家"], r["連莊"], r["結果"]];
      g.players.forEach((name) => row.push(name, r[name]));
      perHand.push(row);
    }
  }
  let logTable = [];
  if (game) {
    const header = ["把", "局", "莊家", "連莊", "結果", ...game.players];
    logTable = [header, ...game.historyRows().map((r) => header.map((k) => r[k]))];
    logTable.push([], ["", "", "", "", "累計", ...game.scores]);
  }
  return { logTable, archiveTables: [perPlayer.length > 1 ? perPlayer : [], perHand.length > 1 ? perHand : []] };
}
