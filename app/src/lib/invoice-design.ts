/**
 * How a business wants its invoices to look, saved once in tenants.settings.invoice_design
 * (Sales → Invoices → Templates). Pure data: used by the server, the on-screen templates and the PDF.
 */
import { parsePaymentTerms, type PaymentTerms } from "./payment-terms"

export const INVOICE_SECTIONS = [
    { key: "logo", label: "Business logo" },
    { key: "taxSummary", label: "Tax breakup summary" },
    { key: "bankDetails", label: "Bank details" },
    { key: "amountInWords", label: "Amount in words" },
    { key: "notes", label: "Notes" },
    { key: "terms", label: "Terms & conditions" },
    { key: "declaration", label: "Declaration" },
    { key: "signature", label: "Signature block" },
] as const

export type InvoiceSectionKey = (typeof INVOICE_SECTIONS)[number]["key"]

export interface InvoiceDesign {
    /** null = each template's own colour */
    accentColor: string | null
    show: Record<InvoiceSectionKey, boolean>
    /** Document title instead of the country default (e.g. "Invoice"); empty = default */
    title: string
    /** Printed at the bottom of every invoice */
    footer: string
    /** Filled in on new invoices (still editable per invoice) */
    defaultNotes: string
    defaultTerms: string
    /** Due date rule for new invoices when the customer has none; null = set by hand */
    defaultPaymentTerms: PaymentTerms | null
}

export const DEFAULT_INVOICE_DESIGN: InvoiceDesign = {
    accentColor: null,
    show: Object.fromEntries(INVOICE_SECTIONS.map((s) => [s.key, true])) as Record<InvoiceSectionKey, boolean>,
    title: "",
    footer: "",
    defaultNotes: "",
    defaultTerms: "",
    defaultPaymentTerms: null,
}

export const DESIGN_LIMITS = { title: 40, footer: 300, defaultNotes: 1000, defaultTerms: 3000 } as const

const FIELD_LABEL = { title: "Document title", footer: "Footer", defaultNotes: "Default notes", defaultTerms: "Default terms" } as const

const HEX = /^#[0-9a-f]{6}$/i

function channel(c: number) {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

/** WCAG contrast of a #rrggbb colour against white */
export function contrastOnWhite(hex: string): number {
    const n = parseInt(hex.slice(1), 16)
    const l = 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
    return 1.05 / (l + 0.05)
}

/** The accent is used for white text on it and as text on white, so it must be dark enough for both */
export const MIN_ACCENT_CONTRAST = 3

/** Mix two #rrggbb colours: weight = share of `a` (0..1) */
export function mixHex(a: string, b: string, weight: number): string {
    const x = parseInt(a.slice(1), 16)
    const y = parseInt(b.slice(1), 16)
    const mix = (shift: number) => Math.round(((x >> shift) & 255) * weight + ((y >> shift) & 255) * (1 - weight))
    return "#" + ((mix(16) << 16) | (mix(8) << 8) | mix(0)).toString(16).padStart(6, "0")
}

/** The accent and its tints, as used by the on-screen templates (CSS variables) and the PDF */
export function accentShades(accent: string) {
    return {
        accent,
        soft: mixHex(accent, "#ffffff", 0.25),
        tint: mixHex(accent, "#ffffff", 0.07),
        dark: mixHex(accent, "#000000", 0.75),
    }
}

function text(v: unknown, max: number): string {
    return typeof v === "string" ? v.replace(/\r\n/g, "\n").trim().slice(0, max) : ""
}

/** Reads a saved design, dropping anything unknown or malformed (missing = default) */
export function parseInvoiceDesign(raw: unknown): InvoiceDesign {
    const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
    const show = (r.show && typeof r.show === "object" ? r.show : {}) as Record<string, unknown>
    const terms = parsePaymentTerms(r.defaultPaymentTerms)
    const accent = typeof r.accentColor === "string" && HEX.test(r.accentColor) ? r.accentColor.toLowerCase() : null
    return {
        accentColor: accent && contrastOnWhite(accent) >= MIN_ACCENT_CONTRAST ? accent : null,
        show: Object.fromEntries(
            INVOICE_SECTIONS.map((s) => [s.key, typeof show[s.key] === "boolean" ? show[s.key] : true]),
        ) as Record<InvoiceSectionKey, boolean>,
        title: text(r.title, DESIGN_LIMITS.title),
        footer: text(r.footer, DESIGN_LIMITS.footer),
        defaultNotes: text(r.defaultNotes, DESIGN_LIMITS.defaultNotes),
        defaultTerms: text(r.defaultTerms, DESIGN_LIMITS.defaultTerms),
        defaultPaymentTerms: terms === "CUSTOM" ? null : terms,
    }
}

/** The reason a design can't be saved, or null. Used by the screen and again by the server. */
export function invoiceDesignProblem(raw: Partial<InvoiceDesign>): string | null {
    if (raw.accentColor != null) {
        if (!HEX.test(raw.accentColor)) return "Choose a colour in the #RRGGBB format."
        if (contrastOnWhite(raw.accentColor) < MIN_ACCENT_CONTRAST) return "This colour is too light to read on white paper. Choose a darker shade."
    }
    for (const key of Object.keys(DESIGN_LIMITS) as (keyof typeof DESIGN_LIMITS)[]) {
        const v = raw[key]
        if (typeof v === "string" && v.trim().length > DESIGN_LIMITS[key]) return `${FIELD_LABEL[key]}: keep it under ${DESIGN_LIMITS[key]} characters.`
    }
    return null
}
