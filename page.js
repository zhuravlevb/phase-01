;(() => {
  const $ = sel => document.querySelector(sel)
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const compact = matchMedia('(max-aspect-ratio: 21/20), (max-width: 700px)')
  const short = matchMedia('(max-height: 430px), (min-aspect-ratio: 5/2)')
  const opening = $('.opening')
  const frame = $('.opening-frame')
  const mark = $('.wordmark')
  const speaker = $('.product')
  const arrow = $('.scroll-in')
  const caption = $('.intro')
  const lines = [...caption.children]
  const clamp = x => Math.max(0, Math.min(1, x))
  const mix = (a,b,t) => a + (b-a)*t
  const ease = (a,b,x) => {
    const t = clamp((x-a)/(b-a))
    return t*t*(3-2*t)
  }
  let layout, previous, pending = false

  // Native scroll moves the entire sequence. Only transforms change in each frame.
  function render() {
    pending = false
    if (!layout) return
    const {w,h,logo,distance,stack,textTop} = layout
    const p = clamp(-opening.getBoundingClientRect().top / distance)
    if (p === previous) return
    previous = p
    const reveal = 1 - (1-clamp(p / .52)) ** 1.65
    const settle = ease(.4, .75, p)
    const start = stack ? Math.min(w*1.52, h*1.12) : Math.min(w*1.1, h*1.95)
    const large = Math.min(w*(stack ? 1.31 : 1.2), h*1.15)
    const small = stack ? Math.min(w*1.28, (textTop-logo*.44)*1.23) : Math.min(w*.68,h*1.01)
    const size = mix(mix(start,large,reveal),small,settle)
    const x = mix(w*.51, stack ? w*.51 : w*.963 - small*.343, settle)
    const from = Math.max(logo + start*.375 + .01*h, stack ? h*.51 : 0)
    const cy = stack ? Math.min(h*.49, from-h*.06, logo*.56+large*.365) : h*.51
    const end = stack ? Math.min(textTop*.5+logo*.15, logo*.63+small*.365) : h*.568
    const y = mix(mix(from,cy,reveal),end,settle)
    speaker.style.transform = 'translate3d('+(x-w/2)+'px,'+(y-w/2)+'px,0) scale('+size/w+')'
    arrow.style.opacity = 1-ease(0,.15,p)
    arrow.inert = p >= .15
    caption.inert = p < .8
    for (const [i,line] of lines.entries()) {
      const t = ease(.66+i*.05, .82+i*.05, p)
      line.style.visibility = t > 0 ? 'visible' : 'hidden'
      line.style.opacity = t
      line.style.transform = 'translate3d(0,'+((1-t)*Math.min(h*.058,56))+'px,0)'
    }
  }
  function measure() {
    const enabled = !motion.matches && !short.matches
    opening.classList.toggle('moving', enabled)
    previous = undefined
    if (!enabled) {
      layout = null
      for (const item of [mark,speaker,arrow,caption,...lines]) {
        item.removeAttribute('style')
        item.inert = false
      }
      return
    }
    const h = frame.clientHeight
    layout = {h, w:frame.clientWidth, logo:mark.offsetHeight, distance:opening.offsetHeight-h,
              stack:compact.matches, textTop:caption.offsetTop}
    render()
  }
  measure()
  window.addEventListener('scroll', () => {
    if (layout && !pending) { pending = true; requestAnimationFrame(render) }
  }, {passive:true})
  window.addEventListener('resize',measure)
  window.addEventListener('pageshow',measure)
  motion.addEventListener('change',measure)
  document.fonts.ready.then(measure)
  if ('ResizeObserver' in window) new ResizeObserver(measure).observe(caption)

  if ('IntersectionObserver' in window && !motion.matches) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(({target,isIntersecting}) => {
        if (!isIntersecting) return
        target.classList.add('arrive')
        observer.unobserve(target)
      })
    }, {rootMargin:'0px 0px -3% 0px'})
    document.querySelectorAll('[data-appear],#model h2').forEach(item => observer.observe(item))
  }
})()
