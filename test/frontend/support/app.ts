// Lets a test load the app's own modules as Vite does: `@/…`, imports
// without an extension, the YAML of the repository and `import.meta.env`.
// Import this file first, then the app with `await import('@/…')` (static
// imports run before anything is registered). The strings are the French ones.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parse } from 'yaml'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const APP = join(ROOT, 'app/frontend')

const asFile = (path: string) => [path, `${path}.ts`, `${path}.tsx`, join(path, 'index.ts')].find((one) => existsSync(one) && statSync(one).isFile())

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('virtual:') || specifier === '@sentry/react') return { url: `stub:${specifier}`, shortCircuit: true }
    const from = specifier.startsWith('@/') ? join(APP, specifier.slice(2))
      : specifier.startsWith('.') && context.parentURL?.startsWith('file:') ? join(dirname(fileURLToPath(context.parentURL)), specifier) : null
    const file = from && asFile(from)
    return file ? { url: pathToFileURL(file).href, shortCircuit: true } : next(specifier, context)
  },
  load(url, context, next) {
    if (url.startsWith('stub:')) return { format: 'module', source: 'export const captureMessage = () => {}\nexport default {}', shortCircuit: true }
    if (url.endsWith('.yml')) return { format: 'module', source: `export default ${JSON.stringify(parse(readFileSync(fileURLToPath(url), 'utf8')))}`, shortCircuit: true }
    const loaded = next(url, context)
    if (!url.startsWith(pathToFileURL(APP).href) || !String(loaded.source).includes('import.meta.env')) return loaded
    return { ...loaded, source: String(loaded.source).replaceAll('import.meta.env', '({ DEV: true })') }
  },
})

const LOCALES = join(ROOT, 'config/locales')
const { register } = await import(pathToFileURL(join(APP, 'lib/i18n.ts')).href) as typeof import('../../../app/frontend/lib/i18n.ts')
for (const name of readdirSync(LOCALES).filter((file) => file.endsWith('.fr.yml'))) register(name, parse(readFileSync(join(LOCALES, name), 'utf8')))
