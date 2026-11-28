/**
 * Report screenshots from the REAL app flow (no mock data in the page):
 * admin uploads photos (R2) + edits settings (KV) → customer orders (D1) → kitchen
 * advances it → the customer screen updates by itself (Durable Object WebSocket).
 * WebSocket frames are recorded over CDP into evidence/<prefix>-ws-frames.json.
 *
 *   local:  npm run dev   (repo root, other terminal)  →  cd tools && npm run shots
 *   prod:   FRONT=https://cafe-front.x.workers.dev API=https://cafe-api.x.workers.dev TOKEN=… PREFIX=prod npm run shots
 */
import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FRONT = process.env.FRONT ?? "http://127.0.0.1:8788";
const API = process.env.API ?? "http://127.0.0.1:8787";
const TOKEN = process.env.TOKEN ?? "local-staff-token";
const PREFIX = process.env.PREFIX ?? "local";
const ROOT = new URL("../", import.meta.url).pathname;
const SHOTS = `${ROOT}screenshots/`;
mkdirSync(SHOTS, { recursive: true });
mkdirSync(`${ROOT}evidence`, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const errors = [];
async function newPage(width = 1280, height = 820, context = browser) {
  const page = await context.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 2 });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
  // Several tabs are open at once; rAF polling stops in background tabs, so poll on a timer.
  const wait = page.waitForFunction.bind(page);
  page.waitForFunction = (fn, options = {}, ...args) => wait(fn, { polling: 100, ...options }, ...args);
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()}: ${m.text()}`));
  return page;
}
async function shot(page, name, options = {}) {
  await page.bringToFront();
  await sleep(450);
  await page.screenshot({ path: `${SHOTS}${PREFIX}-${name}.jpg`, type: "jpeg", quality: 88, ...options });
  console.log("✓", `${PREFIX}-${name}`);
}
async function login(page, path) {
  await page.goto(`${FRONT}${path}`, { waitUntil: "networkidle0" });
  await page.evaluate((t) => sessionStorage.setItem("brewflow.staffToken", t), TOKEN);
  await page.reload({ waitUntil: "networkidle0" });
}
const api = (path, init = {}) =>
  fetch(`${API}${path}`, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}`, ...init.headers } })
    .then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

// ── 1. Admin: R2 photos ──
const admin = await newPage(1280, 900);
await login(admin, "/admin.html");
await admin.waitForSelector(".photo-row");
await shot(admin, "01-admin-before");
const files = { 1: "latte", 2: "cappuccino", 3: "americano", 4: "mocha", 5: "iced", 6: "matcha" };
for (const [id, name] of Object.entries(files)) {
  const input = await admin.$(`.photo-row[data-id="${id}"] input[type=file]`);
  await input.uploadFile(`${ROOT}photos/${name}.webp`);
  await admin.waitForFunction((id) => document.querySelector(`.photo-row[data-id="${id}"] .key`).textContent.includes("KB"), {}, id);
}
await shot(admin, "02-admin-r2-upload");

// ── 2. Admin: KV settings ──
await admin.evaluate(() => {
  const f = document.querySelector("#settings");
  f.cafeName.value = "BrewFlow Coffee";
  f.tagline.value = "Захиалаад, бэлэн болохыг шууд хар";
  f.hours.value = "08:00 – 20:00";
  f.announcement.value = "Өнөөдөр бүх латте 10% хямд ☕ Матча латте шинээр нэмэгдлээ!";
  f.accepting.checked = true;
});
await admin.click("#settings button[type=submit]");
await admin.waitForFunction(() => document.querySelector("#settings-result").textContent.includes("KV"));
await shot(admin, "03-admin-kv-settings");

// ── 3. A few earlier orders so the kitchen board is realistic ──
const seed = [
  { itemId: 3, qty: 1, customerName: "Энхжин", note: "" },
  { itemId: 5, qty: 2, customerName: "Тэмүүлэн", note: "Мөс бага" },
  { itemId: 2, qty: 1, customerName: "Сараа", note: "" },
  { itemId: 6, qty: 1, customerName: "Ану", note: "Oat сүүтэй" },
];
const seeded = [];
for (const o of seed) seeded.push((await api("/api/orders", { method: "POST", body: JSON.stringify(o) })).body);
await api(`/api/orders/${seeded[0].id}/status`, { method: "PATCH", body: JSON.stringify({ expectedStatus: "received" }) });
await api(`/api/orders/${seeded[0].id}/status`, { method: "PATCH", body: JSON.stringify({ expectedStatus: "preparing" }) });
await api(`/api/orders/${seeded[1].id}/status`, { method: "PATCH", body: JSON.stringify({ expectedStatus: "received" }) });

