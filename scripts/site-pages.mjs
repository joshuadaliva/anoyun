/**
 * Makes website/privacy.html and website/terms.html from the app's own pages (src/pages/Info.tsx), so both say the same.
 * Run it after changing that text: npm run site:pages
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer } from 'vite'

const cacheDir = mkdtempSync(path.join(tmpdir(), 'anoyun-pages-'))
const vite = await createServer({
  configFile: false, cacheDir, logLevel: 'error', appType: 'custom',
  esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  plugins: [{
    // The app's page header has a Back button and pulls in the database: a plain title is enough here
    name: 'plain-header', enforce: 'pre',
    resolveId: (id) => (id === '../components/ui' ? '\0header' : null),
    load: (id) => (id === '\0header' ? `import { createElement as h } from 'react'
      export const PageHeader = ({ title, subtitle }) => h('div', null, h('h1', null, title), h('p', null, subtitle))` : null),
  }],
})

try {
  const { default: Info } = await vite.ssrLoadModule('/src/pages/Info.tsx')
  const { createElement: h } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { MemoryRouter } = await import('react-router')
  for (const [page, title] of [['privacy', 'Privacy Policy'], ['terms', 'Terms of Use']]) {
    const body = renderToStaticMarkup(h(MemoryRouter, null, h(Info, { page })))
      .replace(/ (class|data-discover)="[^"]*"/g, '')
      // Links to screens that only the app has become plain words
      .replace(/<a href="\/(?!privacy|terms)[^"]*">(.*?)<\/a>/g, '$1')
      .replace(/<\/?(div|section)>/g, '')
      .replace(/(<\/(?:p|h1|h2|ul|ol|li)>)/g, '$1\n')
    writeFileSync(new URL(`../website/${page}.html`, import.meta.url), `<!doctype html>
<!-- Made by scripts/site-pages.mjs from src/pages/Info.tsx. Change the text there. -->
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title} · AnoYun</title>
    <link rel="icon" href="/favicon.ico" sizes="48x48" />
    <link rel="icon" href="/icon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/style.css" />
  </head>
  <body>
    <header class="top wrap"><a class="brand" href="/"><img src="/icon.svg" alt="" width="36" height="36" /> AnoYun</a></header>
    <main class="wrap page">
${body.trim()}
    </main>
    <footer class="wrap"><nav aria-label="More"><a href="/">Home</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav></footer>
  </body>
</html>
`)
    console.log(`website/${page}.html`)
  }
} finally {
  await vite.close()
  rmSync(cacheDir, { recursive: true, force: true })
}
