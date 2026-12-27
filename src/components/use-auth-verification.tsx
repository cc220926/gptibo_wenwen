import { useState } from 'react'
import { OrderVerification } from './order-verification'
import type { VerificationState } from '@/lib/order-client'

// Each request consumes its own challenge, including unsuccessful requests.
export function useAuthVerification(action: string) {
  const [value, setValue] = useState<VerificationState>({ ready: false })
  const [generation, setGeneration] = useState(0)
  return {
    ready: value.ready,
    widget: <OrderVerification key={generation} action={action} label={action.endsWith("_send") ? "发送验证码前验证" : action.startsWith("customer") ? "查看订单前验证" : "登录前验证"} onChange={setValue} />,
    consume() {
      setValue({ ready: false })
      setGeneration(v => v + 1)
      return value.proof ?? {}
    },
  }
}
