// evidence/<prefix>-ws-frames.json (recorded by Chrome over CDP in shots.mjs) → readable log text.
import { readFileSync } from "node:fs";
const prefix = process.argv[2] ?? "local";
const { frames } = JSON.parse(readFileSync(new URL(`../evidence/${prefix}-ws-frames.json`, import.meta.url), "utf8"));
for (const f of frames) {
  const ms = String(f.ms).padStart(6) + " ms";
  if (f.dir === "open") { console.log(`${ms}  ── WebSocket нээгдэв: ${f.data}`); continue; }
  const d = f.data;
  const body = d.type === "order" ? `{type:"order", #${d.order.number} ${d.order.itemName}×${d.order.qty}, status:"${d.order.status}"}`
    : d.type === "settings" ? `{type:"settings", accepting:${d.settings.accepting}, cafeName:"${d.settings.cafeName}"}`
    : JSON.stringify(d);
  console.log(`${ms}  ${f.dir} ${body}`);
}
