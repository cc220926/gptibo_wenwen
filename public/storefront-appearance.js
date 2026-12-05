(() => {
  const system = matchMedia('(prefers-color-scheme: dark)')
  const apply = () => {
    let saved
    try { saved = localStorage.getItem('ymx-theme') } catch { /* Use the system preference. */ }
    const theme = saved === 'dark' || saved === 'light' ? saved : system.matches ? 'dark' : 'light'
    document.documentElement.dataset.storefrontTheme = theme
    document.documentElement.style.colorScheme = theme
  }
  apply()
  system.addEventListener('change', apply)
  window.addEventListener('storage', event => {
    if (event.key === 'ymx-theme' || event.key === null) apply()
  })
})()
