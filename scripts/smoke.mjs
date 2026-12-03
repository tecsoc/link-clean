import assert from 'node:assert/strict';
const base = new URL(process.env.PUBLIC_SITE_URL);
const signal = () => AbortSignal.timeout(15000);
const health = await fetch(new URL('/api/health', base), { signal: signal() });
assert.equal(health.status, 200, 'health endpoint');
const state = await health.json();
assert.equal(state.ok, true);
if (process.env.EXPECTED_VERSION) assert.equal(state.version, process.env.EXPECTED_VERSION, 'deployed commit');
const html = await fetch(base, { signal: signal() });
assert.equal(html.status, 200, 'static homepage');
assert.match(await html.text(), /Link Clean/);
assert.match(html.headers.get('content-security-policy') || '', /connect-src 'self'/);
const api = (url, origin = base.origin) => fetch(new URL('/api/resolve', base), {
  method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
  body: JSON.stringify({ url }), signal: signal(),
});
assert.equal((await api('https://example.com/private')).status, 400, 'reject unsupported target');
assert.equal((await api('https://vt.tiktok.com/test/', 'https://example.com')).status, 403, 'reject foreign origin');
if (process.env.SMOKE_TIKTOK_URL) {
  const resolved = await api(process.env.SMOKE_TIKTOK_URL);
  const data = await resolved.json();
  assert.equal(resolved.status, 200, 'live TikTok redirect');
  const url = new URL(data.url);
  assert.equal(url.hostname, 'www.tiktok.com');
  assert.match(url.pathname, /^\/@[^/]*\/(video|photo)\/\d+\/?$/);
  assert.equal(url.search, '');
  assert.equal(url.hash, '');
  console.log('Live TikTok redirect: passed');
}
console.log(`Static assets, API validation, origin restrictions, version: passed (${base.origin})`);
