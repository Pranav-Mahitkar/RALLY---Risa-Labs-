// Dev helper: screenshot pages with headless Chrome. node scripts/shot.mjs /path out.png [width] [height]
import { chromium } from "playwright-core";
const [, , route = "/", out = "screenshots/shot.png", w = "1440", h = "900", full = "1"] = process.argv;
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1 });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`http://localhost:3000${route}`, { waitUntil: "networkidle", timeout: 90000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: out, fullPage: full === "1" });
if (errors.length) console.log("CONSOLE ERRORS:\n" + errors.slice(0, 10).join("\n"));
await browser.close();
