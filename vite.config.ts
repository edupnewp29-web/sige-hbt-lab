import { writeFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { VERSION, VERSION_DATE } from './src/content/version.ts';
import { APP_ID } from './src/update/check.ts';

const OUT = 'SiGe_HBT_Lab.html';
/** `vite build --mode single`：把 JS、CSS、字型、Worker 全部塞進一個 HTML，可直接雙擊以 file:// 開啟 */
const single = (): Plugin => ({
  name: 'single-file', enforce: 'post',
  generateBundle(_, bundle) {
    const all = Object.values(bundle);
    const html = all.find((f) => f.fileName === 'index.html'); if (html?.type !== 'asset') throw new Error('找不到 index.html');
    const js = all.filter((f) => f.type === 'chunk'); if (js.length !== 1) throw new Error(`預期 1 個 JS chunk，得到 ${js.length}`);
    const css = all.flatMap((f) => (f.type === 'asset' && f.fileName.endsWith('.css') ? [String(f.source)] : [])).join('\n')
      .replace(/,\s*url\([^)]*\)\s*format\(["']?(?:woff|truetype)["']?\)/g, ''); // 只留 woff2
    const code = (js[0] as { code: string }).code.replace(/<\/script/gi, '<\\/script');
    const page = String(html.source).replace(/<link data-web[^>]*>\s*/g, '').replace(/<script data-file-notice>[\s\S]*?<\/script>/, '').replace(/<script type="module"[^>]*><\/script>/, '').replace(/<link rel="stylesheet"[^>]*>/, '')
      .replace('</head>', () => `<style>${css}</style></head>`).replace('</body>', () => `<script type="module">${code}</script></body>`);
    if (/(?:src|href)="\.?\/?assets\//.test(page) || /url\(["']?\.?\/?assets\//.test(page)) throw new Error('仍有外部資源未內嵌');
    writeFileSync(OUT, page); console.log(`${OUT}  ${(page.length / 1024).toFixed(0)} kB`);
  },
});
/** 線上版：由 version.ts 產生 version.json，並在 index.html 標上版本，供開著的舊版比對 */
const versionInfo = (): Plugin => ({
  name: 'version-info',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'app-version', content: VERSION }, injectTo: 'head' }],
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ app: APP_ID, v: VERSION, date: VERSION_DATE }) }); },
});
export default defineConfig(({ mode }) => ({
  base: './',
  worker: { format: 'iife' as const },
  plugins: mode === 'single' ? [single()] : [versionInfo()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, ...(mode === 'single' ? { write: false, assetsInlineLimit: 1e8 } : {}) },
  test: { include: ['tests/*.test.ts'], environment: 'node' as const },
}));
