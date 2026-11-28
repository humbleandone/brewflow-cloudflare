// KV: display settings the customer screen reads on every visit. Read-mostly data with
// no queries — exactly what KV is for. A write can take up to ~60 s to reach every
// Cloudflare location, so orders, statuses and counters never live here (they are in D1).
import { json, readJson, text, HttpError } from "./http.js";
import { announce } from "./live.js";

const KEY = "display";

export const DEFAULT_SETTINGS = Object.freeze({
  cafeName: "BrewFlow",
  tagline: "Захиалаад, бэлэн болохыг шууд хар",
  hours: "08:00 – 20:00",
  announcement: "",
  accepting: true,
});

export async function getSettings(env) {
  const stored = await env.SETTINGS.get(KEY, { type: "json" });
  return { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
}

export async function readSettings(env) {
  return json(await getSettings(env));
}

export async function writeSettings(request, env, ctx) {
  const body = await readJson(request);
  if (typeof body.accepting !== "boolean") throw new HttpError(400, "accepting true/false байх ёстой");
  const settings = {
    cafeName: text(body.cafeName, "Нэр", { min: 1, max: 40 }),
    tagline: text(body.tagline, "Уриа", { max: 80 }),
    hours: text(body.hours, "Цагийн хуваарь", { min: 1, max: 40 }),
    announcement: text(body.announcement, "Зарлал", { max: 160 }),
    accepting: body.accepting,
  };
  await env.SETTINGS.put(KEY, JSON.stringify(settings), {
    metadata: { updatedAt: new Date().toISOString() },
  });
  ctx.waitUntil(announce(env, { type: "settings", settings }));
  return json(settings);
}
