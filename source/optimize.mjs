// Convert the embedded glTF from the phase Blender export to a smaller web-only GLB.
// Preserve all mesh names, UVs, colors and material settings. No polygon reduction.
import { readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { modules } from './paths.mjs'

const [, , source, target] = process.argv
if (!source || !target || resolve(source) === resolve(target)) throw Error('Usage: node optimize.mjs master.glb web.glb')
const { MeshoptEncoder } = await import(pathToFileURL(join(modules, 'meshoptimizer/meshopt_encoder.js')))
const { MeshoptDecoder } = await import(pathToFileURL(join(modules, 'meshoptimizer/meshopt_decoder.mjs')))
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready])
const master = await readFile(source)
const jsonEnd = 20 + master.readUInt32LE(12)
const json = JSON.parse(master.toString('utf8', 20, jsonEnd))
const binary = master.subarray(jsonEnd + 8)
if (json.buffers.length !== 1 || json.buffers[0].uri) throw Error('Use an uncompressed self-contained GLB')
const meshopt = 'EXT_meshopt_compression'
const webp = 'EXT_texture_webp'
const chunks = []
const pad = n => (4 - n % 4) % 4
let offset = 0, decoded = 0

function save(bytes) {
  const pointer = { buffer: 0, byteOffset: offset, byteLength: bytes.length }
  chunks.push(bytes, Buffer.alloc(pad(bytes.length)))
  offset += bytes.length + pad(bytes.length)
  return pointer
}

function compressedMesh(raw, count, mode) {
  const byteStride = raw.length / count
  const compressed = MeshoptEncoder.encodeGltfBuffer(raw, count, byteStride, mode)
  // Verify a complete round trip. The triangle encoder may only rotate a
  // triangle's first corner, keeping all vertices and the original winding.
  const check = Buffer.alloc(raw.length)
  MeshoptDecoder.decodeGltfBuffer(check, count, byteStride, compressed, mode)
  if (mode === 'ATTRIBUTES') {
    if (!check.equals(raw)) throw Error('Changed vertex attributes')
  } else {
    const Type = byteStride === 2 ? Uint16Array : Uint32Array
    const a = new Type(raw.buffer, raw.byteOffset, count)
    const b = new Type(check.buffer, check.byteOffset, count)
    for (let i = 0; i < count; i += 3) {
      if (![0, 1, 2].some(j => a[i] === b[i+j] && a[i+1] === b[i+(j+1)%3] && a[i+2] === b[i+(j+2)%3])) throw Error('Changed face')
    }
  }
  const compact = { buffer: 1, byteOffset: decoded, extensions: { [meshopt]: { ...save(compressed), mode, count, byteStride } } }
  decoded += raw.length + pad(raw.length)
  return compact
}

for (const [i, view] of json.bufferViews.entries()) {
  const start = view.byteOffset ?? 0
  const raw = binary.subarray(start, start + view.byteLength)
  const image = json.images.find(img => img.bufferView === i)
  const stream = json.accessors.find(a => a.bufferView === i)
  if (image && image.mimeType === 'image/png' && ['albedo', 'normal'].includes(image.name)) {
    const quality = image.name === 'normal' ? '91' : '86'
    const bytes = execFileSync('cwebp', ['-quiet', '-q', quality, '-sharp_yuv', '-m', '6', '-o', '-', '--', '-'], { input: raw, maxBuffer: 8 << 20 })
    Object.assign(view, save(bytes))
    image.mimeType = 'image/webp'
  } else if (stream && !stream.byteOffset && !view.byteStride && [34962, 34963].includes(view.target)) {
    Object.assign(view, compressedMesh(raw, stream.count, view.target === 34962 ? 'ATTRIBUTES' : 'TRIANGLES'))
  } else {
    Object.assign(view, save(raw))
  }
}

for (const texture of json.textures) {
  if (json.images[texture.source].mimeType !== 'image/webp') continue
  texture.extensions = { ...texture.extensions, [webp]: { source: texture.source } }
  delete texture.source
}
json.extensionsRequired = [...new Set([...(json.extensionsRequired || []), meshopt, webp])]
json.extensionsUsed = [...new Set([...(json.extensionsUsed || []), ...json.extensionsRequired])]
json.buffers = [{ byteLength: offset }, { byteLength: decoded, extensions: { [meshopt]: { fallback: true } } }]
const text = Buffer.from(JSON.stringify(json))
const jsonSize = text.length + pad(text.length)
function words(...numbers) {
  const header = Buffer.alloc(numbers.length * 4)
  numbers.forEach((value, i) => header.writeUInt32LE(value, 4*i))
  return header
}
const web = Buffer.concat([
  words(0x46546C67, 2, 28 + jsonSize + offset, jsonSize, 0x4E4F534A),
  text, Buffer.alloc(pad(text.length), 0x20), words(offset, 0x004E4942), ...chunks,
])
await writeFile(target, web)
console.log(source, master.byteLength, '→', target, web.byteLength, 'bytes;', json.meshes.length, 'meshes')
