// Opens the real page in a real browser, plays it, and saves pictures to test/out.
import { chromium } from "/opt/node-tools/node_modules/playwright/index.mjs";
import { mkdirSync } from "node:fs";
const base = process.env.BASE || "http://localhost:8731/play.html";
mkdirSync(new URL("./out/", import.meta.url), { recursive: true });
const out = new URL("./out/", import.meta.url).pathname;
const errs = [];
const b = await chromium.launch({ args: ["--no-sandbox", "--use-gl=swiftshader"] });
async function page(size) {
  const ctx = await b.newContext({ viewport: size, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  p.on("console", m => { if (m.type() === "error") errs.push("console: " + m.text()); });
  p.on("pageerror", e => errs.push("page: " + e.message));
  return p;
}
const shot = (p, n) => p.screenshot({ path: out + n + ".jpg", quality: 72, type: "jpeg" });

// desktop
let p = await page({ width: 1360, height: 820 });
await p.goto(base, { waitUntil: "networkidle" });
await p.waitForTimeout(2500);
await shot(p, "1-title");
await p.getByText("Learn the instruments first").click();
await p.waitForTimeout(900); await shot(p, "2-shift1");
for (let i = 0; i < 3; i++) {
  const sl = p.locator("input[type=range]").first();
  if (await sl.count()) { await sl.focus(); for (let k = 0; k < 30; k++) await p.keyboard.press("ArrowRight"); }
  const btn = p.locator(".bottom button", { hasText: /Let one case|spreads|first$/ }).first();
  if (await btn.count()) for (let k = 0; k < 6; k++) await btn.click({ timeout: 2000 }).catch(() => {});
  await p.waitForTimeout(500);
  await shot(p, `3-shift${i + 1}`);
  const next = p.getByRole("button", { name: /^Next$|Take the chair/ });
  if (await next.isEnabled()) await next.click(); else { await p.getByText("Skip to the room").click(); break; }
  await p.waitForTimeout(700);
}
await p.goto(base, { waitUntil: "networkidle" }); await p.waitForTimeout(1800);
await p.getByRole("button", { name: "Take the chair" }).click();
await p.waitForTimeout(1200); await shot(p, "4-room-start");
// dismiss the opening memo and run a while
for (let i = 0; i < 9; i++) {
  const btn = p.locator(".sheet .row button").first();
  if (await btn.count()) { await shot(p, `5-memo-${i}`); await btn.click(); }
  await p.waitForTimeout(2600);
}
await shot(p, "6-room-running");
const state = await p.evaluate(() => { const g = window.__game; return { day: g.st.day, inf: g.st.tally.infections, cases: g.st.tally.cases, deaths: g.st.tally.deaths, fps: g.st.log.length }; });
console.log("after running:", state);
// hover a district
await p.mouse.move(700, 430); await p.waitForTimeout(400); await shot(p, "7-hover");
// jump to the inquiry
await p.evaluate(() => { const g = window.__game; g.speed = 4; for (let i = 0; i < 520 && g.st.day < 730; i++) {} });
await p.evaluate(async () => { const g = window.__game; while (g.st.day < 729) { (await import("./js/engine.js")).step(g.st); } });
await p.waitForTimeout(3500);
const sheet = p.locator(".sheet .row button").first();
if (await sheet.count()) await sheet.click();
await p.waitForTimeout(4000);
await shot(p, "8-inquiry");
console.log("inquiry visible:", await p.locator(".inq h2").count() > 0, await p.locator(".inq").innerText().catch(() => "").then(t => t.slice(0, 300)));
await p.evaluate(() => scrollTo(0, 900)); await p.waitForTimeout(2500); await shot(p, "9-inquiry-2");

// phone
const m = await page({ width: 390, height: 844 });
await m.goto(base, { waitUntil: "networkidle" }); await m.waitForTimeout(2200);
await shot(m, "10-phone-title");
await m.getByRole("button", { name: "Take the chair" }).click(); await m.waitForTimeout(1500);
const mb = m.locator(".sheet .row button").first(); if (await mb.count()) await mb.click();
await m.waitForTimeout(3000); await shot(m, "11-phone-room");
await m.goto(base, { waitUntil: "networkidle" }); await m.waitForTimeout(1500);
await m.getByText("Learn the instruments first").click(); await m.waitForTimeout(900);
await shot(m, "12-phone-shift");
console.log(errs.length ? "ERRORS:\n" + errs.slice(0, 14).join("\n") : "no console errors");
await b.close();
