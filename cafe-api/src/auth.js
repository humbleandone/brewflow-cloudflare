// Staff routes (kitchen queue, status changes, photo upload, settings) need a bearer
// token kept as a Worker secret. The browser cannot add headers to a WebSocket, so the
// kitchen first asks for a 60-second signed ticket and puts that in the socket URL.
import { HttpError } from "./http.js";

export async function requireStaff(request, env) {
  const expected = env.STAFF_TOKEN;
  if (!expected) throw new HttpError(500, "Сервер тохируулагдаагүй"); // fail closed
  const header = request.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!(await sameDigest(token, expected))) throw new HttpError(401, "Ажилтны токен буруу");
}

const TICKET_SECONDS = 60;

/** "<expiry>.<HMAC(expiry)>" — no storage needed, cannot be forged without STAFF_TOKEN. */
export async function issueTicket(env, now = Date.now()) {
  const expires = Math.floor(now / 1000) + TICKET_SECONDS;
  return { ticket: `${expires}.${await sign(env, `kitchen:${expires}`)}`, expiresIn: TICKET_SECONDS };
}

export async function verifyTicket(ticket, env, now = Date.now()) {
  if (!env.STAFF_TOKEN || typeof ticket !== "string") return false;
  const match = /^(\d{10})\.([A-Za-z0-9_-]{43})$/.exec(ticket);
  if (!match) return false;
  const expires = Number(match[1]);
  const seconds = now / 1000;
  if (expires < seconds || expires > seconds + TICKET_SECONDS + 5) return false;
  return sameDigest(match[2], await sign(env, `kitchen:${expires}`));
}

async function sign(env, message) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(env.STAFF_TOKEN), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
  return btoa(String.fromCharCode(...mac)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Compare digests so the time taken does not reveal how many characters matched.
async function sameDigest(a, b) {
  const [da, db] = await Promise.all([digest(a), digest(b)]);
  let difference = 0;
  for (let i = 0; i < da.length; i++) difference |= da[i] ^ db[i];
  return difference === 0;
}

async function digest(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}
