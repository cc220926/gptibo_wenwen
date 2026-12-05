import { BrandMark } from './brand'
import { useState } from 'react'
import { Store } from 'lucide-react'
import './shop-brand.css'

function ShopLogo({ logo }: { logo: string }) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>('loading')
  return <span className="shop-brand-avatar">
    {status !== 'loaded' && <Store aria-hidden="true" />}
    {status !== 'failed' && <img className="shop-brand-logo" src={logo} alt="" width={32} height={32} hidden={status === 'loading'} onLoad={() => setStatus('loaded')} onError={() => setStatus('failed')} />}
  </span>
}

export function ShopBrand({ name, logo, pending = false, platform = false }: { name?: string; logo?: string; pending?: boolean; platform?: boolean }) {
  if (pending) return <span className="shop-brand-placeholder" aria-hidden="true"><i /><i /></span>
  return <>{logo ? <ShopLogo key={logo} logo={logo} /> : platform ? <BrandMark /> : <Store aria-hidden="true" />}<span className="shop-brand-name">{name || (platform ? <>Recharge <span className="brand-ai">AI</span></> : '商店')}</span></>
}
