;(() => {
  const panel = document.querySelector('#story.phase-film')
  if (!panel) return
  const get = selector => panel.querySelector(selector)
  const video = get('video')
  const play = get('.film-play')
  const audio = get('.film-audio')
  const full = get('.film-full')
  const status = get('[role=status]')
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  let visible = false
  let userPaused = reduce.matches
  let request = 0

  const fullscreen = () => document.fullscreenElement === panel ||
    document.webkitFullscreenElement === panel || !!video.webkitDisplayingFullscreen
  const active = () => !document.hidden && (visible || fullscreen())

  function label(button, text) {
    button.setAttribute('aria-label', text)
    button.title = text
  }
  function update() {
    const playing = !video.paused && !video.ended
    const audible = !video.muted && video.volume > 0
    const expanded = fullscreen()
    panel.classList.toggle('is-playing', playing)
    panel.classList.toggle('has-audio', audible)
    panel.classList.toggle('is-full', expanded)
    label(play, playing ? 'Пауза' : 'Смотреть фильм')
    label(audio, audible ? 'Выключить звук' : 'Включить звук')
    label(full, expanded ? 'Выйти из полноэкранного режима' : 'На весь экран')
  }

  // Withhold the MP4 until the film approaches the viewer. Some browsers
  // otherwise fetch the entire clip despite preload=none when autoplay is set.
  function attach() {
    if (!video.hasAttribute('src') || video.error) video.src = video.dataset.src
  }
  async function start() {
    const id = ++request
    status.textContent = ''
    attach()
    try {
      await video.play()
    } catch (error) {
      if (id !== request) return
      userPaused = true
      status.textContent = error.name === 'NotAllowedError'
        ? 'Нажмите «Смотреть фильм», чтобы начать.'
        : 'Не удалось воспроизвести фильм. Попробуйте ещё раз.'
    }
    update()
  }
  function stop() {
    request++
    video.pause()
    update()
  }
  function followVisibility() {
    if (!active()) stop()
    else if (!userPaused && video.paused) start()
  }

  // Follow the entrance and the press in the portrait crop. In fullscreen
  // the original composition is always visible, including the edges of the desk.
  const portrait = matchMedia('(max-aspect-ratio: 7/5)')
  function reframe(time) {
    if (!portrait.matches) return
    const slide = (a, b) => {
      const t = Math.max(0, Math.min(1, (time-a)/(b-a)))
      return t*t*(3-2*t)
    }
    const position = time < 5 ? 46.5 * slide(.04,1.8)
      : time < 7 ? 37.5 + 17 * slide(5.69,6.8) : 47.8
    video.style.setProperty('--focus', position.toFixed(2) + '%')
  }
  if (video.requestVideoFrameCallback) {
    const followFrame = (_, frame) => {
      reframe(frame.mediaTime)
      video.requestVideoFrameCallback(followFrame)
    }
    video.requestVideoFrameCallback(followFrame)
  } else {
    video.addEventListener('timeupdate', () => reframe(video.currentTime))
  }
  portrait.addEventListener('change', () => reframe(video.currentTime))

  video.muted = true
  play.addEventListener('click', () => {
    userPaused = !video.paused
    if (userPaused) stop()
    else start()
  })
  audio.addEventListener('click', () => {
    video.muted = !video.muted
    if (!video.muted && !video.volume) video.volume = 1
    update()
  })
  for (const event of ['play', 'pause', 'volumechange', 'ended', 'error']) {
    video.addEventListener(event, update)
  }

  const nativeFull = panel.requestFullscreen && document.fullscreenEnabled
  const webkitFull = panel.webkitRequestFullscreen && document.webkitFullscreenEnabled
  full.hidden = !(nativeFull || webkitFull || video.webkitEnterFullscreen)
  full.addEventListener('click', async () => {
    try {
      if (fullscreen()) {
        if (document.fullscreenElement) await document.exitFullscreen()
        else if (document.webkitFullscreenElement) document.webkitExitFullscreen()
        else video.webkitExitFullscreen()
      } else if (nativeFull) await panel.requestFullscreen()
      else if (webkitFull) panel.webkitRequestFullscreen()
      else {
        attach()
        video.webkitEnterFullscreen()
      }
    } catch {
      status.textContent = 'Браузер не открыл фильм на весь экран.'
    }
  })
  for (const event of ['fullscreenchange', 'webkitfullscreenchange']) {
    document.addEventListener(event, update)
  }
  for (const event of ['webkitbeginfullscreen', 'webkitendfullscreen']) {
    video.addEventListener(event, update)
  }

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      // Start when a third is visible, pause just before the last edge leaves.
      visible = entry.isIntersecting && entry.intersectionRatio >= (visible ? .07 : .33)
      followVisibility()
    }, { threshold: [0, .07, .33] })
    observer.observe(panel)
  } else {
    visible = true
    followVisibility()
  }
  document.addEventListener('visibilitychange', followVisibility)
  window.addEventListener('pagehide', stop)
  window.addEventListener('pageshow', followVisibility)
  reduce.addEventListener?.('change', () => {
    if (reduce.matches) { userPaused = true; stop() }
  })
  update()
  get('.film-tools').hidden = false
})()
