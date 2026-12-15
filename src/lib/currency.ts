import { useSyncExternalStore } from 'react'

export type CurrencyCode = 'PKR' | 'USD'

export type CurrencyConfig = {
  code: CurrencyCode
  symbol: string
  name: string
  locale: string
  fractionDigits: number
  convertsAmounts: false
  updatedAt: string | null
}

/** Legacy symbol token used by older snapshots. */
export type AppCurrency = 'Rs' | '$'

const CATALOG: Record<CurrencyCode, Omit<CurrencyConfig, 'updatedAt'>> = {
  PKR: {
    code: 'PKR',
    symbol: 'Rs.',
    name: 'Pakistani Rupee',
    locale: 'en-PK',
    fractionDigits: 2,
    convertsAmounts: false,
  },
  USD: {
    code: 'USD',
    symbol: '$',
    name: 'US Dollar',
    locale: 'en-US',
    fractionDigits: 2,
    convertsAmounts: false,
  },
}

let current: CurrencyConfig = { ...CATALOG.PKR, updatedAt: null }
const listeners = new Set<() => void>()

export function normalizeCurrencyCode(raw: unknown): CurrencyCode {
  const value = String(raw ?? '')
    .trim()
    .replace(/\.$/, '')
    .toUpperCase()
  if (value === 'USD' || value === '$' || value === 'DOLLAR' || value === 'DOLLARS') return 'USD'
  return 'PKR'
}

export function normalizeCurrency(raw: unknown): AppCurrency {
  return normalizeCurrencyCode(raw) === 'USD' ? '$' : 'Rs'
}

export function buildCurrencyConfig(raw: unknown = 'PKR', updatedAt: string | null = null): CurrencyConfig {
  const code = normalizeCurrencyCode(raw)
  return { ...CATALOG[code], updatedAt }
}

export function setAppCurrency(raw: unknown) {
  const next = typeof raw === 'object' && raw && 'code' in (raw as object)
    ? buildCurrencyConfig((raw as CurrencyConfig).code, (raw as CurrencyConfig).updatedAt ?? null)
    : buildCurrencyConfig(raw)
  const changed = next.code !== current.code || next.symbol !== current.symbol
  current = next
  if (changed) listeners.forEach((listener) => listener())
}

export function getCurrencyConfig(): CurrencyConfig {
  return current
}

export function getAppCurrency(): AppCurrency {
  return normalizeCurrency(current.code)
}

export function currencySymbol(codeOrLegacy: unknown = current.code) {
  return buildCurrencyConfig(codeOrLegacy).symbol
}

export function subscribeCurrency(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useCurrencyConfig(): CurrencyConfig {
  return useSyncExternalStore(subscribeCurrency, getCurrencyConfig, getCurrencyConfig)
}

export function formatAppMoney(amount: number, digits?: number, codeOrLegacy: unknown = current.code) {
  const config = buildCurrencyConfig(codeOrLegacy)
  const value = Number(amount)
  const safe = Number.isFinite(value) ? value : 0
  const fractionDigits = digits ?? config.fractionDigits
  if (config.code === 'USD') {
    return safe.toLocaleString(config.locale, {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    })
  }
  return `${config.symbol} ${safe.toLocaleString(config.locale, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })}`
}

export function formatCompactMoney(amount: number, codeOrLegacy: unknown = current.code) {
  const config = buildCurrencyConfig(codeOrLegacy)
  const value = Number(amount)
  const safe = Number.isFinite(value) ? value : 0
  if (safe >= 1000) {
    const compact = `${(safe / 1000).toFixed(safe >= 10000 ? 1 : 2)}k`
    return config.code === 'USD' ? `$${compact}` : `${config.symbol} ${compact}`
  }
  return formatAppMoney(safe, 0, config.code)
}
