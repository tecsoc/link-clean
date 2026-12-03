import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { handleRequest } from '../worker/index.js';
import { resolveShortUrl } from '../worker/resolve.js';

const short = 'https://vt.tiktok.com/ZSexample/';
const post = 'https://www.tiktok.com/@creator/video/7694461731917090069';
const redirect = (location, status = 301) => new Response('ignored', { status, headers: { location } });
const env = { RESOLVE_LIMITER: { limit: async () => ({ success: true }) } };
function request(body = { url: short }, extra = {}) {
  return new Request('https://link-clean.example/api/resolve', {
    method: 'POST', headers: { Origin: 'https://link-clean.example', 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(body),
  });
}

test('resolves short URL from Location without downloading video page or forwarding identity', async () => {
  const calls = [];
  const result = await resolveShortUrl(`${short}?_t=private#share`, async (url, options) => {
    calls.push({ url, options });
    return redirect(`${post}?_r=1&_t=secret&share_app_id=1233`);
  });
  assert.equal(result.url, post);
  assert.equal(result.expanded, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, short);
  assert.equal(calls[0].options.redirect, 'manual');
  assert.equal(calls[0].options.headers.Cookie, undefined);
  assert.equal(calls[0].options.headers.Referer, undefined);
});
test('accepts relative redirects, chained TikTok short links, and handle-free photo paths', async () => {
  let calls = 0;
  const result = await resolveShortUrl('https://www.tiktok.com/t/ZSabc/', async () => {
    calls++;
    return calls === 1 ? redirect('https://vm.tiktok.com/ZSnext/', 302) : redirect('https://www.tiktok.com/@/photo/1234567890123456789?share=secret');
  });
  assert.equal(result.url, 'https://www.tiktok.com/@/photo/1234567890123456789');
  assert.equal(calls, 2);
  const relative = await resolveShortUrl('https://www.tiktok.com/t/ZSabc/', async () => redirect('/@creator/video/123?tracking=secret'));
  assert.equal(relative.url, 'https://www.tiktok.com/@creator/video/123');
});
test('refuses unsafe inputs without outbound network access', async () => {
  for (const url of ['http://vt.tiktok.com/abc/', 'https://vt.tiktok.com:8443/abc/', 'https://user:pass@vt.tiktok.com/abc/', 'https://vt.tiktok.com.evil.example/abc/', 'https://127.0.0.1/abc/', 'https://www.tiktok.com/@creator/video/123', undefined, {}, 'https://vt.tiktok.com/' ]) {
    await assert.rejects(resolveShortUrl(url, () => assert.fail('must not fetch')), { status: 400 });
  }
});
test('validates every redirect before following, blocking credentials, schemes, hosts and non-post fallback', async () => {
  for (const target of ['http://127.0.0.1/private', 'http://www.tiktok.com/@x/video/123', 'https://example.com/video/1', 'https://www.tiktok.com.evil.example/', 'https://user:pass@www.tiktok.com/@x/video/123', 'https://www.tiktok.com/?_r=1', 'https://www.tiktok.com/login', 'javascript:alert(1)']) {
    let calls = 0;
    await assert.rejects(resolveShortUrl(short, async () => { calls++; return redirect(target); }));
    assert.equal(calls, 1, target);
  }
});
test('rejects missing redirect, error status, loops and excessive chains', async () => {
  for (const response of [new Response('blocked', { status: 403 }), new Response('gone'), new Response('', { status: 302 })]) {
    await assert.rejects(resolveShortUrl(short, async () => response));
  }
  let loops = 0;
  await assert.rejects(resolveShortUrl(short, async () => { loops++; return redirect(short); }));
  assert.equal(loops, 1);
  let calls = 0;
  await assert.rejects(resolveShortUrl(short, async () => redirect(`https://vt.tiktok.com/next${++calls}/`)));
  assert.equal(calls, 6);
});
test('API returns cleaned URL with no-store and rejects cross-origin and invalid content', async () => {
  const response = await handleRequest(request(), env, async () => redirect(`${post}?_t=secret`));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).url, post);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await handleRequest(request(undefined, { Origin: 'https://evil.example' }), env)).status, 403);
  assert.equal((await handleRequest(request(undefined, { 'Sec-Fetch-Site': 'cross-site' }), env)).status, 403);
  assert.equal((await handleRequest(request(undefined, { 'Content-Type': 'text/plain' }), env)).status, 415);
  assert.equal((await handleRequest(new Request('https://link-clean.example/api/resolve'), env)).status, 405);
});
test('rejects malformed JSON, oversized stream, invalid inputs and rate limit without fetching', async () => {
  assert.equal((await handleRequest(request({ url: 'https://example.com/' }), env, () => assert.fail())).status, 400);
  const malformed = new Request('https://link-clean.example/api/resolve', { method: 'POST', headers: { Origin:'https://link-clean.example','Content-Type':'application/json' }, body: '{' });
  assert.equal((await handleRequest(malformed, env)).status, 400);
  assert.equal((await handleRequest(request({ url: 'a'.repeat(9000) }), env)).status, 413);
  const denied = { RESOLVE_LIMITER: { limit: async () => ({ success: false }) } };
  const limited = await handleRequest(request(), denied, () => assert.fail());
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '60');
  assert.equal((await handleRequest(request(), {})).status, 503);
});
test('upstream errors and timeouts have safe responses and failed URLs are not exposed', async () => {
  const failure = await handleRequest(request(), env, async () => { throw new Error('private internal details'); });
  assert.equal(failure.status, 502);
  assert.ok(!(await failure.text()).includes('private internal details'));
  const timeout = await handleRequest(request(), env, async () => { throw new DOMException('timeout', 'TimeoutError'); });
  assert.equal(timeout.status, 504);
});
test('runtime entrypoint handles static misses and health without upstream requests', async () => {
  const health = await worker.fetch(new Request('https://link-clean.example/api/health'), { DEPLOY_VERSION: 'abc' }, {});
  assert.deepEqual(await health.json(), { ok: true, version: 'abc' });
  assert.equal((await worker.fetch(new Request('https://link-clean.example/missing'), env, {})).status, 404);
});

