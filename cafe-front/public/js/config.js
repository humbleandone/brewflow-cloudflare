// Normalizes the public API origin once, so no component builds URLs by hand.
const base = globalThis.BREWFLOW_CONFIG?.apiBaseUrl;
if (!base) throw new Error(`runtime-config.js: ${location.origin} хаягт API тохируулаагүй`);

export const API_ORIGIN = new URL(base).origin;
export const apiURL = (path) => new URL(path, API_ORIGIN).toString();
export const wsURL = (path) => apiURL(path).replace(/^http/, "ws");
