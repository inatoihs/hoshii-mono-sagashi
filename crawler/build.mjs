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
const STRONG = [[/LEGO|レゴ|プラモデル|ガンプラ|\b(MG|HG|RG)\b/i, "つくるキット"], [/日本語版|ボードゲーム/i, "ボードゲーム・カードゲーム"], [/ほぼ日手帳|ほぼ日5年手帳/, "ノート・手帳"], [/ルービック/, "パズル"], [/精油|エッセンシャルオイル/, "ディフューザー・ルームスプレー"]];
const COLOR_TAIL = /[\s\/／|・(（]*(チョコ|ワイン|オリーブ|ミント|モカ|キャメル|カーキ|ラベンダー|ローズ|ピーチ|レモン|ココア|ハニー|シナモン|ミルク|ティー)(レッド|ブラウン|グリーン|グレー|ベージュ|カラー|色)?[)）]?\s*$/;
function bestIn(text) {
  let best = null;
  for (const f of leaves) {
    const g = new RegExp(f.re.source, "gi"); let m;
    while ((m = g.exec(text))) { const end = m.index + m[0].length; if (!best || end > best.end || (end === best.end && m[0].length > best.len)) best = { f, end, len: m[0].length }; if (!m[0].length) g.lastIndex++; }
  }
  return best && best.f;
}
// 服や器などの「もの」の名前があるときは、食べもの・飲みものには入れない（「GREAT BEER Tシャツ」など）
const GOODS = /(Tシャツ|シャツ|パーカ|キャップ|ハット|タオル|手ぬぐい|てぬぐい|(?<!コーヒー|ティー|ドリップ)バッグ|ステッカー|グラス|マグ|カバー|ホルダー|ポーチ|ソックス|靴下|トート|ボトル|タンブラー|皿|プレート|クッション|ぬいぐるみ|キャンドル|スプーン|箸|どんぶり|丼|コースター|エプロン|ケース|風呂敷|キーホルダー|アクリル|缶バッジ|フィギュア|ポスター|傘|ブランケット|ハンカチ|(?<!ン)ジャー|ポット|カップ(?!ヌードル|麺|焼)|アイマスク|充電|ネイル|ルージュ|グロス|シャドウ|アイブロウ|ブラッシュ|精油|エッセンシャルオイル|アロマ|フレグランス|香水|コロン|ディフューザー|消臭|ロールオン|ミスト|ボディ|ハンド(?!ドリップ)|(?<!ド)リップ|入浴|バス(?!ク)|石けん|石鹸|ソープ|シャンプー|クリーム(?!チーズ)|ローション|美容|ビューティー|オイル(?!サーディン|漬)|ディスペンサ|真鍮|つまみ(?!食|セット|詰)|サプリ)/;
function bestIn2(text, noFood) {
  let best = null;
  for (const f of leaves) {
    if (noFood && f.top === "おいしいもの") continue;
    const g = new RegExp(f.re.source, "gi"); let m;
    while ((m = g.exec(text))) {
      if (!m[0].length) { g.lastIndex++; continue; }
      // 英単語は単語の途中に当てない（Pink の ink、Wondering の ring など）
      if (/^[a-z][a-z ]*$/i.test(m[0]) && (/[a-z]/i.test(text[m.index - 1] || "") || (/[a-z]/i.test(text[m.index + m[0].length] || "") && !/^s?[^a-z]?$/i.test((text[m.index + m[0].length] || "") + (text[m.index + m[0].length + 1] || "")) ))) continue;
      const end = m.index + m[0].length; if (!best || end > best.end || (end === best.end && m[0].length > best.len)) best = { f, end, len: m[0].length };
    }
  }
  return best && best.f;
}
function classify(title, type, extra, names) {
  let t0 = String(title);
  for (const n of names || []) if (n && n.length >= 3) t0 = t0.split(n).join(" ");
  const t = t0.replace(/[「『"“][^」』"”]{0,30}[」』"”]/g, " ").replace(/[＜<][^＞>]{0,24}[＞>]/g, " ").replace(/【[^】]{0,20}】/g, " ").replace(/[（(][^）)]{0,25}[）)]\s*$/, "").replace(COLOR_TAIL, "");
  for (const [re, lab] of STRONG) if (re.test(title)) return leaves.find((f) => f.label === lab);
  const noFood = GOODS.test(t);
  let f;
  // 1) 店がつけた種類（「食品 > ドリンク > ビール」のような分類はいちばん細かい段）が品目に当たればそれ
  if (type) { const ty = type.includes(">") ? type.split(">").pop() : type; if (ty.length <= 24) { f = bestIn2(ty, /用品|グッズ|雑貨|ツール|道具|ウェア|器|小物/.test(ty)); if (f) return f; } }
  // 2) 商品名（かっこの中の色名などを外して）、だめならかっこ込みで
  f = bestIn2(t.replace(/[（(][^）)]*[）)]/g, " "), noFood) || bestIn2(t, noFood);
  if (f) return f;
  if (extra) return bestIn2(extra, noFood);
  return null;
}
function whoOf(f, text) {
  if (f.midWho === "f" || f.who === "f") return "f";
  if (f.midWho === "m" || f.who === "m") return "m";
  const fem = /(レディース|ウィメンズ|women|womens|女性|ladies|レディス)/i.test(text), mal = /(メンズ|\bmen'?s?\b|男性|紳士)/i.test(text);
  if (fem && !mal) return "f"; if (mal && !fem) return "m"; return "u";
}
function cleanName(t) {
  let s = String(t).replace(/【[^】]{0,20}】/g, " ").replace(/[【\[《〔（(]?(送料無料|ポイント\d+倍|クーポン[^】\]]*|ネコポス[^】\]]*|メール便[^】\]]*|公式|正規品|楽天\d位|あす楽|期間限定|数量限定|限定|新作|再入荷|予約)[】\]》〕）)]?/g, " ")
    .replace(/[【\[《〔][^】\]》〕]{0,20}[】\]》〕]/g, " ").replace(/[★☆◆◇■□●○※♪]/g, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/\s*[-–|｜]\s*(SALE|sale|セール)\s*$/, "").trim();
  if (s.length > 44) s = s.slice(0, 43) + "…";
  return s;
}
const norm = (t) => String(t).toLowerCase().replace(/[（(][^）)]*[）)]/g, "").replace(/[\s・\-_/|]+/g, "").replace(/(ブラック|ホワイト|グレー|ネイビー|ベージュ|ブラウン|ピンク|ブルー|グリーン|レッド|イエロー|black|white|gray|grey|navy|beige|brown|pink|blue|green|red|[smlx]+サイズ|\b[smlx]{1,3}\b)/g, "");

