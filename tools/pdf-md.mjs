// README.md → Lab7_Т.Билэгсайхан.pdf (A4), same plain style as the Lab6 report.
import puppeteer from "puppeteer-core";
import { marked } from "marked";
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "README.md");
const OUT = join(ROOT, "Lab7_Т.Билэгсайхан.pdf");

// "*caption*" + image → one <figure>, so a caption never lands on another page than its picture.
const body = marked.parse(readFileSync(SRC, "utf8"))
  .replace(/<p><em>([\s\S]*?)<\/em>\s*(<img[^>]*>)\s*<\/p>/g, "<figure><figcaption>$1</figcaption>$2</figure>");

const html = `<!doctype html><html lang="mn"><head><meta charset="utf-8">
<base href="${pathToFileURL(ROOT + "/").href}">
<style>
  @page { size: A4; margin: 16mm 15mm 16mm; }
  body { font: 10.5pt/1.5 "Helvetica Neue", Arial, sans-serif; color: #1a1a1a; }
  h1 { font-size: 19pt; margin: 0 0 6pt; color: #0040d4; }
  h2 { font-size: 14pt; margin: 14pt 0 5pt; break-after: avoid; }
  p, li { orphans: 3; widows: 3; }
  ul, ol { padding-left: 18pt; }
  table { border-collapse: collapse; width: 100%; margin: 6pt 0 10pt; font-size: 9.5pt; break-inside: avoid; }
  th, td { border: 0.5pt solid #c8ccd2; padding: 3pt 5pt; text-align: left; vertical-align: top; }
  th { background: #eef2fb; }
  code { font: 8.6pt/1.4 Menlo, monospace; background: #f3f4f6; padding: 0 2pt; border-radius: 2pt; }
  pre { background: #f6f7f9; border: 0.5pt solid #dde1e6; border-radius: 3pt; padding: 6pt 8pt; white-space: pre-wrap; break-inside: avoid; }
  pre code { background: none; padding: 0; font-size: 8.2pt; }
  p:has(+ pre), p:has(+ table) { break-after: avoid; }
  a { color: #0040d4; }
  figure { margin: 4pt 0 10pt; break-inside: avoid; }
  figure img { display: block; max-width: 100%; max-height: 92mm; margin: 0; border: 0.5pt solid #d0d0d0; }
  figcaption { font-style: italic; color: #555; margin-bottom: 3pt; font-size: 9.5pt; }
  .pair { display: flex; gap: 5mm; break-inside: avoid; }
  .pair figure { flex: 1; margin-bottom: 8pt; }
  .pair img { width: 100%; max-height: none; }
  .pair img.phone { width: auto; max-height: 110mm; }
</style></head><body>${body}</body></html>`;

const tmp = join(ROOT, ".report.tmp.html");
writeFileSync(tmp, html);
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--allow-file-access-from-files"] });
const page = await browser.newPage();
await page.goto(pathToFileURL(tmp).href, { waitUntil: "load" });
await page.pdf({ path: OUT, format: "A4", printBackground: true, preferCSSPageSize: true });
await browser.close();
(await import("node:fs")).unlinkSync(tmp);
console.log("OK", OUT);
