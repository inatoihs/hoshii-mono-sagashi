// data/shops/*.json（クローラーの結果）と、手で選んだ既存の商品を、まとまりの木に自動で振り分けて products.js を作る
import fs from "node:fs/promises";
const root = new URL("../", import.meta.url);
const PER_SHOP = Number(process.env.PER_SHOP || 120);   // 1店に偏らないよう上限
const PER_SHOP_KIND = Number(process.env.PER_SHOP_KIND || 25);

// --- 木を読む ---
const tree = []; let T = null, M = null;
for (const raw of (await fs.readFile(new URL("crawler/tree.txt", root), "utf8")).split(/\r?\n/)) {
  const l = raw.trim(); if (!l || l.startsWith("#")) continue;
  const [k, rest] = [l[0], l.slice(2)];
  if (k === "T") { const [label, hint] = rest.split("|"); T = { label, hint, mids: [] }; tree.push(T); }
  else if (k === "M") { const [label, who] = rest.split("|"); M = { label, who, leaves: [] }; T.mids.push(M); }
  else if (k === "L") { const i1 = rest.indexOf("|"), i2 = rest.indexOf("|", i1 + 1); M.leaves.push({ label: rest.slice(0, i1), who: rest.slice(i1 + 1, i2), re: new RegExp(rest.slice(i2 + 1), "i"), top: T.label, mid: M.label, midWho: M.who }); }
}
const leaves = tree.flatMap((t) => t.mids.flatMap((m) => m.leaves));

// 強い手がかり（ブランドや決まった言い方）は位置に関係なく優先
const STRONG = [[/LEGO|レゴ|プラモデル|ガンプラ|\b(MG|HG|RG)\b/i, "つくるキット"], [/日本語版|ボードゲーム/i, "ボードゲーム・カードゲーム"], [/ほぼ日手帳|ほぼ日5年手帳/, "ノート・手帳"], [/ルービック/, "パズル"]];
const COLOR_TAIL = /[\s\/／|・(（]*(チョコ|ワイン|オリーブ|ミント|モカ|キャメル|カーキ|ラベンダー|ローズ|ピーチ|レモン|ココア|ハニー|シナモン|ミルク|ティー)(レッド|ブラウン|グリーン|グレー|ベージュ|カラー|色)?[)）]?\s*$/;
function bestIn(text) {
  let best = null;
  for (const f of leaves) {
    const g = new RegExp(f.re.source, "gi"); let m;
    while ((m = g.exec(text))) { const end = m.index + m[0].length; if (!best || end > best.end || (end === best.end && m[0].length > best.len)) best = { f, end, len: m[0].length }; if (!m[0].length) g.lastIndex++; }
  }
  return best && best.f;
}
function classify(title, type, extra) {
  const t = String(title).replace(/[（(][^）)]{0,25}[）)]\s*$/, "").replace(COLOR_TAIL, "");
  for (const [re, lab] of STRONG) if (re.test(title)) return leaves.find((f) => f.label === lab);
  // 店がつけた商品の種類（product_type）がそのまま品目に当たるならそれを使う
  if (type && type.length <= 20) { const f = bestIn(type); if (f) return f; }
  return bestIn(t) || (extra ? bestIn(extra) : null);
}
function whoOf(f, text) {
  if (f.midWho === "f" || f.who === "f") return "f";
  if (f.midWho === "m" || f.who === "m") return "m";
  const fem = /(レディース|ウィメンズ|women|womens|女性|ladies|レディス)/i.test(text), mal = /(メンズ|\bmen'?s?\b|男性|紳士)/i.test(text);
  if (fem && !mal) return "f"; if (mal && !fem) return "m"; return "u";
}
function cleanName(t) {
  let s = String(t).replace(/[【\[《〔（(]?(送料無料|ポイント\d+倍|クーポン[^】\]]*|ネコポス[^】\]]*|メール便[^】\]]*|公式|正規品|楽天\d位|あす楽|期間限定|数量限定|限定|新作|再入荷|予約)[】\]》〕）)]?/g, " ")
    .replace(/[【\[《〔][^】\]》〕]{0,20}[】\]》〕]/g, " ").replace(/[★☆◆◇■□●○※♪]/g, " ").replace(/\s+/g, " ").trim();
  if (s.length > 44) s = s.slice(0, 43) + "…";
  return s;
}
const norm = (t) => String(t).toLowerCase().replace(/[（(][^）)]*[）)]/g, "").replace(/[\s・\-_/|]+/g, "").replace(/(ブラック|ホワイト|グレー|ネイビー|ベージュ|ブラウン|ピンク|ブルー|グリーン|レッド|イエロー|black|white|gray|grey|navy|beige|brown|pink|blue|green|red|[smlx]+サイズ|\b[smlx]{1,3}\b)/g, "");

