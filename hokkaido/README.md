# ほしいものさがし 北海道みやげ版

`hokkaido/index.html` は、上の階の `index.html` と同じ遊び方で、北海道のおみやげから選ぶページです。

- 品リスト: `data/items.json`（138点）。値段・どこで確かめたか・確かめた日もここにあります（画面には出しません）。
- 元にしたページ: 新千歳空港（北海道エアポート）の公式特集記事（2026年7〜12月の更新）、ISHIYA公式通販、柳月公式通販。どれも robots.txt と利用規約を確かめてから読みました。
- 作り直し: `node hokkaido/tools/build.mjs`（`index.html` と `products.js` を作り直す）。
- 確認: `hokkaido/tools/fetch.mjs`（公式ページを読む）、`imgcheck.mjs`（写真が読めるか）、`playtest.mjs`（ブラウザで通しで遊ぶ）を GitHub Actions で動かします。
