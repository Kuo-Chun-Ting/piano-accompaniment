// Safari keeps the layout viewport at full height while the keyboard covers it.
export function trackStudioKeyboard(): () => void {
  const viewport = window.visualViewport
  if (!viewport) return () => {}
  const { body } = document
  let frame = 0
  function clear() {
    body.removeAttribute('data-studio-typing')
    body.style.removeProperty('--studio-top')
    body.style.removeProperty('--studio-height')
  }
  function update() {
    frame = 0
    const field = document.activeElement
    if (!viewport || !field?.matches('textarea, [contenteditable="true"], [contenteditable="plaintext-only"], input:not([type=range],[type=checkbox],[type=file],[type=radio])')
      || viewport.scale > 1.03 || Math.max(window.innerHeight, document.documentElement.clientHeight) - viewport.height < 80) {
      clear()
      return
    }
    const { offsetTop, height } = viewport
    body.setAttribute('data-studio-typing', '')
    body.style.setProperty('--studio-top', offsetTop + 'px')
    body.style.setProperty('--studio-height', height + 'px')
    const box = field.getBoundingClientRect()
    if (box.top < offsetTop + 8 || box.bottom > offsetTop + height - 8) {
      field.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
    }
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(update)
  }
  const controller = new AbortController()
  const options = { signal: controller.signal }
  viewport.addEventListener('resize', schedule, options)
  viewport.addEventListener('scroll', schedule, options)
  window.addEventListener('resize', schedule, options)
  document.addEventListener('focusin', schedule, options)
  document.addEventListener('focusout', schedule, options)
  schedule()
  return () => {
    controller.abort()
    cancelAnimationFrame(frame)
    clear()
  }
}
