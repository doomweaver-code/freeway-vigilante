import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// Local file pages cannot fetch sibling modules, models or WebAssembly.
// Embed the game in the built page while keeping dev server assets separate.
export default defineConfig({
  build: {
    assetsInlineLimit: 10_000_000,
    modulePreload: false,
    rolldownOptions: { output: { codeSplitting: false } }
  },
  plugins: [{
    name: 'game-template',
    transformIndexHtml: {
      order: 'pre',
      handler(html, { path }) {
        return path === '/index.html' ? readFileSync('game.html', 'utf8') : html
      }
    }
  }, {
    name: 'portable-game',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html, { bundle }) {
      function embedded(file, mime) {
        return 'data:' + mime + ';base64,' + readFileSync('public/' + file).toString('base64')
      }
      function inline(path, content, files) {
        for (const [file, mime] of Object.entries(files)) {
          if (!content.includes('/' + file)) throw new Error('Missing ' + file + ' in ' + path)
          content = content.replaceAll('/' + file, embedded(file, mime))
        }
        return content
      }
      const entry = Object.values(bundle).find(item => item.isEntry)
      const css = Object.values(bundle).find(item => item.fileName.endsWith('.css'))
      const script = inline(entry.fileName, entry.code, {
        'fleet.glb': 'model/gltf-binary',
        'dead-air.ogg': 'audio/ogg',
        'effekseer/effekseer.wasm': 'application/wasm',
        'sparks.efk': 'application/octet-stream'
      })
      const styles = inline(css.fileName, css.source, {
        'freeway.woff2': 'font/woff2',
        'instruments.webp': 'image/webp',
        'sunset.webp': 'image/webp'
      })
      const runtime = readFileSync('public/effekseer/effekseer.min.js', 'utf8')
      const license = readFileSync('public/effekseer/LICENSE', 'utf8')
      return inline('index.html', html, { 'freeway-vigilante.png': 'image/png' })
        .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + styles + '</style>')
        .replace('<script src="/effekseer/effekseer.min.js"></script>', () =>
          '<!--' + license + '--><script>' + runtime + '</script>')
        .replace(/<script type="module"[^>]*><\/script>/, () =>
          '<script type="module">' + script.replaceAll('</script', '<\\/script') + '</script>')
    }
  }]
})
