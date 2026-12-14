// 小型 DOM 工具：所有文字都用 textContent，不會把使用者輸入當成 HTML。
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "value") el.value = v;
    else if (k === "checked" || k === "disabled" || k === "open" || k === "selected") el[k] = !!v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const money = (n, sign = false) =>
  (sign ? (n >= 0 ? "+" : "-") : (n < 0 ? "-" : "")) + Math.abs(n).toLocaleString("en-US");

/** 金色數字 */
export const num = (n, sign = true) => h("span", { class: "num", text: money(n, sign) });

export function clear(el) { el.replaceChildren(); return el; }

/** 折疊式單選：平常只顯示「標題：目前選擇」，點開才出現一排按鈕。 */
export function pickChoice(label, options, value, onChange) {
  const cur = options.includes(value) ? value : options[0];
  return h("details", { class: "pick" },
    h("summary", { text: `${label}：${cur}` }),
    h("div", { class: "chips" }, options.map((o) => h("button", {
      type: "button", class: "chip" + (o === cur ? " on" : ""), text: o,
      onclick: (e) => { e.preventDefault(); onChange(o); },
    }))));
}

/** 折疊式多選 */
export function pickMulti(label, options, selected, onChange) {
  const summary = selected.length ? selected.join("、") : "無";
  return h("details", { class: "pick" },
    h("summary", { text: `${label}：${summary}` }),
    h("div", { class: "chips" }, options.map((o) => h("button", {
      type: "button", class: "chip" + (selected.includes(o) ? " on" : ""), text: o,
      onclick: (e) => {
        e.preventDefault();
        onChange(selected.includes(o) ? selected.filter((x) => x !== o) : [...selected, o]);
      },
    }))));
}

/** − 數字 + 的步進器 */
export function stepper(value, { min = -Infinity, max = Infinity, step = 1 } = {}, onChange) {
  const set = (v) => onChange(Math.min(max, Math.max(min, v)));
  return h("div", { class: "stepper" },
    h("button", { type: "button", text: "−", "aria-label": "減少", onclick: () => set(value - step) }),
    h("input", { type: "number", inputmode: "numeric", value: String(value), step: String(step),
      onchange: (e) => set(Math.trunc(Number(e.target.value) || 0)) }),
    h("button", { type: "button", text: "＋", "aria-label": "增加", onclick: () => set(value + step) }));
}

export function download(filename, text, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h("a", { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
