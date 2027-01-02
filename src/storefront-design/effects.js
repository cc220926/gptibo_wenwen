import { observePurchaseButton } from './purchase-visibility'

export function startEffects(root, get) {

  const t = (key, values) => get().t(key, values)
  const $ = selector => root.querySelector(selector)
  const $$ = selector => [...root.querySelectorAll(selector)]
  const listeners = new AbortController()
  const observers = []
  const frames = new Set()
  const on = (node, event, callback, options = {}) => node.addEventListener(event, callback, { ...options, signal: listeners.signal })
  const frame = callback => {
    const id = window.requestAnimationFrame(time => { frames.delete(id); callback(time) })
    frames.add(id)
    return id
  }
  const observer = (fn, options) => {
    const result = new IntersectionObserver(fn, options)
    observers.push(result)
    return result
  }
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

  const PLANS = {
    'plus':    { name: 'Plus', lead: '适合日常问答、写作和学习，也能用来整理资料、分析文件。' },
    'pro-5x':  { name: 'Pro 10X', lead: '比 Plus 提供更高的使用额度，适合每天用 Codex 写代码的开发者。' },
    'pro-20x': { name: 'Pro 20X', lead: '适合高频使用 Codex 编程、调试和处理长时间任务的开发者。' },
    'pro-25x': { name: 'Pro 50X', lead: '适合同时推进多个项目，频繁使用 Codex 和深度研究工具的用户。' },
  }
  const setPlan = id => {
    const plan = PLANS[id]
    if (!Object.hasOwn(PLANS, id)) return
    const price = get().prices[id] ?? '—'
    const input = $(`input[name=plan][value="${id}"]`)
    if (input) input.checked = true
    $('[data-plan-crumb]').textContent = t('ChatGPT {plan} 充值', { plan: plan.name })
    $('#gCap').textContent = t(plan.lead)
    $('#detail .detail-offer').dataset.tier = id
    $('#detail .total-price').textContent = price
    $('#gName').textContent = plan.name
    $('#bagName').textContent = 'ChatGPT ' + plan.name
    $('#bagPrice').innerHTML = price + '<small> ' + t('/月') + '</small>'
  }
  on($('#opts'), 'change', event => {
    get().select(event.target.value)
    setPlan(event.target.value)
  })
  const benefitsToggle = $('.benefits-toggle')
  if (benefitsToggle) on(benefitsToggle, 'click', () => {
    const expanded = $('#opts').toggleAttribute('data-all-benefits')
    benefitsToggle.setAttribute('aria-expanded', String(expanded))
    benefitsToggle.textContent = t(expanded ? '仅看所选权益' : '展开全部权益')
  })
  const toggleSection = (button, expanded) => {
    button.setAttribute('aria-expanded', String(expanded))
    if (button.getAttribute('aria-controls') === 'harbor-links') {
      $('.harbor-footer').toggleAttribute('data-expanded', expanded)
    }
  }
  const scrollTo = (id, smooth = true) => {
    if (id === 'ticket') {
      $('#service-terms').showModal()
      return
    }
    const element = id === 'codex'
      ? $('#codex .codex-item:not([hidden])')
      : root.getElementById(id)
    if (!element) return
    const disclosure = element.closest('details')
    if (disclosure) disclosure.open = true
    if (phone.matches) {
      for (const section of ['home-feedback', 'harbor-links']) {
        if (root.getElementById(section).contains(element)) {
          toggleSection($(`[aria-controls="${section}"]`), true)
        }
      }
    }
    if (element.hasAttribute('tabindex')) element.focus({ preventScroll: true })
    element.scrollIntoView({ behavior: smooth && !reduced() ? 'smooth' : 'instant' })
  }
  const phone = matchMedia('(max-width: 760px)')
  const bag = $('.bag')
  const nav = $('.lnav')
  const navBuy = nav.querySelector('[data-buy]')
  let disconnectPurchase
  const watchPurchaseOptions = () => {
    disconnectPurchase?.()
    disconnectPurchase = undefined
    bag.removeAttribute('inert')
    if (!phone.matches || !get().detail) return
    disconnectPurchase = observePurchaseButton(navBuy, visible => bag.toggleAttribute('inert', visible))
  }
  on(phone, 'change', watchPurchaseOptions)
  const headerObserver = new ResizeObserver(watchPurchaseOptions)
  headerObserver.observe(nav)
  observers.push(headerObserver)
  const home = $('#home')
  // Reuse the original answers, links and dialogs across both layouts.
  const revealPanel = id => {
    if (!phone.matches) return
    // Leave room for the copyright after the footer links.
    const block = id === 'harbor-links' ? 'start' : 'nearest'
    root.getElementById(id).scrollIntoView({ block, behavior: reduced() ? 'instant' : 'smooth' })
  }
  for (const button of $$('[aria-controls=home-feedback], [aria-controls=harbor-links]')) {
    on(button, 'click', () => {
      const open = button.getAttribute('aria-expanded') !== 'true'
      toggleSection(button, open)
      if (open) revealPanel(button.getAttribute('aria-controls'))
    })
  }
  const dock = $('.harbor-dock')
  const motion = $('.motion-switch')
  const setPaused = paused => {
    home.toggleAttribute('data-still', paused)
    motion.title = t(paused ? '播放首页动效' : '暂停首页动效')
    motion.setAttribute('aria-label', motion.title)
  }
  try { setPaused(sessionStorage.getItem('harbor-paused') === 'true') } catch { /* Storage may be disabled. */ }
  on(motion, 'click', () => {
    const paused = !home.hasAttribute('data-still')
    setPaused(paused)
    try { sessionStorage.setItem('harbor-paused', String(paused)) } catch { /* Keep the in-page setting. */ }
  })
  const visible = new Set()
  const watchHarbor = observer(entries => {
    for (const { isIntersecting, target } of entries) {
      if (target.classList.contains('harbor-hero')) dock.toggleAttribute('inert', isIntersecting)
      if (isIntersecting) visible.add(target)
      else visible.delete(target)
    }
    home.toggleAttribute('data-offscreen', !visible.size)
  })
  watchHarbor.observe($('.harbor-hero'))
  watchHarbor.observe($('#home-plans'))

  // Touch browsers may defer :active until release. Let scrolling cancel the press.
  let pressed
  const release = () => {
    pressed?.removeAttribute('data-pressed')
    pressed = null
  }
  on(home, 'pointerdown', event => {
    if (!event.isPrimary || event.pointerType !== 'touch' || reduced()) return
    release()
    pressed = event.target.closest('.tiles a')
    pressed?.setAttribute('data-pressed', '')
  })
  on(window, 'pointerup', release, { capture: true })
  on(window, 'pointercancel', release, { capture: true })
  on(window, 'blur', release)

  const list = $('#why')
  const [prev, next] = $$('.feedback-controls button')
  const updateArrows = () => {
    prev.disabled = list.scrollLeft <= 1
    next.disabled = list.scrollLeft + list.clientWidth >= list.scrollWidth - 1
  }
  for (const button of [prev, next]) {
    on(button, 'click', () => {
      const [first, second] = list.children
      const step = second.getBoundingClientRect().left - first.getBoundingClientRect().left
      list.scrollBy({ left: Number(button.dataset.scrollBy) * step, behavior: reduced() ? 'instant' : 'smooth' })
    })
  }
  on(list, 'scroll', updateArrows, { passive: true })
  const resize = new ResizeObserver(updateArrows)
  resize.observe(list)
  observers.push(resize)
  updateArrows()

  const shot = $('#shot')
  const terms = $('#service-terms')
  const guide = $('#purchase-guide')
  const video = guide.querySelector('video')
  const failure = guide.querySelector('[role=status]')
  on(video, 'error', () => {
    video.hidden = true
    failure.hidden = false
  })
  on(guide, 'close', () => {
    if (guide.open) return
    video.pause()
    video.removeAttribute('src')
    video.load()
  })
  for (const item of $$('.feedback-card')) {
    on(item, 'click', () => {
      $('#shotTitle').textContent = item.querySelector('span').textContent
      $('#shotImg').src = item.dataset.image
      $('#shotCap').textContent = item.dataset.cap
      shot.showModal()
    })
  }
  for (const button of $$('[data-terms]')) on(button, 'click', () => terms.showModal())
  for (const dialog of [shot, terms, guide]) {
    on(dialog, 'click', event => {
      if (event.target !== dialog) return
      const rect = dialog.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close()
    })
  }

  // A service shortcut and its FAQ row control the same answer.
  const serviceToggles = $$('.harbor-help button[aria-controls], .harbor-faq button[aria-controls]:not([aria-controls=home-feedback])')
  for (const group of [[$('.plan-guide')], serviceToggles]) {
    for (const button of group) on(button, 'click', () => {
      const id = button.getAttribute('aria-controls')
      const open = root.getElementById(id).hidden
      for (const trigger of group) {
        const panel = root.getElementById(trigger.getAttribute('aria-controls'))
        const expanded = open && panel.id === id
        trigger.setAttribute('aria-expanded', String(expanded))
        panel.hidden = !expanded
      }
      if (open) revealPanel(id)
    })
  }
  const present = () => {
    const state = get()
    const detail = state.detail
    const changed = $('#home').hidden !== detail
    $('#home').hidden = detail
    $('#detail').hidden = !detail
    if (changed) {
      for (const dialog of $$('dialog[open]')) dialog.close()
      watchPurchaseOptions()
      const page = detail ? $('#detail') : $('#home')
      page.classList.remove('enter'); void page.offsetWidth; page.classList.add('enter')
    }
    if (detail) {
      const tier = location.hash.slice(1).replace(/^plan-/, '')
      const found = Object.hasOwn(PLANS, tier) && (!state.partner || Object.hasOwn(state.prices, tier))
      const selected = found ? tier : state.selected
      if (selected !== state.selected) state.select(selected, false)
      setPlan(selected)
    }
    const fragment = location.hash.slice(1)
    const anchor = ({ 't-help': 'help', help: detail ? 'faq' : 'help', 'store-help':'help', 'how-it-works':'steps', subscriptions:'choose' })[fragment] ?? fragment
    if (anchor && !anchor.startsWith('plan-')) frame(() => scrollTo(anchor, changed))
  }
  on(window, 'hashchange', present)
  on(root, 'click', event => {
    const el = event.target.closest('a,button')
    if (!el) return
    if (el.hasAttribute('data-buy')) {
      if (!el.disabled) get().buy()
      return
    }
    if (el.dataset.action && !el.dataset.action.startsWith('product/') && el.dataset.action !== 'orders') {
      event.preventDefault(); get().action(el.dataset.action); return
    }
    const target = el.dataset.jump || el.dataset.scroll
    if (el.tagName === 'A' && el.dataset.page && el.origin === location.origin && !el.target && !event.button && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault()
      if (el.getAttribute('aria-controls') === guide.id && guide.showModal) {
        failure.hidden = true
        video.hidden = false
        guide.showModal()
        video.src = video.dataset.src
        // Native controls remain available if the browser requires another tap.
        video.play().catch(() => {})
        return
      }
      if (guide.open) guide.close()
      const page = el.dataset.page
      const samePage = page === (get().detail ? 'product/chatgpt' : 'store')
      if (target && samePage) { scrollTo(target); return }
      get().navigate(page, el.hash)
      if (samePage) { present(); if (!el.hash) window.scrollTo({ top: 0, behavior: reduced() ? 'instant' : 'smooth' }) }
    }
    if (el.tagName === 'BUTTON' && el.dataset.action === 'orders') get().action('orders')
  })
  /* ---------- trust bits ---------- */
  // support is online 9:00–23:00 Beijing time
  const bjHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', hour12: false }).format(new Date()))
  const online = bjHour >= 9 && bjHour < 23
  for (const el of $$('[data-status]')) {
    el.classList.toggle('on', online)
    const label = el.querySelector('[data-status-text]')
    if (get().partner) label.textContent = t(online ? '客服在线，一般 10 分钟内回复' : '客服已下线，明早 9:00 起回复；可以先自助下单')
    else label.textContent = t(online ? '客服在线 · 9:00–23:00' : '客服时间 · 9:00–23:00')
  }
  present()
  return {
    present, repaint: () => setPlan(get().selected),
    dispose() {
      video.pause()
      listeners.abort()
      disconnectPurchase?.()
      observers.forEach(item => item.disconnect())
      frames.forEach(id => window.cancelAnimationFrame(id))
      for (const dialog of $$('dialog[open]')) dialog.close()
    },
  }
}
