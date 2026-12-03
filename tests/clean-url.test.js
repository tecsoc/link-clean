import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanUrl } from '../src/lib/clean-url.js';

test('YouTube removes sharing identity and playlist context, preserves requested start time', () => {
  const result = cleanUrl('https://youtu.be/dQw4w9WgXcQ?si=secret&t=43&list=private-list&utm_source=chat');
  assert.equal(result.url, 'https://www.youtube.com/watch?t=43&v=dQw4w9WgXcQ');
  assert.deepEqual(result.removed, ['si', 'list', 'utm_source']);
  assert.equal(cleanUrl(result.url, { keepTime: false }).url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
});
test('shorts and hash timestamps keep video functionality without tracking', () => {
  assert.equal(cleanUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ?si=secret&t=20#other').url, 'https://www.youtube.com/shorts/dQw4w9WgXcQ?t=20');
  assert.equal(cleanUrl('https://youtu.be/dQw4w9WgXcQ#t=1m30s').url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s');
});
test('TikTok canonical video has no parameters or fragment', () => {
  const result = cleanUrl('https://www.tiktok.com/@creator/video/7123456789012345678?_t=secret&share_app_id=1233#tracking');
  assert.equal(result.url, 'https://www.tiktok.com/@creator/video/7123456789012345678');
  assert.equal(result.unresolved, false);
});
test('short URLs never report a completed shareable result', () => {
  for (const url of ['https://vm.tiktok.com/abc/?_t=secret', 'https://vt.tiktok.com/abc/', 'https://www.tiktok.com/t/abc/', 'https://t.co/abc', 'https://www.instagram.com/share/abc/']) {
    assert.equal(cleanUrl(url).unresolved, true, url);
  }
});
test('X and Instagram strip all sharing metadata', () => {
  assert.equal(cleanUrl('https://twitter.com/test/status/12345?s=46&t=secret#share').url, 'https://x.com/test/status/12345');
  assert.equal(cleanUrl('https://www.instagram.com/reel/abc/?igsh=secret').url, 'https://www.instagram.com/reel/abc/');
});
test('unknown sites preserve functional and signed parameters and reject lookalike hosts', () => {
  const result = cleanUrl('https://example.com/file?id=42&signature=abc&utm_source=x&fbclid=secret#part');
  assert.equal(result.url, 'https://example.com/file?id=42&signature=abc#part');
  assert.equal(cleanUrl('https://youtube.com.evil.example/watch?v=abc&secret=1').service, 'その他のサイト');
});
test('reject executable URLs, credentials, text, missing video identifiers', () => {
  for (const url of ['', 'hello', 'javascript:alert(1)', 'data:text/html,hi', 'https://user:pass@example.com', 'https://youtube.com/watch?si=secret', 'https://youtu.be/abc']) {
    assert.throws(() => cleanUrl(url), undefined, url);
  }
});
test('warns about profile and playlist identity, handles repeated parameters', () => {
  assert.ok(cleanUrl('https://x.com/me?s=1').warning);
  assert.ok(cleanUrl('https://www.youtube.com/playlist?list=abc&si=secret').warning);
  assert.equal(cleanUrl('https://x.com/user/status/123?s=1&s=2').url, 'https://x.com/user/status/123');
});
test('cleaning is idempotent for supported canonical links', () => {
  for (const url of ['https://youtu.be/dQw4w9WgXcQ?si=secret', 'https://www.tiktok.com/@a/photo/123?_t=a', 'https://x.com/a/status/123?s=1', 'https://example.com/?id=1&utm_source=x']) {
    const first = cleanUrl(url).url;
    assert.equal(cleanUrl(first).url, first);
  }
});

test('Amazon canonicalizes product links and removes affiliate and sharing identifiers', () => {
  assert.equal(cleanUrl('https://www.amazon.co.jp/title/dp/B0ABC12345/ref=sr_1_1?tag=private-22&linkCode=abc&th=1').url, 'https://www.amazon.co.jp/dp/B0ABC12345');
  assert.equal(cleanUrl('https://amazon.com/gp/product/B0ABC12345?tag=abc').url, 'https://www.amazon.com/dp/B0ABC12345');
  assert.equal(cleanUrl('https://amzn.asia/d/abc').unresolved, true);
  assert.equal(cleanUrl('https://a.co/abc').unresolved, true);
  assert.ok(cleanUrl('https://www.amazon.co.jp/hz/wishlist/ls/secret').warning);
  assert.equal(cleanUrl('https://amazon.co.jp.evil.example/dp/B0ABC12345').service, 'その他のサイト');
});

test('Instagram canonicalizes post paths and removes sharing parameters', () => {
  assert.equal(cleanUrl('https://instagram.com/user/reel/ABC_123/?igsh=secret#share').url, 'https://www.instagram.com/reel/ABC_123/');
  assert.equal(cleanUrl('https://www.instagram.com/reels/ABC_123?utm_source=share').url, 'https://www.instagram.com/reel/ABC_123/');
  assert.equal(cleanUrl('https://www.instagram.com/share/p/ABC_123/?igsh=secret').unresolved, true);
  assert.ok(cleanUrl('https://www.instagram.com/user/').warning);
});
