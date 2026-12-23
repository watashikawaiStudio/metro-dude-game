import esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

async function build() {
  const result = await esbuild.build({
    entryPoints: [path.join(ROOT, 'src/main.js')],
    bundle: true,
    loader: {'.wasm':'binary'},
    banner: {js:'/*! '+fs.readFileSync(path.join(ROOT,'urbanai/LICENSE'),'utf8')+' */'},
    minify: true,
    format: 'iife',
    target: ['es2020'],
    write: false,
    logLevel: 'info',
  });

  const code = result.outputFiles[0].text;
  const template = fs.readFileSync(path.join(ROOT, 'template.html'), 'utf8');
  if (!template.includes('<!-- __BUNDLE_SCRIPT__ -->')) {
    throw new Error('Missing <!-- __BUNDLE_SCRIPT__ --> placeholder in template.html');
  }
  const html = template.replace('<!-- __BUNDLE_SCRIPT__ -->', () => `<script>${code}</script>`);

  fs.writeFileSync(path.join(ROOT, 'index.html'), html, 'utf8');
  fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'dist/index.html'), html, 'utf8');
  console.log(`Built Theft City Westhaven: ${(html.length / 1024).toFixed(1)} KB -> index.html & dist/index.html`);
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
