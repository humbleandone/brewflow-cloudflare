// R2: menu photo bytes. D1 keeps only the key. The Worker decides what may be uploaded or served.
import { json, jsonError } from "./http.js";
import { announce } from "./live.js";

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const KEY_PATTERN = /^menu\/\d+\/[0-9a-f-]{36}$/;

// Trust the bytes, not the Content-Type header or the file name.
const SIGNATURES = [
  { type: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: "image/png", test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { type: "image/webp", test: (b) => ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP" },
];

export async function uploadMenuImage(itemId, request, env, ctx) {
  const declared = Number(request.headers.get("Content-Length") ?? 0);
  if (declared > MAX_IMAGE_BYTES) return jsonError("Зураг хэт том (2 MB хүртэл)", 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length === 0) return jsonError("Файл хоосон байна", 400);
  if (bytes.length > MAX_IMAGE_BYTES) return jsonError("Зураг хэт том (2 MB хүртэл)", 413);
  const contentType = SIGNATURES.find((s) => s.test(bytes))?.type;
  if (!contentType) return jsonError("Зөвхөн JPEG, PNG, WebP зураг", 415);

  const item = await env.DB.prepare("SELECT image_key AS imageKey FROM menu_items WHERE id = ?").bind(itemId).first();
  if (!item) return jsonError("Ийм бүтээгдэхүүн алга", 404);

  // The server makes the key — never the user's file name — and a new one per upload,
  // so caches never serve the old photo under the new name.
  const key = `menu/${itemId}/${crypto.randomUUID()}`;
  await env.IMAGES.put(key, bytes, { httpMetadata: { contentType }, customMetadata: { itemId: String(itemId) } });
  try {
    await env.DB.prepare("UPDATE menu_items SET image_key = ? WHERE id = ?").bind(key, itemId).run();
  } catch (error) {
    await env.IMAGES.delete(key); // R2 and D1 are separate systems: undo the half that succeeded
    throw error;
  }
  if (item.imageKey) ctx.waitUntil(env.IMAGES.delete(item.imageKey).catch(() => {})); // old photo, best effort
  ctx.waitUntil(announce(env, { type: "menu" }));
  return json({ key, size: bytes.length, contentType }, 201);
}

export async function serveMedia(key, env) {
  if (!KEY_PATTERN.test(key)) return jsonError("Олдсонгүй", 404); // only keys we created
  const object = await env.IMAGES.get(key);
  if (!object) return jsonError("Олдсонгүй", 404);
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", "public, max-age=31536000, immutable"); // the key changes on every upload
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cross-Origin-Resource-Policy", "cross-origin"); // the cafe-front origin may embed it
  return new Response(object.body, { headers });
}

function ascii(bytes, start, end) {
  return String.fromCharCode(...bytes.slice(start, end));
}
