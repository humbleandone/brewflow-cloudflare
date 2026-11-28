// `wrangler d1 execute --json` output (stdin) → aligned text table + meta line.
let s = "";
for await (const c of process.stdin) s += c;
const [{ results, meta }] = JSON.parse(s.slice(s.indexOf("[")));
const cols = Object.keys(results[0] ?? {});
const width = (str) => [...String(str)].length;
const w = cols.map((c) => Math.max(width(c), ...results.map((r) => width(r[c] ?? "NULL"))));
const line = (cells) => "│ " + cells.map((v, i) => String(v) + " ".repeat(w[i] - width(v))).join(" │ ") + " │";
console.log(line(cols));
console.log("├─" + w.map((n) => "─".repeat(n)).join("─┼─") + "─┤");
for (const r of results) console.log(line(cols.map((c) => r[c] ?? "NULL")));
console.log(`\n${results.length} rows · served_by_region=${meta.served_by_region} colo=${meta.served_by_colo} · sql ${meta.duration.toFixed(2)} ms · rows_read=${meta.rows_read}`);
