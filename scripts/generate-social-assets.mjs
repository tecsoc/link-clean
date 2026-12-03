import fs from 'node:fs/promises';
import sharp from 'sharp';
import { site } from '../src/lib/site.js';

await sharp('assets/ogp.svg').resize(site.image.width, site.image.height).png().toFile(`public${site.image.path}`);
const icon = 'public/favicon.svg';
await sharp(icon).resize(180, 180).png().toFile('public/apple-touch-icon.png');
await sharp(icon).resize(32, 32).png().toFile('public/favicon-32.png');
const icons = await Promise.all([16, 32].map((size) => sharp(icon).resize(size, size).png().toBuffer()));
const header = Buffer.alloc(6 + icons.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(icons.length, 4);
let offset = header.length;
icons.forEach((bytes, index) => {
  const entry = 6 + index * 16;
  header[entry] = header[entry + 1] = [16, 32][index];
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(bytes.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += bytes.length;
});
await fs.writeFile('public/favicon.ico', Buffer.concat([header, ...icons]));
console.log(`Generated ${site.image.path} (${site.image.width} × ${site.image.height}), favicon and Apple touch icon.`);
