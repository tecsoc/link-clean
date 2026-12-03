import { AMAZON_SHORT_HOSTS, amazonStore } from '../src/lib/amazon.js';
import { INSTAGRAM_HOSTS, instagramPostPath, isInstagramSharePath } from '../src/lib/instagram.js';
import { cleanUrl } from '../src/lib/clean-url.js';

const TIKTOK_HOSTS = new Set(['vt.tiktok.com', 'vm.tiktok.com', 'tiktok.com', 'www.tiktok.com', 'm.tiktok.com']);
const TIKTOK_SHORT_HOSTS = new Set(['vt.tiktok.com', 'vm.tiktok.com']);
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const POLICIES = [
  {
    service: 'TikTok',
    acceptsHost: (host) => TIKTOK_HOSTS.has(host),
    isShort: (url) => TIKTOK_SHORT_HOSTS.has(url.hostname)
      ? /^\/(?:t\/)?[A-Za-z0-9_-]+\/?$/.test(url.pathname)
      : /^\/t\/[A-Za-z0-9_-]+\/?$/.test(url.pathname),
    isDestination: (url) => !TIKTOK_SHORT_HOSTS.has(url.hostname) && /^\/@[^/]*\/(?:video|photo)\/\d+\/?$/.test(url.pathname),
  },
  {
    service: 'Amazon',
    acceptsHost: (host) => AMAZON_SHORT_HOSTS.has(host) || Boolean(amazonStore(host)),
    isShort: (url) => AMAZON_SHORT_HOSTS.has(url.hostname) && /^\/(?:d\/)?[A-Za-z0-9_-]+\/?$/.test(url.pathname),
    isDestination: (url) => Boolean(amazonStore(url.hostname)),
  },
  {
    service: 'Instagram',
    acceptsHost: (host) => INSTAGRAM_HOSTS.has(host),
    isShort: (url) => isInstagramSharePath(url.pathname),
    isDestination: (url) => Boolean(instagramPostPath(url.pathname)),
  },
];

export class ResolveError extends Error {
  constructor(message, status = 422) { super(message); this.status = status; }
}

function checkedUrl(value, policy) {
  let url;
  try { url = new URL(value); } catch { throw new ResolveError('短縮URLを確認してください。', 400); }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || !policy.acceptsHost(url.hostname)) {
    throw new ResolveError('対応サイトのhttps共有URLだけを展開できます。', 400);
  }
  return url;
}

export async function resolveShortUrl(value, fetcher = fetch) {
  if (typeof value !== 'string' || value.length > 4096) throw new ResolveError('対応する短縮URLを1つ貼り付けてください。', 400);
  let host;
  try { host = new URL(value).hostname; } catch { throw new ResolveError('短縮URLを確認してください。', 400); }
  const policy = POLICIES.find((candidate) => candidate.acceptsHost(host));
  if (!policy) throw new ResolveError('対応する短縮URLを1つ貼り付けてください。', 400);
  let url = checkedUrl(value, policy);
  if (!policy.isShort(url)) throw new ResolveError('対応する短縮URLを1つ貼り付けてください。', 400);
  // The short code identifies the destination; query parameters are unnecessary.
  url.search = ''; url.hash = '';
  const seen = new Set();
  const signal = AbortSignal.timeout(10000);
  for (let hop = 0; hop < 6; hop++) {
    if (seen.has(url.href)) throw new ResolveError('転送先が繰り返されています。リンク先のURLを直接貼り付けてください。');
    seen.add(url.href);
    const response = await fetcher(url.href, {
      method: 'GET', redirect: 'manual', signal,
      headers: { 'User-Agent': 'LinkClean/1.0 (+https://github.com/tecsoc/link-clean)', Accept: 'text/html' },
    });
    const location = response.headers.get('location');
    await response.body?.cancel();
    if (!REDIRECTS.has(response.status) || !location) {
      throw new ResolveError('転送先を取得できませんでした。リンク切れやアクセス制限の可能性があります。リンク先のURLを直接貼り付けてください。');
    }
    let next;
    try { next = checkedUrl(new URL(location, url).href, policy); }
    catch { throw new ResolveError('対応サイト以外への転送を検出したため展開を中止しました。'); }
    // Stop before requesting the content page: only its URL is needed.
    if (policy.isDestination(next)) {
      const result = cleanUrl(next.href);
      if (result.service !== policy.service || result.unresolved || result.warning) throw new ResolveError('転送先の投稿・商品URLを確認できませんでした。');
      return { ...result, expanded: true, changed: true };
    }
    if (!policy.isShort(next)) throw new ResolveError('転送先に投稿・商品URLが見つかりません。リンク切れの可能性があります。');
    url = next;
  }
  throw new ResolveError('転送回数が多いため展開を中止しました。リンク先のURLを直接貼り付けてください。');
}
