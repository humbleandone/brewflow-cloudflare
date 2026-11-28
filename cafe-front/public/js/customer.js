// Customer screen: menu (D1 + R2 photos) → order → live tracking (Durable Object).
// Header text, banner and open/closed come from KV display settings.
import { getMenu, getSettings, getOrder, createOrder, photoURL } from "./api.js";
import { connectLive } from "./live.js";
import { h, $, money, STATUS, STEPS, clock, toast, liveBadge } from "./dom.js";

const MINE_KEY = "brewflow.myOrders";
const state = { menu: [], settings: null, filter: "all", order: null, live: null };

// ── KV settings → header ──
function renderSettings(s) {
  state.settings = s;
  document.title = `${s.cafeName} — Кофе захиалга`;
  $("#cafe-name").textContent = s.cafeName;
  $("#tagline").textContent = s.tagline || "Захиалаад, бэлэн болохыг шууд хар";
  $("#hours").textContent = `Ажиллах цаг ${s.hours}`;
  const open = $("#open-state");
  open.textContent = s.accepting ? "Захиалга авч байна" : "Түр хаалттай";
  open.dataset.kind = s.accepting ? "ok" : "warn";
  const banner = $("#announcement");
  banner.hidden = !s.announcement;
  banner.textContent = s.announcement;
}

// ── D1 menu → cards ──
function renderMenu() {
  const items = state.menu.filter((i) => state.filter === "all" || i.category === state.filter);
  const filters = [["all", "Бүгд"], ["hot", "Халуун"], ["cold", "Хүйтэн"]];
  $("#view").replaceChildren(
    h("div", { class: "toolbar" },
      h("h2", {}, "Цэс"),
      h("div", { class: "segmented", role: "group", "aria-label": "Ангилал" },
        filters.map(([key, label]) => h("button", {
          type: "button", "aria-pressed": String(state.filter === key),
          onclick: () => { state.filter = key; renderMenu(); },
        }, label)))),
    h("div", { class: "menu-grid" }, items.map((item) =>
      h("article", { class: "menu-card" },
        h("img", { src: photoURL(item), alt: item.name, loading: "lazy", width: 400, height: 300 }),
        h("div", { class: "menu-card-body" },
          h("div", { class: "menu-card-head" }, h("h3", {}, item.name), h("span", { class: "price" }, money(item.price))),
          h("p", { class: "muted" }, item.description),
          h("button", {
            type: "button", class: "primary block", disabled: !state.settings?.accepting,
            onclick: () => openOrderDialog(item),
          }, state.settings?.accepting ? "Захиалах" : "Түр хаалттай"))))),
  );
}

// ── Order dialog (idempotent submit) ──
let pending = null;
function openOrderDialog(item) {
  const dialog = $("#order-dialog");
  const form = $("#order-form");
  pending = { item, key: crypto.randomUUID() }; // one key per dialog: retries reuse it
  $("#order-title").textContent = item.name;
  $("#order-desc").textContent = item.description;
  $("#order-photo").src = photoURL(item);
  $("#order-error").hidden = true;
  form.qty.value = "1";
  form.note.value = "";
  form.customerName.value = localStorage.getItem("brewflow.name") ?? "";
  updateTotal();
  dialog.showModal();
  (form.customerName.value ? form.note : form.customerName).focus();
}
function updateTotal() {
  if (pending) $("#order-total").textContent = money(pending.item.price * Number($("#order-form").qty.value));
}

async function submitOrder(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $("#order-submit");
  if (button.disabled) return;
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  $("#order-error").hidden = true;
  try {
    const order = await createOrder({
      itemId: pending.item.id,
      qty: Number(form.qty.value),
      customerName: form.customerName.value,
      note: form.note.value,
    }, pending.key);
    localStorage.setItem("brewflow.name", order.customerName);
    rememberOrder(order.id);
    $("#order-dialog").close();
    location.hash = `#/order/${order.id}`;
  } catch (error) {
    const box = $("#order-error");
    box.textContent = error.message;
    box.hidden = false;
  } finally {
    button.disabled = false;
    button.removeAttribute("aria-busy");
  }
}

