// Google 登入（Google Identity Services 的 token 模式）。
// 存取權杖只放在記憶體，不寫入 IndexedDB／localStorage，也不印到 console。
import { CONFIG } from "./config.js";

let token = null;        // { value, expiresAt }
let client = null;
let clientIdInUse = "";

function loadGsi() {
  return new Promise((resolve, reject) => {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) return resolve();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("無法載入 Google 登入元件（可能沒有網路）"));
    document.head.appendChild(s);
  });
}

export function hasValidToken() {
  return !!token && Date.now() < token.expiresAt - 30_000;
}

export function getToken() {
  return hasValidToken() ? token.value : null;
}

export function signOut() {
  if (token && window.google) window.google.accounts.oauth2.revoke(token.value, () => {});
  token = null;
}

/** 要求授權。interactive=false 時嘗試不跳視窗更新（失敗就丟錯，由畫面請使用者按登入）。 */
export async function signIn(clientId, { interactive = true } = {}) {
  if (!clientId) throw new Error("請先填入 OAuth Client ID");
  await loadGsi();
  if (!client || clientIdInUse !== clientId) {
    clientIdInUse = clientId;
    client = null;
  }
  return new Promise((resolve, reject) => {
    client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: CONFIG.scopes,
      callback: (resp) => {
        if (resp.error) return reject(new Error(`${resp.error}${resp.error_description ? "：" + resp.error_description : ""}`));
        token = { value: resp.access_token, expiresAt: Date.now() + Number(resp.expires_in) * 1000 };
        resolve({ expiresIn: Number(resp.expires_in) });
      },
      error_callback: (err) => reject(new Error(`登入視窗：${err.type || "失敗"}`)),
    });
    client.requestAccessToken({ prompt: interactive ? "" : "none" });
  });
}
