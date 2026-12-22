import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const dir = dirname(fileURLToPath(import.meta.url))
const installed = join(dir, 'node_modules')
const workspace = resolve(dir, '../silence-wav/node_modules')
export const modules = existsSync(join(installed, 'esbuild')) ? installed : workspace
if (!existsSync(join(modules, 'esbuild'))) throw Error('Run npm install in the viewer source directory first.')
