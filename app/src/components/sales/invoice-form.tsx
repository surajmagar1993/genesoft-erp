"use client"

import { LineDiscountInput } from "@/components/sales/line-discount-input"
import { SalespersonSelect } from "@/components/sales/salesperson-select"
import { PAYMENT_TERMS, dueDateFor, parseDefaultTerms, paymentTermsName, termsForDates, type PaymentTerms } from "@/lib/payment-terms"
import Link from "next/link"
import { invoiceFormStatuses } from "@/lib/invoice-input"
import { getCurrencySymbol } from "@/lib/utils"
import { useState, useEffect, useMemo, useRef } from "react"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { ArrowLeft, Plus, Trash2, AlertCircle, ShieldCheck } from "lucide-react"

import { ChoiceGroup } from "@/components/ui/choice-group"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

import {
  INDIAN_STATES,
  GST_RATES,
  GstRate,
  SupplyType,
  getSupplyTypeForRegime,
  computeLineItemGst,
  computeInvoiceGstSummary,
  invoiceDiscountFraction,
  isValidGstin,
  roundMoney,
  TAX_EXEMPTION_REASONS,
} from "@/lib/gst-engine"
import type { DocumentProduct } from "@/app/actions/sales/products"
import type { Contact } from "@/app/actions/crm/contacts"
import { toast } from "sonner"
import { abnProblem } from "@/lib/australia-tax-engine"
import { Switch } from "@/components/ui/switch"

/* ── Types ─────────────────────────────────────────────────────────────────── */
export interface InvoiceLineItem {
  id: string
  /** Catalog product: its goods leave stock when the invoice is issued */
  productId?: string | null
  /** Items with serial numbers: the units sold (fewer than qty: the rest are taken from stock when issued) */
  serialNumbers?: string[]
  productName: string
  description: string
  qty: number
  unitPrice: number
  gstRate: GstRate
  hsnSac: string
  /** The line's own discount, before the invoice discount and tax */
  discount?: number
  discountType?: "PERCENT" | "FIXED"
}

export type InvoiceStatus = "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED" | "EXPIRED" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "CANCELLED"

export type InvoiceDocType = "TAX_INVOICE" | "PROFORMA"

export const TERMS_PRESETS = [
  {
    id: "standard",
    label: "Standard Commercial",
    text: "1. Payment is due within 30 days of the invoice date.\n2. Overdue balances are subject to a late charge of 1.5% per month (18% per annum).\n3. Title of goods/licenses shall remain with the seller until full payment is received.\n4. Any disputes shall be subject to the exclusive jurisdiction of courts at seller's registered city.",
  },
  {
    id: "saas",
    label: "SaaS & Tech Services",
    text: "1. Subscription access and service milestones are billed in advance.\n2. Deliverables are deemed accepted unless written notice is given within 7 calendar days.\n3. Uptime SLA commitments exclude scheduled maintenance and external network disruptions.\n4. All intellectual property remains the exclusive property of the service provider.",
  },
  {
    id: "retail",
    label: "Physical Goods & Delivery",
    text: "1. Consignments must be inspected immediately upon physical receipt.\n2. In-transit damage or shortages must be notified in writing within 48 hours of delivery.\n3. Goods once sold are non-refundable without prior written Return Material Authorization (RMA).\n4. OEM manufacturer warranties apply directly as per product documentation.",
  },
  {
    id: "consulting",
    label: "Milestones & Retainer",
    text: "1. Invoices are submitted upon milestone completion per the approved Statement of Work.\n2. Approved operational and travel disbursements will be invoiced at actuals with receipts.\n3. Professional liability is limited to the total service fees paid under this invoice.\n4. Governed by national commercial arbitration standards.",
  },
]

export interface InvoiceFormData {
  id?: string
  type?: InvoiceDocType
  contactId?: string
  invoiceNumber: string
  customerName: string
  customerEmail: string
  invoiceDate: string
  validUntil: string
  /** Sets the due date from the invoice date; CUSTOM = typed by hand */
  paymentTerms: PaymentTerms
  reference: string
  quotationNumber?: string
  /** Team member credited with the sale; "" = none */
  salespersonId?: string
  status: InvoiceStatus
  lineItems: InvoiceLineItem[]
  notes: string
  termsAndConditions: string
  declaration?: string
  signatoryName?: string
  signatoryDesignation?: string
  signatureUrl?: string
  discount: number
  discountType: "PERCENT" | "FIXED"
  // GST fields
  supplierGstin: string
  customerGstin: string
  supplierState: string
  placeOfSupply: string
  isTaxExempt?: boolean
  taxExemptionReason?: string
  taxExemptionCertificate?: string
}

export const defaultInvoiceForm: InvoiceFormData = {
  type: "TAX_INVOICE",
  contactId: "",
  invoiceNumber: "",
  customerName: "",
  customerEmail: "",
  invoiceDate: new Date().toISOString().split("T")[0],
  validUntil: "",
  paymentTerms: "CUSTOM",
  reference: "",
  quotationNumber: "",
  status: "DRAFT",
  lineItems: [],
  notes: "",
  // No terms unless the business picks or writes them (presets below are optional starting points)
  termsAndConditions: "",
  declaration:
    "We declare that this invoice shows the actual price of the goods or services described and that all particulars are true and correct.",
  signatoryName: "Authorized Representative",
  signatoryDesignation: "Authorized Signatory",
  discount: 0,
  discountType: "PERCENT",
  supplierGstin: "",
  customerGstin: "",
  supplierState: "",
  placeOfSupply: "",
  isTaxExempt: false,
  taxExemptionReason: "",
  taxExemptionCertificate: "",
}

