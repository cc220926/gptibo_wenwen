import { useEffect } from 'react'
import './site-closed.css'

export function SiteClosed() {
  useEffect(() => {
    document.title = '本站已关停'
    document.querySelector('meta[name="description"]')?.setAttribute('content', '本站已关停')
  }, [])

  return <main className="site-closed"><h1>本站已关停</h1></main>
}
