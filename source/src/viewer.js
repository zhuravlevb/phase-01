import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { meter } from './meter.js'
import { light, createEnvironment } from './light.js'

const views = new Map([
  ['angle', [27, 31]], ['front', [0, 0]], ['top', [0, 90]], ['back', [180, 0]]
])
const rad = T.MathUtils.degToRad
const vec = (...args) => new T.Vector3(...args)
const spherical = position => new T.Spherical().setFromVector3(position)

// Keep the model centered when the frame changes, independent of the window size.
// Sample the corners of the entire assembly including the stand and dial.
function fit(name, camera, size) {
  const [azimuth, elevation] = views.get(name).map(rad)
  const pose = new T.Spherical(1, Math.max(.00001, Math.PI/2 - elevation), azimuth)
  pose.radius = distanceFor(pose, camera, size, name === 'top' ? .92 : .88, name === 'angle' ? .90 : .84)
  return pose
}

function distanceFor(pose, camera, size, fillX, fillY) {
  const azimuth = pose.theta
  const axis = vec().setFromSphericalCoords(1, pose.phi, azimuth)
  const right = vec(Math.cos(azimuth), 0, -Math.sin(azimuth))
  const up = vec().crossVectors(axis, right)
  const halfY = Math.tan(rad(camera.fov) / 2)
  const fx = halfY * camera.aspect * fillX
  const fy = halfY * fillY
  let d = 0
  for (const x of [-.5,.5]) for (const y of [-.5,.5]) for (const z of [-.5,.5]) {
    const point = vec(x, y, z).multiply(size)
    d = Math.max(d, point.dot(axis) + Math.max(Math.abs(point.dot(right))/fx, Math.abs(point.dot(up))/fy))
  }
  return d
}

function freeScene(scene) {
  const resources = new Set()
  scene.traverse(node => {
    if (!node.isMesh) return
    resources.add(node.geometry)
    for (const mat of [node.material].flat()) {
      resources.add(mat)
      for (const item of Object.values(mat)) if (item?.isTexture) resources.add(item)
    }
  })
  for (const resource of resources) {
    if (resource.isTexture) resource.image?.close?.()
    resource.dispose()
  }
  scene.clear()
}

