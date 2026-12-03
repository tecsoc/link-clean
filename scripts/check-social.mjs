import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const html = await fs.readFile('dist/index.html', 'utf8');
const tags = [...html.matchAll(/<meta\b[^>]+>/g)].map(([tag]) => Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value])));
const meta = (key) => {
  const matches = tags.filter((tag) => tag.property === key || tag.name === key);
  assert.equal(matches.length, 1, `Exactly one ${key}`);
  assert.ok(matches[0].content?.trim(), `${key} must not be empty`);
  return matches[0].content;
};
const canonical = new URL(meta('og:url'));
assert.equal(canonical.protocol, 'https:');
assert.equal(canonical.search, '');
assert.equal(canonical.hash, '');
assert.ok(!['localhost', '127.0.0.1'].includes(canonical.hostname));
assert.ok(html.includes(`rel="canonical" href="${canonical.href}"`));
assert.equal(meta('og:type'), 'website');
assert.equal(meta('og:locale'), 'ja_JP');
assert.equal(meta('twitter:card'), 'summary_large_image');
for (const key of ['title', 'description', 'image', 'image:alt']) assert.equal(meta(`og:${key}`), meta(`twitter:${key}`));
assert.equal(meta('og:image:secure_url'), meta('og:image'));
const robots = await fs.readFile('dist/robots.txt', 'utf8');
for (const agent of ['Twitterbot', 'Slackbot', '*']) {
  assert.ok(robots.includes(`User-agent: ${agent}\nAllow: /\nDisallow: /api/`), `${agent} can crawl previews`);
}
const image = new URL(meta('og:image'));
assert.equal(image.origin, canonical.origin);
assert.equal(image.search, '');
const png = await fs.readFile(`dist${image.pathname}`);
assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
assert.equal(png.readUInt32BE(16), Number(meta('og:image:width')));
assert.equal(png.readUInt32BE(20), Number(meta('og:image:height')));
assert.equal(meta('og:image:type'), 'image/png');
assert.ok(png.byteLength < 5 * 1024 * 1024);
for (const [file, size] of [['apple-touch-icon.png', 180], ['favicon-32.png', 32]]) {
  const icon = await fs.readFile(`dist/${file}`);
  assert.equal(icon.readUInt32BE(16), size);
  assert.equal(icon.readUInt32BE(20), size);
}
assert.ok((await fs.stat('dist/favicon.ico')).size > 0);
console.log('Social metadata, canonical URL, OGP image dimensions and icons: passed');
