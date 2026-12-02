import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('/tmp/l20b-pw/node_modules/');
const { chromium } = require('playwright-core');
export async function open() {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('CERR', m.text()); });
  await page.goto('http://localhost:8101/r.html'); await page.waitForFunction('window.ready');
  return { browser, page, async shot(out, name, opts) { const r = await page.evaluate(([n, o]) => window.shot(n, o), [name, opts]); fs.writeFileSync(out, Buffer.from(r.url.split(',')[1], 'base64')); return r; } };
}