const emptyLineItem: InvoiceLineItem = {
  id: "",
  productName: "",
  description: "",
  qty: 1,
  unitPrice: 0,
  gstRate: 18,
  hsnSac: "",
}

/* ── Helpers ────────────────────────────────────────────────────────────────── */
/** The business's tax setup, from its country and Settings (see resolveTaxRegime). */
export interface InvoiceTaxRegime {
  mode: "IN_GST" | "SINGLE"
  taxLabel: string
  taxIdLabel: string
  standardRates: number[]
  defaultRate: number
  currency: string
  locale: string
  /** Defaults for new invoices, from Settings */
  supplierState?: string
  supplierTaxId?: string
  /** The business's country (AU: ABNs are checked) */
  countryCode?: string
  /** From Sales → Invoices → Templates */
  defaultNotes?: string
  defaultTerms?: string
  defaultPaymentTerms?: PaymentTerms | null
}

/** India's GST, used until the page passes the business's own setup */
const INDIA_REGIME: InvoiceTaxRegime = {
  mode: "IN_GST",
  taxLabel: "GST",
  taxIdLabel: "GSTIN",
  standardRates: [...GST_RATES],
  defaultRate: 18,
  currency: "INR",
  locale: "en-IN",
}

/* ── Props ──────────────────────────────────────────────────────────────────── */
interface InvoiceFormProps {
  initialData?: InvoiceFormData | null
  nextInvoiceNumber?: string
  contacts?: Contact[]
  /** Catalog for the line picker (getProductsForDocuments) */
  products?: DocumentProduct[]
  /** Saves and opens the invoice; `send` also emails it */
  onSave: (data: InvoiceFormData, opts: { send: boolean }) => Promise<boolean>
  regime?: InvoiceTaxRegime
  /** A new invoice for this customer (from the customer's page: ?customerId=) */
  presetContactId?: string
  /** A new invoice for one catalog item (and the serial of the unit), e.g. selling a rented unit */
  presetLine?: { productId: string; serial: string }
}

/** The form with these terms and the due date they give (Custom keeps the typed date) */
function withTerms<T extends Pick<InvoiceFormData, "invoiceDate" | "validUntil">>(f: T, paymentTerms: PaymentTerms): T & { paymentTerms: PaymentTerms } {
  return { ...f, paymentTerms, validUntil: dueDateFor(paymentTerms, f.invoiceDate) ?? f.validUntil }
}

