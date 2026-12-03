import { INSTAGRAM_HOSTS, instagramPostPath } from './instagram.js';
import { AMAZON_SHORT_HOSTS, amazonStore } from './amazon.js';
const YOUTUBE = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com', 'youtu.be', 'www.youtu.be']);
const TIKTOK = new Set(['tiktok.com', 'www.tiktok.com', 'm.tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com']);
const X = new Set(['x.com', 'www.x.com', 'mobile.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com']);
const TRACKING = /^(utm_.+|fbclid|gclid|dclid|msclkid|ttclid|igshid|igsh|mc_cid|mc_eid|_ga|_gl|si|feature|share_id|share_app_id|sender_device|sender_web_id|is_from_webapp|is_copy_url)$/i;

function parse(input) {
  if (!input.trim()) throw new Error('共有URLを貼り付けてください。');
  if (input.length > 12000) throw new Error('URLが長すぎます。リンク部分だけを貼り付けてください。');
  let url;
  try { url = new URL(input.trim()); } catch { throw new Error('https:// から始まるURLを1つ貼り付けてください。'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('ユーザー名やパスワードを含まない、http / https のURLを使ってください。');
  }
  return url;
}

export function cleanUrl(input, { keepTime = true } = {}) {
  const source = parse(input);
  const url = new URL(source.href);
  const host = url.hostname.toLowerCase();
  let service = 'その他のサイト';
  let warning = '';
  let unresolved = false;
  const removed = [];
  const removeExcept = (allowed) => {
    for (const key of new Set(url.searchParams.keys())) {
      if (!allowed.has(key)) { removed.push(key); url.searchParams.delete(key); }
    }
  };
  if (YOUTUBE.has(host)) {
    service = 'YouTube';
    url.protocol = 'https:';
    if (host === 'youtu.be' || host === 'www.youtu.be') {
      const id = url.pathname.slice(1).split('/')[0];
      if (!/^[\w-]{11}$/.test(id)) throw new Error('YouTubeの動画IDを確認できません。動画の共有URLを貼り付けてください。');
      url.hostname = 'www.youtube.com'; url.pathname = '/watch'; url.searchParams.set('v', id);
    }
    const isWatch = url.pathname === '/watch';
    const isPlaylist = url.pathname === '/playlist';
    const isVideo = isWatch || /^\/(shorts|live|embed)\/[\w-]{11}\/?$/.test(url.pathname);
    const allowed = new Set(isWatch ? ['v'] : isPlaylist ? ['list'] : ['search_query']);
    if (keepTime && isVideo) { allowed.add('t'); allowed.add('start'); allowed.add('end'); }
    removeExcept(allowed);
    if (isWatch && !/^[\w-]{11}$/.test(url.searchParams.get('v') || '')) throw new Error('YouTubeの動画IDが見つかりません。動画の共有URLを確認してください。');
    if (isPlaylist) warning = 'プレイリストのURLです。作成者のアカウントが表示される場合があります。';
    else if (!isVideo) warning = '動画以外のURLです。プロフィールなど、URL自体に含まれるアカウント情報は残ります。';
    if (isVideo && keepTime && /^#t=[\dhms.,]+$/.test(url.hash)) {
      url.searchParams.set('t', url.hash.slice(3));
    }
    url.hash = '';
  } else if (TIKTOK.has(host)) {
    service = 'TikTok'; url.protocol = 'https:';
    const video = url.pathname.match(/^\/@[^/]*\/(video|photo)\/(\d+)\/?$/);
    const player = url.pathname.match(/^\/(?:player\/v1|embed\/v2)\/(\d+)\/?$/);
    const shared = url.pathname.match(/^\/share\/(video|photo)\/(\d+)\/?$/);
    if (video || player || shared) {
      const kind = video?.[1] || shared?.[1] || 'video';
      const id = video?.[2] || player?.[1] || shared?.[2];
      url.hostname = 'www.tiktok.com';
      url.pathname = video ? url.pathname.replace(/\/$/, '') : `/share/${kind}/${id}`;
    } else if (['vm.tiktok.com', 'vt.tiktok.com'].includes(host) || /^\/t\//.test(url.pathname)) {
      unresolved = true;
      warning = '短縮URLの中に共有者の情報が残っている可能性があります。転送先の動画URLに置き換えるまで、共有用のコピーはできません。';
    } else {
      warning = '動画以外のURLです。プロフィールのユーザー名などは消せません。';
    }
    removeExcept(new Set()); url.hash = '';
  } else if (AMAZON_SHORT_HOSTS.has(host)) {
    service = 'Amazon'; unresolved = true;
    removeExcept(new Set()); url.hash = '';
    warning = '短縮URLの転送先を確認してください。';
  } else if (amazonStore(host)) {
    service = 'Amazon'; url.protocol = 'https:';
    const asin = url.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?]|$)/i)?.[1];
    if (asin) {
      url.hostname = 'www.' + amazonStore(host);
      url.pathname = '/dp/' + asin.toUpperCase();
      removeExcept(new Set()); url.hash = '';
    } else {
      removeExcept(new Set(['k', 'node'])); url.hash = '';
      warning = '商品以外のリンクです。ほしい物リストやプロフィールにはアカウント情報が残る場合があります。';
    }
  } else if (X.has(host)) {
    service = 'X'; url.protocol = 'https:'; url.hostname = 'x.com';
    removeExcept(new Set()); url.hash = '';
    if (!/^\/(?:[^/]+\/status|i\/web\/status)\/\d+/.test(url.pathname)) warning = '投稿以外のURLです。プロフィールなど、URL自体に含まれるアカウント情報は残ります。';
  } else if (INSTAGRAM_HOSTS.has(host)) {
    service = 'Instagram'; url.protocol = 'https:'; url.hostname = 'www.instagram.com';
    removeExcept(new Set()); url.hash = '';
    const postPath = instagramPostPath(url.pathname);
    if (postPath) url.pathname = postPath;
    if (/^\/share\//.test(url.pathname)) {
      unresolved = true;
      warning = '短縮URLです。転送先の投稿URLを開き、そのURLを貼り直してください。';
    } else if (!postPath) warning = '投稿以外のURLです。プロフィールのユーザー名などは消せません。';
  } else {
    for (const key of new Set(url.searchParams.keys())) {
      if (TRACKING.test(key)) { removed.push(key); url.searchParams.delete(key); }
    }
    if (host === 't.co') {
      unresolved = true;
      warning = '短縮URLです。転送先のURLを開き、そのURLを貼り直してください。';
    } else warning = 'このサイトは汎用ルールで処理しました。既知の追跡パラメーターだけを除去し、それ以外は残しています。';
  }
  if (url.hash !== source.hash && source.hash) removed.push('フラグメント');
  return { url: url.href, service, removed, unresolved, warning, changed: source.href !== url.href };
}
