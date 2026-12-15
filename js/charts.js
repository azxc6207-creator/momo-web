// 統計圖表（手寫 SVG，不依賴任何套件，離線也能畫）。
const NS = "http://www.w3.org/2000/svg";
const COLORS = { 自摸: "#f0cf6e", 胡牌: "#8fd694", 放槍: "#ff9d8a" };
const TEXT = "#f4eddc";

function el(tag, attrs = {}, text) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

/** 單一玩家的自摸／胡牌／放槍圓餅圖（甜甜圈）。三項皆 0 時回傳 null。 */
export function pieChart(name, { zimo, ron, discard }) {
  const parts = [["自摸", zimo], ["胡牌", ron], ["放槍", discard]];
  const total = parts.reduce((s, [, v]) => s + v, 0);
  if (!total) return null;
  const svg = el("svg", { viewBox: "0 0 170 170", role: "img", class: "chart",
    "aria-label": `${name}：自摸 ${zimo}、胡牌 ${ron}、放槍 ${discard}` });
  svg.append(el("text", { x: 85, y: 14, "text-anchor": "middle", fill: TEXT, "font-size": 13, "font-weight": 700 }, name));
  const cx = 85, cy = 70, R = 50, r = 27;
  let a0 = -Math.PI / 2;
  const nonzero = parts.filter(([, v]) => v > 0);
  for (const [label, v] of parts) {
    if (!v) continue;
    const frac = v / total;
    if (nonzero.length === 1) {
      svg.append(el("circle", { cx, cy, r: (R + r) / 2, fill: "none", stroke: COLORS[label], "stroke-width": R - r }));
    } else {
      const a1 = a0 + frac * 2 * Math.PI;
      const big = frac > 0.5 ? 1 : 0;
      const p = (rad, a) => `${cx + rad * Math.cos(a)} ${cy + rad * Math.sin(a)}`;
      svg.append(el("path", { d: `M ${p(R, a0)} A ${R} ${R} 0 ${big} 1 ${p(R, a1)} L ${p(r, a1)} A ${r} ${r} 0 ${big} 0 ${p(r, a0)} Z`,
        fill: COLORS[label], stroke: "#0a2a18", "stroke-width": 1 }));
      a0 = a1;
    }
  }
  svg.append(el("text", { x: cx, y: cy + 5, "text-anchor": "middle", fill: TEXT, "font-size": 14, "font-weight": 700 }, String(total)));
  parts.forEach(([label, v], i) => {
    const x = 8 + i * 54;
    svg.append(el("rect", { x, y: 136, width: 10, height: 10, rx: 2, fill: COLORS[label] }));
    svg.append(el("text", { x: x + 14, y: 145, fill: TEXT, "font-size": 11 }, `${label} ${v}`));
    svg.append(el("text", { x: x + 14, y: 160, fill: TEXT, "font-size": 10, opacity: 0.8 }, `${Math.round((v / total) * 100)}%`));
  });
  return svg;
}

/** 玩家總金額長條圖（橫向，贏綠輸紅，0 在中間偏移處）。 */
export function barChart(names, nets) {
  const rowH = 34, left = 64, right = 56, W = 360;
  const H = names.length * rowH + 16;
  const max = Math.max(1, ...nets.map(Math.abs));
  const hasNeg = nets.some((n) => n < 0);
  const hasPos = nets.some((n) => n > 0);
  const plotW = W - left - right;
  const zeroX = left + (hasNeg && hasPos ? plotW / 2 : hasNeg ? plotW : 0);
  const scale = (hasNeg && hasPos ? plotW / 2 : plotW) / max;
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", class: "chart wide", "aria-label": "玩家總金額長條圖" });
  svg.append(el("line", { x1: zeroX, x2: zeroX, y1: 4, y2: H - 4, stroke: TEXT, "stroke-opacity": 0.4 }));
  names.forEach((name, i) => {
    const y = 8 + i * rowH;
    const v = nets[i];
    const w = Math.abs(v) * scale;
    svg.append(el("text", { x: left - 6, y: y + 17, "text-anchor": "end", fill: TEXT, "font-size": 12 }, name));
    svg.append(el("rect", { x: v >= 0 ? zeroX : zeroX - w, y, width: Math.max(w, 1), height: 22, rx: 3,
      fill: v >= 0 ? "#8fd694" : "#ff9d8a" }));
    svg.append(el("text", { x: v >= 0 ? zeroX + w + 4 : zeroX - w - 4, y: y + 16, "text-anchor": v >= 0 ? "start" : "end",
      fill: TEXT, "font-size": 12, "font-weight": 700 }, (v > 0 ? "+" : "") + v.toLocaleString("en-US")));
  });
  return svg;
}
