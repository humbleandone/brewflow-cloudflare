// Real command output → terminal-style screenshot for the report.
//   some-command 2>&1 | node term.mjs <name> "<title>" "<command shown>"
// The text is the actual captured output (ANSI colours stripped); nothing is typed by hand.
import puppeteer from "puppeteer-core";

const [name, title = "", command = ""] = process.argv.slice(2);
let raw = "";
for await (const chunk of process.stdin) raw += chunk;
const text = raw.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trimEnd();
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const colour = (line) => esc(line)
  .replace(/(✓|✅|\bpassed\b|\bPASS\b|Success|\bsuccess\b|\b200 OK\b|\b201\b|\b204\b|101 Switching Protocols)/g, '<b class="ok">$1</b>')
  .replace(/(✗|\bFAIL\b|\bfailed\b|\bError\b|\b403\b|\b401\b|\b409\b|\b415\b)/g, '<b class="bad">$1</b>')
  .replace(/^(\s*(?:Access-Control-[\w-]+|Vary|Content-Type|ETag|Cache-Control):)/i, '<b class="key">$1</b>');

const html = `<!doctype html><meta charset="utf-8"><style>
  body { margin: 0; padding: 18px; background: #e9e4dd; font: 13px/1.5 Menlo, ui-monospace, monospace; }
  .win { background: #1e1b18; color: #e8e2da; border-radius: 10px; box-shadow: 0 10px 30px rgb(0 0 0 / .25); overflow: hidden; width: 1000px; }
  .bar { background: #2d2925; padding: 9px 14px; display: flex; gap: 8px; align-items: center; color: #b5aca2; font: 12px -apple-system, sans-serif; }
  .bar i { width: 12px; height: 12px; border-radius: 50%; display: inline-block; }
  pre { margin: 0; padding: 14px 18px 18px; white-space: pre-wrap; word-break: break-all; }
  .cmd { color: #f2b56b; } .ok { color: #7fd3a0; font-weight: 400; } .bad { color: #ff8a7a; font-weight: 400; } .key { color: #8cc4ff; font-weight: 400; }
</style><div class="win"><div class="bar"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i>&nbsp; ${esc(title)}</div>
<pre>${command ? `<span class="cmd">$ ${esc(command)}</span>\n` : ""}${text.split("\n").map(colour).join("\n")}</pre></div>`;

const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new" });
const page = await browser.newPage();
await page.setViewport({ width: 1036, height: 200, deviceScaleFactor: 2 });
await page.setContent(html);
const box = await (await page.$(".win")).boundingBox();
await page.screenshot({ path: new URL(`../screenshots/${name}.jpg`, import.meta.url).pathname, type: "jpeg", quality: 90,
  clip: { x: 0, y: 0, width: box.width + 36, height: box.height + 36 } });
await browser.close();
console.log("✓", name);
