// A sliver of the inline button must not hide the mobile purchase bar.
const minimumVisible = 0.8

export function observePurchaseButton(button: Element, onVisible: (visible: boolean) => void) {
  const header = document.querySelector('.site-header')
  let observer: IntersectionObserver | undefined
  const watch = () => {
    observer?.disconnect()
    const height = Math.ceil(header?.getBoundingClientRect().height ?? 0)
    observer = new IntersectionObserver((entries, source) => {
      if (source !== observer) return
      const last = entries[entries.length - 1]
      onVisible(last.isIntersecting && last.intersectionRatio >= minimumVisible)
    }, { rootMargin: `-${height}px 0px 0px`, threshold: minimumVisible })
    observer.observe(button)
  }
  watch()
  const resize = new ResizeObserver(watch)
  if (header) resize.observe(header)
  return () => {
    resize.disconnect()
    observer?.disconnect()
    observer = undefined
  }
}
