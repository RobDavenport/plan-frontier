import { build } from 'esbuild';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const read = file => readFile(file, 'utf8');
const snapshot = JSON.parse(await read('data/catalog.json'));
if (snapshot.schema !== 1 || !snapshot.bench.releases.length ||
    ['agent','webdev','epoch','text','screenshot','gamedev','gamecraft','grail','graphics','frontier3d','studio3d']
      .some(k=>!Object.keys(snapshot[k]?.scores || {}).length) ||
    ['opencode','command','commandPlans','openkodo','mimo'].some(k=>!snapshot[k]?.offers?.length)) {
  throw new Error('Missing or incompatible catalog. Run npm run refresh first.');
}
const app = await build({
  entryPoints: ['web/app.js'], bundle: true, format: 'iife', write: false, target: 'es2021',
  minify: true, legalComments: 'none'
});
const font = await readFile('web/geist.woff2');
const styles = (await read('web/style.css')).replace('geist.woff2', 'data:font/woff2;base64,' + font.toString('base64'));
const icon = 'data:image/svg+xml,' + encodeURIComponent(await read('web/icon.svg'));
// JSON inside a script element must not permit an upstream name to close the tag.
const inserts = {
  STYLE: styles, ICON: icon, SCRIPT: app.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'),
  DATA: JSON.stringify(snapshot).replaceAll('<', '\\u003c'),
  LICENSE: (await read('web/geist-LICENSE.txt')).replaceAll('--', '–')
};
const page = (await read('web/index.html')).replace(/@@([A-Z]+)@@/g, (_, key) => inserts[key]);
await mkdir('site', { recursive: true });
await writeFile('site/index.html', page);
await copyFile('data/catalog.json', 'site/data.json');
await writeFile('site/.nojekyll', '');
console.log('Built portable site/index.html (' + Math.ceil(Buffer.byteLength(page) / 1024) + ' KiB) and site/data.json');
