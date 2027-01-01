(() => {
  const root = document.documentElement
  let preference
  try { preference = localStorage.getItem('ymx-theme') } catch { /* Storage can be disabled. */ }
  const dark = preference === 'dark' || (preference !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
  root.classList.toggle('dark', dark)
  root.dataset.storefrontTheme = dark ? 'dark' : 'light'
  root.style.colorScheme = dark ? 'dark' : 'light'
})()
