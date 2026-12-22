;(() => {
  const panel = document.querySelector('#model.p3')
  if (!panel) return
  const get = selector => panel.querySelector(selector)
  const host = get('.p3-surface')
  const still = get('.p3-still')
  const full = get('.p3-full')
  const stateText = get('.p3-state')
  const info = get('.p3-info')
  const retry = get('.p3-retry')
  const views = Array.from(panel.querySelectorAll('[data-view]'))
  const presets = {
    angle: ['floating', 728, 1350],
    front: ['front', 728, 1350],
    top: ['top', 800, 1620],
    back: ['rear', 728, 1350]
  }
  let api = null
  let active = 'top'
  let state
  let busy = false
  let expanded = false

  function markView(name) {
    active = name
    for (const b of views) b.setAttribute('aria-pressed', b.dataset.view === name)
  }
  function showView(name) {
    markView(name)
    if (api) return api.setView(name)
    const [image, small, large] = presets[name]
    const path = w => './images/' + image + '-' + w + '.webp'
    still.sizes = name === 'top' ? '(max-width: 790px) 90vw, min(95vw, 118svh)' : 'min(90vw, 61svh)'
    still.srcset = path(small) + ' ' + small + 'w, ' + path(large) + ' ' + large + 'w'
    still.src = path(small)
    still.toggleAttribute('data-top', name === 'top')
    still.alt = 'Колонка phase 01, ' + views.find(b => b.dataset.view === name).textContent.toLowerCase()
  }
  function sync(next) {
    state = next
    stateText.textContent = state.power
      ? 'Колонка включена. Шумоподавление ' + state.level + '%.'
      : 'Колонка выключена.'
  }
  for (const b of views) b.addEventListener('click', () => showView(b.dataset.view))
  for (const b of panel.querySelectorAll('[data-factor]')) {
    b.addEventListener('click', () => api?.zoomBy(Number(b.dataset.factor)))
  }
  get('.p3-reset').addEventListener('click', () => {
    api?.setLevel(65)
    showView('top')
  })

  function bindCanvas(canvas) {
    canvas.tabIndex = 0
    canvas.setAttribute('role', 'application')
    canvas.setAttribute('aria-label', 'Интерактивная модель phase 01')
    canvas.setAttribute('aria-describedby', 'p3-keys')
    canvas.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight ArrowUp ArrowDown Home - Plus Space')
    canvas.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (['ArrowRight','ArrowLeft'].includes(e.key)) {
        const step = e.key === 'ArrowLeft' ? -1 : 1
        const i = Math.max(0, views.findIndex(b => b.dataset.view === active))
        showView(views[(i + step + views.length) % views.length].dataset.view)
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const step = e.key === 'ArrowUp' ? 1 : -1
        api.setLevel(Math.max(1, Math.min(100, state.level + step)))
      } else if (e.key === ' ') {
        if (!e.repeat) api.setPower(!state.power)
      } else if (e.key === 'Home') get('.p3-reset').click()
      else if (['+', '='].includes(e.key)) api.zoomBy(1.25)
      else if (e.key === '-') api.zoomBy(.8)
      else return
      e.preventDefault()
    })
    // Dragging the body leaves the preset. The dial and power switch keep it.
    canvas.addEventListener('pointermove', e => {
      if (active && e.buttons === 1 && e.isPrimary && ['grab', 'grabbing'].includes(canvas.style.cursor)) markView(null)
    })
  }
  function script(src) {
    return new Promise((resolve, reject) => {
      const tag = document.createElement('script')
      tag.src = src
      tag.onload = resolve
      tag.onerror = () => { tag.remove(); reject(new Error('viewer')) }
      document.head.appendChild(tag)
    })
  }
  async function loadModel() {
    if (busy || api) return
    busy = true
    retry.hidden = true
    host.setAttribute('aria-busy', 'true')
    info.textContent = 'Загружаем модель…'
    try {
      await Promise.all([
        window.phaseViewer ? null : script('./assets/viewer.js'),
        location.protocol === 'file:' && !window.PHASE_GLB ? script('./assets/offline-model.js') : null
      ])
      api = await window.phaseViewer({
        host, url: window.PHASE_GLB || './assets/phase-01.glb', onChange: sync
      })
      bindCanvas(host.querySelector('canvas'))
      if (active !== 'angle') api.setView(active)
      panel.classList.remove('is-fallback')
      get('.p3-hint').hidden = get('.p3-zoom').hidden = false
      info.textContent = 'Вращайте за корпус'
      still.hidden = true
    } catch {
      api?.dispose()
      api = null
      panel.classList.add('is-fallback')
      info.textContent = '3D недоступно. Выберите ракурс на фото.'
      retry.hidden = false
    } finally {
      host.removeAttribute('aria-busy')
      get('.p3-views').hidden = full.hidden = false
      busy = false
    }
  }
  // Native fullscreen where available, with an in-page equivalent on mobile.
  function setExpanded(next) {
    if (expanded === next) return
    expanded = next
    panel.classList.toggle('is-open', expanded)
    full.title = expanded ? 'Выйти из полноэкранного режима' : 'На весь экран'
    full.setAttribute('aria-label', full.title)
    if (expanded) {
      panel.setAttribute('role','dialog')
      panel.setAttribute('aria-modal','true')
    } else {
      panel.removeAttribute('role')
      panel.removeAttribute('aria-modal')
    }
    full.focus({ preventScroll: true })
  }
  async function toggleFullscreen() {
    if (document.fullscreenElement === panel) {
      await document.exitFullscreen()
    } else if (expanded) {
      setExpanded(false)
    } else {
      if (document.fullscreenEnabled && panel.requestFullscreen) {
        try {
          await panel.requestFullscreen()
          return
        } catch { /* iOS or a restricted iframe */ }
      }
      setExpanded(true)
    }
  }
  full.addEventListener('click', toggleFullscreen)
  document.addEventListener('fullscreenchange', () => setExpanded(document.fullscreenElement === panel))
  panel.addEventListener('keydown', e => {
    if (!expanded) return
    if (e.key === 'Escape') {
      e.preventDefault()
      toggleFullscreen()
    }
    if (e.key !== 'Tab') return
    const focusable = [...panel.querySelectorAll('button, canvas')].filter(el => el.getClientRects().length)
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (e.target === (e.shiftKey ? first : last)) {
      e.preventDefault()
      ;(e.shiftKey ? last : first).focus()
    }
  })
  retry.addEventListener('click', loadModel)
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      loadModel()
    }, { rootMargin: '360px 0px' })
    observer.observe(panel)
  } else loadModel()
})()