const shopsDir = new URL("data/shops/", root);
let files = []; try { files = (await fs.readdir(shopsDir)).filter((f) => f.endsWith(".json")); } catch {}
const out = [], seen = new Set(), stat = { shops: 0, raw: 0, unmatched: 0, dup: 0, capped: 0 };
const unmatchedSamples = [];
for (const f of files.sort()) {
  const s = JSON.parse(await fs.readFile(new URL(f, shopsDir), "utf8"));
  stat.shops++;
  let n = 0; const perKind = {};
  // 新しく更新された順に（在庫の入れ替えに近い）
  const items = s.items.slice().sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  for (const it of items) {
    stat.raw++;
    const leaf = classify(it.title, it.type, it.tags.join(" "));
    if (!leaf) { stat.unmatched++; if (unmatchedSamples.length < 400 && Math.random() < 0.3) unmatchedSamples.push(it.title + " | " + it.type); continue; }
    const key = norm(it.title) + "@" + s.domain;
    if (seen.has(key)) { stat.dup++; continue; }
    if (n >= PER_SHOP || (perKind[leaf.label] || 0) >= PER_SHOP_KIND) { stat.capped++; continue; }
    seen.add(key); n++; perKind[leaf.label] = (perKind[leaf.label] || 0) + 1;
    const name = cleanName(it.title);
    const img = it.img.includes("?") ? it.img : it.img + "?width=400";
    out.push({ id: "s" + (out.length + 1).toString(36), name, brand: s.shop, cat: leaf.top, sub: leaf.mid, kind: leaf.label, tags: [leaf.label], desc: (it.desc || "").slice(0, 80), url: it.url, img, shop: s.shop, who: whoOf(leaf, [it.title, it.type, it.tags.join(" ")].join(" ")) });
  }
}
// 既存の手選び商品（ヨドバシ等）も同じ木に振り分ける
const curSrc = await fs.readFile(new URL("data/curated.js", root), "utf8").catch(() => "");
let curated = 0;
if (curSrc) {
  const W = {}; new Function("window", curSrc)(W);
  for (const p of W.PRODUCTS || []) {
    const leaf = classify(p.name, "", [p.sub, p.desc, (p.tags || []).join(" ")].join(" "));
    if (!leaf) { stat.unmatched++; unmatchedSamples.push("[curated] " + p.name + " | " + p.sub); continue; }
    curated++;
    out.push({ id: p.id, name: p.name, brand: p.brand, cat: leaf.top, sub: leaf.mid, kind: leaf.label, tags: [leaf.label].concat((p.tags || []).slice(0, 2)), desc: (p.desc || "").slice(0, 80), url: p.url, img: p.img, shop: p.shop, who: p.who || whoOf(leaf, p.name) });
  }
}
// 木（品目の説明つき）も出力：品目は商品名ではなく種類の名前
const treeOut = tree.map((t) => ({ label: t.label, hint: t.hint, mids: t.mids.map((m) => ({ label: m.label, who: m.who, kinds: m.leaves.map((l) => l.label) })) }));
const js = "// 自動生成（crawler/build.mjs）。手で直さないこと\nwindow.GIFT_TREE = " + JSON.stringify(treeOut) + ";\nwindow.PRODUCTS = [\n" + out.map((p) => JSON.stringify(p)).join(",\n") + "\n];\n";
await fs.writeFile(new URL("products.js", root), js);
const byCat = {}, byKind = {}, byWho = {};
out.forEach((p) => { byCat[p.cat] = (byCat[p.cat] || 0) + 1; byKind[p.cat + " > " + p.sub + " > " + p.kind] = (byKind[p.cat + " > " + p.sub + " > " + p.kind] || 0) + 1; byWho[p.who] = (byWho[p.who] || 0) + 1; });
await fs.writeFile(new URL("data/build-report.json", root), JSON.stringify({ total: out.length, curated, stat, byWho, byCat, byKind }, null, 1));
await fs.writeFile("/tmp/unmatched.txt", unmatchedSamples.join("\n"));
console.log(JSON.stringify({ total: out.length, curated, stat, byWho, bytes: js.length }));
