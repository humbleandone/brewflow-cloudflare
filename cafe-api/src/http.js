// Small response helpers so every route answers in the same shape.

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
};

export function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { ...SECURITY_HEADERS, ...headers } });
}

/** Client-facing error: a short message, never a stack trace, SQL or internal id. */
export function jsonError(message, status) {
  return json({ error: message }, status);
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Parse a JSON body with a size limit and a content-type check. */
export async function readJson(request, { maxBytes = 8_192 } = {}) {
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) {
    throw new HttpError(415, "Content-Type нь application/json байх ёстой");
  }
  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(413, "Хүсэлт хэт том");
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not an object");
    return value;
  } catch {
    throw new HttpError(400, "JSON буруу байна");
  }
}

/** Trimmed text with a length limit, or an HttpError naming the field. */
export function text(value, field, { min = 0, max }) {
  if (value === undefined || value === null) value = "";
  if (typeof value !== "string") throw new HttpError(400, `${field} текст байх ёстой`);
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length < min) throw new HttpError(400, `${field} хоосон байна`);
  if (trimmed.length > max) throw new HttpError(400, `${field} ${max} тэмдэгтээс урт байна`);
  return trimmed;
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