// ── Tracking (DO pushes status changes for THIS order only) ──
function renderTracker(order) {
  state.order = order;
  const index = STEPS.indexOf(order.status);
  const ready = order.status === "ready";
  $("#view").replaceChildren(
    h("section", { class: `tracker ${ready ? "is-ready" : ""}` },
      h("div", { class: "tracker-head" },
        h("div", {},
          h("p", { class: "eyebrow" }, "Захиалгын дугаар"),
          h("p", { class: "ticket-number" }, `#${order.number}`)),
        h("p", { id: "live", class: "live-badge" })),
      h("p", { class: "tracker-item" }, `${order.itemName} × ${order.qty}`, h("span", { class: "muted" }, ` · ${money(order.total)} · ${order.customerName}`)),
      order.note ? h("p", { class: "muted" }, `“${order.note}”`) : null,
      h("ol", { class: "steps" }, STEPS.map((step, i) =>
        h("li", { class: i < index ? "done" : i === index ? "current" : "" },
          h("span", { class: "dot" }, i < index ? "✓" : String(i + 1)),
          h("span", {}, STATUS[step].label)))),
      h("p", { class: "tracker-message" }, message(order)),
      h("p", { class: "muted small" }, `Захиалсан ${clock(order.createdAt)} · Сүүлд шинэчлэгдсэн ${clock(order.updatedAt)}`),
      h("div", { class: "actions" },
        h("a", { class: "ghost button", href: "#/" }, "← Цэс рүү буцах"))),
  );
  liveBadge($("#live"), state.liveState ?? "connecting");
}

function message(order) {
  return {
    received: "Захиалга гал тогоонд очлоо. Удахгүй бэлтгэж эхэлнэ.",
    preparing: "Бариста таны ундааг бэлтгэж байна ☕",
    ready: `Бэлэн боллоо! Тавцан дээрээс #${order.number} дугаараар аваарай.`,
    collected: "Сайхан амтлаарай! Дахин ирээрэй.",
  }[order.status];
}

function rememberOrder(id) {
  const list = [id, ...readMine().filter((x) => x !== id)].slice(0, 3);
  localStorage.setItem(MINE_KEY, JSON.stringify(list));
}
function readMine() {
  try { return JSON.parse(localStorage.getItem(MINE_KEY)) ?? []; } catch { return []; }
}
function renderMine() {
  const mine = readMine();
  const box = $("#my-orders");
  box.hidden = mine.length === 0;
  box.replaceChildren("Миний захиалга: ", ...mine.map((id, i) => h("a", { href: `#/order/${id}` }, i === 0 ? "сүүлийнх" : `${i + 1}`)));
}

// ── Router + live connection ──
function listen(query, onOpen) {
  state.live?.close();
  state.live = connectLive(query, {
    onState: (s) => { state.liveState = s; const el = $("#live"); if (el) liveBadge(el, s); },
    onOpen,
    onMessage: async (m) => {
      if (m.type === "settings") { renderSettings(m.settings); if (!state.order) renderMenu(); }
      if (m.type === "menu") { state.menu = await getMenu(); if (!state.order) renderMenu(); }
      if (m.type === "order" && m.order.id === state.order?.id) {
        if (m.order.status === "ready" && state.order.status !== "ready") toast("Таны захиалга бэлэн боллоо!", "ok");
        renderTracker(m.order);
      }
    },
  });
}

async function route() {
  renderMine();
  const match = /^#\/order\/([0-9a-f-]{36})$/.exec(location.hash);
  if (!match) {
    state.order = null;
    renderMenu();
    listen("", null);
    return;
  }
  const id = match[1];
  try {
    renderTracker(await getOrder(id));
    // On every (re)connect read D1 again — a change made while offline is not missed.
    listen(`?order=${id}`, async () => renderTracker(await getOrder(id)));
  } catch (error) {
    toast(error.message, "warn");
    location.hash = "#/";
  }
}

async function start() {
  $("#order-form").addEventListener("submit", submitOrder);
  $("#order-form").qty.addEventListener("change", updateTotal);
  $("#order-cancel").addEventListener("click", () => $("#order-dialog").close());
  try {
    const [settings, menu] = await Promise.all([getSettings(), getMenu()]);
    state.menu = menu;
    renderSettings(settings);
  } catch (error) {
    $("#view").replaceChildren(h("div", { class: "empty" }, h("h2", {}, "Цэс ачаалсангүй"), h("p", {}, error.message),
      h("button", { class: "primary", onclick: () => location.reload() }, "Дахин оролдох")));
    return;
  }
  addEventListener("hashchange", route);
  route();
}

start();
