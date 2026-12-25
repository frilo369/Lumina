// Node test hooks: Vite asset imports (SVG, WebP, raw icons) resolve to placeholder strings.
const asset = /\.(svg|webp|png|jpe?g|css)(\?raw)?$/i

export async function resolve(specifier, context, next) {
  if (asset.test(specifier)) return { url: 'lumina-asset:' + encodeURIComponent(specifier), shortCircuit: true }
  return next(specifier, context)
}

export async function load(url, context, next) {
  if (url.startsWith('lumina-asset:')) {
    const name = decodeURIComponent(url.slice('lumina-asset:'.length))
    const source = name.endsWith('?raw') ? '<svg data-icon="' + name.replace(/"/g, '') + '"></svg>' : name
    return { format: 'module', source: 'export default ' + JSON.stringify(source), shortCircuit: true }
  }
  return next(url, context)
}
