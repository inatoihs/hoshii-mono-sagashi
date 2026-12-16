// しぼりこみ画面で、いちばん下の品まで見えて押せるかを iPhone の画面で確かめる（GitHub Actions で動かす）。
// 元のページ（/）と北海道版（/hokkaido/）の両方を、Chromium と WebKit（Safari のエンジン）で試す。
// BASE を渡すと公開中のページで試す。結果は narrowtest-out.json と shots/narrow-*.png に書く。
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium, webkit, devices } from "playwright";
const root = process.env.ROOT || path.resolve(new URL("../..", import.meta.url).pathname);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mp3": "audio/mpeg", ".json": "application/json" };
const srv = http.createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html";
  try { const b = await fs.readFile(path.join(root, p)); res.writeHead(200, { "content-type": types[path.extname(p)] || "application/octet-stream" }); res.end(b); }
  catch (e) { res.writeHead(404); res.end(); }
}).listen(8124);
const base = process.env.BASE || "http://localhost:8124/";
const shots = root + "/hokkaido/tools/shots/"; await fs.mkdir(shots, { recursive: true });
const out = { base, results: [] };

for (const [bname, bt] of [["chromium", chromium], ["webkit", webkit]]) {
  const browser = await bt.launch();
  for (const sub of ["", "hokkaido/"]) {
    const tag = `${bname} ${sub || "original"}`;
    const R = { tag, ok: false, notes: [] };
    try {
      const ctx = await browser.newContext({ ...devices["iPhone 13"] });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => R.notes.push("pageerror: " + e.message));
      await page.goto(base + sub + "?nt=" + Date.now(), { waitUntil: "load" });
      await page.waitForTimeout(1500);
      const screen = () => page.evaluate(() => (document.querySelector(".screen.on") || {}).id);
      await page.evaluate(() => { const w = document.querySelector(".whob[data-who='']"); if (w && w.offsetParent) w.click(); });
      await page.waitForTimeout(400);
      await page.evaluate(() => document.getElementById("btnStart").click()); await page.waitForTimeout(1600);
      // heart every card so the narrowing screen surely comes
      for (let r = 1; r <= 25 && (await screen()) === "sRound"; r++) {
        await page.evaluate(() => document.querySelectorAll("#grid .card").forEach((c) => c.click()));
        await page.waitForTimeout(500);
        await page.evaluate(() => document.getElementById("btnNext").click()); await page.waitForTimeout(1300);
        const btnD = await page.evaluate(() => { const b = document.getElementById("btnDecide"); return b && b.offsetParent ? 1 : 0; });
        if (r >= 6 && btnD) { await page.evaluate(() => document.getElementById("btnDecide").click()); await page.waitForTimeout(1500); }
      }
      R.screen = await screen();
      if (R.screen !== "sNarrow") { R.notes.push("no narrow screen"); out.results.push(R); await ctx.close(); continue; }
      await page.waitForTimeout(1500); // let the entry animations finish
      // scroll to the very bottom, as a person would
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(600);
      const m = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll("#ngrid .card"));
        const foot = document.getElementById("nfoot").getBoundingClientRect();
        const vh = window.innerHeight;
        return {
          vh, n: cards.length, footTop: Math.round(foot.top), footBottom: Math.round(foot.bottom),
          cards: cards.map((c) => { const r = c.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
            const hit = document.elementFromPoint(x, Math.min(y, vh - 1)); return { top: Math.round(r.top), bottom: Math.round(r.bottom), hitSelf: !!(hit && c.contains(hit)) }; }),
        };
      });
      R.m = { vh: m.vh, n: m.n, footTop: m.footTop, footBottom: m.footBottom, last: m.cards[m.cards.length - 1] };
      const footAtBottom = Math.abs(m.footBottom - m.vh) <= 2;
      const allClear = m.cards.every((c) => c.bottom <= m.footTop && c.hitSelf);
      if (!footAtBottom) R.notes.push("button bar is not at the bottom of the screen");
      if (!allClear) R.notes.push("a card is under the button bar: " + JSON.stringify(m.cards.filter((c) => !(c.bottom <= m.footTop && c.hitSelf))));
      // tap the last card for real (a touch at its centre) and check it got selected
      const last = page.locator("#ngrid .card").last();
      await last.tap(); await page.waitForTimeout(400);
      R.lastSelected = await last.evaluate((e) => e.classList.contains("sel"));
      if (!R.lastSelected) R.notes.push("tapping the last card did not select it");
      await page.screenshot({ path: shots + `narrow-${bname}-${sub ? "hokkaido" : "original"}.png` });
      R.ok = footAtBottom && allClear && R.lastSelected;
      await ctx.close();
    } catch (e) { R.notes.push("test: " + e.message.split("\n")[0]); }
    out.results.push(R);
  }
  await browser.close();
}
srv.close();
out.allOk = out.results.every((r) => r.ok);
await fs.writeFile(root + "/hokkaido/tools/" + (process.env.OUT || "narrowtest-out.json"), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
