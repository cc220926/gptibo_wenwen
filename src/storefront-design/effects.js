import { checkoutSession } from '../lib/checkout-session.ts'
import { credentialExpiryAt } from '../../shared/credential-expiry.ts'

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
  const escapeText = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]))

  const toast = $('#toast'); let timer
  const say = msg => { toast.textContent = msg; toast.classList.add('show'); clearTimeout(timer); timer = later(() => toast.classList.remove('show'), 2400) }

  const PLANS = {
    'plus':    { name: 'Plus',    cls: 'c-plus',  cap: '日常问答、写作与学习' },
    'pro-5x':  { name: 'Pro 5×',  cls: 'c-pro5',  cap: '对应官方 Pro 100（$100/月）' },
    'pro-20x': { name: 'Pro 10×', cls: 'c-pro10', cap: '对应官方 Pro 200（$200/月）' },
    'pro-25x': { name: 'Pro 25×', cls: 'c-pro25', cap: '对应官方 Pro 500（$500/月）' },
  }
  let shown = null
  let flip = null
  const setPlan = (id, animate) => {
    if (!Object.prototype.hasOwnProperty.call(PLANS, id)) return
    if (flip) { flip.onfinish = null; flip.cancel(); flip = null }
    const card = $('#galleryCard')
    if (animate && shown && shown !== id && !matchMedia('(prefers-reduced-motion: reduce)').matches && card.animate) {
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
    const card = $('#galleryCard'); card.className = 'card ' + p.cls
    $('#gName').textContent = p.name
    $('#gPrice').innerHTML = price + '<small>/月</small>'
    $('#gCap').textContent = p.cap
    $('#bagName').textContent = 'ChatGPT ' + p.name
    $('#bagPrice').innerHTML = price + '<small> /月</small>'
  }
  on($('#opts'), 'change', event => {
    get().select(event.target.value)
    setPlan(event.target.value, true)
  })
  const scrollTo = (id, smooth = true) => {
    const element = root.getElementById(id)
    if (element) element.scrollIntoView({ behavior: smooth && !reduced() ? 'smooth' : 'instant' })
  }
  const phone = matchMedia('(max-width: 760px)')
  const bag = $('.bag')
  const navBuy = $('.lnav [data-buy]')
  let optionsObserver
  const watchPurchaseOptions = () => {
    optionsObserver?.disconnect()
    optionsObserver = undefined
    bag.removeAttribute('inert')
    navBuy.removeAttribute('inert')
    if (!phone.matches || !get().detail) return
    const headerHeight = $('.gnav').offsetHeight + $('.lnav').offsetHeight
    const current = new IntersectionObserver(([entry]) => {
      if (current !== optionsObserver) return
      bag.toggleAttribute('inert', entry.isIntersecting)
      navBuy.toggleAttribute('inert', !entry.isIntersecting)
    }, { rootMargin: '-' + headerHeight + 'px 0px 0px' })
    optionsObserver = current
    current.observe($('#opts'))
  }
  on(phone, 'change', watchPurchaseOptions)
  const present = () => {
    const state = get()
    const detail = state.detail
    const changed = $('#home').hidden !== detail
    $('#home').hidden = detail
    $('#detail').hidden = !detail
    if (changed) {
      watchPurchaseOptions()
      if (!detail) resetSessionGuide()
      const page = detail ? $('#detail') : $('#home')
      page.classList.remove('enter'); void page.offsetWidth; page.classList.add('enter')
    }
    $('#crumb').textContent = detail ? 'ChatGPT' : '商店'
    if (detail) {
      const tier = location.hash.slice(1).replace(/^plan-/, '')
      const selected = Object.prototype.hasOwnProperty.call(PLANS, tier) ? tier : state.selected
      if (selected !== state.selected) state.select(selected)
      setPlan(selected)
    }
    const fragment = location.hash.slice(1)
    const anchor = ({ help: detail ? 'faq' : 'help', 'store-help':'help', 'how-it-works':'steps', subscriptions:'choose' })[fragment] ?? fragment
    if (anchor && !anchor.startsWith('plan-')) frame(() => scrollTo(anchor, changed))
  }
  on(window, 'hashchange', present)
  const menuButton = $('#menuBtn')
  const sheet = $('#sheet')
  on(root, 'click', event => {
    const el = event.target.closest('a,button')
    if (!el) {
      if (event.target.closest('#claude')) root.querySelector('[data-claude]').click()
      return
    }
    if (el === menuButton) {
      sheet.style.top = $('.gnav').getBoundingClientRect().bottom + 'px'
      menuButton.setAttribute('aria-expanded', String(sheet.classList.toggle('open')))
      return
    }
    if (sheet.classList.contains('open')) {
      sheet.classList.remove('open')
      menuButton.setAttribute('aria-expanded', 'false')
    }
    if (el.hasAttribute('data-buy')) {
      if (!el.disabled) {
        if (flip) setPlan(get().selected)
        resetSessionGuide()
        get().buy()
      }
      return
    }
    if (el.hasAttribute('data-copy-wx')) {
      event.preventDefault()
      const wx = get().wechat
      if (!wx) { get().action('support'); return }
      navigator.clipboard?.writeText(wx).then(() => say('已复制微信号 ' + wx + '，去微信添加'), () => say('微信号：' + wx))
      return
    }
    if (el.dataset.action && !el.dataset.action.startsWith('product/') && el.dataset.action !== 'orders') {
      event.preventDefault(); get().action(el.dataset.action); return
    }
    if (el.dataset.scrollBy) { $('#why').scrollBy({ left: Number(el.dataset.scrollBy) * 320, behavior: reduced() ? 'instant' : 'smooth' }); return }
    const target = el.dataset.jump || el.dataset.scroll
    if (el.tagName === 'A' && el.origin === location.origin && !el.target && !event.button && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      const detail = el.pathname === '/product/chatgpt'
      if (detail || el.pathname === '/') {
        event.preventDefault()
        if (target && el.pathname === location.pathname) { scrollTo(target); return }
        const samePage = get().detail === detail
        get().navigate(detail ? 'product/chatgpt' : 'store', el.hash)
        if (samePage) { present(); if (!el.hash) window.scrollTo({ top: 0, behavior: reduced() ? 'instant' : 'smooth' }) }
      }
    }
    if (el.tagName === 'BUTTON' && el.dataset.action === 'orders') get().action('orders')
  })
  /* ---------- motion ---------- */
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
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
    // hero: the stack of plan cards fans out as the page scrolls
    const stage = $('.plan-stage')
    let ticking = false
    const spread = () => { ticking = false; if ($('#home').hidden) return; const b = stage.getBoundingClientRect().bottom; const s = Math.min(1, Math.max(0, (innerHeight * 1.02 - b) / (innerHeight * .2))); stage.style.setProperty('--s', s.toFixed(3)) }
    on(window, 'scroll', () => { if (!ticking) { ticking = true; frame(spread) } }, { passive: true })
    on(window, 'resize', spread); spread()
  }
  // Codex terminal types its two lines once
  function typeTerm() {
    const box = $('#termText')
    const parts = [['b', '$ codex'], ['', ' 正在检查账号额度…'], ['br'], ['ok', '✓'], ['', ' 已到账 '], ['b', '500'], ['', ' 点']]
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
  $$('.hero .card[data-plan]').forEach(c => on(c, 'click', () => { get().navigate('product/chatgpt', '#plan-' + c.dataset.plan) }))
  /* ---------- Session guide + checker ---------- */
  const SESSION_URL = 'chatgpt.com/api/auth/session'
  const gptMark = `<svg aria-hidden="true" focusable="false" fill="currentColor" fill-rule="evenodd" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z"></path></svg>`
  const okIcon = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#30d158"/><path d="m7.5 12.5 3 3 6-6.5" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`, badIcon = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor" opacity=".9"/><path d="M12 7v6M12 16.5v.01" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>`
  const screens = {
    pc: [
      () => `<div class="win"><div class="win-bar"><i></i><i></i><i></i><span class="url hl">chatgpt.com</span></div><div class="win-body"><div class="mock-gpt">${gptMark}<b>ChatGPT</b><span>有什么可以帮忙的？</span><div class="who"><i></i>已登录 · 你要充值的账号</div></div></div></div>`,
      () => `<div class="win"><div class="win-bar"><i></i><i></i><i></i><span class="url hl">${SESSION_URL}</span></div><div class="win-body"><p class="json">{"user":{"name":"…","email":"you@…"},"expires":"…","accessToken":"eyJhbGciOi…</p></div></div>`,
      () => `<div class="win"><div class="win-bar"><i></i><i></i><i></i><span class="url">${SESSION_URL}</span></div><div class="win-body"><p class="json sel">{"user":{"id":"user-…","name":"…","email":"you@…","image":"…"},"expires":"2026-12-29T…","accessToken":"eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJodHRwczovL2Fw…","authProvider":"openai"}</p></div></div>`,
    ],
    phone: [
      () => `<div class="phone"><div class="phone-in"><span class="url hl">chatgpt.com</span><div class="win-body"><div class="mock-gpt" style="margin-top:30px">${gptMark}<b>ChatGPT</b><div class="who"><i></i>已登录</div></div></div></div></div>`,
      () => `<div class="phone"><div class="phone-in"><span class="url hl">…/api/auth/session</span><div class="win-body"><p class="json">{"user":{"email":"you@…"},"expires":"…","accessToken":"eyJhbGci…</p></div></div></div>`,
      () => `<div class="phone"><div class="phone-in"><span class="url">…/api/auth/session</span><div class="win-body"><p class="json sel">{"user":{"id":"user-…","email":"you@…"},"expires":"2026-12-29T…","accessToken":"eyJhbGciOiJSUzI1NiIs…"}</p><div class="bubble"><span class="on">全选</span><span>复制</span></div></div></div></div>`,
    ],
  }
  const texts = {
    pc: [
      ['在电脑浏览器打开 <b>chatgpt.com</b>，登录<b>你要充值的那个账号</b>。登录后左下角能看到你的头像。', '<div class="tip">家里有好几个号的，先确认登录的是哪一个，充错号没法撤回。</div>'],
      ['在<b>同一个浏览器</b>新开一个标签页，粘贴下面的网址打开。', `<div class="copy-url"><code>${SESSION_URL}</code><button type="button" class="chip" data-copy-url>复制网址</button></div><div class="tip">换了浏览器或用无痕窗口，页面只会显示 {}，复制了也没用。</div>`],
      ['页面上是一大段英文和符号，不用看懂。点一下页面，<b>全选再复制</b>，整段都要。', '<div class="keys"><kbd>Ctrl</kbd>+<kbd>A</kbd> 全选，<kbd>Ctrl</kbd>+<kbd>C</kbd> 复制。Mac 用 <kbd>⌘</kbd> 代替 Ctrl。</div>'],
    ],
    phone: [
      ['用手机自带浏览器（<b>Safari 或 Chrome</b>）打开 <b>chatgpt.com</b>，登录你要充值的账号。', '<div class="tip">在微信里点开的，先点右上角「…」，选「在浏览器打开」。微信里一般登录不了 ChatGPT。</div>'],
      ['在<b>同一个浏览器</b>的地址栏粘贴下面的网址打开。', `<div class="copy-url"><code>${SESSION_URL}</code><button type="button" class="chip" data-copy-url>复制网址</button></div><div class="tip">如果页面只显示 {}，说明这个浏览器没登录，回到第 1 步。</div>`],
      ['<b>长按</b>页面上的文字，点「<b>全选</b>」，再点「<b>复制</b>」。整段都要，从 { 开始到 } 结束。', '<div class="tip">有的手机长按后只选中一个词，再点一次「全选」就行。</div>'],
    ],
  }
  let device = 'pc', step = 0, checked = null
  const renderGuide = () => {
    $$('.g-steps button').forEach((b, i) => { b.toggleAttribute('aria-current', i === step); if (i === step) b.setAttribute('aria-current', 'step'); b.parentElement.classList.toggle('done', i < step || (i === 3 && !!checked)) })
    const demo = step < 3
    $('#gDemo').hidden = !demo; $('#check').hidden = demo
    if (demo) { $('#gScreen').innerHTML = screens[device][step](); const [t, x] = texts[device][step]; $('#gText').innerHTML = t; $('#gExtra').innerHTML = x }
    $('#gPrev').disabled = step === 0
    $('#gNext').textContent = step < 2 ? '下一步' : step === 2 ? '已复制，去粘贴检查' : (checked ? '去选套餐付款' : '回到上面选套餐')
  }
  $$('.g-steps button').forEach(b => on(b, 'click', () => { step = Number(b.dataset.g); renderGuide(); if (step === 3) $('#sessionBox').focus({ preventScroll: true }) }))
  on($('#gPrev'), 'click', () => { step = Math.max(0, step - 1); renderGuide() })
  on($('#gNext'), 'click', () => { if (step < 3) { step++; renderGuide(); if (step === 3) $('#sessionBox').focus({ preventScroll: true }) } else root.getElementById('choose').scrollIntoView({ behavior: 'smooth' }) })
  $$('.device button').forEach(b => on(b, 'click', () => { device = b.dataset.device; $$('.device button').forEach(x => { const on = x === b; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1 }); renderGuide() }))
  // phones open on the phone guide
  if (matchMedia('(max-width: 734px)').matches) $('.device button[data-device=phone]').click()

  const mask = email => { const [n, d] = String(email).split('@'); if (!d) return email; return (n.length <= 2 ? n[0] + '*' : n.slice(0, 2) + '***' + n.slice(-1)) + '@' + d }
  const b64 = str => { try { return JSON.parse(decodeURIComponent(escape(atob(str.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(str.length / 4) * 4, '='))))) } catch { return null } }
  const verdict = (cls, title, body) => { $('#verdict').className = 'verdict ' + cls; $('#verdict').innerHTML = `<h3>${cls === 'v-ok' ? okIcon : badIcon}${title}</h3>${body}` }
  const sessionBox = $('#sessionBox')
  const clearResult = () => {
    checked = false
    $('#bagOk').hidden = true
    $('#bagOk').textContent = ''
    $('#bagSub').hidden = false
    $('#verdict').className = 'verdict'
    $('#verdict').textContent = ''
    renderGuide()
  }
  const resetSessionGuide = () => {
    sessionBox.value = ''
    step = 0
    clearResult()
  }
  on(window, 'pagehide', resetSessionGuide)
  const check = (raw, example = false) => {
    sessionBox.value = ''
    clearResult()
    if (!raw.trim()) return
    const { email, problem } = checkoutSession(raw)
    if (problem) {
      let title = 'Session 检查未通过'
      const input = raw.trimStart()
      if (input.startsWith('<')) title = '粘贴的是网页代码，不是 Session'
      else if (/^eyJ[\w-]+\.[\w-]+/.test(input)) title = '只复制了其中一段'
      else if (input.startsWith('{') && !input.trimEnd().endsWith('}')) title = '没复制完整'
      return verdict('v-bad', title, '<p>' + escapeText(problem) + '</p>')
    }
    const data = JSON.parse(raw)
    const payload = b64(data.accessToken.split('.')[1] || '')
    const exp = credentialExpiryAt(data.accessToken, data.expires)
    const plan = data.account?.planType || data.planType || payload?.['https://api.openai.com/auth']?.chatgpt_plan_type
    const days = exp ? Math.max(1, Math.round((exp - Date.now()) / 864e5)) : null
    checked = !example
    const rows = `<dl class="v-rows"><div><dt>充值账号</dt><dd>${escapeText(mask(email))}</dd></div>${days ? `<div><dt>有效期</dt><dd>还有约 ${days} 天</dd></div>` : ''}${plan ? `<div><dt>当前套餐</dt><dd>${escapeText(String(plan).toUpperCase())}</dd></div>` : ''}</dl>`
    const active = plan && !/free/i.test(plan)
    const title = active ? '格式正确，但这个账号已有订阅' : 'Session 格式正确'
    verdict(active ? 'v-warn' : 'v-ok', example ? '示例：' + title : title,
      rows + (active ? '<p>网页订阅要到期后才能续费。不确定的话，付款前先问客服。</p>' : '') +
      '<p class="v-note">付款后还会再检测一次账号能不能充。另外，如果你的订阅是在 iPhone 或 Google Play 里买的，到期后要等 72 小时才能充。</p>' +
      (example ? '<p>粘贴自己的 Session 后可检查充值账号。</p>' : '<div class="v-actions"><button type="button" class="pill" data-go-buy>是这个账号，去选套餐</button><button type="button" class="link" data-clear>不是，换一个</button></div>'))
    if (!example) {
      $('#bagOk').innerHTML = okIcon + '已检查账号 ' + escapeText(mask(email))
      $('#bagOk').hidden = false
      $('#bagSub').hidden = true
    }
    renderGuide()
  }
  on(sessionBox, 'input', event => {
    if (event.inputType === 'insertFromPaste' || !event.inputType) check(sessionBox.value)
    else clearResult()
  })
  on(sessionBox, 'change', () => { if (sessionBox.value) check(sessionBox.value) })
  const fakeJwt = (expSec, plan) => 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.' + btoa(JSON.stringify({ exp: expSec, 'https://api.openai.com/auth': { chatgpt_plan_type: plan } })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_') + '.demo-signature'
  const samples = {
    ok: () => JSON.stringify({ user: { id: 'user-demo', name: '示例用户', email: 'wenwen.demo@example.com' }, expires: new Date(Date.now() + 30 * 864e5).toISOString(), accessToken: fakeJwt(Math.floor(Date.now() / 1000) + 10 * 864e2, 'free'), authProvider: 'openai' }),
    empty: () => '{}',
    cut: () => samples.ok().slice(0, 150),
    old: () => JSON.stringify({ user: { email: 'wenwen.demo@example.com' }, expires: new Date(Date.now() - 2 * 864e5).toISOString(), accessToken: fakeJwt(Math.floor(Date.now() / 1000) - 864e2, 'free') }),
  }
  on(root, 'click', e => {
    const s = e.target.closest('[data-sample]'); if (s) { check(samples[s.dataset.sample](), true); return }
    if (e.target.closest('[data-clear]')) { check(''); sessionBox.focus(); return }
    if (e.target.closest('[data-go-buy]')) { root.getElementById('choose').scrollIntoView({ behavior: 'smooth' }); return }
    if (e.target.closest('[data-copy-url]')) { navigator.clipboard?.writeText('https://' + SESSION_URL).then(() => say('已复制网址，去浏览器地址栏粘贴打开'), () => say('网址：https://' + SESSION_URL)) }
  })
  renderGuide()
  /* ---------- trust bits ---------- */
  // support is online 9:00–23:00 Beijing time
  const bjHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', hour12: false }).format(new Date()))
  const online = bjHour >= 9 && bjHour < 23
  $$('[data-status]').forEach(el => { el.classList.toggle('on', online); el.querySelector('[data-status-text]').textContent = online ? '客服在线，一般 10 分钟内回复' : '客服已下线，明早 9:00 起回复；可以先自助下单' })
  // count-up when the number comes into view
  const counter = $('[data-count]')
  if (!calm && counter) {
    counter.textContent = '0'
    observer((es, ob) => es.forEach(e => { if (!e.isIntersecting) return; ob.disconnect(); const t0 = performance.now(), dur = 1400
      const f = now => { const k = Math.min(1, (now - t0) / dur), ease = 1 - Math.pow(1 - k, 3); counter.textContent = Math.round(Number(counter.dataset.count) * ease); if (k < 1) frame(f) }; frame(f) }), { threshold: .6 }).observe(counter)
  }
  if (!calm) { const ob = observer(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); ob.unobserve(e.target) } }), { threshold: .35 }); [$('.rail'), $('#ticket')].forEach(el => el && ob.observe(el)) }
  // customer screenshots open full size
  const shot = $('#shot')
  $$('.voice').forEach(v => on(v, 'click', () => { $('#shotImg').src = v.querySelector('img').src; $('#shotImg').alt = v.dataset.cap; $('#shotCap').textContent = v.dataset.cap; shot.showModal() }))
  on(shot, 'click', e => { if (e.target === shot) shot.close() })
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
      resetSessionGuide()
      if (shot.open) shot.close()
    },
  }
}