export function InvoiceForm({ initialData, nextInvoiceNumber, contacts, products = [], onSave, regime = INDIA_REGIME, presetContactId, presetLine }: InvoiceFormProps) {
  const isIndia = regime.mode === "IN_GST"
  const taxLabel = regime.taxLabel
  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat(regime.locale, { style: "currency", currency: regime.currency }).format(amount)
  const mode = initialData ? "edit" : "create"
  const [form, setForm] = useState<InvoiceFormData>(
    initialData || {
      ...defaultInvoiceForm,
      supplierGstin: regime.supplierTaxId || "",
      supplierState: regime.supplierState || "",
      notes: regime.defaultNotes || "",
      termsAndConditions: regime.defaultTerms || "",
      invoiceNumber: nextInvoiceNumber || "",
      // Only the two fields: spreading a whole form here would wipe the defaults above
      ...(regime.defaultPaymentTerms ? { paymentTerms: regime.defaultPaymentTerms, validUntil: dueDateFor(regime.defaultPaymentTerms, defaultInvoiceForm.invoiceDate) ?? "" } : {}),
    }
  )

  // Choosing a customer fills their name, email, tax ID, place of supply and tax exemption
  const [customerError, setCustomerError] = useState(false)
  const pickContact = (val: string) => {
    const selected = contacts?.find((c) => c.id === val)
    if (!selected) return
    setCustomerError(false)
    const own = parseDefaultTerms(selected.payment_terms)
    setForm((prev) => {
      // The customer's own terms win; the business default never replaces a due date typed by hand
      const terms = own ?? (prev.paymentTerms === "CUSTOM" && prev.validUntil ? null : regime.defaultPaymentTerms)
      return {
      ...prev,
      ...(terms ? withTerms(prev, terms) : {}),
      contactId: val,
      customerName: selected.display_name,
      customerEmail: selected.email || "",
      customerGstin: selected.gstin || selected.vat_number_ksa || selected.trn || selected.tax_number || "",
      placeOfSupply: selected.billing_address?.state || "",
      isTaxExempt: Boolean(selected.is_tax_exempt),
      taxExemptionReason: selected.tax_exemption_reason || "",
      taxExemptionCertificate: selected.tax_exemption_certificate || "",
      }
    })
  }

  // A new invoice started from a customer's page: pick that customer once the list has loaded
  const presetDone = useRef(false)
  useEffect(() => {
    if (presetDone.current || initialData || !presetContactId || !contacts?.length) return
    presetDone.current = true
    pickContact(presetContactId)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once when the customer list arrives
  }, [contacts, presetContactId, initialData])

  // …and the item once the catalog has loaded
  const presetLineDone = useRef(false)
  useEffect(() => {
    if (presetLineDone.current || initialData || !presetLine || !products.length) return
    presetLineDone.current = true
    const p = products.find((x) => x.id === presetLine.productId)
    if (!p) return
    const rate = (regime.standardRates.includes(p.taxRate) ? p.taxRate : regime.defaultRate) as GstRate
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one prefill when the catalog (loaded after mount) arrives
    setForm((f) => ({ ...f, lineItems: [{ ...(f.lineItems[0] ?? { ...emptyLineItem, id: "preset-line" }), productId: p.id, productName: p.name, unitPrice: p.unitPrice, hsnSac: p.hsnSacCode, gstRate: rate, qty: 1, serialNumbers: presetLine.serial ? [presetLine.serial] : [] }, ...f.lineItems.slice(1)] }))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once when the catalog arrives
  }, [products, presetLine, initialData])

  useEffect(() => {
    if (initialData) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- loading the invoice being edited / the next number once it arrives
      setForm(initialData)
    } else if (nextInvoiceNumber && !form.invoiceNumber) {
      setForm((prev) => ({ ...prev, invoiceNumber: nextInvoiceNumber }))
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- form.invoiceNumber is read only to avoid overwriting a number the user typed
  }, [initialData, nextInvoiceNumber])

  const update = <K extends keyof InvoiceFormData>(field: K, value: InvoiceFormData[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  /* ── Derived: supply type ────────────────────────────────────────────────── */
  const supplyType: SupplyType = useMemo(
    () => getSupplyTypeForRegime(regime.mode, form.supplierState, form.placeOfSupply),
    [regime.mode, form.supplierState, form.placeOfSupply]
  )

  /* ── GSTIN validation ────────────────────────────────────────────────────── */
  // Indian GSTINs and Australian ABNs have a fixed format to check; other countries' IDs are kept as typed
  const isAustralia = regime.countryCode === "AU"
  const taxIdValid = (v: string) => (isIndia ? isValidGstin(v) : isAustralia ? !abnProblem(v) : true)
  const supplierGstinValid = taxIdValid(form.supplierGstin)
  const customerGstinValid = taxIdValid(form.customerGstin)

  /* ── Line Item CRUD ──────────────────────────────────────────────────────── */
  const addLineItem = () => {
    const newItem: InvoiceLineItem = { ...emptyLineItem, gstRate: regime.defaultRate as GstRate, id: Date.now().toString() }
    update("lineItems", [...form.lineItems, newItem])
  }

  /** Fill a line from the catalog (or unlink it when productId is empty) */
  const pickProduct = (id: string, productId: string) => {
    const p = products.find((x) => x.id === productId)
    update(
      "lineItems",
      form.lineItems.map((li) => {
        if (li.id !== id) return li
        if (!p) return { ...li, productId: null, serialNumbers: [] }
        const rate = (regime.standardRates.includes(p.taxRate) ? p.taxRate : regime.defaultRate) as GstRate
        return { ...li, productId: p.id, serialNumbers: [], productName: p.name, unitPrice: p.unitPrice, hsnSac: p.hsnSacCode || li.hsnSac, gstRate: rate }
      })
    )
  }

  const updateLineItem = (id: string, field: keyof InvoiceLineItem, value: InvoiceLineItem[keyof InvoiceLineItem]) => {
    update(
      "lineItems",
      form.lineItems.map((li) => (li.id === id ? { ...li, [field]: value } : li))
    )
  }

  const removeLineItem = (id: string) => {
    update("lineItems", form.lineItems.filter((li) => li.id !== id))
  }

  /* ── Australia: prices typed with GST included ───────────────────────────── */
  // The form keeps what was typed; the saved unit price is before GST, so totals, PDF and books work as for any invoice.
  // shortcut: unit prices are kept to the cent, so a line of several units can end 1 cent off the typed total (the summary shows the real one); store prices to 4 decimals if that matters.
  const [pricesIncludeTax, setPricesIncludeTax] = useState(false)
  const netLineItems = useMemo(
    () =>
      isAustralia && pricesIncludeTax
        ? form.lineItems.map((li) => ({ ...li, unitPrice: roundMoney(li.unitPrice / (1 + (form.isTaxExempt ? 0 : li.gstRate) / 100)) }))
        : form.lineItems,
    [isAustralia, pricesIncludeTax, form.lineItems, form.isTaxExempt]
  )

  /* ── Totals (with GST & Tax Exemption) ─────────────────────────────────── */
  const gstSummary = useMemo(
    () =>
      computeInvoiceGstSummary(
        netLineItems.map((li) => ({
          qty: li.qty,
          unitPrice: li.unitPrice,
          discount: li.discount,
          discountType: li.discountType,
          gstRate: form.isTaxExempt ? 0 : li.gstRate,
          isExempt: form.isTaxExempt,
        })),
        supplyType,
        form.discount,
        form.discountType,
        {
          isTaxExempt: form.isTaxExempt,
          taxExemptionReason: form.taxExemptionReason,
          taxExemptionCertificate: form.taxExemptionCertificate,
        }
      ),
    [netLineItems, supplyType, form.discount, form.discountType, form.isTaxExempt, form.taxExemptionReason, form.taxExemptionCertificate]
  )

  const [saving, setSaving] = useState(false)
  const { leave, trackProps } = useUnsavedChanges(form)

  /* ── Save ────────────────────────────────────────────────────────────────── */
  const handleSave = (send = false) => {
    if (saving) return
    if (!form.customerName.trim()) {
      // Mark the field and move focus to it, so a screen reader reads the error with it
      setCustomerError(true)
      document.getElementById(contacts?.length ? "contactId" : "customerName")?.focus()
      toast.error("Choose a customer")
      return
    }
    if (form.lineItems.length === 0) {
      toast.error("Add at least one line item.")
      return
    }
    setSaving(true)
    // Buttons stay off after a successful save, while the page moves to the saved document
        onSave({ ...form, lineItems: netLineItems }, { send }).then((ok) => { if (!ok) setSaving(false) }, () => setSaving(false))
  }

  const sendHint = form.customerEmail.trim() ? undefined : "Add the customer's email to send"
  return (
    <div className="flex-1 space-y-4" {...trackProps}>
      {/* Header */}
      <div className="flex flex-wrap items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => leave("/sales/invoices")} aria-label="Back">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            {mode === "create" ? "New invoice" : "Edit invoice"}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {mode === "create"
              ? "Create a new tax invoice"
              : `Editing: ${form.invoiceNumber} — ${form.customerName}`}
          </p>
        </div>
        {/* Supply type badge */}
        {isIndia && (form.supplierState || form.placeOfSupply) && (
          <Badge
            variant="outline"
            className={
              supplyType === "intra"
                ? "ml-auto border-info/60 text-info"
                : "ml-auto border-warning/60 text-warning"
            }
          >
            {supplyType === "intra" ? "Intra-State · CGST + SGST" : "Inter-State · IGST"}
          </Badge>
        )}
      </div>

      {/* Everything on one page: the sections on the left, the running total and Save on the right */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] items-start">
        <div className="space-y-6 min-w-0">
          {/* ── 1. Customer & details ─────────────────────────────────────── */}
          <section aria-labelledby="sec-details" className="rounded-lg border bg-card p-4 space-y-5">
            <h3 id="sec-details" className="text-base font-semibold">1. Customer &amp; invoice details</h3>
            {/* Document Type Selector (Tax Invoice vs Proforma) */}
            <div className="p-4 rounded-lg border bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <Label className="text-sm font-semibold">Document type</Label>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Choose between an official {taxLabel} Tax Invoice or a Proforma Invoice (Quotation).
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={form.type !== "PROFORMA" ? "default" : "outline"}
                  size="sm"
                  onClick={() => {
                    update("type", "TAX_INVOICE")
                    // Accepted / Rejected / Expired only make sense for a proforma
                    if (["ACCEPTED", "REJECTED", "EXPIRED"].includes(form.status)) update("status", "DRAFT")
                    if (form.invoiceNumber.startsWith("PI-")) {
                      update("invoiceNumber", form.invoiceNumber.replace(/^PI-/, "INV-"))
                    }
                  }}
                >
                  Tax Invoice (INV-)
                </Button>
                <Button
                  type="button"
                  variant={form.type === "PROFORMA" ? "default" : "outline"}
                  size="sm"
                  onClick={() => {
                    update("type", "PROFORMA")
                    if (form.invoiceNumber.startsWith("INV-")) {
                      update("invoiceNumber", form.invoiceNumber.replace(/^INV-/, "PI-"))
                    }
                  }}
                  className="border-warning/40 text-warning"
                >
                  Proforma Invoice (PI-)
                </Button>
              </div>
            </div>

            {/* Invoice metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="invoiceNumber">Invoice number</Label>
                <Input
                  id="invoiceNumber"
                  value={form.invoiceNumber}
                  onChange={(e) => update("invoiceNumber", e.target.value)}
                  placeholder="Enter invoice number"
                />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium leading-none">Status</p>
                {invoiceFormStatuses(form.type === "PROFORMA").includes(form.status) ? (
                  <ChoiceGroup
                    label="Status"
                    value={form.status}
                    options={(invoiceFormStatuses(form.type === "PROFORMA") as InvoiceStatus[]).map((s) => ({ value: s, label: s.toLowerCase() }))}
                    onChange={(s) => update("status", s)}
                    itemClassName="h-8 px-3 text-xs capitalize"
                  />
                ) : (
                  // Paid, partially paid, overdue and cancelled come from payments and due dates
                  <p className="text-sm">
                    <Badge variant="secondary" className="capitalize">{form.status.toLowerCase().replace(/_/g, " ")}</Badge>
                    <span className="ml-2 text-xs text-muted-foreground">Set by payments; it stays as it is when you save.</span>
                  </p>
                )}
              </div>
            </div>

            {/* Customer details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor={contacts?.length ? "contactId" : "customerName"}>Customer *</Label>
                {contacts === undefined ? (
                  <p className="h-9 flex items-center text-sm text-muted-foreground">Loading customers…</p>
                ) : contacts.length > 0 ? (
                  <Select
                    value={form.contactId}
                    onValueChange={pickContact}
                  >
                    <SelectTrigger id="contactId" className="w-full" aria-required="true" aria-invalid={customerError} aria-describedby={customerError ? "customer-error" : undefined}>
                      <SelectValue placeholder="Select a customer" />
                    </SelectTrigger>
                    <SelectContent>
                      {contacts.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.display_name} {c.email ? `(${c.email})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <div className="flex flex-col gap-1">
                    <Input
                      id="customerName"
                      required
                      aria-invalid={customerError}
                      aria-describedby={customerError ? "customer-error" : undefined}
                      value={form.customerName}
                      onChange={(e) => { update("customerName", e.target.value); if (e.target.value.trim()) setCustomerError(false) }}
                      placeholder="Enter customer name"
                    />
                    <p className="text-xs text-warning">
                      You have no customers yet. <Link href="/crm/contacts/new" className="underline">Add a customer</Link> first, then come back to create the invoice.
                    </p>
                  </div>
                )}
                {customerError && <p id="customer-error" className="text-xs text-destructive">Choose a customer for this invoice</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="customerEmail">Customer email</Label>
                <Input
                  id="customerEmail"
                  type="email"
                  value={form.customerEmail}
                  onChange={(e) => update("customerEmail", e.target.value)}
                  placeholder="Enter customer email"
                  disabled={!!form.contactId}
                />
              </div>
            </div>

            {/* Tax Exemption Alert Banner */}
            {form.isTaxExempt && (
              <div className="p-3 bg-success-tint border border-success/80 rounded-lg flex items-start gap-2.5 text-xs text-success animate-in fade-in-50">
                <ShieldCheck className="h-4 w-4 text-success shrink-0 mt-0.5" />
                <div className="space-y-0.5 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-success">Tax exempt</span>
                    <Badge variant="outline" className="bg-success-tint text-success border-success/30 text-xs py-0">0.00% Tax</Badge>
                  </div>
                  <p className="text-success">
                    Customer is tax exempt ({TAX_EXEMPTION_REASONS.find(r => r.id === form.taxExemptionReason)?.label || form.taxExemptionReason || "Statutory Exemption"})
                    {form.taxExemptionCertificate && <span className="font-mono ml-1 font-medium">[{form.taxExemptionCertificate}]</span>}.
                    {taxLabel} is automatically zeroed.
                  </p>
                </div>
              </div>
            )}

            {/* Dates */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="invoiceDate">Invoice date</Label>
                <Input
                  id="invoiceDate"
                  type="date"
                  value={form.invoiceDate}
                  onChange={(e) => {
                    const invoiceDate = e.target.value
                    setForm((prev) => ({ ...prev, invoiceDate, validUntil: dueDateFor(prev.paymentTerms, invoiceDate) ?? prev.validUntil }))
                  }}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="paymentTerms">Terms</Label>
                <Select value={form.paymentTerms} onValueChange={(v) => setForm((prev) => withTerms(prev, v as PaymentTerms))}>
                  <SelectTrigger id="paymentTerms" className="w-full"><SelectValue>{paymentTermsName(form.paymentTerms)}</SelectValue></SelectTrigger>
                  <SelectContent>
                    {PAYMENT_TERMS.map((t) => <SelectItem key={t.code} value={t.code}>{t.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="validUntil">Due date</Label>
                <Input
                  id="validUntil"
                  type="date"
                  value={form.validUntil}
                  onChange={(e) => {
                    const validUntil = e.target.value
                    setForm((prev) => ({ ...prev, validUntil, paymentTerms: termsForDates(prev.invoiceDate, validUntil, prev.paymentTerms) }))
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="reference">Reference / PO number</Label>
                <Input
                  id="reference"
                  value={form.reference}
                  onChange={(e) => update("reference", e.target.value)}
                  placeholder="Enter PO number"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="quotationNumber">Quotation number</Label>
                <Input
                  id="quotationNumber"
                  value={form.quotationNumber ?? ""}
                  onChange={(e) => update("quotationNumber", e.target.value)}
                  placeholder="Enter quotation number, if any"
                />
              </div>
              <SalespersonSelect value={form.salespersonId ?? ""} onChange={(v) => update("salespersonId", v || undefined)} />
            </div>

            {/* ── GST Section ────────────────────────────────────────────── */}
            <div className="rounded-lg border border-dashed p-4 space-y-4">
              <p className="text-xs font-semibold text-muted-foreground ">
                {taxLabel} details
              </p>

              {/* GSTIN */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="supplierGstin">Your {regime.taxIdLabel}</Label>
                  <div className="relative">
                    <Input
                      id="supplierGstin"
                      value={form.supplierGstin}
                      onChange={(e) =>
                        update("supplierGstin", e.target.value.toUpperCase())
                      }
                      placeholder={`Enter your ${regime.taxIdLabel}`}
                      className={
                        form.supplierGstin && !supplierGstinValid
                          ? "border-danger/60 pr-9"
                          : ""
                      }
                    />
                    {form.supplierGstin && !supplierGstinValid && (
                      <AlertCircle className="absolute right-2.5 top-2.5 h-4 w-4 text-danger" />
                    )}
                  </div>
                  {form.supplierGstin && !supplierGstinValid && (
                    <p className="text-xs text-danger">Invalid {regime.taxIdLabel} format</p>
                  )}
                  {isAustralia && form.type !== "PROFORMA" && !form.supplierGstin.trim() && (
                    <p className="text-xs text-danger">An Australian tax invoice must show your ABN. Add it here or in Settings → Company profile.</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="customerGstin">Customer {regime.taxIdLabel}</Label>
                  <div className="relative">
                    <Input
                      id="customerGstin"
                      value={form.customerGstin}
                      onChange={(e) =>
                        update("customerGstin", e.target.value.toUpperCase())
                      }
                      placeholder={`Enter customer ${regime.taxIdLabel}`}
                      className={
                        form.customerGstin && !customerGstinValid
                          ? "border-danger/60 pr-9"
                          : ""
                      }
                    />
                    {form.customerGstin && !customerGstinValid && (
                      <AlertCircle className="absolute right-2.5 top-2.5 h-4 w-4 text-danger" />
                    )}
                  </div>
                  {form.customerGstin && !customerGstinValid && (
                    <p className="text-xs text-danger">Invalid {regime.taxIdLabel} format</p>
                  )}
                </div>
              </div>

              {/* State / Place of Supply: Indian GST only */}
              {isIndia && (<>
              {/* State / Place of Supply */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="supplierState">Supplier state</Label>
                  <Select
                    value={form.supplierState}
                    onValueChange={(v) => update("supplierState", v)}
                  >
                    <SelectTrigger id="supplierState" className="w-full">
                      <SelectValue placeholder="Select state" />
                    </SelectTrigger>
                    <SelectContent>
                      {INDIAN_STATES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="placeOfSupply">Place of supply</Label>
                  <Select
                    value={form.placeOfSupply}
                    onValueChange={(v) => update("placeOfSupply", v)}
                  >
                    <SelectTrigger id="placeOfSupply" className="w-full">
                      <SelectValue placeholder="Select state" />
                    </SelectTrigger>
                    <SelectContent>
                      {INDIAN_STATES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Auto-derived supply type indicator */}
              {form.supplierState && form.placeOfSupply && (
                <div
                  className={`rounded-md px-3 py-2 text-xs font-medium ${
                    supplyType === "intra"
                      ? "bg-info-tint text-info "
                      : "bg-warning-tint text-warning "
                  }`}
                >
                  {supplyType === "intra"
                    ? `✓ Intra-state supply — CGST + SGST will be applied on line items`
                    : `✓ Inter-state supply — IGST will be applied on line items`}
                </div>
              )}
              </>)}
            </div>

          </section>

          {/* ── 2. Items ──────────────────────────────────────────────────── */}
          <section aria-labelledby="sec-items" className="rounded-lg border bg-card p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="sec-items" className="text-base font-semibold">2. Items</h3>
              <Button size="sm" variant="outline" onClick={addLineItem}>
                <Plus className="h-4 w-4 mr-1" /> Add item
              </Button>
            </div>
            {isAustralia && (
              <div className="flex items-center gap-2">
                <Switch id="pricesIncludeTax" checked={pricesIncludeTax} onCheckedChange={setPricesIncludeTax} aria-describedby="pricesIncludeTax-hint" />
                <Label htmlFor="pricesIncludeTax">Prices include {taxLabel}</Label>
                <span id="pricesIncludeTax-hint" className="text-xs text-muted-foreground">
                  {pricesIncludeTax ? `Type each unit price with ${taxLabel}; the invoice shows it before ${taxLabel} plus the ${taxLabel}.` : `Unit prices are before ${taxLabel}.`}
                </span>
              </div>
            )}

            {form.lineItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-10 text-center">
                <p className="text-sm text-muted-foreground mb-3">
                  No items added yet. Click &quot;Add item&quot; to start building the invoice.
                </p>
                <Button size="sm" onClick={addLineItem}>
                  <Plus className="h-4 w-4 mr-1" /> Add first item
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {form.lineItems.map((item, index) => {
                  const gst = computeLineItemGst(
                    item.qty,
                    netLineItems[index].unitPrice,
                    form.isTaxExempt ? 0 : item.gstRate,
                    supplyType,
                    invoiceDiscountFraction(netLineItems, form.discount, form.discountType),
                    item.discount,
                    item.discountType
                  )
                  return (
                    <div
                      key={item.id}
                      className="rounded-md border p-3 space-y-2"
                    >
                      {products.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <label htmlFor={`product-${item.id}`} className="text-muted-foreground">Catalog</label>
                          <select
                            id={`product-${item.id}`}
                            value={item.productId ?? ""}
                            onChange={(e) => pickProduct(item.id, e.target.value)}
                            className="h-8 w-full sm:w-auto min-w-0 max-w-full sm:max-w-xs rounded-md border bg-background px-2 text-sm"
                          >
                            <option value="">Not from catalog (free text)</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}{p.type === "PRODUCT" ? ` · ${p.stockQty} ${p.unit} in stock` : " · service"}
                              </option>
                            ))}
                          </select>
                          {item.productId && products.find((p) => p.id === item.productId)?.type === "PRODUCT" && (
                            <span className="text-muted-foreground">Leaves stock when the invoice is issued</span>
                          )}
                        </div>
                      )}
                      {item.productId && products.find((p) => p.id === item.productId)?.tracksSerials && (() => {
                        const entered = (item.serialNumbers ?? []).filter((s) => s.trim()).length
                        return (
                          <div className="space-y-1">
                            <Label htmlFor={`serials-${item.id}`} className="text-xs text-muted-foreground">
                              Serial numbers ({entered} of {item.qty})
                            </Label>
                            <Input
                              id={`serials-${item.id}`}
                              value={(item.serialNumbers ?? []).join(", ")}
                              onChange={(e) => updateLineItem(item.id, "serialNumbers", e.target.value.split(",").map((s) => s.trim()))}
                              // Scanners end each code with Enter: start the next serial instead of saving the form
                              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); updateLineItem(item.id, "serialNumbers", [...(item.serialNumbers ?? []).filter((s) => s.trim()), ""]) } }}
                              placeholder="Scan or type serial numbers, separated by commas"
                              aria-describedby={`serials-hint-${item.id}`}
                              className="text-sm"
                            />
                            <p id={`serials-hint-${item.id}`} className="text-xs text-muted-foreground">
                              Units not named here are taken from stock in serial order when the invoice is issued.
                            </p>
                          </div>
                        )
                      })()}
                      {/* Two lines: what it is, then the numbers. Each field has its own label. */}
                      <div className="grid grid-cols-2 sm:grid-cols-8 gap-x-2 gap-y-2 items-end">
                        <div className="col-span-2 sm:col-span-3 space-y-1">
                          <Label htmlFor={`name-${item.id}`} className="text-xs text-muted-foreground">Product / service</Label>
                          <Input
                            id={`name-${item.id}`}
                            value={item.productName}
                            onChange={(e) => updateLineItem(item.id, "productName", e.target.value)}
                            placeholder="Product name"
                            className="text-sm"
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-5 space-y-1">
                          <Label htmlFor={`desc-${item.id}`} className="text-xs text-muted-foreground">Description</Label>
                          <Input
                            id={`desc-${item.id}`}
                            value={item.description}
                            onChange={(e) => updateLineItem(item.id, "description", e.target.value)}
                            placeholder="Details"
                            className="text-sm"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor={`code-${item.id}`} className="text-xs text-muted-foreground">{isIndia ? "HSN/SAC" : "Item code"}</Label>
                          <Input
                            id={`code-${item.id}`}
                            value={item.hsnSac}
                            onChange={(e) => updateLineItem(item.id, "hsnSac", e.target.value)}
                            placeholder={isIndia ? "HSN/SAC" : "Code"}
                            className="text-sm"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor={`qty-${item.id}`} className="text-xs text-muted-foreground">Qty</Label>
                          <Input
                            id={`qty-${item.id}`}
                            type="number"
                            min={1}
                            value={item.qty}
                            onChange={(e) => updateLineItem(item.id, "qty", Number(e.target.value))}
                            className="text-sm"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor={`price-${item.id}`} className="text-xs text-muted-foreground">{isAustralia && pricesIncludeTax ? `Unit price incl. ${taxLabel}` : "Unit price"}</Label>
                          <Input
                            id={`price-${item.id}`}
                            type="number"
                            min={0}
                            value={item.unitPrice}
                            onChange={(e) => updateLineItem(item.id, "unitPrice", Number(e.target.value))}
                            className="text-sm"
                          />
                        </div>
                        <LineDiscountInput
                          className="col-span-2 sm:col-span-2"
                          id={`disc-${item.id}`}
                          value={item.discount}
                          type={item.discountType}
                          currencySymbol={getCurrencySymbol(regime.currency)}
                          onChange={(discount, discountType) => update("lineItems", form.lineItems.map((li) => (li.id === item.id ? { ...li, discount, discountType } : li)))}
                        />
                        <div className="space-y-1">
                          <Label htmlFor={`tax-${item.id}`} className="text-xs text-muted-foreground">{taxLabel} %</Label>
                          <Select
                            value={String(item.gstRate)}
                            onValueChange={(v) => updateLineItem(item.id, "gstRate", Number(v) as GstRate)}
                          >
                            <SelectTrigger id={`tax-${item.id}`} className="text-sm w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {[...new Set([...regime.standardRates, item.gstRate])].sort((a, b) => a - b).map((r) => (
                                <SelectItem key={r} value={String(r)}>
                                  {r}%
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <p className="text-xs text-muted-foreground">Amount</p>
                          <p className="h-9 flex items-center text-sm font-semibold tabular-nums">{formatCurrency(gst.lineTotal)}</p>
                        </div>
                        <div className="flex justify-end">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => removeLineItem(item.id)}
                            aria-label={`Remove ${item.productName || "item"}`}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </div>

                      {/* Row 2: GST split breakdown (read-only) */}
                      {item.gstRate > 0 && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground pl-1">
                          <span>
                            Taxable: <span className="font-medium text-foreground">{formatCurrency(gst.taxableAmount)}</span>
                          </span>
                          {supplyType === "single" ? (
                            <span>{taxLabel} {gst.vatPercent}%: <span className="font-medium text-foreground">{formatCurrency(gst.vatAmount)}</span></span>
                          ) : supplyType === "intra" ? (
                            <>
                              <span>CGST {gst.cgstPercent}%: <span className="font-medium text-foreground">{formatCurrency(gst.cgstAmount)}</span></span>
                              <span>SGST {gst.sgstPercent}%: <span className="font-medium text-foreground">{formatCurrency(gst.sgstAmount)}</span></span>
                            </>
                          ) : (
                            <span>IGST {gst.igstPercent}%: <span className="font-medium text-foreground">{formatCurrency(gst.igstAmount)}</span></span>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}

              </div>
            )}
            {form.lineItems.length > 0 && (
              <Button size="sm" variant="outline" onClick={addLineItem}>
                <Plus className="h-4 w-4 mr-1" /> Add Another Item
              </Button>
            )}
          </section>

          {/* ── 3. Notes & terms ──────────────────────────────────────────── */}
          <section aria-labelledby="sec-terms" className="rounded-lg border bg-card p-4 space-y-4">
            <h3 id="sec-terms" className="text-base font-semibold">3. Notes &amp; terms</h3>
            <div className="space-y-2">
              <Label htmlFor="notes">Notes (shown on the invoice)</Label>
              <Textarea
                id="notes"
                value={form.notes}
                onChange={(e) => update("notes", e.target.value)}
                placeholder="Message to the customer, printed on the invoice"
                rows={3}
              />
            </div>
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <Label htmlFor="termsAndConditions" className="text-sm font-semibold">
                  Terms &amp; conditions
                </Label>
                {/* Presets Button Group */}
                <div className="flex flex-wrap gap-1.5">
                  {TERMS_PRESETS.map((preset) => (
                    <Button
                      key={preset.id}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="px-2.5"
                      onClick={() => update("termsAndConditions", preset.text)}
                    >
                      {preset.label}
                    </Button>
                  ))}
                </div>
              </div>
              <Textarea
                id="termsAndConditions"
                value={form.termsAndConditions}
                onChange={(e) => update("termsAndConditions", e.target.value)}
                rows={5}
                placeholder="Enter formal payment terms, delivery conditions, jurisdiction clauses..."
              />
            </div>

            {/* Statutory GST Declaration */}
            <div className="space-y-2 rounded-lg border p-4 bg-muted/20">
              <div className="flex items-center justify-between">
                <Label htmlFor="declaration" className="text-sm font-semibold">
                  Declaration
                </Label>
              </div>
              <Textarea
                id="declaration"
                value={
                  form.declaration ??
                  "We declare that this invoice shows the actual price of the goods or services described and that all particulars are true and correct."
                }
                onChange={(e) => update("declaration", e.target.value)}
                rows={2}
                className="text-xs"
              />
            </div>

            {/* Authorized Signatory Configuration */}
            <div className="rounded-lg border p-4 bg-card space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-semibold">Authorized signatory</Label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="signatoryName" className="text-xs text-muted-foreground">
                    Signatory name
                  </Label>
                  <Input
                    id="signatoryName"
                    value={form.signatoryName ?? "Authorized Representative"}
                    onChange={(e) => update("signatoryName", e.target.value)}
                    placeholder="Enter signatory name"
                    className="text-sm h-8"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="signatoryDesignation" className="text-xs text-muted-foreground">
                    Designation / title
                  </Label>
                  <Input
                    id="signatoryDesignation"
                    value={form.signatoryDesignation ?? "Authorized Signatory"}
                    onChange={(e) => update("signatoryDesignation", e.target.value)}
                    placeholder="Enter signatory designation"
                    className="text-sm h-8"
                  />
                </div>
              </div>
            </div>

          </section>
        </div>

        {/* ── Summary: stays in view while scrolling on wide screens ──────── */}
        <aside aria-label="Invoice total" className="rounded-lg border bg-card p-4 sm:p-5 space-y-4 lg:sticky lg:top-4">
          <h3 className="text-base font-semibold">Summary</h3>
          <div className="space-y-2">
            <Label htmlFor="discount">Discount</Label>
            <div className="flex gap-2">
              <Input
                id="discount"
                type="number"
                min={0}
                value={form.discount}
                onChange={(e) => update("discount", Number(e.target.value))}
                className="flex-1"
              />
              <ChoiceGroup
                label="Discount type"
                value={form.discountType}
                options={[{ value: "PERCENT", label: "%", ariaLabel: "Percent" }, { value: "FIXED", label: getCurrencySymbol(regime.currency), ariaLabel: "Fixed amount" }] as const}
                onChange={(dt) => update("discountType", dt)}
                className="gap-1 flex-nowrap"
                itemClassName="h-9 px-3"
              />
            </div>
          </div>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">Items</dt><dd>{form.lineItems.length}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd>{formatCurrency(gstSummary.subtotal)}</dd></div>
            {gstSummary.discountAmount > 0 && (
              <div className="flex justify-between text-success"><dt>Discount</dt><dd>-{formatCurrency(gstSummary.discountAmount)}</dd></div>
            )}
            {supplyType === "single" ? (
              <div className="flex justify-between"><dt className="text-muted-foreground">{taxLabel}</dt><dd>{formatCurrency(gstSummary.vatTotal)}</dd></div>
            ) : supplyType === "intra" ? (
              <>
                <div className="flex justify-between"><dt className="text-muted-foreground">CGST</dt><dd>{formatCurrency(gstSummary.cgstTotal)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">SGST</dt><dd>{formatCurrency(gstSummary.sgstTotal)}</dd></div>
              </>
            ) : (
              <div className="flex justify-between"><dt className="text-muted-foreground">IGST</dt><dd>{formatCurrency(gstSummary.igstTotal)}</dd></div>
            )}
            <div className="flex justify-between border-t pt-2 text-base font-semibold"><dt>Grand total</dt><dd>{formatCurrency(gstSummary.grandTotal)}</dd></div>
          </dl>
          <div className="hidden lg:flex flex-col gap-2">
            <Button onClick={() => handleSave()} disabled={saving}>{saving ? "Saving…" : mode === "create" ? "Save invoice" : "Update invoice"}</Button>
            <Button variant="secondary" onClick={() => handleSave(true)} disabled={saving || !form.customerEmail.trim()} title={sendHint}>Save and send</Button>
            {sendHint && <p className="text-xs text-muted-foreground">{sendHint}.</p>}
            <Button variant="outline" onClick={() => leave("/sales/invoices")}>Cancel</Button>
          </div>
        </aside>
      </div>

      {/* Phones and tablets: total and Save always at the bottom of the screen */}
      <div className="lg:hidden sticky bottom-0 -mx-3 sm:-mx-4 md:-mx-6 border-t bg-background/95 backdrop-blur px-4 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Grand total</p>
          <p className="font-semibold truncate">{formatCurrency(gstSummary.grandTotal)}</p>
          {sendHint && <p className="text-xs text-muted-foreground">{sendHint}.</p>}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => leave("/sales/invoices")}>Cancel</Button>
          <Button variant="secondary" onClick={() => handleSave(true)} disabled={saving || !form.customerEmail.trim()} title={sendHint}>Save and send</Button>
          <Button onClick={() => handleSave()} disabled={saving}>{saving ? "Saving…" : mode === "create" ? "Save" : "Update"}</Button>
        </div>
      </div>

    </div>
  )
}
