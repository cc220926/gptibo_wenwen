// Each image links to its original file even without dialog support or JavaScript.
if (typeof HTMLDialogElement !== 'undefined' && HTMLDialogElement.prototype.showModal) {
  const dialog = document.createElement('dialog')
  dialog.className = 'guide-viewer'
  dialog.setAttribute('aria-labelledby', 'guide-caption')
  dialog.innerHTML = `<header>
    <span id="guide-caption"></span>
    <button type="button" data-zoom>原尺寸</button>
    <button type="button" data-close>关闭 ×</button>
  </header><div><img alt=""></div>`
  const image = dialog.querySelector('img')
  const viewport = dialog.querySelector('div')
  const zoom = dialog.querySelector('[data-zoom]')
  function resize(large) {
    viewport.classList.toggle('large', large)
    zoom.textContent = large ? '适应屏幕' : '原尺寸'
    viewport.scrollTo(0, 0)
  }
  zoom.onclick = image.onclick = () => resize(!viewport.classList.contains('large'))
  dialog.querySelector('[data-close]').onclick = () => dialog.close()
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close()
  })
  document.body.append(dialog)
  for (const link of document.querySelectorAll('.guide-shot a')) {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return
      event.preventDefault()
      image.src = link.href
      dialog.querySelector('#guide-caption').textContent = link.querySelector('img').alt
      dialog.showModal()
      resize(false)
    })
  }
}
