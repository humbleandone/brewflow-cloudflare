// Put a real screenshot inside a browser window frame that shows the page's real URL.
//   node frame.mjs <in.jpg> <out-name> <url>
import puppeteer from "puppeteer-core";
import { readFileSync } from "node:fs";
const [input, name, url, mode] = process.argv.slice(2);
const phone = mode === "phone";
const dir = new URL("../screenshots/", import.meta.url).pathname;
const data = readFileSync(`${dir}${input}`).toString("base64");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const [scheme, rest] = url.split("://");
const html = `<!doctype html><meta charset="utf-8"><style>
  body { margin: 0; padding: 16px; background: #e9e4dd; font: 13px -apple-system, sans-serif; }
  .win { width: 1280px; border-radius: 10px; overflow: hidden; box-shadow: 0 10px 30px rgb(0 0 0 / .22); background: #fff; }
  .bar { display: flex; align-items: center; gap: 10px; padding: 9px 12px; background: #ebe7e2; border-bottom: 1px solid #d8d2ca; }
  .bar i { width: 12px; height: 12px; border-radius: 50%; display: inline-block; }
  .url { flex: 1; background: #fff; border-radius: 7px; padding: 5px 12px; color: #222; margin-left: 10px; }
  .url b { color: #1a7f37; font-weight: 500; } .url span { color: #888; }
  img { display: block; width: 1280px; }
  .phone { width: 390px; border: 12px solid #1f1a17; border-radius: 44px; overflow: hidden; box-shadow: 0 14px 34px rgb(0 0 0 / .3); background: #fff; }
  .phone .url { margin: 0; font-size: 11px; text-align: center; }
  .phone .bar { padding: 22px 10px 8px; }
  .phone img { width: 390px; }
</style><div class="${phone ? "phone" : "win"}"><div class="bar">${phone ? "" : '<i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i>'}
<div class="url">🔒 <span>${scheme}://</span>${esc(rest)}</div></div><img src="data:image/jpeg;base64,${data}"></div>`;
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new" });
const page = await browser.newPage();
await page.setViewport({ width: phone ? 450 : 1312, height: 400, deviceScaleFactor: 2 });
await page.setContent(html, { waitUntil: "load" });
const box = await (await page.$(phone ? ".phone" : ".win")).boundingBox();
await page.screenshot({ path: `${dir}${name}.jpg`, type: "jpeg", quality: 88, clip: { x: 0, y: 0, width: box.width + 32, height: box.height + 32 } });
await browser.close();
console.log("✓", name);
