// 對話視窗（原生 <dialog>）。build(api) 回傳內容元素；api.refresh() 重新繪製、api.close() 關閉。
import { h } from "./dom.js";

export function openDialog(title, build) {
  const dlg = h("dialog", { class: "modal" });
  const body = h("div", { class: "modal-body" });
  const api = {
    close() { dlg.close(); },
    refresh() {
      const scroll = body.scrollTop;
      const open = [...body.querySelectorAll("details")].map((d) => d.open);
      body.replaceChildren(build(api));
      body.querySelectorAll("details").forEach((d, i) => { if (open[i]) d.open = true; });
      body.scrollTop = scroll;
    },
  };
  dlg.append(h("div", { class: "modal-title", text: title }), body);
  dlg.addEventListener("close", () => dlg.remove());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });   // 點背景關閉
  document.body.append(dlg);
  api.refresh();
  dlg.showModal();
  return api;
}