// 共有リンクが作り直し後も効くよう、IDは商品ページのURLから決める
const usedId = new Set();
function shopShort(n, domain) {
  let x = String(n || "").replace(/\s+/g, " ").trim();
  x = x.split(/[|｜（(]/)[0];
  x = x.replace(/株式会社|公式通販|公式オンラインストア|公式オンラインショップ|オンラインストア|オンラインショップ|オフィシャルサイト|公式サイト|online ?store|official online boutique|公式/gi, " ").replace(/\s+/g, " ").trim();
  if (!x || /\.(jp|com|shop|net|design)$/i.test(x)) x = domain.replace(/^(www|shop|store|jp|onlineshop|ec)\./, "").split(".")[0];
  return x;
}
function sid(u) { let h = 5381; for (let i = 0; i < u.length; i++) h = ((h * 33) ^ u.charCodeAt(i)) >>> 0; let id = "s" + h.toString(36); while (usedId.has(id)) id += "x"; usedId.add(id); return id; }
if (process.env.TEST) { for (const t of process.env.TEST.split(";")) { const f = classify(t, process.env.TYPE || "", "", []); console.log(t, "=>", f && f.label); } process.exit(0); }
const shopsDir = new URL("data/shops/", root);
let files = []; try { files = (await fs.readdir(shopsDir)).filter((f) => f.endsWith(".json")); } catch {}
const out = [], seen = new Set(), stat = { shops: 0, raw: 0, unmatched: 0, dup: 0, capped: 0 };
const unmatchedSamples = [];
for (const f of files.sort()) {
  const s = JSON.parse(await fs.readFile(new URL(f, shopsDir), "utf8"));
  stat.shops++;
  let n = 0; const perKind = {};
  // vendor 欄を「種類」として使うのは、店の中で vendor がたくさんあり、その多くが種類の名前になっている店だけ（Francfranc など）
  const vendors = [...new Set(s.items.map((x) => x.vendor).filter(Boolean))];
  const vendorIsKind = vendors.length >= 15 && vendors.filter((v) => v.length <= 20 && bestIn2(v, false)).length >= vendors.length * 0.5;
  // 新しく更新された順に（在庫の入れ替えに近い）
  const items = s.items.slice().sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  for (const it of items) {
    stat.raw++;
    if (/\bkids?\b|キッズ|ボクサー|ショーツ|ブラジャー|ナプキン(?!ホルダー)|講習|講座|セミナー|ワークショップ|体験|見学|試験|認定|社内|優待|専用】|会員限定|オンライン限定販売会|ご朱印|取替用|交換用|専用ブラケット|ブラケット|変換アダプタ|@.{0,8}校|教室|レッスン|コロニル|レザー(ソープ|クリーム|ローション|ケア)|シューケア|靴クリーム|防水スプレー|祝儀袋|のし袋|門松|お守り/i.test(it.title + " " + it.type)) continue;
    // 店によっては vendor 欄に「クッションカバー」のような種類が入っている。種類なら手がかりに、ブランド名なら商品名から外す
    const vLeaf = vendorIsKind && it.vendor && it.vendor.length <= 20 ? bestIn2(it.vendor, false) : null;
    const leaf = classify(it.title, vLeaf ? it.vendor : it.type, "", vLeaf ? [s.shop.split(/[（(|｜\s]/)[0]] : [it.vendor, s.shop.split(/[（(|｜\s]/)[0]]) || (vLeaf ? null : null);
    // 冷感グッズは「体があたたまるもの」に入れない
    if (leaf && leaf.top === "体があたたまるもの" && /ひんやり|冷感|クール|\bcool\b/i.test(it.title)) { stat.unmatched++; continue; }
    if (!leaf) { stat.unmatched++; if (unmatchedSamples.length < 400 && Math.random() < 0.3) unmatchedSamples.push(it.title + " | " + it.type); continue; }
    const key = norm(cleanName(it.title)) + "@" + s.domain;
    if (seen.has(key)) { stat.dup++; continue; }
    if (n >= PER_SHOP || (perKind[leaf.label] || 0) >= PER_SHOP_KIND) { stat.capped++; continue; }
    seen.add(key); n++; perKind[leaf.label] = (perKind[leaf.label] || 0) + 1;
    const name = cleanName(it.title);
    const img = it.img.includes("?") ? it.img : it.img + "?width=400";
    const shopName = shopShort(s.shop, s.domain);
    const brand = shopName;
    out.push({ id: sid(it.url), name, brand, cat: leaf.top, sub: leaf.mid, kind: leaf.label, tags: [leaf.label], desc: (it.desc || "").replace(/^[\s\-–—・■□◆◇●○★☆※]+/, "").slice(0, 50), url: it.url, img, shop: shopName, who: whoOf(leaf, [it.title, it.type, it.tags.join(" ")].join(" ")) });
  }
}
// 既存の手選び商品（ヨドバシ等）も同じ木に振り分ける
const curSrc = await fs.readFile(new URL("data/curated.js", root), "utf8").catch(() => "");
let curated = 0;
if (curSrc) {
  const W = {}; new Function("window", curSrc)(W);
  for (const p of W.PRODUCTS || []) {
    const leaf = classify(p.name, "", [p.sub, (p.tags || []).join(" "), p.desc].join(" "), [p.brand]);
    if (leaf && leaf.top === "体があたたまるもの" && /ひんやり|冷感|クール|\bcool\b/i.test(p.name)) { stat.unmatched++; continue; }
    if (!leaf) { stat.unmatched++; unmatchedSamples.push("[curated] " + p.name + " | " + p.sub); continue; }
    if (out.some((q) => q.url === p.url || (norm(q.name) === norm(p.name) && q.shop === p.shop))) { stat.dup++; continue; }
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
