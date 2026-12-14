// Google 登入（Google Identity Services 的 token 模式）。
// 存取權杖只放在記憶體，不寫入 IndexedDB／localStorage，也不印到 console。
import { CONFIG } from "./config.js";

let token = null;        // { value, expiresAt }

let gsiPromise = null;

/** 先把 Google 登入元件載入好（啟動時呼叫）。
 *  重點：登入視窗必須在「按下按鈕的當下」同步開啟，否則 iOS 會當成廣告視窗擋掉
 *  （popup_failed_to_open），所以不能等到按鈕被按下才去載入元件。 */
export function preloadGsi() {
  if (!gsiPromise) {
    gsiPromise = new Promise((resolve, reject) => {
      if (window.google && window.google.accounts && window.google.accounts.oauth2) return resolve();
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { gsiPromise = null; reject(new Error("無法載入 Google 登入元件（可能沒有網路）")); };
      document.head.appendChild(s);
    });
  }
  return gsiPromise;
}

export function gsiReady() {
  return !!(window.google && window.google.accounts && window.google.accounts.oauth2);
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

/** 要求授權。這個函式必須由按鈕的點擊事件「同步」呼叫，中間不可以有 await，
 *  否則瀏覽器不認為是使用者操作，登入視窗會被擋。 */
export function signIn(clientId, { interactive = true } = {}) {
  if (!clientId) return Promise.reject(new Error("請先填入 OAuth Client ID"));
  if (!gsiReady()) {
    preloadGsi().catch(() => {});
    return Promise.reject(new Error("Google 登入元件還沒載入完成，請等幾秒後再按一次"));
  }
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: CONFIG.scopes,
      callback: (resp) => {
        if (resp.error) return reject(new Error(`${resp.error}${resp.error_description ? "：" + resp.error_description : ""}`));
        token = { value: resp.access_token, expiresAt: Date.now() + Number(resp.expires_in) * 1000 };
        resolve({ expiresIn: Number(resp.expires_in) });
      },
      error_callback: (err) => reject(new Error(
        err.type === "popup_failed_to_open" ? "登入視窗被瀏覽器擋住（popup_failed_to_open）"
        : err.type === "popup_closed" ? "登入視窗被關閉，沒有完成授權"
        : `登入視窗：${err.type || "失敗"}`)),
    });
    client.requestAccessToken({ prompt: interactive ? "" : "none" });
  });
}

/** 只給自動測試使用：直接放入假權杖（仍只存在記憶體）。 */
export function _setTokenForTest(value) { token = value ? { value, expiresAt: Date.now() + 3600_000 } : null; }
