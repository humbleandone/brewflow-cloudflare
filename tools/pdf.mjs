// report/*.html → PDF (A4) with Chrome. Run: node tools/pdf.mjs report/report.html Lab7_Т.Билэгсайхан.pdf
import puppeteer from "puppeteer-core";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const [input = "report/report.html", output = "Lab7_Т.Билэгсайхан.pdf"] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--allow-file-access-from-files"] });
const page = await browser.newPage();
await page.goto(pathToFileURL(resolve(ROOT, input)).href, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
const out = resolve(ROOT, output);
await page.pdf({ path: out, format: "A4", printBackground: true, preferCSSPageSize: true });
await browser.close();
console.log("OK", out);
