// h("p", { class: "x" }, "text") — children become text nodes, never HTML, so names
// typed by customers cannot inject markup (no innerHTML with data anywhere).
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "dataset") Object.assign(el.dataset, value);
    else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : value);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const $ = (selector, root = document) => root.querySelector(selector);

export const money = (n) => `${Number(n).toLocaleString("en-US")}₮`;

export const STATUS = {
  received: { label: "Хүлээн авсан", next: "Бэлтгэж эхлэх" },
  preparing: { label: "Бэлтгэж байна", next: "Бэлэн болсон" },
  ready: { label: "Бэлэн", next: "Олгосон" },
  collected: { label: "Олгосон", next: null },
};
export const STEPS = ["received", "preparing", "ready", "collected"];

export function clock(iso) {
  return new Date(iso).toLocaleTimeString("mn-MN", { hour: "2-digit", minute: "2-digit", hour12: false });
}

export function minutesSince(iso, now = Date.now()) {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
}

let toastTimer;
export function toast(message, kind = "info") {
  let box = $("#toast");
  if (!box) document.body.append((box = h("div", { id: "toast", role: "status", "aria-live": "polite" })));
  box.textContent = message;
  box.dataset.kind = kind;
  box.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove("show"), 3200);
}

export function liveBadge(el, state) {
  const labels = { connecting: "Холбогдож байна…", open: "Шууд холбогдсон", closed: "Тасарсан — дахин холбогдож байна" };
  el.dataset.state = state;
  el.textContent = labels[state] ?? state;
}
