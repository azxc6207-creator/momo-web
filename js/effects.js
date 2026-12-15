// 介面動畫與背景動態效果。偏好存在這支手機的 localStorage（只是外觀偏好，沒有個資）。
const KEY = "momo-fx";
const DEFAULTS = { bg: true, anim: true };
let fx = { ...DEFAULTS };

const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function getFx() { return { ...fx }; }

export function setFx(next) {
  fx = { ...DEFAULTS, ...next };
  try { localStorage.setItem(KEY, JSON.stringify(fx)); } catch (e) { /* 無痕模式等：這次有效，下次不記得 */ }
  apply();
}

function apply() {
  const root = document.documentElement;
  root.classList.toggle("no-fx", !fx.bg || reduced());
  root.classList.toggle("no-anim", !fx.anim || reduced());
}

// ---------- 背景：飄落的竹葉、金色光點、緩慢飄移的薄霧（純 CSS 動畫，只用 transform/opacity）
const LEAF = "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 100'><path d='M20 2 C38 30 38 70 20 98 C2 70 2 30 20 2Z' fill='%2388c98a' fill-opacity='0.55'/><path d='M20 8 L20 94' stroke='%23cfeccf' stroke-opacity='0.5' stroke-width='1.5'/></svg>\")";

function buildBackground() {
  const host = document.getElementById("fx");
  if (!host || host.childElementCount) return;
  const rnd = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < 2; i++) {
    const m = document.createElement("div");
    m.className = "mist";
    m.style.cssText = `top:${i ? 55 : 10}%;animation-duration:${i ? 46 : 38}s;animation-delay:${-i * 15}s`;
    host.append(m);
  }
  for (let i = 0; i < 7; i++) {      // 竹葉
    const e = document.createElement("i");
    e.className = "leaf";
    const s = rnd(34, 60);
    e.style.cssText = `left:${rnd(3, 95)}%;width:${s * 0.42}px;height:${s}px;background-image:${LEAF};` +
      `animation-duration:${rnd(20, 34)}s;animation-delay:${-rnd(0, 34)}s;--sway:${rnd(30, 80)}px;--spin:${rnd(120, 320)}deg`;
    host.append(e);
  }
  for (let i = 0; i < 12; i++) {     // 金色光點
    const e = document.createElement("b");
    e.className = "dust";
    e.style.cssText = `left:${rnd(2, 98)}%;top:${rnd(5, 95)}%;--d:${rnd(5, 11)}s;animation-delay:${-rnd(0, 10)}s;--sz:${rnd(2, 4)}px`;
    host.append(e);
  }
}

// ---------- 可展開方框（details）：高度平滑展開／收合
function animateToggle(d) {
  const summary = d.querySelector(":scope > summary");
  const startH = d.offsetHeight;
  const opening = !d.open;
  if (opening) { d.open = true; d.classList.add("opening"); }
  const endH = opening ? d.scrollHeight : summary.offsetHeight + (parseFloat(getComputedStyle(d).borderTopWidth) || 0) * 2;
  d.style.overflow = "hidden";
  d.getAnimations().forEach((a) => a.cancel());
  const anim = d.animate({ height: [`${startH}px`, `${endH}px`] }, { duration: 800, easing: "cubic-bezier(0.3, 0.7, 0.3, 1)" });
  const done = () => { if (!opening) d.open = false; d.style.overflow = ""; d.classList.remove("opening"); };
  anim.onfinish = done;
  anim.oncancel = () => { d.style.overflow = ""; };
}

function onSummaryClick(e) {
  const summary = e.target.closest?.("summary");
  if (!summary) return;
  const d = summary.parentElement;
  if (!d.matches("details.fold, details.pick")) return;
  if (document.documentElement.classList.contains("no-anim")) return;   // 動畫關閉：用瀏覽器預設行為
  e.preventDefault();
  animateToggle(d);
}

// ---------- 視窗內按鈕：點下後視窗會整個重畫（原本的按鈕被換掉），所以 CSS 放開回彈會不見。
// 改成點擊後在「新的同一顆按鈕」上播放一次回彈動畫。
function bounceDialogButton(e) {
  const btn = e.target.closest?.("dialog.modal button");
  if (!btn || btn.disabled || document.documentElement.classList.contains("no-anim")) return;
  const dlg = btn.closest("dialog");
  const idx = [...dlg.querySelectorAll("button")].indexOf(btn);
  setTimeout(() => {
    const el = btn.isConnected ? btn : dlg.isConnected ? dlg.querySelectorAll("button")[idx] : null;
    if (!el) return;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate({ transform: ["scale(0.88)", "scale(1.08)", "scale(0.97)", "scale(1.015)", "scale(1)"], offset: [0, 0.3, 0.55, 0.78, 1] },
      { duration: 650, easing: "ease-out" });
  }, 0);
}

export function initEffects() {
  try { fx = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch (e) { fx = { ...DEFAULTS }; }
  buildBackground();
  apply();
  document.addEventListener("click", onSummaryClick);
  document.addEventListener("click", bounceDialogButton, true);   // 捕獲階段：趕在視窗重畫之前記下是第幾顆按鈕
  window.matchMedia?.("(prefers-reduced-motion: reduce)").addEventListener?.("change", apply);
}
