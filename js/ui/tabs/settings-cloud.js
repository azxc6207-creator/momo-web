import { getCloudConfig, getStatus, loginAndSync, logout, saveCloudSettings, syncNow } from "../../cloud.js";
import { hasValidToken } from "../../authentication.js";
import { openDialog } from "../dialog.js";
import { h } from "../dom.js";

const draft = { clientId: null, sheet: null };
const LABEL = { off: "⚪ 尚未設定", needLogin: "🟡 尚未登入", syncing: "🔄 同步中", ok: "🟢 已同步", dirty: "🟠 有變更未同步", conflict: "🔴 需要處理衝突", error: "🔴 錯誤" };

const msg = (title, text, cls = "") => openDialog(title, (api) => h("div", { class: "stack" },
  h("p", { class: cls, text }), h("button", { class: "primary", text: "好", onclick: api.close })));

export function cloudBlock() {
  const c = getCloudConfig();
  const st = getStatus();
  draft.clientId ??= c.clientId;
  draft.sheet ??= c.sheetId ? `https://docs.google.com/spreadsheets/d/${c.sheetId}` : "";
  const last = c.lastAt ? new Date(c.lastAt).toLocaleString("zh-TW", { hour12: false }) : "尚未同步過";
  return h("div", { class: "stack" },
    h("p", { class: "hint", text: "Client ID 與試算表網址只存在這支手機，不會寫進 GitHub。試算表請保持私人（不要設成知道連結的人都能看）。" }),
    h("div", { class: "label", text: "OAuth Client ID" }),
    h("input", { type: "text", value: draft.clientId, autocomplete: "off", autocapitalize: "off", spellcheck: "false",
      oninput: (e) => { draft.clientId = e.target.value; } }),
    h("div", { class: "label", text: "試算表網址或 ID" }),
    h("input", { type: "text", value: draft.sheet, autocomplete: "off", autocapitalize: "off", spellcheck: "false",
      oninput: (e) => { draft.sheet = e.target.value; } }),
    h("button", { class: "primary", text: "💾 儲存", onclick: async () => {
      try { await saveCloudSettings(draft.clientId, draft.sheet); msg("已儲存", "雲端設定已儲存。接著按「登入並同步」。"); }
      catch (e) { msg("無法儲存", e.message, "warn"); }
    } }),
    h("hr"),
    h("p", {}, h("strong", { text: LABEL[st.state] || st.state }), st.msg ? `　${st.msg}` : ""),
    h("p", { class: "hint", text: `上次同步：${last}${c.lastRev ? `（版本 ${c.lastRev}）` : ""}` }),
    // 注意：登入按鈕的 onclick 必須同步呼叫 Google 登入（iOS 才不會擋視窗），所以直接傳 loginAndSync
    h("button", { class: "primary", text: hasValidToken() ? "🔄 立即同步" : "🔑 登入並同步",
      onclick: () => { hasValidToken() ? syncNow() : loginAndSync(); } }),
    hasValidToken() ? h("button", { text: "登出 Google", onclick: logout }) : null,
    h("p", { class: "hint", text: "登入約 1 小時後會逾時；逾時後資料仍安全存在本機，再按一次「登入並同步」即可。" }));
}
