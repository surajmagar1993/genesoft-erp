/**
 * The "Standard" invoice layout (template id CLASSIC), shared by the screen and the PDF.
 * India (and every other country): the boxed tax invoice from the owner's India sample.
 * Saudi Arabia: the bilingual English/Arabic tax invoice from the owner's Saudi sample.
 * Everything here comes from the saved invoice; missing details stay empty, never invented.
 */
import type { InvoiceAddress, InvoiceDB, InvoiceLegalIds } from "@/app/actions/sales/invoices"
import { amountInWords } from "@/lib/amount-words"
import { invoiceDiscountFraction, lineDiscountAmount, lineNetAmount, roundMoney } from "@/lib/gst-engine"
import { DEFAULT_INVOICE_DESIGN } from "@/lib/invoice-design"
import { getStateCodeFromName } from "@/lib/gst-returns-engine"
import { localeForCurrency } from "@/lib/utils"

/** Arabic labels used on the Saudi layout (as on the owner's sample) */
export const AR = {
    taxInvoice: "فاتورة ضريبية",
    quotation: "عرض سعر",
    salesOrder: "أمر بيع",
    creditNote: "إشعار دائن",
    creditNoteNumber: "رقم الإشعار الدائن",
    creditNoteDate: "تاريخ الإشعار الدائن",
    originalInvoice: "رقم الفاتورة الأصلية",
    totalCredit: "إجمالي الإشعار الدائن",
    orderNumber: "رقم أمر البيع",
    orderDate: "تاريخ أمر البيع",
    expectedDate: "تاريخ التسليم المتوقع",
    quotationDate: "تاريخ عرض السعر",
    validUntil: "صالح حتى",
    total: "الإجمالي",
    proforma: "فاتورة مبدئية",
    crNo: "رقم السجل التجاري",
    vatNo: "ضريبة القيمة المضافة",
    invoiceNumber: "رقم الفاتورة",
    invoiceDate: "تاريخ الفاتورة",
    dueDate: "تاريخ الاستحقاق",
    poNumber: "رقم طلب الشراء",
    quotationNumber: "رقم الإقتباس",
    seller: "البائع",
    lineDiscount: "خصم",
    buyer: "المشتري",
    name: "الاسم",
    buildingNo: "رقم المبنى",
    street: "اسم الشارع",
    district: "الحي",
    city: "المدينة",
    country: "البلد",
    postalCode: "الرمز البريدي",
    additionalNo: "رمز اضافي",
    vatNumber: "رقم ضريبة",
    description: "وصف",
    goods: "تفاصيل السلع أو الخدمات",
    unitPrice: "سعر الوحدة",
    quantity: "الكمية",
    uom: "وحدة القياس",
    taxable: "المبلغ الخاضع للضريبة",
    taxRate: "نسبة الضريبة",
    taxAmount: "مبلغ الضريبة",
    itemSubtotal: "المجموع (شامل ضريبة القيمة المضافة)",
    totalAmounts: "المبالغ الإجمالية",
    riyal: "ريال",
    totalExVat: "الإجمالي غير شامل ضريبة القيمة المضافة",
    discount: "مجموع الخصم",
    totalVat: "إجمالي ضريبة القيمة المضافة",
    totalDue: "إجمالي المبلغ المستحق",
    amountInvoiced: "المبالغ المفوترة",
    bankName: "اسم البنك",
} as const

type BankDetails = { bank_name?: string; account_name?: string; account_number?: string; ifsc_code?: string; branch_name?: string }

export interface StandardLine {
    n: number
    name: string
    description: string
    hsn: string
    qty: number
    unit: string
    rate: number
    /** Before tax, after the invoice discount's share */
    taxable: number
    /** Qty × rate less the line's own discount (the India sample's Amount column) */
    amount: number
    /** "Discount: 10% (50.00)" when the line has its own discount, else "" */
    discountNote: string
    /** Its Arabic label on the bilingual Saudi layout (drawn on its own line), else "" */
    discountNoteAr: string
    cgstRate: number; cgstAmount: number
    sgstRate: number; sgstAmount: number
    igstRate: number; igstAmount: number
    /** One-tax countries (VAT / GST / sales tax) */
    taxRate: number; taxAmount: number
    totalWithTax: number
}

export interface StandardHsnRow { hsn: string; taxable: number; cgstRate: number; cgstAmount: number; sgstRate: number; sgstAmount: number; igstRate: number; igstAmount: number; totalTax: number }

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0)

