/**
 * Turn the single-entry Vite output into a double-clickable, offline HTML file.
 * Fail the build if an extra chunk appears instead of shipping a broken copy.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (path) => readFileSync(path, 'utf8')
const assets = 'dist/assets'
const notices = [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  '@fontsource-variable/aleo',
  '@fontsource-variable/dm-sans',
]
  .map((name) => name + '\n' + read(join('node_modules', name, 'LICENSE')))
  .join('\n\n')
writeFileSync('dist/THIRD-PARTY.txt', notices)

function oneBundle(extension) {
  const files = readdirSync(assets).filter((file) => file.endsWith(extension))
  if (files.length !== 1) throw new Error('Portable build needs exactly one ' + extension + ' file.')
  return read(join(assets, files[0]))
}

const script = oneBundle('.js').replaceAll(/<\/script/gi, '<\\/script')
const styles = oneBundle('.css').replace(/url\(["']?\.\/([\w.-]+\.woff2)["']?\)/g, (_, name) => {
  const data = readFileSync(join(assets, name)).toString('base64')
  return 'url(data:font/woff2;base64,' + data + ')'
})
const html = read('dist/index.html')
  .replace(
    /<script [^>]*src="\.\/assets\/[^"]+\.js"[^>]*><\/script>/,
    () => '<script type="module">' + script + '</script>',
  )
  .replace(/<link [^>]*href="\.\/assets\/[^"]+\.css"[^>]*>/, () => '<style>' + styles + '</style>')
  .replace(
    '</body>',
    () => '<script type="text/plain" id="third-party-notices">' + notices + '</script>\n</body>',
  )
if (
  !html.includes('data:font/woff2') ||
  !html.includes('<script type="module">') ||
  html.includes('url(./')
) {
  throw new Error('Unexpected Vite bundle output. Check the portable HTML inliner.')
}
writeFileSync('dist/Root-Woodland.html', html)
