# Link Clean

TikTok・YouTube・X・Instagram・Amazonの共有URLから追跡情報を除去するツール。Astroの静的サイトとTikTok・Instagram・Amazon短縮URL展開APIを、Cloudflare Workersの同一オリジンで配信します。

公開サイト: https://link-clean.tecsoc.workers.dev/

公開リポジトリ: https://github.com/tecsoc/link-clean

## 使い方

共有URLを貼り付けて「リンクを整える」を押し、結果を確認してコピーします。YouTubeの再生位置は任意で保持できます。

通常URLの整形は端末内で完結します。TikTok・Instagram・Amazonの短縮URLだけをCloudflare上のAPIへ送信し、HTTPのLocationから投稿・商品URLを取り出して追跡パラメーターを削除します。転送先のコンテンツページはダウンロードしません。

入力の変更・クリアは実行中の取得を中止し、遅れて返る古い結果を無効にします。取得に失敗したときは未解決のままとし、コピーを表示しません。再試行またはブラウザで開いてURLを貼り直せます。

Xのt.coは手動の貼り直しに対応します。プロフィールURLや投稿の内容などによるアカウント特定を防ぐものではなく、完全な匿名性を保証しません。

## 正本と構成

- `src/lib/clean-url.js`: URL整形ルール。UIとAPIの共通モジュール。
- `src/lib/client.js`: 画面の非同期処理・取り消し・結果確認。
- `worker/resolve.js`: TikTok・Instagram・Amazon短縮URLの安全なリダイレクト展開。
- `worker/index.js`: APIの入力検証・同一オリジン制限・呼び出し制限。
- `wrangler.jsonc`: 静的配信とAPIのルーティング。静的配信ではWorkerを実行しません。

## プライバシーと制限

APIはPOSTのJSONでURLを受け取り、DB・KV・キャッシュ・アプリログに入力URLを保存しません。Workers Observabilityは無効にしています。アプリの解析ツール、Cookie、ローカルストレージは使いません。Cloudflareや各リンク先サービス自身の運用記録は別です。

展開APIはHTTPS、許可した各サービスのホストと短縮パスだけを受け付けます。リダイレクトは自動追従せず、毎回ホスト・スキーム・ポート・資格情報を検証します。最大6回、全体10秒、入力JSON 8KiB以内です。CookieやRefererを上流に転送しません。

連続利用はIP単位で20回/60秒に制限します。CloudflareのRate Limiting bindingは拠点ごとの近似制限です。IPを共有する利用者は同じ枠になります。アカウント全体の利用量に対する厳密な予算上限ではありません。

## 開発とテスト

Node.js 24推奨。

```sh
npm ci
npm test
npm run dev:worker
```

`http://localhost:8787/` で静的サイトとAPIを同時に確認します。`npm run dev` はAstroの画面開発用で、展開APIは起動しません。

```sh
npm run build
npm run check:deploy
npm audit
```

開発ツールMiniflareの依存`ws`に公開済み修正があるため、`overrides`で8.23以降を使用します。Wrangler更新時に監査を実行し、不要になればoverrideを外してください。

テストはURL整形のほか、リダイレクト先でのSSRF防止、ループ・上限、エラー応答、入力サイズ、同一オリジン制限、レート制限を確認します。上流への実アクセスを伴う検証は、スモークテストで別途実行します。

## CI/CD

GitHubの`tecsoc/link-clean`がソースの正本です。`.github/workflows/deploy.yml`により、Pull Requestではテスト・ビルド・デプロイ設定検証、mainへのpushではそれらの成功後にCloudflareへ公開し、公開バージョンとAPIを検証します。旧GitHub Pagesは削除し、Workersのみで配信します。

リポジトリのActions設定:

- Secret `CLOUDFLARE_API_TOKEN`: tecsocの対象アカウントに限定したデプロイ用APIトークン。
- Variable `CLOUDFLARE_ACCOUNT_ID`: tecsocのCloudflareアカウントID。
- Variable `PUBLIC_SITE_URL`: 公開したWorkersの完全なHTTPS URL。

ローカルのOAuthトークンは有効期限があるため、CIにコピーしません。APIトークンはリポジトリにコミットせずGitHub Secretsへ保存します。有料プランへの切り替えやDB作成は不要です。

```sh
PUBLIC_SITE_URL=https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev node scripts/smoke.mjs
```

実TikTok短縮URLも確認する場合は環境変数`SMOKE_TIKTOK_URL`を指定します。外部リンクの失効で通常のCIが不安定にならないよう、毎回のデプロイでは固定のTikTokリンクに依存させません。

不具合時は既知の正常なコミットをrevertしてpushするか、`wrangler rollback`で直前バージョンへ戻します。

## 費用

静的配信は無料・無制限です。Workers Freeを利用できるアカウントでは、APIはアカウント全体で1日10万リクエスト、CPUは1実行10msまでです。外部通信の待ち時間はCPU時間に含まれません。`workers.dev`を使い独自ドメイン代も不要にします。既存アカウントの契約状態は別途確認してください。

参考: [Workers料金](https://developers.cloudflare.com/workers/platform/pricing/)、[Static Assets料金](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)、[GitHub Actionsデプロイ](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)。

## ライセンス

MIT

Amazonの商品URLはASINを保持した `/dp/ASIN` 形式に整形します。`amzn.asia`・`amzn.to`・`amzn.eu`・`a.co` はAPIで展開し、許可したAmazonストアの商品URLだけを返します。TikTok・Instagram・Amazonの間を含め、サービスをまたぐ転送は拒否します。

## OGP・共有プレビュー

タイトル・説明・画像情報の正本は `src/lib/site.js`、公開URLの正本は `astro.config.mjs` の `site` です。OGPとXのカードには同じ情報を使い、canonicalに入力URLやクエリを含めません。

画像の編集元は `assets/ogp.svg`、アイコンの編集元は `public/favicon.svg` です。`npm run generate:social` でPNG・ICOを再生成します。日本語の画像文字にはHiraginoまたはNoto Sans CJK JPがインストールされた環境を使用してください。生成済み画像を保存し、CIでは画像生成を行いません。

`npm run build` は、共有メタ情報の重複・空欄、canonical、OGP画像の実サイズ、アイコンの存在も検証します。画像デザインを更新してSNSキャッシュと区別したい場合は、画像パスを `ogp-v3.png` などへ変更して再生成してください。各SNSでの最終表示は公開後に確認します。

Instagramの `/share/コード/`、`/share/reel/コード/`、`/share/p/コード/` はHTTPリダイレクトを使って展開します。ログインページや投稿以外への転送、HTTP 200のログイン要求は解決成功にせず、URLの貼り直しを案内します。Cookieやログイン情報は送信しません。

X・Slackの共有プレビューはOpen GraphとXカードタグで配信します。`public/robots.txt` でクローラーの取得を許可し、APIはクロール対象から除外します。公開後のスモークテストでは両クローラーのUser-AgentとSlack形式のRangeリクエストでHTML・PNG画像・robots.txtの取得を確認します。サービス内での表示はキャッシュや利用者のプレビュー設定にも依存します。
