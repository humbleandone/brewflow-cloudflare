import { env, SELF } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";
import { issueTicket, verifyTicket } from "../src/auth.js";

const API = "https://cafe-api.test";
const FRONT = "http://127.0.0.1:8788";
const STAFF = { Authorization: "Bearer test-staff-token" };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

const call = (path, init = {}) => SELF.fetch(`${API}${path}`, init);
const postJSON = (path, body, headers = {}) =>
  call(path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
const putJSON = (path, body, headers = {}) =>
  call(path, { method: "PUT", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
const order = (body = {}, headers = {}) =>
  postJSON("/api/orders", { itemId: 1, qty: 1, customerName: "Болд", ...body }, headers);
const advance = (id, expectedStatus) =>
  call(`/api/orders/${id}/status`, {
    method: "PATCH", headers: { "Content-Type": "application/json", ...STAFF }, body: JSON.stringify({ expectedStatus }),
  });

// Storage is shared inside this file, so every test starts from the seeded state.
beforeEach(async () => {
  await env.DB.batch([env.DB.prepare("DELETE FROM orders"), env.DB.prepare("UPDATE menu_items SET image_key = NULL")]);
  await env.SETTINGS.delete("display");
});

describe("Worker + D1: menu and orders", () => {
  it("lists the six seeded menu items from D1", async () => {
    const response = await call("/api/menu");
    expect(response.status).toBe(200);
    const menu = await response.json();
    expect(menu).toHaveLength(6);
    expect(menu[0]).toMatchObject({ id: 1, name: "Латте", price: 8500, imageKey: null });
  });

  it("creates an order with a pickup number and the price at order time", async () => {
    const response = await order({ itemId: 4, qty: 2, customerName: "  Сараа  ", note: "чихэргүй" });
    expect(response.status).toBe(201);
    const saved = await response.json();
    expect(saved).toMatchObject({ number: 1, itemName: "Мокка", qty: 2, unitPrice: 9500, total: 19000, customerName: "Сараа", status: "received" });
    expect(saved.id).toMatch(/^[0-9a-f-]{36}$/);
    const second = await (await order()).json();
    expect(second.number).toBe(2);
    expect((await call(`/api/orders/${saved.id}`)).status).toBe(200);
  });

  it("rejects bad input with a short message", async () => {
    expect((await order({ customerName: "" })).status).toBe(400);
    expect((await order({ qty: 9 })).status).toBe(400);
    expect((await order({ itemId: "1" })).status).toBe(400);
    expect((await order({ itemId: 999 })).status).toBe(404);
    const wrongType = await call("/api/orders", { method: "POST", body: "{}" });
    expect(wrongType.status).toBe(415);
    expect(await wrongType.json()).toEqual({ error: expect.any(String) });
  });

  it("a double click with the same Idempotency-Key creates ONE order", async () => {
    const key = { "Idempotency-Key": "click-0001-abcdef" };
    const [a, b] = await Promise.all([order({}, key), order({}, key)]);
    const ids = new Set([(await a.json()).id, (await b.json()).id]);
    expect(ids.size).toBe(1);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect((await order({ itemId: 2 }, key)).status).toBe(422);
    const { count } = await env.DB.prepare("SELECT COUNT(*) AS count FROM orders").first();
    expect(count).toBe(1);
  });

  it("advances status one step; a stale click gets 409", async () => {
    const { id } = await (await order()).json();
    expect((await call("/api/orders")).status).toBe(401);
    const preparing = await advance(id, "received");
    expect((await preparing.json()).status).toBe("preparing");
    expect((await advance(id, "received")).status).toBe(409); // second kitchen tab
    expect((await advance(id, "cooking")).status).toBe(400);
    expect((await advance("00000000-0000-4000-8000-000000000000", "received")).status).toBe(404);
    await advance(id, "preparing");
    const active = await (await call("/api/orders?status=active", { headers: STAFF })).json();
    expect(active.find((o) => o.id === id).status).toBe("ready");
    await advance(id, "ready");
    const done = await (await call("/api/orders?status=collected", { headers: STAFF })).json();
    expect(done.map((o) => o.id)).toContain(id);
  });
});

describe("CORS", () => {
  it("echoes only an allowed origin and answers preflight", async () => {
    const ok = await call("/api/menu", { headers: { Origin: FRONT } });
    expect(ok.headers.get("Access-Control-Allow-Origin")).toBe(FRONT);
    expect(ok.headers.get("Vary")).toBe("Origin");
    const evil = await call("/api/menu", { headers: { Origin: "https://evil.example" } });
    expect(evil.status).toBe(403);
    expect(evil.headers.get("Access-Control-Allow-Origin")).toBeNull();
    const pre = await call("/api/orders", { method: "OPTIONS", headers: { Origin: FRONT, "Access-Control-Request-Method": "POST" } });
    expect(pre.status).toBe(204);
    expect(pre.headers.get("Access-Control-Allow-Headers")).toContain("Idempotency-Key");
  });
});

describe("KV: display settings", () => {
  const settings = { cafeName: "Номин кофе", tagline: "Шинэхэн шарсан", hours: "09:00 – 21:00", announcement: "Өнөөдөр латте 10% хямд", accepting: true };

  it("returns defaults, refuses writes without the staff token, stores with it", async () => {
    expect((await (await call("/api/settings")).json()).cafeName).toBe("BrewFlow");
    expect((await putJSON("/api/settings", settings)).status).toBe(401);
    expect((await putJSON("/api/settings", settings, { Authorization: "Bearer wrong" })).status).toBe(401);
    expect((await putJSON("/api/settings", settings, STAFF)).status).toBe(200);
    expect(await env.SETTINGS.get("display", { type: "json" })).toEqual(settings);
    expect(await (await call("/api/settings")).json()).toEqual(settings);
    expect((await putJSON("/api/settings", { ...settings, accepting: "yes" }, STAFF)).status).toBe(400);
  });

  it("a closed café refuses new orders", async () => {
    await putJSON("/api/settings", { ...settings, accepting: false }, STAFF);
    expect((await order()).status).toBe(409);
  });
});

describe("R2: menu photos", () => {
  const upload = (id, bytes, headers = STAFF) => call(`/api/menu/${id}/image`, { method: "PUT", headers, body: bytes });

  it("stores bytes in R2 under a server-made key and the key in D1", async () => {
    expect((await upload(1, PNG, {})).status).toBe(401);
    const response = await upload(1, PNG);
    expect(response.status).toBe(201);
    const { key, contentType } = await response.json();
    expect(key).toMatch(/^menu\/1\/[0-9a-f-]{36}$/);
    expect(contentType).toBe("image/png");
    const menu = await (await call("/api/menu")).json();
    expect(menu[0].imageKey).toBe(key);
    const media = await call(`/api/media/${encodeURIComponent(key)}`);
    expect(media.headers.get("Content-Type")).toBe("image/png");
    expect(new Uint8Array(await media.arrayBuffer())).toEqual(PNG);

    const replaced = await (await upload(1, PNG)).json();
    expect(await env.IMAGES.get(key)).toBeNull(); // old photo removed
    expect(await env.IMAGES.get(replaced.key)).not.toBeNull();
  });

  it("checks magic bytes, size, item and key pattern", async () => {
    expect((await upload(1, new TextEncoder().encode("<script>alert(1)</script>"))).status).toBe(415);
    expect((await upload(1, new Uint8Array(0))).status).toBe(400);
    expect((await upload(1, new Uint8Array(2 * 1024 * 1024 + 1).fill(0x89))).status).toBe(413);
    expect((await upload(999, PNG)).status).toBe(404);
    expect((await call("/api/media/..%2Fsecret")).status).toBe(404);
  });
});

describe("Kitchen ticket", () => {
  it("verifies its own signature and expiry only", async () => {
    const { ticket } = await issueTicket(env);
    expect(await verifyTicket(ticket, env)).toBe(true);
    expect(await verifyTicket(ticket.slice(0, -1) + (ticket.endsWith("A") ? "B" : "A"), env)).toBe(false);
    expect(await verifyTicket(ticket, env, Date.now() + 120_000)).toBe(false);
    expect(await verifyTicket(ticket, { STAFF_TOKEN: "other" })).toBe(false);
    expect((await call("/api/live/ticket")).status).toBe(401);
  });
});

describe("Durable Object: realtime room", () => {
  async function connect(query, headers = {}) {
    const response = await call(`/api/live${query}`, { headers: { Upgrade: "websocket", ...headers } });
    if (response.status !== 101) return { status: response.status };
    const ws = response.webSocket;
    const messages = [];
    ws.addEventListener("message", (event) => messages.push(JSON.parse(event.data)));
    ws.accept();
    const next = async (type, match = () => true) => {
      for (let i = 0; i < 100; i++) {
        const index = messages.findIndex((m) => m.type === type && match(m));
        if (index >= 0) return messages.splice(index, 1)[0];
        await new Promise((r) => setTimeout(r, 20));
      }
      throw new Error(`no ${type} message`);
    };
    return { status: 101, ws, messages, next };
  }

  it("needs a WebSocket upgrade, a valid ticket and an allowed origin", async () => {
    expect((await call("/api/live")).status).toBe(426);
    expect((await connect("?ticket=1234567890.bad")).status).toBe(401);
    expect((await connect("?order=00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await connect("", { Origin: "https://evil.example" })).status).toBe(403);
  });

  it("kitchen sees new orders; only the owner sees their status change", async () => {
    const { ticket } = await (await call("/api/live/ticket", { headers: STAFF })).json();
    const kitchen = await connect(`?ticket=${ticket}`, { Origin: FRONT });
    expect(kitchen.status).toBe(101);
    expect((await kitchen.next("hello")).role).toBe("kitchen");

    const mine = await (await order({ customerName: "Тэмүүлэн" })).json();
    const other = await (await order({ customerName: "Ану" })).json();
    expect((await kitchen.next("order")).order.customerName).toBe("Тэмүүлэн");

    const customer = await connect(`?order=${mine.id}`);
    expect((await customer.next("hello")).orderId).toBe(mine.id);
    expect(await kitchen.next("presence", (m) => m.customers === 1)).toMatchObject({ kitchen: 1, customers: 1 });

    await advance(other.id, "received");
    await advance(mine.id, "received");
    const update = await customer.next("order");
    expect(update.order).toMatchObject({ id: mine.id, status: "preparing" });
    expect(customer.messages.filter((m) => m.type === "order")).toHaveLength(0); // never saw Ану's order

    customer.ws.close(1000);
    kitchen.ws.close(1000);
  });

  it("settings changes reach every connected screen", async () => {
    const lobby = await connect("");
    await lobby.next("hello");
    await putJSON("/api/settings", { cafeName: "BrewFlow", tagline: "", hours: "08:00 – 20:00", announcement: "Шинэ матча!", accepting: true }, STAFF);
    expect((await lobby.next("settings")).settings.announcement).toBe("Шинэ матча!");
    lobby.ws.close(1000);
  });
});