/** "Street, City" lines of an address, without empty parts */
export function addressLines(a: InvoiceAddress | null | undefined): string[] {
    if (!a) return []
    const pin = a.zip || a.postalCode || ""
    return [
        ...(a.street ? a.street.split(/\n+/).map((s) => s.trim()).filter(Boolean) : []),
        [a.city, a.state].filter(Boolean).join(" ") + (pin ? ` ${pin}` : ""),
        a.country || "",
    ].map((s) => s.trim()).filter(Boolean)
}

export function standardInvoiceData(invoice: InvoiceDB) {
    const design = invoice.design ?? DEFAULT_INVOICE_DESIGN
    const show = design.show
    const currency = invoice.currency_code || "INR"
    const isSaudi = invoice.country_code === "SA"
    const supplyType = invoice.supply_type ?? "intra"
    const isIndia = invoice.tax_mode === "IN_GST" && supplyType !== "single"
    const isInter = supplyType === "inter"
    const items = invoice.invoice_line_items ?? []
    const discountFraction = invoiceDiscountFraction(
        items.map((li) => ({ qty: num(li.qty), unitPrice: num(li.unit_price), discount: num(li.discount), discountType: li.discount_type })),
        num(invoice.discount),
        invoice.discount_type || "FIXED"
    )

    const lines: StandardLine[] = items.map((li, i) => {
        // After the line's own discount (shown as a note under the item)
        const amount = lineNetAmount(num(li.qty), num(li.unit_price), num(li.discount), li.discount_type)
        const lineDiscount = lineDiscountAmount(num(li.qty), num(li.unit_price), num(li.discount), li.discount_type)
        const taxable = roundMoney(amount * (1 - discountFraction))
        const taxRate = num(li.vat_percent) || num(li.tax_percent)
        // Saved tax amounts (what was posted to the ledger); a preview without them works them out
        const savedTax = num(li.cgst_amount) + num(li.sgst_amount) + num(li.igst_amount) + num(li.vat_amount)
        const taxAmount = savedTax || (li.is_exempt ? 0 : roundMoney(taxable * taxRate / 100))
        return {
            n: i + 1,
            name: li.product_name,
            description: li.description,
            discountNote: lineDiscount > 0 ? (li.discount_type === "FIXED" ? `Discount: ${fmtAmount(lineDiscount, currency)}` : `Discount: ${fmtRate(num(li.discount))}% (${fmtAmount(lineDiscount, currency)})`) : "",
            discountNoteAr: lineDiscount > 0 && isSaudi ? AR.lineDiscount : "",
            hsn: li.hsn_sac || "",
            qty: num(li.qty),
            unit: li.unit || "",
            rate: num(li.unit_price),
            taxable,
            amount,
            cgstRate: num(li.cgst_percent), cgstAmount: num(li.cgst_amount) || (isIndia && !isInter && !savedTax ? roundMoney(taxAmount / 2) : 0),
            sgstRate: num(li.sgst_percent), sgstAmount: num(li.sgst_amount) || (isIndia && !isInter && !savedTax ? roundMoney(taxAmount / 2) : 0),
            igstRate: num(li.igst_percent), igstAmount: num(li.igst_amount) || (isIndia && isInter && !savedTax ? taxAmount : 0),
            taxRate,
            taxAmount,
            totalWithTax: roundMoney(taxable + taxAmount),
        }
    })
    // India preview lines carry only tax_percent: split it into CGST/SGST or IGST
    if (isIndia) for (const l of lines) {
        if (!l.cgstRate && !l.sgstRate && !l.igstRate && l.taxRate) {
            if (isInter) l.igstRate = l.taxRate
            else { l.cgstRate = l.taxRate / 2; l.sgstRate = l.taxRate / 2 }
        }
    }

    const lineSum = roundMoney(lines.reduce((s, l) => s + l.amount, 0))
    const taxSum = roundMoney(lines.reduce((s, l) => s + l.taxAmount, 0))
    const subtotal = invoice.subtotal ?? lineSum
    const discount = roundMoney(num(invoice.discount))
    const taxTotal = invoice.tax_amount ?? taxSum
    const total = invoice.total ?? roundMoney(subtotal - discount + taxTotal)
    const paid = invoice.amount_paid ?? 0
    const balanceDue = Math.max(0, roundMoney(total - paid))

    // Tax lines in the totals box, one per rate (e.g. "CGST9 (9%)")
    const groups = new Map<string, number>()
    const add = (label: string, amount: number) => groups.set(label, roundMoney((groups.get(label) ?? 0) + amount))
    for (const l of lines) {
        if (isIndia) {
            if (isInter) add(`IGST${fmtRate(l.igstRate)} (${fmtRate(l.igstRate)}%)`, l.igstAmount)
            else {
                add(`CGST${fmtRate(l.cgstRate)} (${fmtRate(l.cgstRate)}%)`, l.cgstAmount)
                add(`SGST${fmtRate(l.sgstRate)} (${fmtRate(l.sgstRate)}%)`, l.sgstAmount)
            }
        } else {
            add(`${invoice.tax_label || "Tax"} (${fmtRate(l.taxRate)}%)`, l.taxAmount)
        }
    }
    const taxGroups = [...groups].map(([label, amount]) => ({ label, amount }))

    // HSN/SAC summary (India), one row per code and rate
    const hsnMap = new Map<string, StandardHsnRow>()
    for (const l of lines) {
        const key = `${l.hsn}|${l.cgstRate}|${l.sgstRate}|${l.igstRate}`
        const row = hsnMap.get(key) ?? { hsn: l.hsn || "—", taxable: 0, cgstRate: l.cgstRate, cgstAmount: 0, sgstRate: l.sgstRate, sgstAmount: 0, igstRate: l.igstRate, igstAmount: 0, totalTax: 0 }
        row.taxable = roundMoney(row.taxable + l.taxable)
        row.cgstAmount = roundMoney(row.cgstAmount + l.cgstAmount)
        row.sgstAmount = roundMoney(row.sgstAmount + l.sgstAmount)
        row.igstAmount = roundMoney(row.igstAmount + l.igstAmount)
        row.totalTax = roundMoney(row.totalTax + l.cgstAmount + l.sgstAmount + l.igstAmount)
        hsnMap.set(key, row)
    }
    const hsnRows = [...hsnMap.values()]

    const tenant = invoice.tenants
    const tAddr = (tenant?.address && typeof tenant.address === "object" ? tenant.address : {}) as InvoiceAddress
    const ids = (tenant?.settings?.legal_ids ?? {}) as InvoiceLegalIds
    const bank = (tenant?.settings?.bank_details ?? null) as BankDetails | null
    const logo = show.logo ? tenant?.logo_url || null : null

    const seller = {
        name: tenant?.name || "",
        nameAr: ids.name_ar || "",
        /** Up to 5 lines, each drawn on its own (right to left) */
        addressArLines: (ids.address_ar || "").split(/\n+/).map((l) => l.trim()).filter(Boolean).slice(0, 5),
        address: tAddr,
        addressLines: addressLines(tAddr),
        taxId: invoice.supplier_gstin || "",
        taxIdLabel: invoice.tax_id_label || "GSTIN",
        crNumber: ids.cr_number || "",
        udyam: ids.msme_udyam || "",
        phone: tenant?.phone || "",
        email: tenant?.email || "",
        website: tenant?.website || "",
        logo,
    }
    const billing = invoice.customer_billing_address ?? null
    const shipping = invoice.customer_shipping_address ?? billing
    const buyer = {
        name: invoice.customer_name,
        address: billing ?? {},
        addressLines: addressLines(billing),
        shippingLines: addressLines(shipping),
        taxId: invoice.customer_gstin || "",
        crNumber: invoice.customer_cr_number || "",
    }

    const isQuote = invoice.doc_kind === "quote"
    const isOrder = invoice.doc_kind === "order"
    const isCreditNote = invoice.doc_kind === "credit_note"
    // Quotes, sales orders and credit notes use the invoice layout with their own words, and no payment rows
    const isSalesDoc = isQuote || isOrder || isCreditNote
    const isProforma = invoice.type === "PROFORMA" && !isSalesDoc
    const title = isQuote ? "QUOTATION" : isOrder ? "SALES ORDER" : isCreditNote ? "CREDIT NOTE" : isProforma ? "PROFORMA INVOICE" : (invoice.invoice_title || "Tax Invoice").toUpperCase()
    // The Arabic title only for the standard titles (a custom title has no translation)
    const titleAr = isQuote ? AR.quotation : isOrder ? AR.salesOrder : isCreditNote ? AR.creditNote : isProforma ? AR.proforma : /^tax invoice$/i.test(invoice.invoice_title || "Tax Invoice") ? AR.taxInvoice : ""
    // `ref`: the reference row (the customer's P.O., or on a credit note the invoice it credits)
    const poRef = { ref: "P.O.#", refSa: "PO Number", refAr: AR.poNumber }
    const labels = isQuote
        ? { number: "Quote#", date: "Quote Date", due: "Expiry Date", numberSa: "Quotation Number", dateSa: "Quotation Date", dueSa: "Valid Until", numberAr: AR.quotationNumber, dateAr: AR.quotationDate, dueAr: AR.validUntil, totalSa: "Total", totalAr: AR.total, ...poRef }
        : isOrder
        ? { number: "Order#", date: "Order Date", due: "Expected Date", numberSa: "Order Number", dateSa: "Order Date", dueSa: "Expected Delivery", numberAr: AR.orderNumber, dateAr: AR.orderDate, dueAr: AR.expectedDate, totalSa: "Total", totalAr: AR.total, ...poRef }
        : isCreditNote
        ? { number: "Credit Note#", date: "Credit Note Date", due: "", numberSa: "Credit Note Number", dateSa: "Credit Note Date", dueSa: "", numberAr: AR.creditNoteNumber, dateAr: AR.creditNoteDate, dueAr: "", totalSa: "Total Credit", totalAr: AR.totalCredit, ref: "Invoice#", refSa: "Original Invoice Number", refAr: AR.originalInvoice }
        : { number: "Invoice#", date: "Invoice Date", due: "Due Date", numberSa: "Invoice Number", dateSa: "Invoice Date", dueSa: "Due Date", numberAr: AR.invoiceNumber, dateAr: AR.invoiceDate, dueAr: AR.dueDate, totalSa: "Total Amount Due", totalAr: AR.totalDue, ...poRef }

    const bankLines = show.bankDetails && bank?.bank_name && bank.account_number
        ? [
            bank.bank_name,
            bank.account_name ? `Account Name :- ${bank.account_name}` : "",
            `Account Number :- ${bank.account_number}`,
            bank.ifsc_code ? `${isIndia ? "IFSC" : "Bank Code"} :- ${bank.ifsc_code}` : "",
            bank.branch_name ? `Branch :- ${bank.branch_name}` : "",
        ].filter(Boolean)
        : []
    // Saudi sample: "Bank - IBAN # SA…" on one line
    const bankOneLine = show.bankDetails && bank?.bank_name && bank.account_number
        ? `${bank.bank_name} - ${/^SA\d/i.test(bank.account_number.replace(/\s/g, "")) ? "IBAN" : "Account"} # ${bank.account_number}`
        : ""

    return {
        show,
        footer: design.footer,
        currency,
        isSaudi,
        isIndia,
        isQuote,
        isCreditNote,
        isSalesDoc,
        labels,
        isInter,
        taxLabel: invoice.tax_label || "Tax",
        title,
        titleAr,
        seller,
        buyer,
        lines,
        taxGroups,
        hsnRows,
        totals: { subtotal, discount, taxTotal, total, paid, balanceDue },
        // India sample: "Rupees Five Thousand Only"; Saudi sample: "One Thousand, Five Hundred And Eighty-Seven Riyal Only";
        // everywhere else the usual "Five Thousand Dollars Only"
        words: show.amountInWords ? amountInWords(total, currency, invoice.tax_mode === "IN_GST", isSaudi) : "",
        bankLines,
        bankOneLine,
        notes: show.notes ? (invoice.notes || "").trim() : "",
        terms: show.terms ? (invoice.terms_and_conditions || "").trim() : "",
        declaration: show.declaration ? (invoice.declaration || "").trim() : "",
        signatureUrl: show.signature ? invoice.signature_url || null : null,
        showSignature: show.signature,
        // India sample: "Maharashtra (27)" with the state's GST code
        placeOfSupply: placeOfSupplyLabel(invoice.place_of_supply || "", isIndia),
        terms_label: invoice.payment_terms || "",
        zatcaTlv: invoice.zatca_tlv || null,
    }
}

export type StandardInvoiceData = ReturnType<typeof standardInvoiceData>

function placeOfSupplyLabel(place: string, isIndia: boolean): string {
    if (!isIndia || !place || /\(\d{2}\)$/.test(place)) return place
    const code = getStateCodeFromName(place)
    const name = place.replace(/^\d{2}[- ]+/, "")
    return code ? `${name} (${code})` : place
}

/** 9 → "9", 2.5 → "2.5", 8.875 → "8.875" */
export function fmtRate(r: number): string {
    return String(Math.round(num(r) * 1000) / 1000)
}

/** 5000 → "5,000.00" in the currency's own digit grouping, without a symbol (as the samples show) */
export function fmtAmount(n: number, currency = "INR"): string {
    return new Intl.NumberFormat(localeForCurrency(currency), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(num(n))
}

/** India sample: 30/07/2025 */
export function fmtDateIndia(iso: string | null | undefined): string {
    if (!iso) return ""
    const d = new Date(iso)
    return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`
}

/** Saudi sample: 2025/09/27 */
export function fmtDateSaudi(iso: string | null | undefined): string {
    if (!iso) return ""
    const d = new Date(iso)
    return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}`
}
