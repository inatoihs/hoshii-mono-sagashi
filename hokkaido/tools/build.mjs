// 北海道みやげ版を作る: ../index.html を元に hokkaido/index.html、data/items.json から hokkaido/products.js を作る。
// 使い方: node hokkaido/tools/build.mjs
import fs from "node:fs/promises";
const here = (p) => new URL(p, import.meta.url);
const V = "20261216h";
let html = await fs.readFile(here("../../index.html"), "utf8");
const data = JSON.parse(await fs.readFile(here("../data/items.json"), "utf8"));
const rep = [
  ["<title>ほしいものさがし</title>", "<title>ほしいものさがし 北海道みやげ</title>"],
  [/<h1>ほしいものさがし<\/h1>/g, "<h1>ほしいものさがし<br>北海道みやげ</h1>"],
  [/<div class="logo">ほしいものさがし<\/div>/g, '<div class="logo">北海道みやげさがし</div>'],
  ["最後に残った6つが、あなたのほしいもの。", "最後に残った6つが、あなたのほしい北海道みやげ。"],
  ['<p class="whoq" id="whoQ">', '<p class="whoq" id="whoQ" hidden>'],
  ['<div class="whorow" role="group"', '<div class="whorow" hidden role="group"'],
  ['<button class="cta" id="btnStart" hidden>', '<button class="cta" id="btnStart">'],
  [/<script src="products\.js\?v=[^"]*"><\/script>/, `<script src="products.js?v=${V}"></script>`],
  ['s._fetch("sounds/"', 's._fetch("../sounds/"'],
  ['var STORE = "hoshii-mono-sagashi-v2";', 'var STORE = "hoshii-mono-sagashi-hokkaido-v1";'],
  [/商品: 各ブランドの公式オンラインストアが公開している商品一覧と、手で選んだ商品から。値段や在庫はお店のページで確かめてください。/,
   "品: 新千歳空港（北海道エアポート）の公式特集記事と、ISHIYA・柳月の公式通販で2026年12月16日に確かめたものから。写真は各ページのもの。値段や売っているかはお店で確かめてください。<br><a href=\"../\">ふつうのほしいものさがしへ</a>"],
];
for (const [a, b] of rep) {
  const before = html;
  html = typeof a === "string" ? html.split(a).join(b) : html.replace(a, b);
  if (html === before) throw new Error("置き換えできなかった: " + a);
}
await fs.writeFile(here("../index.html"), html);
const P = data.items.map(({ price, source, checked, ...p }) => p);
await fs.writeFile(here("../products.js"),
  "// 自動生成（hokkaido/tools/build.mjs）。手で直さないこと。元データは hokkaido/data/items.json\n" +
  "window.GIFT_TREE = " + JSON.stringify(data.tree) + ";\n" +
  "window.PRODUCTS = " + JSON.stringify(P) + ";\n");
console.log("built", P.length, "items");
