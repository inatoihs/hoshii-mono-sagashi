// 北海道みやげ版をブラウザで通しで遊んで確かめる（LIVE_URL を渡すと公開中のページで確かめる）（GitHub Actions で動かす）。結果は playtest-out.json と shots/ に書く。
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
const root = process.env.ROOT || path.resolve(new URL("../..", import.meta.url).pathname);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mp3": "audio/mpeg", ".json": "application/json" };
const srv = http.createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html";
  try { const b = await fs.readFile(path.join(root, p)); res.writeHead(200, { "content-type": types[path.extname(p)] || "application/octet-stream" }); res.end(b); }
  catch (e) { res.writeHead(404); res.end(); }
}).listen(8123);
const shots = root + "/hokkaido/tools/shots/"; await fs.mkdir(shots, { recursive: true });
const out = { errors: [], badImgs: new Set(), steps: [] };
const browser = await chromium.launch();
for (const run of [1, 2]) try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  page.on("pageerror", (e) => out.errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") out.errors.push("console: " + m.text()); });
  await page.goto(process.env.LIVE_URL || "http://localhost:8123/hokkaido/", { waitUntil: "load" });
  await page.waitForTimeout(1500);
  const screen = () => page.evaluate(() => (document.querySelector(".screen.on") || {}).id);
  const imgsBad = () => page.evaluate(() => Array.from(document.querySelectorAll(".screen.on img")).filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.src));
  if (run === 1) await page.screenshot({ path: shots + "1-start.png" });
  out.steps.push(run + " start: " + (await page.textContent("#count")));
  await page.evaluate(() => document.getElementById("btnStart").click()); await page.waitForTimeout(1600);
  for (let r = 1; r <= 20 && (await screen()) === "sRound"; r++) {
    const cards = await page.$$("#grid .card");
    for (let i = 0; i < cards.length; i++) if ((i + r + run) % 3 === 0) await cards[i].evaluate((e) => e.click());
    await page.waitForTimeout(1200);
    (await imgsBad()).forEach((s) => out.badImgs.add(s));
    if (run === 1 && (r === 1 || r === 3 || r === 6)) await page.screenshot({ path: shots + `2-round${r}.png` });
    out.steps.push(`${run} round ${r}: ${cards.length} cards`);
    await page.evaluate(() => document.getElementById("btnNext").click()); await page.waitForTimeout(1600);
  }
  for (let n = 0; n < 30 && (await screen()) === "sNarrow"; n++) {
    const cards = await page.$$("#ngrid .card"); await cards[0].evaluate((e) => e.click()); if (cards[1]) await cards[1].evaluate((e) => e.click());
    if (run === 1 && n === 0) await page.screenshot({ path: shots + "3-narrow.png" });
    out.steps.push(`${run} narrow ${n}: ${cards.length}`);
    await page.evaluate(() => document.getElementById("btnNarrowOk").click()); await page.waitForTimeout(1000);
  }
  for (let d = 0; d < 60 && (await screen()) === "sDuel"; d++) {
    if (run === 1 && d === 1) await page.screenshot({ path: shots + "4-duel.png" });
    const c = await page.$$("#duel .dcard"); if (!c.length) break;
    await c[d % c.length].evaluate((e) => (e.querySelector(".pick, button") || e).click()); await page.waitForTimeout(900);
  }
  await page.waitForTimeout(6000);
  out.steps.push(run + " end screen: " + (await screen()));
  (await imgsBad()).forEach((s) => out.badImgs.add(s));
  if (run === 1) await page.screenshot({ path: shots + "5-result.png", fullPage: true });
  out.steps.push(run + " result names: " + (await page.evaluate(() => Array.from(document.querySelectorAll("#sResult .name, #sResult .rname, #sResult h3")).map((e) => e.textContent).slice(0, 8).join(" / "))));
  await page.close();
} catch (e) { out.errors.push("test: " + e.message.split("\n")[0]); }

await browser.close(); srv.close();
out.badImgs = [...out.badImgs];
await fs.writeFile(root + "/hokkaido/tools/playtest-out.json", JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
