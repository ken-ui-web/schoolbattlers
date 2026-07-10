# AGENTS.md — スクールバトラーズ 開発ガイド

自作カードゲーム「スクールバトラーズ」のWebアプリ。このリポジトリで作業するエージェント（Codex等）向けのガイド。
詳細な仕様・実装状態は [PROJECT_STATE.md](PROJECT_STATE.md)、残タスクは [TODO.md](TODO.md) を必ず先に読むこと。

## 基本方針

- **バニラJS・ビルドなし・依存なし**（PeerJSのみCDN読み込み）。npm/バンドラーを導入しないこと。
- ユーザーとのやり取り・コードコメント・UI文言はすべて**日本語**。
- 大きなリファクタより、既存関数への最小追加を優先。既存スタイル（2スペース、const/アロー関数、カード効果はidで分岐）に合わせる。
- 大きな仕様変更をしたら PROJECT_STATE.md / TODO.md も更新すること。

## ファイルの役割

| ファイル | 役割 |
|---|---|
| `index.html` | 全画面のHTML（menu/mode/online-host/online-join/list/rules/game/モーダル/端末を渡す画面） |
| `data.js` | `SEED_CARDS`（49種のカードデータ）と `SEED_DATA_VERSION` |
| `app.js` | `App` 名前空間：`cardEl`(カードDOM)、`modal`、ホバー拡大、カード一覧、画像先読み |
| `net.js` | `Net` 名前空間：オンライン対戦の通信層（PeerJSラッパー、ドメイン知識なし） |
| `game.js` | `Game` 名前空間：進行ロジック・特殊効果エンジン・CPU AI・オンライン同期（最大のファイル） |
| `tutorial.js` | `Tutorial` 名前空間：ルール画面のアニメーションチュートリアル |
| `style.css` | 全スタイル |
| `cards/` | カード画像 `{id}.jpg`（幅560px・JPEG品質82） |
| `img/` | メニュー素材、`img/battle/` にバトル画面素材 |

- グローバルは `App` / `Net` / `Game` / `Tutorial` の4つ。`index.html` の `onclick` から呼ばれる。
- ゲーム状態は game.js 内の `G` オブジェクトに集約（クロージャ内・非公開）。

## 検証方法（重要：テストスイートは無い）

- ビルド・自動テストは存在しない。**構文チェック**は `node --check data.js app.js net.js game.js tutorial.js` で行える。
- 動作確認はブラウザで `index.html` を直接開く（サーバー不要）か、任意の静的サーバー（例 `python -m http.server`）。
- **ブラウザを使えない環境（Codexクラウド等）でロジックを変更する場合**は、変更を小さく保ち、影響範囲（下記のオンライン対戦の罠・CPU分岐）を必ず机上で確認すること。

## 公開（デプロイ）

- `main` にpush/マージすると **GitHub Pages** に1〜2分で自動反映される：
  https://ken-ui-web.github.io/schoolbattlers/
- Pagesのキャッシュは約10分。プレイヤーには Ctrl+Shift+R（強制リロード）を案内する。

## カードデータの扱い

- カード追加＝ `data.js` にエントリ追加＋ `SEED_DATA_VERSION` を+1。特殊効果があれば `game.js` の効果エンジンに実装。
- フラグ：`rare: true`＝レア山札行き（ドラフト対象外）／`token: true`＝進化などの効果でのみ場に出る（ドラフト・デッキ・レア山札すべて対象外）。
- **カード画像の元PNGはこのリポジトリに存在しない**（開発者のPC内「過去のカード/」フォルダ）。画像の新規取り込み・差し替えはローカル環境でのみ可能。リポジトリ内でできるのはデータ・ロジック・スタイルの変更。

## オンライン対戦の設計（触る前に必ず理解する）

- **ホスト権威**：ホスト=players[0]が正本Gを持つ。ゲスト=players[1]は伏せたスナップショットの疑似Gで描画。
- **秘匿情報**（相手の手札・両者の山札・レア山札）は `{length:N}` に置換して送る。実データを送らないこと。
- ゲストの行動は「意図（uid参照）を送るだけ」。既存の意思決定UI関数は無改造で、最終コールバック手前の `if (amGuest()) { sendIntent(...); return; }` が唯一の分岐。
- ホストは `handleGuestIntent` で uid→インスタンス解決（`findByUid`）して既存関数を呼ぶ。同期は `renderGame()` 末尾の `broadcastSnapshot()`。
- **罠1**: ゲストは対戦開始前 G=null でメッセージを受信する。受信系・判定系（amHost/amGuest等）は必ずnullセーフに。振り分けは `Net.isHost()` を使う（Gに依存させない）。
- **罠2**: 決定権が「フローを開始した側と違う人」にあるのは askBlock（防御側）と maybeKagi（鍵の持ち主）の2つだけ。ここは要求→返信の往復。
- **罠3**: 結果として秘匿情報が公開されるのは kurihara（相手手札閲覧）と レア引き の2つだけ。専用 `reveal` メッセージで権利者にのみ送る。
- **新しいカード効果を追加するときは必ず**：(a) ゲストが発動した場合の intent 分岐（対象選択があるなら targetUid を含める）、(b) CPUに使わせるか（`cpuUseOneEffect`）、の2点を検討する。

## 触るときの優先ファイル

- ルール/進行/効果/CPU/オンライン同期 → `game.js`
- カードデータ → `data.js`
- 通信（接続・切断・送受信） → `net.js`
- 共通UI・カード描画・一覧 → `app.js`
- ルール説明アニメ → `tutorial.js`
- 見た目 → `style.css`／画面構造 → `index.html`
