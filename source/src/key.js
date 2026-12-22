// All three meshes share the cabinet's local +Y axis. The glTF uses metres.
export function powerSwitch(model, request, reduced, travel) {
  const parts = ['power_key', 'power_symbol', 'power_stem'].map(name => {
    const node = model.getObjectByName(name)
    if (!node) throw Error('Missing phase power button part ' + name)
    return { node, rest: node.position.y }
  })
  const stroke = .00185
  const downMs = 82, holdMs = 36, upMs = 164
  let action = null

  function down() {
    action = { start: performance.now(), from: travel.value, release: Infinity }
    request()
  }
  function up() {
    if (!action) return
    // Keep the entire stroke visible even on a tap shorter than a frame.
    action.release = Math.max(performance.now(), action.start + downMs + holdMs)
    request()
  }
  function step(now) {
    if (!action) return
    const { start, from, release } = action
    let depth = 1
    if (now >= release) {
      const t = reduced.matches ? 1 : Math.min(1, (now - release) / upMs)
      // Short spring return, less than 0.06 mm of overshoot.
      depth = (1-t)**2 * (1-1.6*t)
      if (t >= 1) action = null
    } else if (!reduced.matches && now < start + downMs) {
      const t = (now - start) / downMs
      depth = from + (1 - from) * t*t*(3 - 2*t)
    }
    for (const { node, rest } of parts) node.position.y = rest - depth * stroke
    travel.value = Math.max(0, depth)
    if (action && (depth !== 1 || Number.isFinite(release))) request()
  }
  return { down, up, step }
}
