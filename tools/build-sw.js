// Runs after `vite build`: writes dist/sw.js, which is src/sw.js plus what this release contains.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

const source = read('src/sw.js');
const page = read('dist/index.html');
const assets = readdirSync(new URL('dist/assets/', root)).sort().map((name) => `./assets/${name}`);
// Asset names contain a hash of their content, so the page covers them.
const version = createHash('sha256').update(page).update(source).digest('hex').slice(0, 12);

const constants = Object.entries({ VERSION: version, PAGE: page, ASSETS: assets })
  .map(([name, value]) => `const ${name} = ${JSON.stringify(value)};\n`);
writeFileSync(new URL('dist/sw.js', root), `${constants.join('')}\n${source}`);
console.log(`dist/sw.js: release ${version}, ${assets.length} assets`);
