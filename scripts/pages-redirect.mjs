import fs from 'node:fs';
const target = new URL(process.env.PUBLIC_SITE_URL);
if (target.protocol !== 'https:') throw new Error('HTTPS deployment URL is required');
const escaped = target.href.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
fs.mkdirSync('legacy-pages', { recursive: true });
fs.writeFileSync('legacy-pages/index.html', `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="refresh" content="0;url=${escaped}"><title>Link Cleanは移転しました</title></head><body><p>Link Cleanは移転しました。</p><a href="${escaped}" rel="noreferrer">新しいサイトを開く</a></body></html>`);
