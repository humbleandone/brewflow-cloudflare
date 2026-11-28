// Kitchen board: D1 is read once, then the Durable Object pushes every new order and
// status change. A click sends the status the cook SAW; 409 means another tab was first.
import { listOrders, advanceOrder, liveTicket, staffToken, ApiError } from "./api.js";
import { connectLive } from "./live.js";
import { h, $, money, STATUS, minutesSince, clock, toast, liveBadge } from "./dom.js";

const orders = new Map(); // id → order (only active ones)
let collected = [];
let live = null;
const fresh = new Set(); // ids that arrived live → flash once

async function login(event) {
  event?.preventDefault();
  const form = $("#login");
  if (event) staffToken.set(form.token.value.trim());
  try {
    await refresh();
  } catch (error) {
    staffToken.clear();
    showLogin(error instanceof ApiError && error.status === 401 ? "Токен буруу байна" : error.message);
    return;
  }
  form.hidden = true;
  $("#board").hidden = false;
  $("#collected").hidden = false;
  live?.close();
  live = connectLive(async () => `?ticket=${encodeURIComponent((await liveTicket()).ticket)}`, {
    onState: (s) => liveBadge($("#live"), s),
    onOpen: () => refresh().catch(() => {}), // catch up on anything missed while offline
    onMessage,
  });
}

function showLogin(message) {
  live?.close();
  $("#board").hidden = true;
  $("#collected").hidden = true;
  $("#login").hidden = false;
  const box = $("#login-error");
  box.hidden = !message;
  box.textContent = message ?? "";
  $("#login").token.focus();
}

async function refresh() {
  const [active, done] = await Promise.all([listOrders("active"), listOrders("collected")]);
  orders.clear();
  for (const order of active) orders.set(order.id, order);
  collected = done;
  render();
}

function onMessage(message) {
  if (message.type === "presence") {
    $("#presence").textContent = `· Гал тогоо ${message.kitchen} · Хэрэглэгч ${message.customers}`;
  }
  if (message.type === "order") apply(message.order, true);
}

function apply(order, fromLive = false) {
  const known = orders.get(order.id);
  if (known && known.updatedAt > order.updatedAt) return; // an older message arrived late
  if (order.status === "collected") {
    orders.delete(order.id);
    collected = [order, ...collected.filter((o) => o.id !== order.id)].slice(0, 20);
  } else {
    if (fromLive && !known) fresh.add(order.id);
    orders.set(order.id, order);
  }
  render();
}

async function advance(order, button) {
  button.disabled = true;
  try {
    apply(await advanceOrder(order.id, order.status));
  } catch (error) {
    if (error.status === 401) return showLogin("Токены хугацаа дууссан");
    toast(error.message, "warn");
    if (error.status === 409) await refresh();
    button.disabled = false;
  }
}

function card(order) {
  const wait = minutesSince(order.createdAt);
  const isFresh = fresh.delete(order.id);
  return h("article", { class: `ticket ${isFresh ? "flash" : ""} ${wait >= 10 && order.status !== "ready" ? "late" : ""}`, dataset: { id: order.id } },
    h("header", {},
      h("span", { class: "ticket-no" }, `#${order.number}`),
      h("span", { class: "muted small", title: clock(order.createdAt) }, wait === 0 ? "дөнгөж сая" : `${wait} мин`)),
    h("p", { class: "ticket-item" }, h("strong", {}, order.itemName), ` × ${order.qty}`),
    h("p", { class: "ticket-name" }, order.customerName, h("span", { class: "muted" }, ` · ${money(order.total)}`)),
    order.note ? h("p", { class: "ticket-note" }, order.note) : null,
    h("button", { type: "button", class: `primary block step-${order.status}`, onclick: (e) => advance(order, e.currentTarget) },
      `${STATUS[order.status].next} →`));
}

function render() {
  for (const column of document.querySelectorAll(".column")) {
    const list = [...orders.values()].filter((o) => o.status === column.dataset.status)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    $(".count", column).textContent = list.length;
    $(".lane", column).replaceChildren(...(list.length ? list.map(card) : [h("p", { class: "lane-empty" }, "Хоосон")]));
  }
  $("#collected").replaceChildren(
    h("strong", {}, "Сүүлд олгосон: "),
    collected.length ? collected.slice(0, 8).map((o) => h("span", { class: "chip" }, `#${o.number} ${o.itemName}`)) : h("span", { class: "muted" }, "—"));
}

$("#login").addEventListener("submit", login);
setInterval(render, 30_000); // keep "N мин" honest
if (staffToken.get()) login(); else showLogin();