test('Amazon short URLs resolve to clean product URLs and stay within Amazon hosts', async () => {
  const result = await resolveShortUrl('https://amzn.asia/d/abc', async () => redirect('https://www.amazon.co.jp/product-title/dp/B0ABC12345/ref=share?tag=secret-22'));
  assert.equal(result.url, 'https://www.amazon.co.jp/dp/B0ABC12345');
  assert.equal(result.service, 'Amazon');
  await assert.rejects(resolveShortUrl('https://amzn.to/abc', async () => redirect('https://example.com/dp/B0ABC12345')));
  await assert.rejects(resolveShortUrl('https://vt.tiktok.com/abc', async () => redirect('https://www.amazon.co.jp/dp/B0ABC12345')));
  await assert.rejects(resolveShortUrl('https://amzn.to/abc', async () => redirect('https://www.amazon.co.jp/hz/wishlist/ls/secret')));
});

test('Instagram share links resolve to clean post URLs without downloading the post', async () => {
  let calls = 0;
  const result = await resolveShortUrl('https://www.instagram.com/share/reel/_o22CKDyw/?igsh=private', async (url) => {
    calls++;
    assert.equal(url, 'https://www.instagram.com/share/reel/_o22CKDyw/');
    return redirect('https://www.instagram.com/reel/DIxIO-ATiiv/?igsh=secret&utm_source=share');
  });
  assert.equal(result.url, 'https://www.instagram.com/reel/DIxIO-ATiiv/');
  assert.equal(result.service, 'Instagram');
  assert.equal(result.unresolved, false);
  assert.equal(calls, 1);
});
test('Instagram supports bare share paths, post share paths and relative redirects', async () => {
  for (const path of ['/share/_o22CKDyw/', '/share/p/ABC_123/', '/share/reel/ABC_123/']) {
    const result = await resolveShortUrl(`https://instagram.com${path}`, async () => redirect('/p/ABC_123/?igsh=secret'));
    assert.equal(result.url, 'https://www.instagram.com/p/ABC_123/');
  }
});
test('Instagram rejects login redirects, stories, foreign hosts and cross-service redirects', async () => {
  for (const location of ['https://www.instagram.com/accounts/login/?next=/reel/ABC/', 'https://www.instagram.com/stories/user/123/', 'https://www.instagram.com.evil.example/p/ABC/', 'https://www.tiktok.com/@user/video/123', 'https://www.amazon.co.jp/dp/B0ABC12345', 'http://www.instagram.com/p/ABC/', 'https://user:pass@www.instagram.com/p/ABC/']) {
    let calls = 0;
    await assert.rejects(resolveShortUrl('https://www.instagram.com/share/ABC_123/', async () => { calls++; return redirect(location); }));
    assert.equal(calls, 1);
  }
  await assert.rejects(resolveShortUrl('https://vt.tiktok.com/ABC/', async () => redirect('https://www.instagram.com/reel/ABC/')));
  await assert.rejects(resolveShortUrl('https://amzn.to/ABC/', async () => redirect('https://www.instagram.com/p/ABC/')));
});
test('Instagram returns safe failure for non-redirect and invalid short URLs', async () => {
  await assert.rejects(resolveShortUrl('https://www.instagram.com/share/reel/ABC/', async () => new Response('login page')));
  for (const url of ['https://www.instagram.com/share/', 'https://www.instagram.com/accounts/login/', 'https://www.instagram.com/reel/ABC/', 'https://instagram.com:8443/share/ABC/', 'https://www.instagram.com/share/reel/a/b/']) {
    await assert.rejects(resolveShortUrl(url, () => assert.fail('must not fetch')), { status: 400 });
  }
});