async function phaseViewer({ host, url, onChange = () => {} }) {
  if (!(host instanceof HTMLElement) || !url) throw TypeError('Expected a host and GLB URL')
  const canvas = document.createElement('canvas')
  canvas.setAttribute('role','img')
  canvas.setAttribute('aria-label','Модель phase 01. Перетащите для вращения. Нажмите жёлтую кнопку или потяните регулятор вправо и вверх.')
  Object.assign(canvas.style, {
    display: 'block', width: '100%', height: '100%', cursor: 'grab',
    backgroundColor: '#f2f2f0', userSelect: 'none'
  })
  const events = new AbortController()
  const { signal } = events
  const scene = new T.Scene()
  const keyTravel = { value: 0 }
  const camera = new T.PerspectiveCamera(29, 1, .005, 60)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let renderer, controls, environment, intensity, resizeObserver, intersectionObserver
  let frame = 0, visible = false, disposed = false, contextLost = false
  let tween = null, view = 'angle', zoom = 1, size, width, height
  let freeZoom = false

  function dispose() {
    if (disposed) return
    disposed = true
    cancelAnimationFrame(frame)
    resizeObserver?.disconnect()
    intersectionObserver?.disconnect()
    events.abort()
    controls?.dispose()
    scene.environment = null
    environment?.dispose()
    freeScene(scene)
    renderer?.dispose()
    canvas.remove()
  }

  function request() {
    if (disposed || document.hidden || !visible || !width || !height || contextLost) {
      cancelAnimationFrame(frame)
      frame = 0
    } else if (!frame) {
      frame = requestAnimationFrame(draw)
    }
  }

  function draw() {
    frame = 0
    if (tween) {
      const {begin, end, start, duration} = tween
      const t = Math.min(1, (performance.now() - start) / duration)
      const eased = t*t*(3 - 2*t)
      const next = begin.clone()
      for (const key of ['theta', 'phi', 'radius']) next[key] += eased * (end[key] - begin[key])
      camera.position.setFromSpherical(next)
      if (t < 1) request()
      else tween = null
    }
    controls.update()
    // The top view is shallow and can fit a much closer lens. Pull back just
    // enough to keep the feet in frame when leaving it. A deliberate pinch
    // or zoom command overrides this framing for inspecting small details.
    if (!freeZoom && !tween?.fromZoom && (!view || tween)) {
      const pose = spherical(camera.position)
      const safe = distanceFor(pose, camera, size, .94, .94)
      if (pose.radius < safe) camera.position.setLength(safe)
    }
    intensity.step()
    renderer.render(scene, camera)
  }

  function orbit() {
    tween = null
    view = null
    zoom = 1
  }

  function move(end, duration) {
    // Drop residual movement from a previous drag before taking over.
    controls.enableDamping = false
    controls.update()
    controls.enableDamping = !reduced.matches
    if (duration && !reduced.matches) {
      const begin = spherical(camera.position)
      end.theta += Math.round((begin.theta - end.theta)/(2*Math.PI)) * 2*Math.PI
      tween = { begin, end, start: performance.now(), duration, fromZoom: freeZoom }
    } else {
      tween = null
      camera.position.setFromSpherical(end)
      controls.update()
    }
    request()
  }

  function setView(name) {
    if (!views.has(name) || disposed) return
    view = name
    zoom = 1
    move(fit(view, camera, size), 560)
    freeZoom = false
  }

  function zoomBy(factor) {
    if (!Number.isFinite(factor) || factor <= 0 || disposed) return
    freeZoom = true
    const end = tween?.end.clone() || spherical(camera.position)
    end.radius = T.MathUtils.clamp(end.radius / factor, controls.minDistance, controls.maxDistance)
    if (view) zoom = fit(view, camera, size).radius / end.radius
    move(end, tween ? 360 : 190)
  }

  function resize() {
    width = host.clientWidth
    height = host.clientHeight
    if (!width || !height) return request()
    const oldFit = fit('angle',camera,size)
    // Keep fine weave legible without an unlimited rendering cost on Retina.
    const ratio = Math.min(2.4, Math.max(1.45, devicePixelRatio), Math.sqrt(4200000/(width*height)))
    renderer.setDrawingBufferSize(width, height, ratio)
    camera.aspect = width/height
    camera.updateProjectionMatrix()
    const angle = fit('angle',camera,size)
    controls.maxDistance = Math.max(6, angle.radius * 2.45)
    const end = view ? fit(view,camera,size) : spherical(camera.position)
    end.radius *= view ? 1/zoom : angle.radius/oldFit.radius
    move(end, 0)
  }

  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false })
    renderer.toneMapping = T.NeutralToneMapping
    renderer.toneMappingExposure = .685
    const asset = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url)
    const model = asset.scene
    const bounds = new T.Box3().setFromObject(model, true)
    size = bounds.getSize(vec())
    const scale = 1 / Math.max(...size)
    const group = new T.Group()
    group.add(model)
    group.scale.setScalar(scale)
    group.position.copy(bounds.getCenter(vec())).multiplyScalar(-scale)
    size.multiplyScalar(scale)
    scene.add(group)
    environment = light(renderer, scene, model, -size.y/2, keyTravel)
    renderer.setClearColor(0xf2f2f0, 1)

    // Ordinary wheel scrolling stays with the page. Zoom by pinch or Ctrl + wheel.
    canvas.addEventListener('wheel', e => {
      if (!e.ctrlKey && !e.metaKey) e.stopImmediatePropagation()
      else freeZoom = true
    }, { passive: true, capture: true, signal })
    canvas.addEventListener('pointerdown', e => {
      if (e.button === 1 || !e.isPrimary) freeZoom = true
    }, { passive: true, capture: true, signal })
    controls = new OrbitControls(camera, canvas)
    controls.cursorStyle = 'grab'
    controls.enablePan = false
    controls.rotateSpeed = .75
    controls.zoomSpeed = .9
    controls.maxPolarAngle = Math.PI/2
    controls.minPolarAngle = .00001
    controls.minDistance = .54*size.length()
    controls.dampingFactor = .15
    controls.addEventListener('change', request)
    controls.addEventListener('start', orbit)
    intensity = meter(model, camera, canvas, controls, request, () => { if (tween) orbit() }, reduced, onChange, signal, keyTravel)
    host.appendChild(canvas)
    resize()
    resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(host)
    intersectionObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      request()
    })
    intersectionObserver.observe(host)
    document.addEventListener('visibilitychange', request, {signal})
    canvas.addEventListener('webglcontextlost', () => { contextLost = true; request() }, {signal})
    canvas.addEventListener('webglcontextrestored', () => {
      contextLost = false
      environment.dispose()
      scene.environment = null
      environment = createEnvironment(renderer, scene)
      renderer.setClearColor(0xf2f2f0, 1)
      request()
    }, {signal})

    return {
      setView, zoomBy, dispose,
      setPower: value => { if (!disposed) intensity.setPower(value) },
      setLevel: value => { if (!disposed) intensity.setLevel(value) },
      reset() {
        if (disposed) return
        setView('angle')
        intensity.setLevel(65)
      }
    }
  } catch (error) {
    dispose()
    throw error
  }
}

window.phaseViewer = phaseViewer
