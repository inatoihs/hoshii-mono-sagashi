// 北海道土産版の確認用フェッチャー（GitHub Actions で動く）。
// seeds.txt の各行: URL [リンクをたどる正規表現] [たどる最大数]
// - robots.txt で禁止されたページは取らない
// - お店の利用規約にクロール・スクレイピング・自動収集の禁止があれば、その店は取らない
// - 1ホストあたり 1.5 秒に1回
// 取り出すもの: タイトル、og:image、JSON-LD の商品情報、税込価格らしき数字、売り切れ・終売の文言、画像の表示確認
import fs from "node:fs/promises";

const UA = "hoshii-mono-sagashi-checker/1.0 (+https://github.com/inatoihs/hoshii-mono-sagashi)";
const WAIT = 1500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lastHit = {};
const BAN = /(スクレイピング|スクレイプ|クローラ|クローリング|クロール|スパイダー|自動収集|データマイニング|scraping|crawl|spider|data ?mining)/i;

async function get(url, { head = false } = {}) {
  const host = new URL(url).host;
  const wait = (lastHit[host] || 0) + WAIT - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit[host] = Date.now();
  try {
    const r = await fetch(url, { method: head ? "GET" : "GET", headers: { "user-agent": UA, "accept-language": "ja" }, redirect: "follow", signal: AbortSignal.timeout(25000) });
    if (head) { const ct = r.headers.get("content-type") || ""; try { await r.body?.cancel(); } catch (e) {} return { ok: r.ok, status: r.status, url: r.url, ct }; }
    const buf = Buffer.from(await r.arrayBuffer());
    let txt = buf.toString("utf8");
    if (/charset=["']?(shift_jis|sjis|x-sjis|euc-jp)/i.test(txt.slice(0, 3000)) || /(shift_jis|euc-jp)/i.test(r.headers.get("content-type") || "")) {
      const enc = /euc/i.test(txt.slice(0, 3000) + (r.headers.get("content-type") || "")) ? "euc-jp" : "shift_jis";
      txt = new TextDecoder(enc).decode(buf);
    }
    return { ok: r.ok, status: r.status, url: r.url, body: txt };
  } catch (e) { return { ok: false, status: String(e.name || e), url }; }
}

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

const dec = (s) => String(s || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#039;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).trim();
const strip = (h) => dec(String(h || "").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
const meta = (h, p) => { const re = new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]*>`, "i"); const m = h.match(re); if (!m) return ""; const c = m[0].match(/content=["']([^"']*)["']/i); return c ? dec(c[1]) : ""; };

const hostInfo = {};
async function hostCheck(origin) {
  if (hostInfo[origin]) return hostInfo[origin];
  const info = { robots: "", terms: "", ban: "" };
  const rob = await get(origin + "/robots.txt");
  info.robotsTxt = rob.ok ? rob.body : "";
  info.robots = rob.ok ? "found" : "none_" + rob.status;
  const home = await get(origin + "/");
  if (home.ok && home.body) {
    const links = [...home.body.matchAll(/<a[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi)]
      .filter((m) => /(利用規約|ご利用規約|サイトご利用|ご利用ガイド|ご利用案内|規約|terms)/i.test(strip(m[2]) + " " + m[1]))
      .map((m) => { try { return new URL(dec(m[1]), home.url).href; } catch (e) { return null; } })
      .filter((u) => u && new URL(u).origin === new URL(home.url).origin);
    for (const u of [...new Set(links)].slice(0, 3)) {
      if (info.robotsTxt && !robotsAllows(info.robotsTxt, new URL(u).pathname + new URL(u).search)) continue;
      const t = await get(u);
      if (!t.ok) continue;
      const m = t.body.match(/<main[\s\S]*?<\/main>/i);
      const txt = strip(m ? m[0] : t.body);
      info.terms = u;
      const hit = txt.match(BAN);
      if (hit) { info.ban = txt.slice(Math.max(0, hit.index - 60), hit.index + 60); break; }
    }
  }
  hostInfo[origin] = info;
  return info;
}

function ldProducts(h) {
  const out = [];
  for (const m of h.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (o) => {
        if (!o || typeof o !== "object") return;
        if (Array.isArray(o)) return o.forEach(walk);
        const t = [].concat(o["@type"] || []);
        if (t.includes("Product")) {
          const offers = [].concat(o.offers || []).flatMap((x) => x && x.offers ? [].concat(x.offers) : [x]);
          out.push({ name: o.name, image: [].concat(o.image || [])[0], price: offers.map((x) => x && (x.price || x.lowPrice)).filter(Boolean)[0], avail: offers.map((x) => x && x.availability).filter(Boolean)[0] });
        }
        if (o["@graph"]) walk(o["@graph"]);
      };
      walk(JSON.parse(m[1].trim()));
    } catch (e) {}
  }
  return out;
}

function pageInfo(url, h) {
  const text = strip(h);
  const prices = [...text.matchAll(/([0-9]{1,2},?[0-9]{3})\s*円\s*[（(]?\s*税込|税込\s*[：:]?\s*[￥¥]?\s*([0-9]{1,2},?[0-9]{3})|[￥¥]\s*([0-9]{1,2},?[0-9]{3})\s*[（(]?\s*税込|([0-9]{1,2},?[0-9]{3})円/g)]
    .map((m) => Number((m[1] || m[2] || m[3] || m[4]).replace(",", ""))).slice(0, 8);
  const soldout = (text.match(/(売り切れ|売切れ|品切れ|SOLD ?OUT|在庫切れ|在庫がありません|販売終了|販売を終了|終売|取り扱いを終了|入荷待ち|再入荷)/gi) || []).slice(0, 5);
  const imgs = [...h.matchAll(/<img[^>]+>/gi)].map((m) => {
    const tag = m[0];
    const src = (tag.match(/\s(?:data-src|data-original|src)=["']([^"']+)["']/i) || [])[1];
    const alt = (tag.match(/\salt=["']([^"']*)["']/i) || [])[1];
    if (!src || /^data:/.test(src)) return null;
    try { return { src: new URL(dec(src), url).href, alt: dec(alt || "") }; } catch (e) { return null; }
  }).filter(Boolean).slice(0, 80);
  const h1 = strip((h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || "");
  const h2s = [...h.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi)].map((m) => strip(m[1])).filter(Boolean).slice(0, 60);
  // 見出しごとの区切り（見出し・最初の画像・本文の頭）
  const sections = [];
  const parts = h.split(/(?=<h[234][^>]*>)/i).slice(1, 120);
  for (const part of parts) {
    const head = strip((part.match(/<h[234][^>]*>([\s\S]*?)<\/h[234]>/i) || [])[1] || "");
    const im = part.match(/<img[^>]+>/i);
    let img = null;
    if (im) { const src = (im[0].match(/\s(?:data-src|data-original|src)=["']([^"']+)["']/i) || [])[1]; if (src && !/^data:/.test(src)) { try { img = new URL(dec(src), url).href; } catch (e) {} } }
    const links = [...part.matchAll(/<a[^>]+href=["']([^"'#]+)["']/gi)].map((m) => { try { return new URL(dec(m[1]), url).href; } catch (e) { return null; } }).filter(Boolean).slice(0, 6);
    sections.push({ head, img, text: strip(part).slice(0, 700), links });
  }
  return {
    sections,
    title: strip((h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || ""),
    ogTitle: meta(h, "og:title"), ogImage: meta(h, "og:image"), desc: meta(h, "og:description") || meta(h, "description"),
    h1, h2s, ld: ldProducts(h), prices, soldout, imgs,
    text: text.slice(0, 4000), dates: [...new Set(text.match(/20[0-9]{2}[年.\/-][0-9]{1,2}[月.\/-][0-9]{1,2}日?/g) || [])].slice(0, 6),
  };
}

const seeds = (await fs.readFile(new URL("./seeds.txt", import.meta.url), "utf8")).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
const pages = [], skipped = [];
const seen = new Set();
async function visit(url, depth, followRe, max) {
  if (seen.has(url)) return; seen.add(url);
  const u = new URL(url);
  const info = await hostCheck(u.origin);
  if (info.ban) { skipped.push({ url, why: "terms_ban", ban: info.ban }); return; }
  if (info.robotsTxt && !robotsAllows(info.robotsTxt, u.pathname + u.search)) { skipped.push({ url, why: "robots" }); return; }
  if (/\/products\.json/.test(u.pathname)) {
    const r = await get(url);
    let list = []; try { list = JSON.parse(r.body).products || []; } catch (e) {}
    pages.push({ url, shopify: list.map((p) => ({ title: p.title, handle: p.handle, type: p.product_type, tags: (p.tags || []).slice(0, 15), img: p.images && p.images[0] && p.images[0].src, price: Math.min(...(p.variants || []).map((v) => Number(v.price) || 1e9)), avail: (p.variants || []).some((v) => v.available), url: `${u.origin}/products/${p.handle}`, desc: strip(p.body_html).slice(0, 200) })) });
    return;
  }
  const r = await get(url);
  if (!r.ok) { pages.push({ url, status: r.status }); return; }
  const pi = pageInfo(r.url, r.body);
  pages.push({ url, final: r.url, status: r.status, depth, ...pi });
  if (depth === 0) pages[pages.length - 1].links = [...new Set([...r.body.matchAll(/href=["']([^"'#]+)["']/gi)].map((m) => { try { return new URL(dec(m[1]), r.url).href; } catch (e) { return null; } }).filter((x) => x && new URL(x).origin === new URL(r.url).origin))].slice(0, 300);
  if (followRe && depth === 0) {
    const re = new RegExp(followRe);
    const links = [...new Set([...r.body.matchAll(/href=["']([^"'#]+)["']/gi)].map((m) => { try { return new URL(dec(m[1]), r.url).href; } catch (e) { return null; } }).filter((x) => x && new URL(x).origin === new URL(r.url).origin && re.test(x)))];
    for (const l of links.slice(0, max || 40)) await visit(l, 1, null, 0);
  }
}
for (const line of seeds) {
  const [url, followRe, max] = line.split(/\s+/);
  await visit(url, 0, followRe, Number(max) || 40);
}
// 画像の表示確認
const imgCheck = {};
for (const p of pages) {
  const cands = [p.ogImage, ...(p.ld || []).map((x) => x.image)].filter((x) => x && /^https?:/.test(x));
  for (const c of cands.slice(0, 2)) if (!imgCheck[c]) { const r = await get(c, { head: true }); imgCheck[c] = { status: r.status, ct: r.ct }; }
}
const hosts = Object.fromEntries(Object.entries(hostInfo).map(([k, v]) => [k, { robots: v.robots, terms: v.terms, ban: v.ban }]));
await fs.writeFile(new URL("./fetch-out.json", import.meta.url), JSON.stringify({ at: new Date().toISOString(), hosts, skipped, pages, imgCheck }, null, 1));
console.log("pages", pages.length, "skipped", skipped.length);
