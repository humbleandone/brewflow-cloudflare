// Drink illustrations → photos/*.webp (800×600) for uploading to R2 through the admin page.
// Drawn as SVG and rasterized by Chrome, so the repo has no third-party photos.
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = new URL("../photos/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const defs = (a, b) => `<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>
  <radialGradient id="shade" cx=".5" cy=".45" r=".6"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></radialGradient>
  <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter>
</defs><rect width="800" height="600" fill="url(#bg)"/>`;

// Top-down cup on a saucer.
const topCup = ({ bg, liquid, crema, art }) => `${defs(...bg)}
  <ellipse cx="410" cy="318" rx="250" ry="250" fill="#000" opacity=".18" filter="url(#soft)"/>
  <circle cx="400" cy="300" r="240" fill="#fbf7f2"/><circle cx="400" cy="300" r="240" fill="url(#shade)"/>
  <circle cx="400" cy="300" r="196" fill="#ece4da"/>
  <path d="M590 270 h70 a40 40 0 0 1 0 80 h-70" fill="none" stroke="#fbf7f2" stroke-width="34" stroke-linecap="round"/>
  <circle cx="400" cy="300" r="165" fill="#fffdfa"/><circle cx="400" cy="300" r="150" fill="${crema}"/>
  <circle cx="400" cy="300" r="138" fill="${liquid}"/>${art}
  <ellipse cx="330" cy="215" rx="40" ry="14" fill="#fff" opacity=".22" transform="rotate(-35 330 215)"/>
  <path d="M150 470 l70 -40" stroke="#c9a77f" stroke-width="12" stroke-linecap="round"/>`;

const heart = `<path d="M400 390 C330 340 300 300 320 262 C338 228 382 232 400 268 C418 232 462 228 480 262 C500 300 470 340 400 390Z" fill="#f6ead9"/>
  <path d="M400 380 C350 342 330 310 344 282 C356 258 386 262 400 290 C414 262 444 258 456 282 C470 310 450 342 400 380Z" fill="${"#c69466"}" opacity=".55"/>
  <path d="M400 372 C362 342 350 318 360 298 C370 280 390 284 400 306 C410 284 430 280 440 298 C450 318 438 342 400 372Z" fill="#f6ead9"/>`;
const foam = `<circle cx="400" cy="300" r="128" fill="#efe1cd"/>` +
  Array.from({ length: 70 }, (_, i) => { const a = i * 2.39996, r = 8 + 110 * Math.sqrt(i / 70); return `<circle cx="${400 + r * Math.cos(a)}" cy="${300 + r * Math.sin(a)}" r="${3 + (i % 3)}" fill="#7a4a2a" opacity=".55"/>`; }).join("");
const crema = `<circle cx="400" cy="300" r="120" fill="none" stroke="#a8693d" stroke-width="10" opacity=".55"/><circle cx="372" cy="270" r="22" fill="#8b5530" opacity=".5"/>`;

// Side view glass.
const glass = ({ bg, layers, top, ice, straw, cream }) => `${defs(...bg)}
  <ellipse cx="400" cy="548" rx="170" ry="26" fill="#000" opacity=".2" filter="url(#soft)"/>
  <clipPath id="g"><path d="M270 120 h260 l-26 410 a20 20 0 0 1 -20 18 h-168 a20 20 0 0 1 -20 -18z"/></clipPath>
  <g clip-path="url(#g)">
    <rect x="250" y="100" width="300" height="460" fill="#ffffff" opacity=".35"/>
    ${layers.map(([y, c]) => `<rect x="250" y="${y}" width="300" height="${560 - y}" fill="${c}"/>`).join("")}
    ${ice ? [[300, 190, 15], [400, 215, -12], [340, 270, 25], [440, 300, 8], [310, 350, -20]].map(([x, y, r]) => `<rect x="${x}" y="${y}" width="74" height="74" rx="12" fill="#fff" opacity=".45" transform="rotate(${r} ${x + 37} ${y + 37})"/>`).join("") : ""}
    <rect x="290" y="120" width="26" height="430" fill="#fff" opacity=".28"/>
  </g>
  ${cream ? `<path d="M262 132 q20 -70 70 -60 q30 -50 80 -30 q50 -30 80 20 q40 10 42 70 z" fill="#fffaf2"/><path d="M330 90 q40 -20 70 0 q40 -20 70 10" fill="none" stroke="#f0e2cf" stroke-width="6"/>${top ?? ""}` : ""}
  <path d="M270 120 h260 l-26 410 a20 20 0 0 1 -20 18 h-168 a20 20 0 0 1 -20 -18z" fill="none" stroke="#fff" stroke-width="5" opacity=".8"/>
  ${straw ? `<path d="M440 40 l-30 300" stroke="${straw}" stroke-width="16" stroke-linecap="round"/>` : ""}`;

const DRINKS = {
  latte: topCup({ bg: ["#f3e3cf", "#e2c39f"], liquid: "#b07a4f", crema: "#9c6640", art: heart }),
  cappuccino: topCup({ bg: ["#e9b89a", "#c9805f"], liquid: "#9a643f", crema: "#86522f", art: foam }),
  americano: topCup({ bg: ["#c9d6e3", "#8ea5bd"], liquid: "#3e2416", crema: "#6b3f22", art: crema }),
  mocha: glass({ bg: ["#f2d0d4", "#d99aa3"], layers: [[150, "#c58b5c"], [260, "#7b4a2b"], [430, "#4a2a18"]], cream: true,
    top: `<path d="M330 80 l20 10 M380 60 l10 16 M430 70 l-6 18 M470 92 l-14 10" stroke="#5a3320" stroke-width="7" stroke-linecap="round"/>` }),
  iced: glass({ bg: ["#cfe8e4", "#86c2b8"], layers: [[150, "#c89a74"], [230, "#8a5634"], [470, "#5d3820"]], ice: true, straw: "#e4572e" }),
  matcha: glass({ bg: ["#e2ecd2", "#a9c48a"], layers: [[150, "#f4f1e6"], [300, "#9cc36b"], [420, "#6f9a43"]], ice: true, straw: "#2e7d4f" }),
};

const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const page = await browser.newPage();
await page.setViewport({ width: 800, height: 600 });
for (const [name, svg] of Object.entries(DRINKS)) {
  await page.setContent(`<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">${svg}</svg></body>`);
  await page.screenshot({ path: `${OUT}${name}.webp`, type: "webp", quality: 86 });
  console.log("✓", name);
}
await browser.close();
