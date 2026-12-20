import { existsSync, readFileSync } from 'node:fs'
import { createAssetServer } from 'remix/assets'

const rootDir = process.cwd()
const nodeEnv = process.env.NODE_ENV ?? 'development'
const isDevelopment = nodeEnv === 'development'
const isProduction = nodeEnv === 'production'
const threeBundle = new URL('./generated/terrain-three.js', import.meta.url)
const runtimeBundle = new URL('./generated/runtime.js', import.meta.url)
const polyfillBundle = new URL('./generated/polyfill.js', import.meta.url)
const useRuntime = isProduction && existsSync(runtimeBundle)
const component = import.meta.resolve('remix/component')
const jsxRuntime = import.meta.resolve('remix/component/jsx-runtime')

export const assets = createAssetServer({
  basePath: '/assets',
  rootDir,
  allowFiles: ['app/routes.ts', 'app/**/public/**'],
  allowPackages: ['remix', 'three'],
  scripts: {
    loaders: [(url, context, next) => {
      // Both entry points must see the same runtime and component identity.
      if (useRuntime && url === component) {
        return { format: 'module', source: readFileSync(runtimeBundle, 'utf8'), shortCircuit: true }
      }
      if (useRuntime && url === jsxRuntime) {
        return { format: 'module', source: 'export { Fragment, jsx, jsxDEV, jsxs } from "remix/component"', shortCircuit: true }
      }
      // Bundle the small import-map helpers. Leave ./core.js relative to
      // the original polyfill so only older browsers fetch the shim.
      if (isProduction && url.endsWith('/multiple-import-maps-polyfill/dist/lib/polyfill.js') && existsSync(polyfillBundle)) {
        return { format: 'module', source: readFileSync(polyfillBundle, 'utf8'), shortCircuit: true }
      }
      // Keep Remix fingerprinting and import maps. Installs without lifecycle
      // scripts can still use the original Three.js modules.
      if (url.endsWith('/public/terrain-three.ts') && existsSync(threeBundle)) {
        return { format: 'module', source: readFileSync(threeBundle, 'utf8'), shortCircuit: true }
      }
      return next(url, context)
    }],
  },
  denyFiles: ['app/**/*.test.*'],
  files: {
    extensions: ['.svg', '.png', '.jpg', '.woff2'],
  },
  sourceMaps: isDevelopment ? 'external' : undefined,
  minify: !isDevelopment,
  fingerprint: isProduction,
  watch: isDevelopment,
  target: { chrome: '109', firefox: '115', safari: '16' },
  onError(error) {
    console.error('Asset compilation failed', error)
    return new Response('Internal Server Error', { status: 500 })
  },
})

const entry = 'app/actions/public/entry.ts'

export function getScriptEntry() {
  return assets.getScriptEntry(entry)
}

export function getStylesheetHref() {
  return assets.getHref('app/actions/public/app.css')
}
