import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'
import { parse, list } from 'postcss'

const shadowHomeStyles = [
  'surface', 'simple-catalog', 'harbor-motion', 'harbor-mobile',
]

function homeFirstPaintCss() {
  const scope = ':where([data-storefront-home])'
  const source = shadowHomeStyles.map(name =>
    readFileSync(new URL('./src/storefront-design/' + name + '.css', import.meta.url), 'utf8'),
  ).join('\n')
  const css = parse(source)
  css.walkRules(rule => {
    if (rule.parent?.type === 'atrule' && rule.parent.name === 'keyframes') return
    if (rule.selector === ':host') { rule.remove(); return }
    rule.selector = list.comma(rule.selector).map(selector => scope + ' ' + selector).join(',')
  })
  const fallback = readFileSync(new URL('./src/storefront-design/harbor-first-paint.css', import.meta.url), 'utf8')
  return css.toString() + '\n' + fallback
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: 'storefront-critical-styles',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'storefront-home-first-paint.css', source: homeFirstPaintCss() })
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const css = ['storefront-theme', 'storefront-startup']
          .map(name => readFileSync(new URL('./public/' + name + '.css', import.meta.url), 'utf8')).join('\n')
        // Let phones discover render-blocking CSS before the module request queue.
        // Swap only adjacent Vite tags, keeping stylesheet order and Worker preload hooks intact.
        const entry = html.replace(
          /(\s*<script type="module"[^>]*><\/script>(?:\s*<link rel="modulepreload"[^>]*>)*)((?:\s*<link rel="stylesheet"[^>]*>)+)/,
          '$2$1',
        )
        return entry.replace('<link rel="stylesheet" href="/storefront-theme.css" />',
          () => `<style data-storefront-critical>body{margin:0}\n${css}</style>`)
      },
    },
  }],
  // Vite 8's default CSS target rewrites authored `max-width` queries into
  // range syntax (`width<=760px`), which iOS Safari before 16.4 ignores, so
  // phones fell back to the desktop layout. Keep classic media queries.
  build: {
    cssTarget: ['chrome87', 'edge88', 'firefox78', 'safari14'],
    // Keep the shared React runtime cacheable when only storefront content changes.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react-runtime', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            // The entry, search and purchase dialogs share these primitives.
            // Bundle them together instead of issuing a request per small shared module.
            { name: 'storefront-shared', test: /[\\/]src[\\/](components[\\/](ui[\\/](button|input|checkbox|dialog)|brand)|lib[\\/]storefront-routing)\.tsx?$/ },
          ],
        },
      },
    },
  },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    host: '127.0.0.1', port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787', changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (proxyRequest, request) => {
            // Only translate the known local dev origin; preserve rejection of
            // unrelated origins by the Worker’s same-origin check.
            if (request.headers.origin === 'http://127.0.0.1:5173') proxyRequest.setHeader('Origin', 'http://127.0.0.1:8787')
          })
        },
      },
    },
  },
})
