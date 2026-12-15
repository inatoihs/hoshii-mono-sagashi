// Shopify ストアの公開商品一覧（/products.json）を集めるクローラー。
// - robots.txt で /products が禁止されていれば取らない
// - 利用規約にスクレイピング・クロール・自動収集の禁止があれば取らない（規約が見つからない店も取らない）
// - 円建て・在庫あり・画像あり・1,000〜6,000円の商品だけ残す
import fs from "node:fs/promises";

const UA = "hoshii-mono-sagashi-crawler/1.0 (+https://github.com/inatoihs/hoshii-mono-sagashi)";
const WAIT = 1200;           // 1リクエストごとの間隔(ms)
const MAX_PAGES = 12;        // 1店あたり最大 12 x 250 = 3000 商品を見る
const MIN_PRICE = 1000, MAX_PRICE = 6000;
const SEEN_BASE = new Set();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const BAN = /(スクレイピング|スクレイプ|クローラ|クローリング|クロール|スパイダー|ロボット|自動化された|自動的な(手段|方法|プログラム)|機械的(な|に)|自動収集|データマイニング|scrap|crawl|spider|robot|automated (means|system|process)|data ?mining|\bbots?\b)/i;
const TERMS_PATHS = ["/policies/terms-of-service", "/pages/terms", "/pages/kiyaku", "/pages/terms-of-service", "/pages/terms-of-use", "/pages/rule", "/pages/riyoukiyaku", "/pages/agreement", "/pages/policy"];
const NG = /(ギフトカード|gift ?card|e-?gift|送料|配送料|ラッピング|包装|のし|熨斗|紙袋|ショッパー|ショップ袋|メッセージカード|オプション|追加料金|予約|サンプル|テスター|お試し|トライアル|定期|サブスク|会員|チケット|福袋|訳あり|中古|ジャンク|部品|パーツ|交換用|替え|替刃|リフィル|レフィル|詰替|詰め替え|refill|アダルト|成人向け|医薬品|第[123]類|CBD|タバコ|VAPE|ベビー|キッズ|子供|こども|子ども|赤ちゃん|ジュニア|犬|猫|ペット|ドッグ|キャット|ふるさと納税|保証|修理|名入れ代|刻印代)/i;

async function get(url, { json = false, text = false } = {}) {
  await sleep(WAIT);
  try {
    const r = await fetch(url, { headers: { "user-agent": UA, "accept-language": "ja", cookie: "localization=JP; cart_currency=JPY" }, redirect: "follow", signal: AbortSignal.timeout(20000) });
    if (!r.ok) return { ok: false, status: r.status, url: r.url };
    if (json) return { ok: true, url: r.url, body: await r.json() };
    return { ok: true, url: r.url, body: await r.text() };
  } catch (e) { return { ok: false, status: String(e.name || e), url }; }
}

