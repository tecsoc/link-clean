import { AMAZON_SHORT_HOSTS, amazonStore } from '../src/lib/amazon.js';
import { cleanUrl } from '../src/lib/clean-url.js';

const HOSTS = new Set(['vt.tiktok.com', 'vm.tiktok.com', 'tiktok.com', 'www.tiktok.com', 'm.tiktok.com']);
const POST_PATH = /^\/@[^/]*\/(?:video|photo)\/\d+\/?$/;
const SHORT_PATH = /^\/(?:t\/)?[A-Za-z0-9_-]+\/?$/;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

export class ResolveError extends Error {
  constructor(message, status = 422) { super(message); this.status = status; }
}

function checkedUrl(value, family) {
  let url;
  try { url = new URL(value); } catch { throw new ResolveError('短縮URLを確認してください。', 400); }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || !(family === 'Amazon' ? AMAZON_SHORT_HOSTS.has(url.hostname) || amazonStore(url.hostname) : HOSTS.has(url.hostname))) {
    throw new ResolveError('対応サイトのhttps共有URLだけを展開できます。', 400);
  }
  return url;
}

export function isTikTokShortUrl(value) {
  const url = checkedUrl(value);
  return ['vt.tiktok.com', 'vm.tiktok.com'].includes(url.hostname)
    ? SHORT_PATH.test(url.pathname)
    : /^\/t\/[A-Za-z0-9_-]+\/?$/.test(url.pathname);
}

export async function resolveShortUrl(value, fetcher = fetch) {
  let family = 'TikTok';
  try { if (AMAZON_SHORT_HOSTS.has(new URL(value).hostname)) family = 'Amazon'; } catch {}
  const isShort = (input) => {
    const parsed = checkedUrl(input, family);
    return family === 'Amazon' ? AMAZON_SHORT_HOSTS.has(parsed.hostname) && /^\/(?:d\/)?[A-Za-z0-9_-]+\/?$/.test(parsed.pathname) : isTikTokShortUrl(input);
  };
  if (typeof value !== 'string' || value.length > 4096 || !isShort(value)) {
    throw new ResolveError('対応する短縮URLを1つ貼り付けてください。', 400);
  }
  let url = checkedUrl(value, family);
  // Shared-link query parameters are not needed to follow its short code.
  url.search = ''; url.hash = '';
  const seen = new Set();
  const signal = AbortSignal.timeout(10000);
  for (let hop = 0; hop < 6; hop++) {
    if (seen.has(url.href)) throw new ResolveError('転送先が繰り返されています。動画URLを直接貼り付けてください。');
    seen.add(url.href);
    const response = await fetcher(url.href, {
      method: 'GET', redirect: 'manual', signal,
      headers: { 'User-Agent': 'LinkClean/1.0 (+https://github.com/tecsoc/link-clean)', Accept: 'text/html' },
    });
    const location = response.headers.get('location');
    await response.body?.cancel();
    if (!REDIRECTS.has(response.status) || !location) {
      throw new ResolveError('転送先を取得できませんでした。リンク切れやアクセス制限の可能性があります。動画URLを直接貼り付けてください。');
    }
    let next;
    try { next = checkedUrl(new URL(location, url).href, family); }
    catch { throw new ResolveError('対応サイト以外への転送を検出したため展開を中止しました。'); }
    // Stop before requesting the video page: only its URL is needed.
    if (family === 'Amazon' ? amazonStore(next.hostname) : ['tiktok.com', 'www.tiktok.com', 'm.tiktok.com'].includes(next.hostname) && POST_PATH.test(next.pathname)) {
      const result = cleanUrl(next.href);
      if (result.unresolved || result.warning) throw new ResolveError('転送先の動画URLを確認できませんでした。');
      return { ...result, expanded: true, changed: true };
    }
    if (!isShort(next.href)) throw new ResolveError('転送先に動画・商品URLが見つかりません。リンク切れの可能性があります。');
    url = next;
  }
  throw new ResolveError('転送回数が多いため展開を中止しました。動画URLを直接貼り付けてください。');
}

