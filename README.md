# ほしいものさがし

プレゼント候補から、タップと2択で「ほしいもの」を6つに絞り込むミニゲームです。だれに贈る場合でも、自分のほしいものを探す場合でも使えるよう、女性向け・男性向け・性別を問わない品を幅広く入れています。ページには値段を出しません。

- `index.html`: ページ本体（CSSとJSを含む1ファイル）
- `products.js`: 商品データ（2026-12-15時点で各店舗ページと画像を確認。値段はページに出さないため入れていません）

在庫は変わることがあるので、買う前にリンク先のページで確かめてください。

## 遊び方の流れ

1. 最初に「女性向け・男性向け・どちらでも」を選びます。選んだ側と反対向けにはっきり作られた品（色やデザインがどちらかに寄ったもの）は出なくなります。性別を問わない品はどれを選んでも出ます。
2. ジャンル（12種類）→くわしいジャンル→商品の順に、カードから気になるものをタップ（2回で「めっちゃ欲しい」）。商品は1画面12枚、全7ラウンド。2回続けて選ばなかったジャンルは、それ以降あまり出なくなります。
3. 選んだものが多いときは、ジャンルごとに「残すならどれ？」のしぼりこみ画面が入ります（9件程度まで）。
4. 最後に「どっちが欲しい？」の2択（最大16回）で順位を決めて、上位6つを発表します。
5. 「結果のリンクをコピー」で、結果ページのリンク（`#r=` のあとに商品IDを並べたもの）をコピーできます。リンクを開いた人も、同じ結果の発表を最初から見られます。

## 効果音のクレジット

- [SND](https://snd.dev/)（[snd-lib](https://github.com/snd-lib/snd-lib)、DENTSU INC.）のキット02（ピアノの柔らかい音）だけを使用。コードはMITライセンス。音は個人・商用を問わず無料で使えますが、著作権は各サウンドデザイナーにあり、音源そのものの再配布は禁止されているため、このリポジトリには含めず、snd-libのREADMEにある公式のjsDelivr配信から読み込んでいます。
- 読み込めないときの代わりの音: Kenney「Interface Sounds」（[www.kenney.nl](https://www.kenney.nl)、CC0）。GitHub上の配布 [Calinou/kenney-interface-sounds](https://github.com/Calinou/kenney-interface-sounds) から取り、`sounds/` に短く変換して置いています（ライセンス文は `sounds/LICENSE-kenney.txt`）。

## 見た目について

AIで作ったページにありがちな見た目（紫〜ピンクのグラデーション、絵文字の飾り、どこも同じ角丸カードと影、跳ねる動き）を避けるため、次の資料のチェック項目に沿って作り直しました。

- [pbakaus/impeccable](https://github.com/pbakaus/impeccable)
- [Laith0003/ux-skill](https://github.com/Laith0003/ux-skill)（Anti-AI-slopの項目）
- [leonxlnx/taste-skill](https://github.com/leonxlnx/taste-skill)（お店や日用品のページは写真と文字と平たい色で落ち着かせる）

## 楽しさの作り方（参考にしたもの）

- 押した手応え・パーティクル・少しの揺れ・一瞬の止め: 講演「Juice it or lose it」（Martin Jonasson, Petri Purho）と「The Art of Screenshake」（Jan Willem Nijman）
- 演出の強さは中〜強にとどめる: Kao (2020) "The effects of juiciness in an action RPG"（なし・過剰より中・強が良い）
- 声かけはランダムに出す: Schultz (2016) "Dopamine reward prediction error coding"（予想外のご褒美に強く反応する）
- 紙吹雪: [canvas-confetti](https://github.com/catdad/canvas-confetti)（ISC ライセンス、jsDelivr から読み込み、動きを減らす設定の端末では出しません）
- 文字: Google Fonts の Mochiy Pop P One、Zen Maru Gothic（SIL Open Font License）
