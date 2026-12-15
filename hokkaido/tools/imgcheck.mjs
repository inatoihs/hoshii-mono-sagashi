// hokkaido/data/items.json の画像が、公開ページから読み込めるかを確かめる（GitHub Actions で動かす）。
import fs from "node:fs/promises";
const UA = "hoshii-mono-sagashi-checker/1.0 (+https://github.com/inatoihs/hoshii-mono-sagashi)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const items = JSON.parse(await fs.readFile(new URL("../data/items.json", import.meta.url), "utf8")).items;
const robots = {}, last = {}, out = {};
function robotsAllows(txt, path) {
  const lines = txt.split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
  let groups = [], cur = null, lastWasUA = false;
  for (const l of lines) {
    const m = l.match(/^([A-Za-z-]+)\s*:\s*(.*)$/); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === "user-agent") { if (!lastWasUA) { cur = { ua: [], rules: [] }; groups.push(cur); } cur.ua.push(v.toLowerCase()); lastWasUA = true; continue; }
    lastWasUA = false; if (!cur) continue;
    if (k === "allow" || k === "disallow") cur.rules.push({ allow: k === "allow", p: v });
  }
  const mine = groups.filter((g) => g.ua.some((u) => u.includes("hoshii")));
  const use = mine.length ? mine : groups.filter((g) => g.ua.includes("*"));
  let best = null;
  for (const g of use) for (const r of g.rules) {
    if (!r.p) continue;
    const re = new RegExp("^" + r.p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    if (re.test(path) && (!best || r.p.length > best.p.length || (r.p.length === best.p.length && r.allow))) best = r;
  }
  return !best || best.allow;
}
for (const it of items) {
  const u = new URL(it.img);
  if (!(u.origin in robots)) {
    try { const r = await fetch(u.origin + "/robots.txt", { headers: { "user-agent": UA } }); robots[u.origin] = r.ok ? await r.text() : ""; } catch (e) { robots[u.origin] = ""; }
  }
  if (!robotsAllows(robots[u.origin], u.pathname + u.search)) { out[it.id] = { ok: false, why: "robots" }; continue; }
  const w = 700 - (Date.now() - (last[u.host] || 0)); if (w > 0) await sleep(w);
  last[u.host] = Date.now();
  try {
    const r = await fetch(it.img, { headers: { "user-agent": UA, referer: "https://inatoihs.github.io/hoshii-mono-sagashi/hokkaido/" }, signal: AbortSignal.timeout(20000) });
    const b = await r.arrayBuffer();
    out[it.id] = { ok: r.ok && /^image\//.test(r.headers.get("content-type") || ""), status: r.status, type: r.headers.get("content-type"), bytes: b.byteLength };
  } catch (e) { out[it.id] = { ok: false, why: String(e && e.name) }; }
}
await fs.writeFile(new URL("./imgcheck-out.json", import.meta.url), JSON.stringify({ at: new Date().toISOString(), out }, null, 1));
console.log(Object.values(out).filter((x) => x.ok).length, "/", items.length, "ok");
