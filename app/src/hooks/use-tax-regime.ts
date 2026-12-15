"use client"

import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from "react"
import { getInvoiceTaxRegime } from "@/app/actions/sales/tax"
import { localeForCurrency } from "@/lib/utils"

export type TaxRegime = Awaited<ReturnType<typeof getInvoiceTaxRegime>>

let cached: Promise<TaxRegime> | null = null

/** The business's currency and number format, known from the dashboard layout before the first paint. */
const MoneyFormatContext = createContext<{ currency: string; locale: string }>({ currency: "", locale: "" })

export function MoneyFormatProvider({ currency, locale, children }: { currency: string; locale: string; children: ReactNode }) {
    return createElement(MoneyFormatContext.Provider, { value: { currency, locale } }, children)
}

/**
 * The signed-in business's tax setup (tax name, rates, currency, number
 * format), loaded once per page. Null while loading.
 */
export function useTaxRegime() {
    const [regime, setRegime] = useState<TaxRegime | null>(null)
    useEffect(() => {
        cached ??= getInvoiceTaxRegime().catch((err) => {
            cached = null
            throw err
        })
        cached.then(setRegime).catch(() => {})
    }, [])

    const preset = useContext(MoneyFormatContext)
    const currency = regime?.currency || preset.currency
    const locale = regime?.locale || preset.locale
    // Without a known currency (outside the dashboard, before it loads) show a plain number, never a guessed ₹
    const formatMoney = (amount: number) =>
        currency
            ? new Intl.NumberFormat(locale || localeForCurrency(currency), { style: "currency", currency }).format(amount)
            : new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)

    return { regime, formatMoney, taxLabel: regime?.taxLabel || "Tax", rates: regime?.standardRates || [0], defaultRate: regime?.defaultRate ?? 0 }
}
