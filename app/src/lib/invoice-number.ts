import { prisma } from "@/lib/prisma"
import { localDay } from "@/lib/attendance-days"
import { zoneOf } from "@/lib/timezone"

type NumberType = "TAX_INVOICE" | "PROFORMA" | "RENTAL"

/**
 * The next invoice number in the business's single series for the current
 * financial year: INV-2026-27-0001 (tax invoices) / PI-… (proforma) / RNT-… (rental
 * invoices and their charges, a separate series: owner decision 2026-12-07). Every
 * flow that creates an invoice (form, rental, delivery challan, recurring)
 * uses this, so there is one consecutive series. The highest existing number
 * is read numerically, so deletions and numbers past 9999 don't repeat.
 *
 * Australia only (QA 2026-12-13): the year is that of `invoiceDay` (the invoice's own
 * date, yyyy-mm-dd) or else today on the business's own calendar, so an invoice dated
 * 1 July starts the new year's series even while it is still 30 June in UTC.
 * Every other country keeps the server's date, as before.
 */
export async function nextInvoiceNumber(tenantId: string, type: NumberType = "TAX_INVOICE", now = new Date(), invoiceDay?: string): Promise<string> {
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { settings: true, fiscalYearStart: true, countryCode: true } })
    const settings = (tenant?.settings as Record<string, unknown>) || {}
    const fiscalMonthStart = Number(settings.fiscal_year_start) || tenant?.fiscalYearStart || 1
    let year = now.getFullYear()
    let month = now.getMonth() + 1
    if (tenant?.countryCode === "AU") {
        const day = invoiceDay && /^\d{4}-\d{2}-\d{2}/.test(invoiceDay) ? invoiceDay : localDay(now, zoneOf(tenant))
        year = Number(day.slice(0, 4))
        month = Number(day.slice(5, 7))
    }
    const startYear = month < fiscalMonthStart ? year - 1 : year
    const fyPrefix = `${startYear}-${String(startYear + 1).slice(-2)}`
    const prefix = `${type === "PROFORMA" ? "PI" : type === "RENTAL" ? "RNT" : "INV"}-${fyPrefix}-`

    const rows: { max: number | null }[] = await prisma.$queryRaw`
        select max(substring(invoice_number from '([0-9]+)$')::int) as max
        from invoices
        where tenant_id = ${tenantId}::uuid and invoice_number like ${prefix + "%"}`
    const next = (rows[0]?.max ?? 0) + 1
    return `${prefix}${String(next).padStart(4, "0")}`
}

/**
 * Australia only: the form fills in the next number when it opens. If the invoice is then
 * dated in another financial year (30 June vs 1 July), that automatic number is swapped
 * for the next one in the invoice date's year. A number typed in another pattern is kept.
 * Returns the number to use, or null to keep the given one.
 */
export async function auNumberForInvoiceDate(tenantId: string, type: "TAX_INVOICE" | "PROFORMA", given: string, invoiceDay: string | null | undefined): Promise<string | null> {
    const auto = /^(INV|PI)-(\d{4}-\d{2})-\d{4,}$/.exec(given.trim())
    if (!auto || !invoiceDay) return null
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { countryCode: true } })
    if (tenant?.countryCode !== "AU") return null
    const fresh = await nextInvoiceNumber(tenantId, type, new Date(), String(invoiceDay).slice(0, 10))
    return fresh.split("-").slice(1, 3).join("-") === auto[2] ? null : fresh
}
