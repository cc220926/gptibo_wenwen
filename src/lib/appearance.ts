let timer: number | undefined
export const appearanceKey = 'ymx-theme'

export function readAppearancePreference(): boolean | null {
  try {
    const value = localStorage.getItem(appearanceKey)
    return value === 'dark' ? true : value === 'light' ? false : null
  } catch { return null }
}

export function saveAppearancePreference(dark: boolean) {
  try { localStorage.setItem(appearanceKey, dark ? 'dark' : 'light') } catch { /* Keep the in-memory preference. */ }
}

export function applyAppearance(dark: boolean, { persist = true, animate = true }: { persist?: boolean; animate?: boolean } = {}) {
  const root = document.documentElement
  if (animate && root.classList.contains('dark') !== dark && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    clearTimeout(timer)
    root.classList.add('theme-transition')
    timer = window.setTimeout(() => root.classList.remove('theme-transition'), 300)
  }
  root.classList.toggle('dark', dark)
  root.style.colorScheme = dark ? 'dark' : 'light'
  root.dataset.storefrontTheme = dark ? 'dark' : 'light'
  if (persist) saveAppearancePreference(dark)
}
