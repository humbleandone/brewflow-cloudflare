// cafe-api entry: CORS gate → route table → one error policy.
// Bindings: DB (D1) · IMAGES (R2) · SETTINGS (KV) · ROOM (Durable Object)
import { preflight, isBlockedOrigin, withCors } from "./cors.js";
import { json, jsonError, HttpError } from "./http.js";
import { requireStaff, issueTicket } from "./auth.js";
import { getMenu, createOrder, getOrder, listOrders, advanceStatus } from "./orders.js";
import { readSettings, writeSettings } from "./settings.js";
import { uploadMenuImage, serveMedia } from "./media.js";
import { openLive } from "./live.js";

export { CafeRoom } from "./room.js";

const ORDER_ID = "([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})";

// [method, path, staff only?, handler(params, request, env, ctx, url)]
const ROUTES = [
  ["GET",   /^\/$/,                                          false, () => about()],
  ["GET",   /^\/api\/menu$/,                                 false, (_p, _r, env) => getMenu(env)],
  ["PUT",   /^\/api\/menu\/(\d{1,6})\/image$/,               true,  ([id], req, env, ctx) => uploadMenuImage(Number(id), req, env, ctx)],
  ["GET",   /^\/api\/media\/(.+)$/,                          false, ([key], _r, env) => serveMedia(safeDecode(key), env)],
  ["GET",   /^\/api\/settings$/,                             false, (_p, _r, env) => readSettings(env)],
  ["PUT",   /^\/api\/settings$/,                             true,  (_p, req, env, ctx) => writeSettings(req, env, ctx)],
  ["POST",  /^\/api\/orders$/,                               false, (_p, req, env, ctx) => createOrder(req, env, ctx)],
  ["GET",   /^\/api\/orders$/,                               true,  (_p, _r, env, _c, url) => listOrders(url, env)],
  ["GET",   new RegExp(`^/api/orders/${ORDER_ID}$`),         false, ([id], _r, env) => getOrder(id, env)],
  ["PATCH", new RegExp(`^/api/orders/${ORDER_ID}/status$`),  true,  ([id], req, env, ctx) => advanceStatus(id, req, env, ctx)],
  ["GET",   /^\/api\/live\/ticket$/,                         true,  (_p, _r, env) => issueTicket(env).then((t) => json(t))],
  ["GET",   /^\/api\/live$/,                                 false, (_p, req, env, _c, url) => openLive(req, env, url)],
];

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return preflight(request, env);
    // Also covers WebSockets: CORS does not apply to them, so the handshake Origin is checked here.
    if (isBlockedOrigin(request, env)) return jsonError("Энэ хаягаас хандах эрхгүй", 403);
    const response = await route(request, env, ctx);
    return withCors(response, request, env);
  },
};

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const matches = ROUTES.filter(([, pattern]) => pattern.test(url.pathname));
  if (matches.length === 0) return jsonError("Олдсонгүй", 404);
  const match = matches.find(([method]) => method === request.method);
  if (!match) return jsonError("Энэ method зөвшөөрөгдөөгүй", 405);

  const [, pattern, staffOnly, handler] = match;
  try {
    if (staffOnly) await requireStaff(request, env);
    return await handler(pattern.exec(url.pathname).slice(1), request, env, ctx, url);
  } catch (error) {
    if (error instanceof HttpError) return jsonError(error.message, error.status);
    console.error("Unhandled API error", error); // full detail only in logs
    return jsonError("Серверт алдаа гарлаа", 500);
  }
}

function about() {
  return json({
    name: "cafe-api",
    bindings: { DB: "D1", IMAGES: "R2", SETTINGS: "KV", ROOM: "Durable Object" },
    routes: ROUTES.map(([method, pattern, staff]) => `${method} ${readable(pattern)}${staff ? "  (staff)" : ""}`),
  });
}

function readable(pattern) {
  return pattern.source.replace(/^\^|\$$/g, "").replace(/\\\//g, "/")
    .replace(ORDER_ID, ":id").replace("(\\d{1,6})", ":itemId").replace("(.+)", ":key");
}

function safeDecode(component) {
  try {
    return decodeURIComponent(component);
  } catch {
    return ""; // malformed escape → unknown key (404), not a 500
  }
}
