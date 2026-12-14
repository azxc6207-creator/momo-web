// 公開設定。OAuth Client ID 本來就是公開資訊（沒有 Client Secret），
// 但試算表 ID 與任何個人資料都不寫在這裡，改由使用者在畫面上輸入，存在手機本機。
export const CONFIG = {
  clientId: "",                       // 也可以在畫面上貼上，會存在本機
  scopes: "https://www.googleapis.com/auth/spreadsheets",
  testSheetTitle: "proto_test",       // 原型只讀寫這個測試工作表
  dbName: "momo-mahjong",
  dbVersion: 1,
};
