import type { ComponentProps } from 'react'
import { PurchaseFlow } from './purchase-flow'
import { RecoveryDialog } from './order-services'

export type StorefrontOrderDialogsProps = {
  purchase: ComponentProps<typeof PurchaseFlow>
  recovery: ComponentProps<typeof RecoveryDialog>
}

export default function StorefrontOrderDialogs({ purchase, recovery }: StorefrontOrderDialogsProps) {
  return <><RecoveryDialog {...recovery} /><PurchaseFlow {...purchase} /></>
}
