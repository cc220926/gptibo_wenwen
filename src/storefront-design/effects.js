export function startEffects(root, get) {

  const $ = selector => root.querySelector(selector)
  const $$ = selector => [...root.querySelectorAll(selector)]
  const listeners = new AbortController()
  const observers = []
  const timers = new Set()
  const frames = new Set()
  const on = (node, event, callback, options = {}) => node.addEventListener(event, callback, { ...options, signal: listeners.signal })
  const later = (callback, ms) => {
    const id = window.setTimeout(() => { timers.delete(id); callback() }, ms)
    timers.add(id)
    return id
  }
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

  const toast = $('#toast'); let timer
  const say = msg => { toast.textContent = msg; toast.classList.add('show'); clearTimeout(timer); timer = later(() => toast.classList.remove('show'), 2400) }

  const PLANS = {
    'plus':    { name: 'Plus',    cls: 'c-plus',  cap: '日常问答、写作与学习', lead: '适合日常问答、写作和学习，也能用来整理资料、分析文件。' },
    'pro-5x':  { name: 'Pro 5×',  cls: 'c-pro5',  cap: '对应官方 Pro 100（$100/月）', lead: '比 Plus 提供更高的使用额度，适合每天用 Codex 写代码的开发者。' },
    'pro-20x': { name: 'Pro 10×', cls: 'c-pro10', cap: '对应官方 Pro 200（$200/月）', lead: '适合高频使用 Codex 编程、调试和处理长时间任务的开发者。' },
    'pro-25x': { name: 'Pro 25×', cls: 'c-pro25', cap: '对应官方 Pro 500（$500/月）', lead: '适合同时推进多个项目，频繁使用 Codex 和深度研究工具的用户。' },
  }
  let shown = null
  let flip = null
  const setPlan = (id, animate) => {
    if (!Object.prototype.hasOwnProperty.call(PLANS, id)) return
    if (flip) { flip.onfinish = null; flip.cancel(); flip = null }
    const card = $('#galleryCard')
    if (animate && shown && shown !== id && !reduced() && card?.animate && card.getClientRects().length) {
      const base = getComputedStyle(card).transform
      flip = card.animate([{ transform: base }, { transform: base + ' rotateY(90deg)' }], { duration: 170, easing: 'ease-in' })
      flip.onfinish = () => {
        flip = null
        paint(id); card.animate([{ transform: base + ' rotateY(-90deg)' }, { transform: base }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' })
        const price = $('#bagPrice'); price.classList.remove('roll'); void price.offsetWidth; price.classList.add('roll')
      }
      shown = id; const input = $(`input[name=plan][value="${id}"]`); if (input) input.checked = true; return
    }
    shown = id; paint(id)
  }
  const paint = id => {
    const p = PLANS[id] || PLANS.plus
    const price = get().prices[id] ?? '—'
    const input = $(`input[name=plan][value="${id}"]`); if (input) input.checked = true
    $('#gName').textContent = p.name
    if (get().partner) {
      $('#galleryCard').className = 'card ' + p.cls
      $('#gPrice').innerHTML = price + '<small>/月</small>'
      $('#gCap').textContent = p.cap
    } else {
      $('[data-plan-crumb]').textContent = 'ChatGPT ' + p.name + ' 充值'
      $('#gCap').textContent = p.lead
      $('#detail .total-price').textContent = price
    }
    $('#bagName').textContent = 'ChatGPT ' + p.name
    $('#bagPrice').innerHTML = price + '<small> /月</small>'
  }
  on($('#opts'), 'change', event => {
    get().select(event.target.value)
    setPlan(event.target.value, true)
  })
  const toggleSection = (button, expanded) => {
    button.setAttribute('aria-expanded', String(expanded))
    if (button.getAttribute('aria-controls') === 'harbor-links') {
      $('.harbor-footer').toggleAttribute('data-expanded', expanded)
    }
  }
  const scrollTo = (id, smooth = true) => {
    if (id === 'ticket' && !get().partner) {
      $('#service-terms').showModal()
      return
    }
    const element = id === 'codex' && !get().partner
      ? $('#codex .codex-item:not([hidden])')
      : root.getElementById(id)
    if (!element) return
    const disclosure = element.closest('details')
    if (disclosure) disclosure.open = true
    if (phone.matches && !get().partner) {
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
  const sharedHeader = root.host.closest('.store-layout')?.querySelector('.site-header')
  let optionsObserver
  const watchPurchaseOptions = () => {
    optionsObserver?.disconnect()
    optionsObserver = undefined
    bag.removeAttribute('inert')
    navBuy.removeAttribute('inert')
    if (!phone.matches || !get().detail) return
    const partner = get().partner
    const headerHeight = (sharedHeader?.offsetHeight ?? 0) + (partner ? nav.offsetHeight : 0)
    const current = new IntersectionObserver(([entry]) => {
      if (current !== optionsObserver) return
      bag.toggleAttribute('inert', entry.isIntersecting)
      if (partner) navBuy.toggleAttribute('inert', !entry.isIntersecting)
    }, { rootMargin: '-' + headerHeight + 'px 0px 0px' })
    optionsObserver = current
    current.observe(partner ? $('#opts') : navBuy)
  }
  on(phone, 'change', watchPurchaseOptions)
  const headerObserver = new ResizeObserver(watchPurchaseOptions)
  if (sharedHeader) headerObserver.observe(sharedHeader)
  headerObserver.observe(nav)
  observers.push(headerObserver)
  let previewPlan
  if (get().partner) {
    const stage = $('.plan-stage')
    const lineup = $('.lineup')
    const passes = $$('.plan-stage [data-plan]')
    const links = $$('.lineup a')
    previewPlan = link => {
      const active = passes.find(card => !card.hidden && link?.hash === '#plan-' + card.dataset.plan)
      stage.toggleAttribute('data-previewing', Boolean(active))
      for (const card of passes) card.toggleAttribute('data-preview', card === active)
    }
    links.forEach(link => {
      const preview = () => previewPlan(link)
      on(link, 'pointerenter', event => { if (event.pointerType !== 'touch') preview() })
      on(link, 'focus', preview)
    })
    on($('.membership'), 'pointerleave', () => previewPlan(links.find(link => link === root.activeElement)))
    on(lineup, 'focusout', () => previewPlan(null))
    // The artwork isn't a focus target. Keep focus on its price link until click
    // so that mousedown doesn't remove the very card receiving the press.
    on(stage, 'mousedown', event => {
      if (event.button === 0 && lineup.contains(root.activeElement)) event.preventDefault()
    })
    passes.forEach(c => on(c, 'click', () => { get().navigate('product/chatgpt', '#plan-' + c.dataset.plan) }))
  }
  if (!get().partner) {
    const home = $('#home')
    // Reuse the original answers, links and dialogs across both layouts.
    const help = $('.harbor-help')
    const privacy = $('#privacy-tips')
    const placeHelp = () => {
      if (phone.matches) {
        $('#more-products').after(help)
        $('.harbor-safety').after(privacy)
      } else {
        $('#flow').after(help)
        help.append(privacy)
      }
    }
    placeHelp()
    on(phone, 'change', placeHelp)
    const revealPanel = id => {
      if (!phone.matches) return
      // Leave room for the copyright and About link after the footer links.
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
      motion.title = paused ? '播放首页动效' : '暂停首页动效'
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
    for (const item of $$('.feedback-card')) {
      on(item, 'click', () => {
        $('#shotTitle').textContent = item.querySelector('span').textContent
        $('#shotImg').src = item.dataset.image
        $('#shotCap').textContent = item.dataset.cap
        shot.showModal()
      })
    }
    for (const button of $$('[data-terms]')) on(button, 'click', () => terms.showModal())
    for (const dialog of [shot, terms]) {
      on(dialog, 'click', event => {
        if (event.target !== dialog) return
        const rect = dialog.getBoundingClientRect()
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close()
      })
    }

    // A service shortcut and its FAQ row control the same answer.
    const serviceToggles = $$('.harbor-help button[aria-controls], .harbor-safety button')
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
  }
  const present = () => {
    const state = get()
    const detail = state.detail
    const changed = $('#home').hidden !== detail
    $('#home').hidden = detail
    $('#detail').hidden = !detail
    if (changed) {
      for (const dialog of $$('dialog[open]')) dialog.close()
      previewPlan?.(null)
      watchPurchaseOptions()
      const page = detail ? $('#detail') : $('#home')
      page.classList.remove('enter'); void page.offsetWidth; page.classList.add('enter')
    }
    if (state.partner) $('#crumb').textContent = detail ? 'ChatGPT' : '商店'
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
    if (!el) {
      if (get().partner && event.target.closest('#claude')) $('[data-claude]')?.click()
      return
    }
    if (el.hasAttribute('data-buy')) {
      if (!el.disabled) {
        if (flip) setPlan(get().selected)
        get().buy()
      }
      return
    }
    if (el.hasAttribute('data-copy-wx')) {
      event.preventDefault()
      const wx = get().wechat
      if (!wx || !navigator.clipboard?.writeText) { get().action(el.hasAttribute('data-claude') ? 'claude-api' : 'support'); return }
      navigator.clipboard?.writeText(wx).then(() => say('已复制微信号 ' + wx + '，去微信添加'), () => say('微信号：' + wx))
      return
    }
    if (el.dataset.action && !el.dataset.action.startsWith('product/') && el.dataset.action !== 'orders') {
      event.preventDefault(); get().action(el.dataset.action); return
    }
    const target = el.dataset.jump || el.dataset.scroll
    if (el.tagName === 'A' && el.dataset.page && el.origin === location.origin && !el.target && !event.button && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault()
      const page = el.dataset.page
      const samePage = page === (get().detail ? 'product/chatgpt' : 'store')
      if (target && samePage) { scrollTo(target); return }
      get().navigate(page, el.hash)
      if (samePage) { present(); if (!el.hash) window.scrollTo({ top: 0, behavior: reduced() ? 'instant' : 'smooth' }) }
    }
    if (el.tagName === 'BUTTON' && el.dataset.action === 'orders') get().action('orders')
  })
  /* ---------- motion ---------- */
  const calm = !get().partner || reduced()
  if (!calm) {
    $('.surface').classList.add('motion')
    // rise-in for tile copy and art, staggered within each tile
    $$('.tile, .section .wrap, .help-card, .why, .buy-head, .choose, .steps li, .faq').forEach(group => {
      const kids = group.matches('.tile') ? [...group.querySelectorAll(':scope > h2, :scope > .sub, :scope > .fine, :scope > .ctas, :scope > .codex-pair, :scope > .art')] : [group]
      kids.forEach((el, i) => { el.dataset.rise = ''; el.style.setProperty('--i', i) })
    })
    $$('.why').forEach((el, i) => el.style.setProperty('--i', i))
    $$('.steps li').forEach((el, i) => el.style.setProperty('--i', i % 3))
    const watch = observer(entries => entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); watch.unobserve(e.target); if (e.target.id === 'term') typeTerm() } }), { threshold: .18, rootMargin: '0px 0px -8% 0px' })
    $$('[data-rise], .art-muse, .art-orders, .art-claude, .art-gemini, #term').forEach(el => watch.observe(el))
  }
  // Codex terminal types its two lines once
  function typeTerm() {
    const box = $('#termText')
    const parts = [['b', '$ codex'], ['', ' 正在检查账号额度…'], ['br'], ['ok', '✓'], ['', ' 点数已到账']]
    let p = 0, c = 0
    const draw = () => box.innerHTML = parts.slice(0, p + 1).map(([k, t = ''], n) => {
      const txt = n === p ? t.slice(0, c) : t
      return k === 'br' ? '<br>' : k === 'b' ? `<b>${txt}</b>` : k === 'ok' ? `<span class="ok">${txt}</span>` : txt
    }).join('') + '<span class="caret"></span>'
    const step = () => {
      if (p >= parts.length) return
      const t = parts[p][1] || ''
      if (c < t.length) { c++; draw(); return later(step, p === 0 ? 75 : 40) }
      p++; c = 0; draw(); later(step, parts[p - 1][0] === 'br' ? 0 : p === 2 ? 700 : 40)
    }
    box.innerHTML = '<span class="caret"></span>'; later(step, 400)
  }
  /* ---------- trust bits ---------- */
  // support is online 9:00–23:00 Beijing time
  const bjHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', hour12: false }).format(new Date()))
  const online = bjHour >= 9 && bjHour < 23
  for (const el of $$('[data-status]')) {
    el.classList.toggle('on', online)
    const label = el.querySelector('[data-status-text]')
    if (get().partner) label.textContent = online ? '客服在线，一般 10 分钟内回复' : '客服已下线，明早 9:00 起回复；可以先自助下单'
    else label.textContent = online ? '客服在线 · 9:00–23:00' : '客服时间 · 9:00–23:00'
  }
  // count-up when the number comes into view
  const counter = $('[data-count]')
  if (!calm && counter) {
    counter.textContent = '0'
    observer((es, ob) => es.forEach(e => { if (!e.isIntersecting) return; ob.disconnect(); const t0 = performance.now(), dur = 1400
      const f = now => { const k = Math.min(1, (now - t0) / dur), ease = 1 - Math.pow(1 - k, 3); counter.textContent = Math.round(Number(counter.dataset.count) * ease); if (k < 1) frame(f) }; frame(f) }), { threshold: .6 }).observe(counter)
  }
  if (!calm) { const ob = observer(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); ob.unobserve(e.target) } }), { threshold: .35 }); [$('.rail'), $('#ticket')].forEach(el => el && ob.observe(el)) }
  present()
  return {
    present, repaint: () => { if (!flip) paint(get().selected) },
    dispose() {
      listeners.abort()
      optionsObserver?.disconnect()
      optionsObserver = undefined
      observers.forEach(item => item.disconnect())
      timers.forEach(id => window.clearTimeout(id))
      frames.forEach(id => window.cancelAnimationFrame(id))
      if (flip) { flip.onfinish = null; flip.cancel() }
      for (const dialog of $$('dialog[open]')) dialog.close()
    },
  }
}