// ── 4. Customer: menu (KV header + D1 rows + R2 photos) ──
const customer = await newPage(1280, 820);
const cdp = await customer.createCDPSession();
await cdp.send("Network.enable");
const frames = [];
cdp.on("Network.webSocketCreated", (e) => frames.push({ t: Date.now(), dir: "open", url: e.url }));
cdp.on("Network.webSocketFrameReceived", (e) => frames.push({ t: Date.now(), dir: "↓", data: e.response.payloadData }));
cdp.on("Network.webSocketFrameSent", (e) => frames.push({ t: Date.now(), dir: "↑", data: e.response.payloadData }));
await customer.goto(`${FRONT}/`, { waitUntil: "networkidle0" });
await customer.evaluate(() => localStorage.clear());
await customer.reload({ waitUntil: "networkidle0" });
await customer.waitForSelector(".menu-card img");
await customer.waitForFunction(() => [...document.images].filter((i) => i.getAttribute("src") && i.getBoundingClientRect().top < innerHeight).every((i) => i.complete && i.naturalWidth > 0));
await shot(customer, "04-menu");
await shot(customer, "04b-menu-full", { fullPage: true });

// ── 5. Order dialog ──
await customer.click(".menu-card:nth-child(1) button");
await customer.waitForSelector("#order-dialog[open]");
await customer.type("#order-form [name=customerName]", "Болд");
await customer.select("#order-form [name=qty]", "2");
await customer.type("#order-form [name=note]", "Нэг нь чихэргүй");
await shot(customer, "05-order-dialog");

// ── 6. Submit → tracker ──
await customer.click("#order-submit");
await customer.waitForSelector(".tracker");
await customer.waitForFunction(() => document.querySelector("#live")?.dataset.state === "open");
const orderId = customer.url().split("/").pop();
await shot(customer, "06-tracker-received");

// ── 7. Kitchen board (staff, live) ──
const kitchen = await newPage(1440, 1100);
await login(kitchen, "/kitchen.html");
await kitchen.waitForFunction(() => document.querySelector("#live").dataset.state === "open");
await kitchen.waitForFunction(() => document.querySelector("#presence").textContent.includes("Хэрэглэгч"));
await shot(kitchen, "07-kitchen-board");

// A brand-new order arrives while the kitchen watches → appears without reload.
const late = (await api("/api/orders", { method: "POST", body: JSON.stringify({ itemId: 4, qty: 1, customerName: "Цэцгээ", note: "Цөцгий ихтэй" }) })).body;
await kitchen.waitForSelector(`.ticket[data-id="${late.id}"]`);
await sleep(200);
await shot(kitchen, "08-kitchen-new-order-live");

// ── 8. Kitchen clicks → customer screen changes by itself ──
await kitchen.bringToFront();
await kitchen.click(`.ticket[data-id="${orderId}"] button`);
await customer.waitForFunction(() => document.querySelector(".steps .current")?.textContent.includes("Бэлтгэж"));
await shot(customer, "09-tracker-preparing");
await shot(kitchen, "09b-kitchen-after-click");

await kitchen.waitForSelector(`.column[data-status="preparing"] .ticket[data-id="${orderId}"] button:not([disabled])`);
await kitchen.bringToFront();
await kitchen.click(`.ticket[data-id="${orderId}"] button`);
await customer.waitForSelector(".tracker.is-ready");
await shot(customer, "10-tracker-ready");
await shot(kitchen, "10b-kitchen-ready");

// ── 9. KV: close the café → every open customer screen updates via the DO ──
const menuPage = await newPage(1280, 820);
await menuPage.goto(`${FRONT}/`, { waitUntil: "networkidle0" });
await menuPage.waitForSelector(".menu-card img");
await admin.bringToFront();
await admin.evaluate(() => { document.querySelector("#settings").accepting.checked = false; });
await admin.click("#settings button[type=submit]");
await menuPage.waitForFunction(() => document.querySelector("#open-state").textContent.includes("хаалттай"));
await shot(menuPage, "11-closed-live");
const refused = await fetch(`${API}/api/orders`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId: 1, customerName: "Туршилт" }) });
await admin.bringToFront();
await admin.evaluate(() => { document.querySelector("#settings").accepting.checked = true; });
await admin.click("#settings button[type=submit]");
await menuPage.waitForFunction(() => document.querySelector("#open-state").textContent.includes("авч"));

// ── 10. Collected + mobile tracker ──
await kitchen.bringToFront();
await kitchen.click(`.ticket[data-id="${orderId}"] button`);
await customer.waitForFunction(() => document.querySelector(".steps .current")?.textContent.includes("Олгосон"));
const mobile = await newPage(390, 844, await browser.createBrowserContext()); // a different phone: own localStorage
await mobile.goto(`${FRONT}/#/order/${seeded[3].id}`, { waitUntil: "networkidle0" });
await mobile.waitForFunction(() => document.querySelector("#live")?.dataset.state === "open");
await shot(mobile, "12-mobile-tracker");
await mobile.goto(`${FRONT}/`, { waitUntil: "networkidle0" });
await mobile.waitForSelector(".menu-card img");
await shot(mobile, "12b-mobile-menu");

// ── evidence ──
const t0 = frames[0]?.t ?? 0;
writeFileSync(`${ROOT}evidence/${PREFIX}-ws-frames.json`, JSON.stringify({
  front: FRONT, api: API, orderId, closedOrderStatus: refused.status,
  frames: frames.map((f) => ({ ms: f.t - t0, dir: f.dir, data: f.data ? JSON.parse(f.data) : f.url })),
}, null, 2));
console.log("closed café → POST /api/orders:", refused.status);
console.log("errors:", errors.length ? errors : "none");
await browser.close();
