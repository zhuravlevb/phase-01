import {readFileSync, writeFileSync} from 'node:fs'
const assets = new URL('../assets/', import.meta.url)
const encoded = readFileSync(new URL('phase-01.glb',assets)).toString('base64')
writeFileSync(new URL('offline-model.js',assets),'window.PHASE_GLB="data:model/gltf-binary;base64,' + encoded + '";')
