export const INSTAGRAM_HOSTS = new Set(['instagram.com', 'www.instagram.com', 'm.instagram.com']);

export function instagramPostPath(pathname) {
  if (pathname.startsWith('/share/')) return null;
  const post = pathname.match(/^\/(?:[A-Za-z0-9_.]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)\/?$/);
  return post ? `/${post[1] === 'reels' ? 'reel' : post[1]}/${post[2]}/` : null;
}

export function isInstagramSharePath(pathname) {
  return /^\/share\/(?:(?:p|reel|reels|tv)\/)?[A-Za-z0-9_-]+\/?$/.test(pathname);
}
