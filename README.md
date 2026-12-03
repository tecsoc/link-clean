# Link Clean

TikTok・YouTube・X・Instagramの共有URLから、共有者の識別や追跡に使われるパラメーターを取り除く静的サイト。

**公開サイト: https://tecsoc.github.io/link-clean/**

## 使い方

共有URLを貼り付けて「リンクを整える」を押し、結果を確認してコピーします。YouTubeの再生位置は任意で保持できます。入力内容を編集すると古い結果は無効になります。

## 処理と制約

- URLの処理はブラウザ内のみ。サーバー、外部API、解析、Cookie、永続ストレージは使用しません。
- YouTube: 動画IDと任意の再生位置を保持。動画のプレイリスト文脈は除去。プレイリスト専用URLはリストIDを保持し、作成者の情報に注意を促します。
- TikTok / X / Instagram: 検証したホスト名に対して、クエリとフラグメントを除去します。投稿者名などパス内の情報は残ります。
- その他: 既知の追跡パラメーターのみ除去。機能に必要な独自パラメーターは保持します。
- TikTok短縮URL (`vm.tiktok.com` / `vt.tiktok.com` / `/t/`)、Instagram `/share/`、`t.co` は未解決扱いにします。転送先のURLをブラウザから貼り直すまでコピー操作を出しません。
- GitHub Pagesには実行時のサーバー機能がなく、ブラウザの同一オリジンポリシー / CORS制約により短縮URLの転送先を自動取得できません。`fetch` の `no-cors` や `redirect: manual` でも転送先は読み取れません。外部プロキシへのURL送信は行いません。
- リンクを開く操作ではリンク先サービスにアクセスします。ログイン状態や動画の内容などによる個人の特定を防ぐものではなく、完全な匿名性は保証しません。

変換ルールの正本は `src/lib/clean-url.js`。UIとテストは同じモジュールを使用します。

## 開発

Node.js 24推奨（22.12以上）。

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

ローカルURLは `http://localhost:4321/link-clean/` です。

## GitHub Pages

Settings → Pages → Source を **GitHub Actions** に設定します。`main` へのpushでテスト・ビルド後、GitHub Pagesに配信します。Pull Requestではテスト・ビルドのみ行います。

公開先を変更する場合は `astro.config.mjs` の `site` と `base`、READMEの公開URLを更新してください。シークレットは不要です。

## 検証

`npm test` で追跡情報の除去、動画ID・再生位置の保持、短縮URLの未解決扱い、URLスキームと資格情報の拒否、偽装ホストの識別、冪等性を確認します。

参考: [AstroのGitHub Pagesガイド](https://docs.astro.build/en/guides/deploy/github/)、[MDN Fetch API](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch)。

## ライセンス

MIT
