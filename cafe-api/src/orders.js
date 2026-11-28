// D1: menu + orders. Every query is a prepared statement with .bind() — values never
// enter the SQL string. D1 is the source of truth; the live room only announces changes.
import { json, jsonError, readJson, text, HttpError } from "./http.js";
import { getSettings } from "./settings.js";
import { announce } from "./live.js";

export const NEXT_STATUS = { received: "preparing", preparing: "ready", ready: "collected" };

const ORDER_VIEW = `
  SELECT o.id, o.number, o.item_id AS itemId, m.name AS itemName, o.qty,
         o.unit_price AS unitPrice, o.unit_price * o.qty AS total,
         o.customer_name AS customerName, o.note, o.status,
         o.created_at AS createdAt, o.updated_at AS updatedAt
  FROM orders o JOIN menu_items m ON m.id = o.item_id`;

export async function getMenu(env) {
  const { results } = await env.DB.prepare(`
    SELECT id, name, description, category, price, image_key AS imageKey
    FROM menu_items WHERE active = 1 ORDER BY id
  `).all();
  return json(results);
}

/** Validate → café open? (KV) → item exists (D1) → insert once per Idempotency-Key → announce (DO). */
export async function createOrder(request, env, ctx) {
  const body = await readJson(request);
  const itemId = body.itemId;
  const qty = body.qty ?? 1;
  if (!Number.isSafeInteger(itemId) || itemId < 1) return jsonError("itemId эерэг бүхэл тоо байх ёстой", 400);
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > 5) return jsonError("Тоо ширхэг 1–5 байх ёстой", 400);
  const customerName = text(body.customerName, "Нэр", { min: 1, max: 40 });
  const note = text(body.note, "Тэмдэглэл", { max: 120 });

  const clientKey = request.headers.get("Idempotency-Key");
  if (clientKey !== null && !/^[A-Za-z0-9-]{8,64}$/.test(clientKey)) return jsonError("Idempotency-Key буруу", 400);

  const settings = await getSettings(env);
  if (!settings.accepting) return jsonError("Одоогоор захиалга авахгүй байна", 409);

  const item = await env.DB.prepare("SELECT id, price FROM menu_items WHERE id = ? AND active = 1").bind(itemId).first();
  if (!item) return jsonError("Ийм бүтээгдэхүүн цэсэнд алга", 404);

  // The UNIQUE constraint decides, not a check-then-insert: a double click or a network
  // retry with the same key returns the first order instead of creating a second one.
  // The pickup number is computed inside the same statement, so two orders never share one.
  const inserted = await env.DB.prepare(`
    INSERT INTO orders (id, number, item_id, qty, unit_price, customer_name, note, client_key)
    SELECT ?, COALESCE(MAX(number), 0) + 1, ?, ?, ?, ?, ?, ? FROM orders WHERE true
    ON CONFLICT (client_key) DO NOTHING
    RETURNING id
  `).bind(crypto.randomUUID(), itemId, qty, item.price, customerName, note, clientKey).first();

  if (inserted) {
    const order = await findOrder(inserted.id, env);
    ctx.waitUntil(announce(env, { type: "order", order })); // realtime is best-effort; D1 already has it
    return json(order, 201);
  }
  const existing = await env.DB.prepare(`${ORDER_VIEW} WHERE o.client_key = ?`).bind(clientKey).first();
  if (existing.itemId !== itemId || existing.qty !== qty) return jsonError("Idempotency-Key өөр захиалгад ашиглагдсан", 422);
  return json(existing, 200);
}

export async function getOrder(id, env) {
  const order = await findOrder(id, env);
  return order ? json(order) : jsonError("Захиалга олдсонгүй", 404);
}

export function findOrder(id, env) {
  return env.DB.prepare(`${ORDER_VIEW} WHERE o.id = ?`).bind(id).first();
}

/** Kitchen board. A unique tiebreaker (id) keeps the order stable between refreshes. */
export async function listOrders(url, env) {
  const status = url.searchParams.get("status") ?? "active";
  if (status === "active") {
    const { results } = await env.DB.prepare(`
      ${ORDER_VIEW} WHERE o.status IN ('received', 'preparing', 'ready')
      ORDER BY o.created_at, o.id LIMIT 100
    `).all();
    return json(results);
  }
  if (status === "collected") {
    const { results } = await env.DB.prepare(`
      ${ORDER_VIEW} WHERE o.status = 'collected' ORDER BY o.updated_at DESC, o.id LIMIT 20
    `).all();
    return json(results);
  }
  return jsonError("status нь active эсвэл collected", 400);
}

/**
 * Advance one step. The client sends the status it SAW; the UPDATE only succeeds while
 * that is still current, so when two kitchen tabs click at once exactly one wins and the
 * other gets 409 instead of silently skipping a step.
 */
export async function advanceStatus(id, request, env, ctx) {
  const { expectedStatus } = await readJson(request);
  const next = NEXT_STATUS[expectedStatus];
  if (!next) return jsonError("expectedStatus нь received, preparing эсвэл ready", 400);

  const updated = await env.DB.prepare(`
    UPDATE orders SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHERE id = ? AND status = ?
    RETURNING id
  `).bind(next, id, expectedStatus).first();
  if (!updated) {
    const exists = await env.DB.prepare("SELECT 1 FROM orders WHERE id = ?").bind(id).first();
    if (!exists) throw new HttpError(404, "Захиалга олдсонгүй");
    return jsonError("Захиалга өөр газраас өөрчлөгдсөн. Дахин ачаална уу.", 409);
  }
  const order = await findOrder(id, env);
  ctx.waitUntil(announce(env, { type: "order", order }));
  return json(order);
}
