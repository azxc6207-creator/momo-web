// 手機實測用的診斷：安裝模式、網路、儲存、下載與分享。
export function environmentReport() {
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  return {
    "執行模式": standalone ? "主畫面 App（standalone）" : "瀏覽器分頁",
    "網路": navigator.onLine ? "線上" : "離線",
    "Service Worker": "serviceWorker" in navigator ? "支援" : "不支援",
    "IndexedDB": "indexedDB" in window ? "支援" : "不支援",
    "dialog 元素": typeof HTMLDialogElement === "function" ? "支援" : "不支援",
    "分享檔案（Web Share）": navigator.canShare ? "可能支援" : "不支援",
    "螢幕": `${window.innerWidth} × ${window.innerHeight}`,
  };
}

export function downloadText(filename, text, type = "application/json") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function shareFile(filename, text, type = "application/json") {
  const file = new File([text], filename, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title: filename });
    return true;
  }
  return false;
}
