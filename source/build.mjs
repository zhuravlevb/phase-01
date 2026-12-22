import { readFile, mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { dir, modules } from './paths.mjs'

const { build } = await import(pathToFileURL(join(modules, 'esbuild/lib/main.js')))
const outfile = resolve(process.argv[2] || join(dir, 'viewer.js'))
const notices = await Promise.all(['three/LICENSE', 'meshoptimizer/LICENSE.md'].map(path => readFile(join(modules, path), 'utf8')))
await mkdir(dirname(outfile), { recursive: true })
await build({
  entryPoints: [join(dir, 'src/viewer.js')],
  nodePaths: [modules],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  outfile, minify: true,
  banner: { js: ['/*!', ...notices, '*/'].join('\n') },
  legalComments: 'inline',
  logLevel: 'info',
})
