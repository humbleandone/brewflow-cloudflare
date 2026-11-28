// The one adapter between screens and cafe-api. Only this file knows paths, headers and
// error shapes; screens call these functions.
import { apiURL } from "./config.js";

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const TOKEN_KEY = "brewflow.staffToken";
export const staffToken = {
  get: () => sessionStorage.getItem(TOKEN_KEY) ?? "",
  set: (token) => sessionStorage.setItem(TOKEN_KEY, token),
  clear: () => sessionStorage.removeItem(TOKEN_KEY),
};
const staff = () => ({ Authorization: `Bearer ${staffToken.get()}` });

async function request(path, { headers, ...options } = {}) {
  let response;
  try {
    response = await fetch(apiURL(path), { ...options, mode: "cors", headers: { Accept: "application/json", ...headers } });
  } catch {
    throw new ApiError(0, "Сервертэй холбогдож чадсангүй");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, body?.error ?? `HTTP ${response.status}`);
  return body;
}

const jsonBody = (method, data, headers = {}) => ({
  method, headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(data),
});

// Customer
export const getMenu = () => request("/api/menu");
export const getSettings = () => request("/api/settings");
export const getOrder = (id) => request(`/api/orders/${encodeURIComponent(id)}`);
/** The same idempotency key for retries of one submit: a double click creates ONE order. */
export const createOrder = (order, idempotencyKey) =>
  request("/api/orders", jsonBody("POST", order, { "Idempotency-Key": idempotencyKey }));

// Staff
export const listOrders = (status = "active") => request(`/api/orders?status=${status}`, { headers: staff() });
export const advanceOrder = (id, expectedStatus) =>
  request(`/api/orders/${encodeURIComponent(id)}/status`, jsonBody("PATCH", { expectedStatus }, staff()));
export const liveTicket = () => request("/api/live/ticket", { headers: staff() });
export const saveSettings = (settings) => request("/api/settings", jsonBody("PUT", settings, staff()));
export const uploadPhoto = (itemId, file) =>
  request(`/api/menu/${itemId}/image`, { method: "PUT", headers: { "Content-Type": file.type, ...staff() }, body: file });

export const photoURL = (item) =>
  item.imageKey ? apiURL(`/api/media/${encodeURIComponent(item.imageKey)}`) : `/assets/cup-${item.category}.svg`;
