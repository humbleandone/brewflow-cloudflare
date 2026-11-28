// Durable Object entry points: open a WebSocket into the café room, and announce changes.
import { jsonError } from "./http.js";
import { verifyTicket } from "./auth.js";
import { UUID } from "./http.js";

const ROOM_NAME = "cafe"; // one café → one room → one Durable Object instance

export function room(env) {
  return env.ROOM.getByName(ROOM_NAME);
}

/**
 * GET /api/live                 → customer screen (settings + menu updates)
 * GET /api/live?order=<uuid>    → + that order's status changes
 * GET /api/live?ticket=<signed> → kitchen (every order + who is connected)
 * The origin was already checked in index.js; browsers cannot send headers on a WebSocket.
 */
export async function openLive(request, env, url) {
  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return jsonError("WebSocket хүлээж байна", 426);

  let role = "customer";
  let orderId = "";
  const ticket = url.searchParams.get("ticket");
  if (ticket !== null) {
    if (!(await verifyTicket(ticket, env))) return jsonError("Тасалбар хүчингүй", 401);
    role = "kitchen";
  } else if (url.searchParams.has("order")) {
    orderId = url.searchParams.get("order");
    if (!UUID.test(orderId)) return jsonError("Захиалгын дугаар буруу", 400);
    const exists = await env.DB.prepare("SELECT 1 FROM orders WHERE id = ?").bind(orderId).first();
    if (!exists) return jsonError("Захиалга олдсонгүй", 404);
  }

  // The room trusts these headers because only this Worker can reach it — drop any copy the client sent.
  const headers = new Headers(request.headers);
  headers.set("X-Cafe-Role", role);
  headers.set("X-Cafe-Order", orderId);
  return room(env).fetch(new Request(request.url, { headers }));
}

/** Called after D1 has the change. A lost announcement is recovered by the screen refetching D1. */
export async function announce(env, event) {
  try {
    return await room(env).broadcast(event);
  } catch (error) {
    console.error("live announce failed", error);
    return { sent: 0 };
  }
}
