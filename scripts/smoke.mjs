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
// Exercise the public responses used by social crawlers, including Slack's range fetch.
for (const agent of ['Twitterbot/1.0', 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)']) {
  const headers = { 'User-Agent': agent };
  if (agent.startsWith('Slackbot')) headers.Range = 'bytes=0-65535';
  const page = await fetch(base, { headers, signal: signal() });
  assert.ok([200, 206].includes(page.status), `${agent} homepage`);
  const source = await page.text();
  const metadata = (key) => {
    const tag = [...source.matchAll(/<meta\b[^>]+>/g)].map(([value]) => value)
      .find((value) => value.includes(`name="${key}"`) || value.includes(`property="${key}"`));
    assert.ok(tag, `${agent} ${key}`);
    return tag.match(/content="([^"]+)"/)?.[1];
  };
  assert.equal(metadata('twitter:card'), 'summary_large_image');
  const image = new URL(metadata('og:image'));
  assert.equal(metadata('twitter:image'), image.href);
  assert.equal(image.origin, base.origin);
  const response = await fetch(image, { headers, signal: signal() });
  assert.ok([200, 206].includes(response.status), `${agent} image`);
  assert.match(response.headers.get('content-type') || '', /^image\/png/);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.deepEqual(bytes.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.equal(bytes.readUInt32BE(16), 1200);
  assert.equal(bytes.readUInt32BE(20), 630);
  const robots = await fetch(new URL('/robots.txt', base), { headers: { 'User-Agent': agent }, signal: signal() });
  assert.equal(robots.status, 200);
  assert.ok((await robots.text()).includes(`User-agent: ${agent.startsWith('Twitterbot') ? 'Twitterbot' : 'Slackbot'}\nAllow: /`));
}
console.log('X and Slack crawler metadata, PNG image and robots access: passed');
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
