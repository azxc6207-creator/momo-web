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
