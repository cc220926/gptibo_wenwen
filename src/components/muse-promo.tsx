import { musePromoPath } from '../../shared/storefront-media'

export function MusePromo({ lazy = false }: { lazy?: boolean }) {
  return <img className="service-muse-promo" src={musePromoPath} width={1200} height={900} alt="" loading={lazy ? 'lazy' : 'eager'} fetchPriority={lazy ? 'auto' : 'high'} decoding="async" />
}
