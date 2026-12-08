import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  formatAppMoney,
  getCurrencyConfig,
  subscribeCurrency,
} from '../lib/currency'

interface CountUpProps {
  value: number
  /** Static prefix when not formatting as money. */
  prefix?: string
  decimals?: number
  /** Format with the live system currency (PKR/USD). Prefer this for money tiles. */
  money?: boolean
}

export function CountUp({ value, prefix = '', decimals = 0, money = false }: CountUpProps) {
  const currencyCode = useSyncExternalStore(
    subscribeCurrency,
    () => getCurrencyConfig().code,
    () => getCurrencyConfig().code,
  )
  const [display, setDisplay] = useState(0)
  const from = useRef(0)

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) {
      setDisplay(value)
      from.current = value
      return
    }
    const start = performance.now()
    const origin = from.current
    const duration = 900
    let frame = 0
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      const eased = 1 - (1 - progress) ** 3
      setDisplay(origin + (value - origin) * eased)
      if (progress < 1) frame = requestAnimationFrame(tick)
      else from.current = value
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value, currencyCode])

  if (money) {
    return <>{formatAppMoney(display, decimals, currencyCode)}</>
  }

  return (
    <>
      {prefix}
      {display.toLocaleString('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
    </>
  )
}
