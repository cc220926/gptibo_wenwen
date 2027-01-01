for (const panel of document.querySelectorAll('.guide-example')) {
  const button = panel.querySelector('button')
  const code = panel.querySelector('code')
  const status = panel.querySelector('[role="status"]')
  if (!button || !code || !status) continue
  button.hidden = false
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent)
      status.textContent = '已复制'
    } catch {
      const range = document.createRange()
      range.selectNodeContents(code)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      status.textContent = '请手动复制'
    }
  })
}
