// Only the checked-in storefront template supplies the artwork. Leave prices,
// stock, copy and links in the original nodes for renderData to update.
export function decorateProducts(surface: HTMLElement): void {
  const home = surface.querySelector('.surface:not(.partner-surface) #home')
  if (!home) return
  const [points, sms] = Array.from(home.querySelectorAll<HTMLElement>('#codex .codex-item'))
  const terminal = home.querySelector<HTMLElement>('#term')!
  const label = document.createElement('span')
  label.textContent = 'Codex'
  terminal.querySelector('.dots')!.append(label)
  points.append(terminal)
  const messages = document.createElement('div')
  messages.className = 'message-art'
  messages.setAttribute('aria-hidden', 'true')
  messages.append(document.createElement('i'), document.createElement('i'))
  sms.append(messages)

  // A mesh behind the animated signature uses one static SVG path.
  const muse = home.querySelector('.art-muse')!
  const pen = muse.querySelector('path')!
  const tracks = document.createElementNS(pen.namespaceURI, 'path')
  const strokes = Array.from({ length: 30 }, (_, i) => {
    const k = i / 29
    const arc = Math.round(360 * k)
    return `M-30 ${110 + arc}C240 ${arc - 180} 340 ${390 - arc} 630 ${arc - 70}`
  })
  tracks.setAttribute('d', strokes.join(''))
  tracks.setAttribute('fill', 'none')
  tracks.setAttribute('stroke', 'currentColor')
  const waves = document.createElementNS(pen.namespaceURI, 'svg')
  waves.setAttribute('viewBox', '0 0 600 250')
  waves.setAttribute('preserveAspectRatio', 'none')
  waves.setAttribute('class', 'pen-trails')
  waves.append(tracks)
  muse.before(waves)
}