function robotsAllows(txt, path) {
  // User-agent: * のグループだけ見る（独自UAを名指しした禁止も見る）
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

const stripTags = (h) => String(h || "").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");

async function crawlStore(domain) {
  const rep = { domain, status: "", products_seen: 0, kept: 0 };
  const home = await get(`https://${domain}/`);
  if (!home.ok) { rep.status = "home_" + home.status; return { rep }; }
  const base = new URL(home.url).origin;
  rep.base = base;
  if (SEEN_BASE.has(base)) { rep.status = "duplicate_of_" + base; return { rep }; }
  SEEN_BASE.add(base);
  const isShopify = /cdn\.shopify\.com|Shopify\.shop|shopify-features/i.test(home.body);
  if (!isShopify) { rep.status = "not_shopify"; return { rep }; }
  const cur = (home.body.match(/Shopify\.currency\s*=\s*\{"active":"([A-Z]{3})"/) || [])[1] || (home.body.match(/"currency(?:Code)?"\s*:\s*"([A-Z]{3})"/) || [])[1] || "";
  rep.currency = cur;
  if (cur && cur !== "JPY") { rep.status = "currency_" + cur; return { rep }; }
  const shopName = ((home.body.match(/<meta property="og:site_name" content="([^"]+)"/) || [])[1] || domain).replace(/&amp;/g, "&").replace(/&#39;/g, "'");
  rep.shop = shopName;
  const rob = await get(`${base}/robots.txt`);
  if (rob.ok && !robotsAllows(rob.body, "/products.json")) { rep.status = "robots_disallow"; return { rep }; }
  // 規約
  let termsFound = null;
  for (const p of TERMS_PATHS) {
    const t = await get(base + p);
    if (t.ok && new URL(t.url).pathname !== "/") {
      // メニューやフッターを除いて、規約の本文だけを見る
      let b = t.body, i = b.indexOf("shopify-policy__body");
      if (i >= 0) { b = b.slice(i); const j = b.search(/<footer|shopify-section-footer|id="shopify-section-[^"]*footer/i); if (j > 0) b = b.slice(0, j); }
      else { const m = b.match(/<main[\s\S]*?<\/main>/i); b = m ? m[0] : ""; }
      const txt = stripTags(b);
      if (/(規約|terms|利用条件|ご利用|条項|第\s*\d+\s*条)/i.test(txt) && txt.length > 800) { termsFound = { path: p, txt }; break; }
    }
  }
  if (!termsFound) { rep.status = "no_terms_found"; return { rep }; }
  rep.terms = termsFound.path;
  // 本文だけを見る（メニューやフッターの「ロボット掃除機」などを拾わないよう、規約らしい段落を中心に）
  const body = termsFound.txt;
  const hit = body.match(BAN);
  if (hit) { const i = hit.index; rep.status = "terms_ban"; rep.ban = body.slice(Math.max(0, i - 60), i + 60); return { rep }; }
  rep.reproduction_note = /無断(転載|複製|使用)/.test(body);
  // 商品
  const out = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const r = await get(`${base}/products.json?limit=250&page=${page}`, { json: true });
    if (!r.ok) { if (page === 1) { rep.status = "products_" + r.status; return { rep }; } break; }
    const list = r.body && r.body.products || [];
    if (!list.length) break;
    rep.products_seen += list.length;
    for (const p of list) {
      const title = String(p.title || "").trim();
      const hay = [title, p.product_type, (p.tags || []).join(" ")].join(" ");
      if (NG.test(hay)) continue;
      const img = p.images && p.images[0] && p.images[0].src;
      if (!img) continue;
      const avail = (p.variants || []).filter((v) => v.available !== false);
      if (!avail.length) continue;
      const prices = avail.map((v) => Number(v.price)).filter((x) => x > 0);
      if (!prices.length) continue;
      const price = Math.min(...prices);
      if (price < MIN_PRICE || price > MAX_PRICE) continue;
      out.push({
        title, handle: p.handle, type: p.product_type || "", tags: (p.tags || []).slice(0, 25),
        vendor: p.vendor || "", price, img: img.split("?")[0],
        url: `${base}/products/${p.handle}`,
        desc: stripTags(p.body_html).slice(0, 160),
        updated: p.updated_at || "",
      });
    }
    if (list.length < 250) break;
  }
  rep.kept = out.length;
  rep.status = "ok";
  return { rep, items: out, shop: shopName, base };
}

const stores = (await fs.readFile(new URL("./stores.txt", import.meta.url), "utf8")).split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
const uniq = [...new Set(stores.map((s) => s.replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase()))];
await fs.mkdir(new URL("../data/shops/", import.meta.url), { recursive: true });
const report = [];
let next = 0;
async function worker() {
  while (next < uniq.length) {
    const d = uniq[next++];
    const res = await crawlStore(d);
    report.push(res.rep);
    console.log(JSON.stringify(res.rep).slice(0, 300));
    if (res.items && res.items.length) {
      await fs.writeFile(new URL(`../data/shops/${new URL(res.base).hostname}.json`, import.meta.url), JSON.stringify({ domain: d, base: res.base, shop: res.shop, fetched: new Date().toISOString(), terms: res.rep.terms, items: res.items }));
    }
  }
}
await Promise.all(Array.from({ length: 8 }, worker));
report.sort((a, b) => a.domain.localeCompare(b.domain));
await fs.writeFile(new URL("../data/crawl-report.json", import.meta.url), JSON.stringify(report, null, 1));
console.log("stores", uniq.length, "ok", report.filter((r) => r.status === "ok").length, "kept", report.reduce((a, r) => a + (r.kept || 0), 0));
