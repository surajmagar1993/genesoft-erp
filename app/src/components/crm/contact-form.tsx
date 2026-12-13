"use client"

import { PAYMENT_TERMS, paymentTermsName, type PaymentTerms } from "@/lib/payment-terms"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { ChoiceGroup } from "@/components/ui/choice-group"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ArrowLeft, Save, X, AlertCircle } from "lucide-react"
import { COUNTRIES } from "@/lib/constants/countries"
import { useTaxRegime } from "@/hooks/use-tax-regime"
import { createContact, updateContact } from "@/app/actions/crm/contacts"
import { TAX_EXEMPTION_REASONS } from "@/lib/gst-engine"
import { Switch } from "@/components/ui/switch"
import { AutoSuggestInput } from "@/components/ui/auto-suggest-input"
import { DialCodeSelect } from "@/components/dial-code-select"
import { phoneProblem, postcodeProblem } from "@/lib/phone"
import { abnProblem } from "@/lib/australia-tax-engine"
import { placeForPin } from "@/lib/pin-fill"
import { searchCountries } from "@/lib/country-search"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { toast } from "sonner"
import { findCities, findStates } from "@/app/actions/geo"
import { errorMessage } from "@/lib/utils";

export interface ContactFormData {
    type: "INDIVIDUAL" | "COMPANY"
    firstName: string
    lastName: string
    companyName: string
    displayName: string
    email: string
    phoneDialCode: string
    phone: string
    mobileDialCode: string
    mobile: string
    website: string
    customerGroup: string
    /** PaymentTerms code; "" = the business default */
    paymentTerms: string
    countryCode: string
    gstin: string
    pan: string
    cin: string
    tan: string
    msmeUdyam: string
    trn: string
    tradeLicense: string
    vatNumberKsa: string
    /** Tax number for countries without their own field above: an Australian customer's ABN */
    taxNumber?: string
    crNumber: string
    ein: string
    currencyCode: string
    creditLimit: string
    billingStreet: string
    billingCity: string
    billingState: string
    billingZip: string
    billingCountry: string
    /** Saudi national address */
    billingBuildingNo?: string
    billingDistrict?: string
    billingAdditionalNo?: string
    isTaxExempt: boolean
    taxExemptionReason: string
    taxExemptionCertificate: string
    notes: string
}

export const emptyContactForm: ContactFormData = {
    type: "COMPANY",
    firstName: "",
    lastName: "",
    companyName: "",
    displayName: "",
    email: "",
    phoneDialCode: "",
    phone: "",
    mobileDialCode: "",
    mobile: "",
    website: "",
    customerGroup: "retail",
    paymentTerms: "",
    countryCode: "",
    gstin: "",
    pan: "",
    cin: "",
    tan: "",
    msmeUdyam: "",
    trn: "",
    tradeLicense: "",
    vatNumberKsa: "",
    crNumber: "",
    ein: "",
    currencyCode: "",
    creditLimit: "",
    billingStreet: "",
    billingCity: "",
    billingState: "",
    billingZip: "",
    billingCountry: "",
    billingBuildingNo: "",
    billingDistrict: "",
    billingAdditionalNo: "",
    isTaxExempt: false,
    taxExemptionReason: "SEZ_DEVELOPER",
    taxExemptionCertificate: "",
    notes: "",
}

interface ContactFormProps {
    // Partial: server pages can't import the defaults from this client file, so they're merged here
    initialData?: Partial<ContactFormData> & { id?: string }
    mode: "create" | "edit"
}

const CUSTOMER_GROUPS = { retail: "Retail", wholesale: "Wholesale", dealer: "Dealer", enterprise: "Enterprise" } as const

export function ContactForm({ initialData, mode }: ContactFormProps) {
    const router = useRouter()
    const [form, setForm] = useState<ContactFormData>({ ...emptyContactForm, ...initialData })

    // A new contact starts in the business's own country and currency (once they have loaded);
    // anything already chosen on the form is kept
    const { regime } = useTaxRegime()
    const [defaultsApplied, setDefaultsApplied] = useState(mode !== "create")
    // Exemption reasons follow the business's own country: SEZ (and its LUT wording) is Indian
    const businessInIndia = regime ? regime.mode === "IN_GST" : form.countryCode === "IN"
    const exemptionReasons = businessInIndia ? TAX_EXEMPTION_REASONS : TAX_EXEMPTION_REASONS.filter((r) => r.id !== "SEZ_DEVELOPER")
    const exemptionReason = exemptionReasons.some((r) => r.id === form.taxExemptionReason) ? form.taxExemptionReason : exemptionReasons[0].id
    if (!defaultsApplied && regime) {
        setDefaultsApplied(true)
        const home = COUNTRIES.find((c) => c.code === regime.countryCode)
        setForm((prev) => ({
            ...prev,
            countryCode: prev.countryCode || home?.code || "",
            currencyCode: prev.currencyCode || regime.currency || "",
            phoneDialCode: prev.phoneDialCode || home?.dialCode || "",
            mobileDialCode: prev.mobileDialCode || home?.dialCode || "",
            billingCountry: prev.billingCountry || home?.name || "",
        }))
    }
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [saveError, setSaveError] = useState<string | null>(null)
    const [taxNumberError, setTaxNumberError] = useState<string | null>(null)

    const update = (key: keyof ContactFormData, value: string) =>
        setForm((prev) => ({ ...prev, [key]: value }))

    // Saudi customers have a national address (building no., district, additional no.)
    const isSaudiCustomer = form.countryCode === "SA" || /^saudi/i.test(form.billingCountry.trim())

    const handleSave = async () => {
        setIsSubmitting(true)
        setSaveError(null)

        // Validate required fields
        if (form.type === "COMPANY" && !form.companyName.trim()) {
            const err = "Please enter Company Name."
            setSaveError(err)
            toast.error(err)
            setIsSubmitting(false)
            return
        }

        if (form.type === "INDIVIDUAL" && !form.firstName.trim() && !form.lastName.trim() && !form.displayName.trim()) {
            const err = "Please enter First Name or Contact Name."
            setSaveError(err)
            toast.error(err)
            setIsSubmitting(false)
            return
        }

        let computedDisplayName = form.type === "COMPANY"
            ? form.companyName.trim()
            : `${form.firstName} ${form.lastName}`.trim()

        if (!computedDisplayName) {
            computedDisplayName = form.displayName.trim() || form.email.trim() || "New Contact"
        }

        // Same checks as the server (src/lib/phone.ts), so mistakes show before saving
        const phone = form.phone ? `${form.phoneDialCode} ${form.phone}`.trim() : null
        const mobile = form.mobile ? `${form.mobileDialCode} ${form.mobile}`.trim() : null
        const billingCountryCode = COUNTRIES.find((c) => c.name.toLowerCase() === form.billingCountry.trim().toLowerCase())?.code || form.countryCode
        const problem = phoneProblem(phone) || phoneProblem(mobile) || postcodeProblem(form.billingZip, billingCountryCode)
        if (problem) {
            setSaveError(problem)
            toast.error(problem)
            setIsSubmitting(false)
            return
        }
        const abnError = form.countryCode === "AU" ? abnProblem(form.taxNumber) : null
        if (abnError) {
            setTaxNumberError(abnError)
            document.getElementById("taxNumber")?.focus()
            toast.error(abnError)
            setIsSubmitting(false)
            return
        }

        const payload = {
            display_name: computedDisplayName,
            type: form.type,
            first_name: form.type === "INDIVIDUAL" ? (form.firstName || null) : null,
            last_name: form.type === "INDIVIDUAL" ? (form.lastName || null) : null,
            company_name: form.type === "COMPANY" ? (form.companyName || null) : null,
            email: form.email ? form.email.trim() : null,
            phone,
            mobile,
            website: form.website || null,
            customer_group: form.customerGroup || "retail",
            payment_terms: form.paymentTerms,
            // Blank → the server uses the business's own country and currency
            country_code: form.countryCode,
            currency_code: form.currencyCode,
            gstin: form.gstin ? form.gstin.trim() : null,
            pan: form.pan ? form.pan.trim() : null,
            cin: form.cin || null,
            tan: form.tan || null,
            msme_udyam: form.msmeUdyam || null,
            trn: form.trn || null,
            trade_license: form.tradeLicense || null,
            vat_number_ksa: form.vatNumberKsa || null,
            cr_number: form.crNumber || null,
            ein: form.ein || null,
            tax_number: form.countryCode === "AU" ? (form.taxNumber?.trim() || null) : undefined,
            is_tax_exempt: form.isTaxExempt,
            tax_exemption_reason: form.isTaxExempt ? exemptionReason : null,
            tax_exemption_certificate: form.isTaxExempt ? form.taxExemptionCertificate : null,
            credit_limit: form.creditLimit ? parseFloat(form.creditLimit) : null,
            balance: 0,
            billing_address: {
                street: form.billingStreet || "",
                city: form.billingCity || "",
                state: form.billingState || "",
                zip: form.billingZip || "",
                country: form.billingCountry || "",
                ...(isSaudiCustomer ? { buildingNo: form.billingBuildingNo?.trim() || "", district: form.billingDistrict?.trim() || "", additionalNo: form.billingAdditionalNo?.trim() || "" } : {}),
            },
            shipping_address: {
                street: form.billingStreet || "",
                city: form.billingCity || "",
                state: form.billingState || "",
                zip: form.billingZip || "",
                country: form.billingCountry || "",
                ...(isSaudiCustomer ? { buildingNo: form.billingBuildingNo?.trim() || "", district: form.billingDistrict?.trim() || "", additionalNo: form.billingAdditionalNo?.trim() || "" } : {}),
            },
            notes: form.notes || null,
            is_active: true,
        }

        try {
            const result = mode === "create"
                ? await createContact(payload as Parameters<typeof createContact>[0])
                : await updateContact(initialData!.id!, payload as Parameters<typeof updateContact>[1])

            if (result.error) {
                setSaveError(result.error)
                toast.error(result.error)
                setIsSubmitting(false)
            } else {
                toast.success(mode === "create" ? "Customer added" : "Customer updated")
                // Open the customer beside the list
                const savedId = mode === "create" ? ("id" in result ? result.id : undefined) : initialData?.id
                router.push(savedId ? `/crm/contacts/${savedId}` : "/crm/contacts")
                router.refresh()
            }
        } catch (err) {
            const msg = errorMessage(err) || "Failed to save contact"
            setSaveError(msg)
            toast.error(msg)
            setIsSubmitting(false)
        }
    }

    const { leave, trackProps } = useUnsavedChanges(form)

    return (
        <div className="space-y-6" {...trackProps}>
            {saveError && (
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>{saveError}</AlertDescription>
                </Alert>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4">
                    <Button variant="ghost" size="icon" onClick={() => leave("/crm/contacts")} aria-label="Back">
                        <ArrowLeft className="h-4 w-4" />
                    </Button>
                    <div>
                        <h1 className="text-xl font-semibold tracking-tight">
                            {mode === "create" ? "New Customer" : "Edit Customer"}
                        </h1>
                        <p className="text-muted-foreground mt-1">
                            {mode === "create"
                                ? "Add a new customer, vendor, or lead"
                                : "Update contact information"}
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" onClick={() => leave("/crm/contacts")} disabled={isSubmitting}>
                        <X className="h-4 w-4 mr-2" />
                        Cancel
                    </Button>
                    <Button onClick={handleSave} disabled={isSubmitting}>
                        <Save className="h-4 w-4 mr-2" />
                        {isSubmitting ? "Saving..." : "Save Customer"}
                    </Button>
                </div>
            </div>

            {/* One page: every section in order */}
            <div className="space-y-6">

                        {/* ── Basic Info ── */}
                        <section aria-labelledby="sec-basic" className="rounded-lg border bg-card p-4 sm:p-6 space-y-6">
<h3 id="sec-basic" className="text-base font-semibold">1. Basic Info</h3>
                            {/* Customer Type */}
                            <div className="space-y-2">
                                <p className="text-sm font-medium leading-none">Customer type</p>
                                <ChoiceGroup
                                    label="Customer type"
                                    value={form.type}
                                    options={[{ value: "INDIVIDUAL", label: "Individual" }, { value: "COMPANY", label: "Business" }]}
                                    onChange={(t) => update("type", t)}
                                    itemClassName="rounded-full px-4"
                                />
                            </div>

                            {form.type === "COMPANY" ? (
                                <div className="space-y-2">
                                    <Label htmlFor="companyName">Company name <span className="text-red-700 dark:text-red-400">*</span></Label>
                                    <Input
                                        id="companyName"
                                        value={form.companyName}
                                        onChange={(e) => update("companyName", e.target.value)}
                                        placeholder="Enter company name"
                                    />
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="firstName">First name <span className="text-red-700 dark:text-red-400">*</span></Label>
                                        <Input
                                            id="firstName"
                                            value={form.firstName}
                                            onChange={(e) => update("firstName", e.target.value)}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="lastName">Last name</Label>
                                        <Input
                                            id="lastName"
                                            value={form.lastName}
                                            onChange={(e) => update("lastName", e.target.value)}
                                        />
                                    </div>
                                </div>
                            )}

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="email">Email</Label>
                                    <Input
                                        id="email"
                                        type="email"
                                        value={form.email}
                                        onChange={(e) => update("email", e.target.value)}
                                        placeholder="Enter email address"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="customerGroup">Customer group</Label>
                                    <Select value={form.customerGroup} onValueChange={(v) => update("customerGroup", v)}>
                                        <SelectTrigger id="customerGroup" className="w-full">
                                            {/* Label given directly: the closed list doesn't fill it on this page */}
                                            <SelectValue placeholder="Select group">{CUSTOMER_GROUPS[form.customerGroup as keyof typeof CUSTOMER_GROUPS] ?? form.customerGroup}</SelectValue>
                                        </SelectTrigger>
                                        <SelectContent>
                                            {Object.entries(CUSTOMER_GROUPS).map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="paymentTerms">Payment terms</Label>
                                    <Select value={form.paymentTerms || "DEFAULT"} onValueChange={(v) => update("paymentTerms", v === "DEFAULT" ? "" : v)}>
                                        <SelectTrigger id="paymentTerms" className="w-full">
                                            <SelectValue>{form.paymentTerms ? paymentTermsName(form.paymentTerms as PaymentTerms) : "Business default"}</SelectValue>
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="DEFAULT">Business default</SelectItem>
                                            {PAYMENT_TERMS.filter((t) => t.code !== "CUSTOM").map((t) => (
                                                <SelectItem key={t.code} value={t.code}>{t.label}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <p className="text-xs text-muted-foreground">Sets the due date on new invoices for this customer.</p>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="phone">Phone</Label>
                                    <div className="flex gap-2">
                                        <DialCodeSelect value={form.phoneDialCode} onChange={(v) => update("phoneDialCode", v)} homeCountry={form.countryCode} label="Phone country code" />
                                        <Input
                                            id="phone"
                                            value={form.phone}
                                            onChange={(e) => update("phone", e.target.value)}
                                            placeholder="Enter phone number"
                                        />
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="mobile">Mobile (Optional)</Label>
                                    <div className="flex gap-2">
                                        <DialCodeSelect value={form.mobileDialCode} onChange={(v) => update("mobileDialCode", v)} homeCountry={form.countryCode} label="Mobile country code" />
                                        <Input
                                            id="mobile"
                                            value={form.mobile}
                                            onChange={(e) => update("mobile", e.target.value)}
                                            placeholder="Enter mobile number"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="website">Website</Label>
                                <Input
                                    id="website"
                                    value={form.website}
                                    onChange={(e) => update("website", e.target.value)}
                                    placeholder="Enter website URL"
                                />
                            </div>
                        </section>

                        {/* ── Tax IDs ── */}
                        <section aria-labelledby="sec-tax" className="rounded-lg border bg-card p-4 sm:p-6 space-y-6">
<h3 id="sec-tax" className="text-base font-semibold">2. Tax &amp; Compliance</h3>
                            <div className="space-y-2 mb-6">
                                <Label htmlFor="taxCountry">Tax country</Label>
                                <Select value={form.countryCode} onValueChange={(v) => update("countryCode", v)}>
                                    <SelectTrigger id="taxCountry" className="w-full sm:w-[280px]">
                                        <SelectValue placeholder="Select country" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {COUNTRIES.map((c) => (
                                            <SelectItem key={c.code} value={c.code}>
                                                <span className="flex items-center gap-2">
                                                    <span>{c.flag}</span>
                                                    {c.name}
                                                </span>
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <p className="text-xs text-muted-foreground mt-1">Select country to show specific tax fields</p>
                            </div>

                            <div className="grid grid-cols-2 gap-4 pt-4 border-t">
                                {form.countryCode === "IN" && (
                                    <>
                                        <div className="space-y-2">
                                            <Label htmlFor="gstin">GSTIN</Label>
                                            <Input id="gstin" value={form.gstin} onChange={(e) => update("gstin", e.target.value)} placeholder="Enter GSTIN" />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="pan">PAN</Label>
                                            <Input id="pan" value={form.pan} onChange={(e) => update("pan", e.target.value)} placeholder="Enter PAN" />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="cin">CIN (Corporate Identity)</Label>
                                            <Input id="cin" value={form.cin} onChange={(e) => update("cin", e.target.value)} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="msmeUdyam">MSME / Udyam no</Label>
                                            <Input id="msmeUdyam" value={form.msmeUdyam} onChange={(e) => update("msmeUdyam", e.target.value)} />
                                        </div>
                                    </>
                                )}

                                {form.countryCode === "AE" && (
                                    <>
                                        <div className="space-y-2">
                                            <Label htmlFor="trn">TRN (Tax Registration Number)</Label>
                                            <Input id="trn" value={form.trn} onChange={(e) => update("trn", e.target.value)} placeholder="Enter TRN" />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="tradeLicense">Trade license number</Label>
                                            <Input id="tradeLicense" value={form.tradeLicense} onChange={(e) => update("tradeLicense", e.target.value)} />
                                        </div>
                                    </>
                                )}

                                {form.countryCode === "SA" && (
                                    <>
                                        <div className="space-y-2">
                                            <Label htmlFor="vatNumberKsa">VAT number</Label>
                                            <Input id="vatNumberKsa" value={form.vatNumberKsa} onChange={(e) => update("vatNumberKsa", e.target.value)} placeholder="Enter 15-digit VAT number" className="font-mono" />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="crNumber">CR number</Label>
                                            <Input id="crNumber" value={form.crNumber} onChange={(e) => update("crNumber", e.target.value)} placeholder="Enter commercial registration number" className="font-mono" />
                                        </div>
                                    </>
                                )}

                                {form.countryCode === "US" && (
                                    <>
                                        <div className="space-y-2">
                                            <Label htmlFor="ein">EIN (Employer Identification Number)</Label>
                                            <Input id="ein" value={form.ein} onChange={(e) => update("ein", e.target.value)} placeholder="Enter EIN" />
                                        </div>
                                    </>
                                )}

                                {form.countryCode === "AU" && (
                                    <div className="space-y-2">
                                        <Label htmlFor="taxNumber">ABN</Label>
                                        <Input
                                            id="taxNumber"
                                            value={form.taxNumber ?? ""}
                                            onChange={(e) => { update("taxNumber", e.target.value); setTaxNumberError(null) }}
                                            placeholder="Enter 11-digit ABN"
                                            inputMode="numeric"
                                            className="font-mono"
                                            aria-invalid={taxNumberError ? true : undefined}
                                            aria-describedby={taxNumberError ? "taxNumber-error" : "taxNumber-hint"}
                                        />
                                        {taxNumberError
                                            ? <p id="taxNumber-error" className="text-xs text-destructive">{taxNumberError}</p>
                                            : <p id="taxNumber-hint" className="text-xs text-muted-foreground">Checked with the ATO&apos;s ABN rule when you save.</p>}
                                    </div>
                                )}

                                {form.countryCode !== "IN" && form.countryCode !== "AE" && form.countryCode !== "SA" && form.countryCode !== "US" && form.countryCode !== "AU" && (
                                    <div className="col-span-2 text-sm text-muted-foreground p-4 bg-muted/50 rounded-lg text-center">
                                        Generic tax validation applies for this region. Please add notes for specific IDs.
                                    </div>
                                )}
                            </div>

                            {/* ── Tax Exemption Card ── */}
                            <div className="pt-6 border-t space-y-4">
                                <div className="flex items-center justify-between p-4 bg-muted/30 rounded-lg border">
                                    <div className="space-y-0.5">
                                        <div className="flex items-center gap-2">
                                            <Label htmlFor="isTaxExempt" className="text-base font-medium cursor-pointer">Tax exemption status</Label>
                                            {form.isTaxExempt && <Badge variant="secondary" className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200">Exempt (0.00%)</Badge>}
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                            {businessInIndia
                                                ? "Enable if this customer is statutorily exempt from GST / VAT (e.g., SEZ Developer, Government Body, or Export)."
                                                : "Enable if this customer doesn't pay tax on what you sell them (e.g., a government body, a charity or an export)."}
                                        </p>
                                    </div>
                                    <Switch
                                        id="isTaxExempt"
                                        checked={form.isTaxExempt}
                                        onCheckedChange={(checked) => setForm((prev) => ({ ...prev, isTaxExempt: checked }))}
                                    />
                                </div>

                                {form.isTaxExempt && (
                                    <div className="grid grid-cols-2 gap-4 p-4 bg-emerald-50/50 border border-emerald-200/60 rounded-lg">
                                        <div className="space-y-2">
                                            <Label htmlFor="taxExemptionReason">Exemption category / reason</Label>
                                            <Select
                                                value={exemptionReason}
                                                onValueChange={(v) => update("taxExemptionReason", v)}
                                            >
                                                <SelectTrigger id="taxExemptionReason" className="bg-background">
                                                    <SelectValue placeholder="Select exemption reason" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {exemptionReasons.map((r) => (
                                                        <SelectItem key={r.id} value={r.id}>
                                                            {r.label}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        <div className="space-y-2">
                                            <Label htmlFor="taxExemptionCertificate">{businessInIndia ? "Certificate / LUT / registration ref" : "Certificate / registration ref"}</Label>
                                            <Input
                                                id="taxExemptionCertificate"
                                                className="bg-background"
                                                value={form.taxExemptionCertificate}
                                                onChange={(e) => update("taxExemptionCertificate", e.target.value)}
                                                placeholder={businessInIndia ? "Enter certificate, LUT or registration reference" : "Enter certificate or registration reference"}
                                            />
                                        </div>
                                        <p className="col-span-2 text-xs text-emerald-800 dark:text-emerald-300">
                                            ℹ Invoices created for this customer will automatically assess 0.00% tax and display a statutory exemption notice.
                                        </p>
                                    </div>
                                )}
                            </div>
                        </section>

                        {/* ── Address ── */}
                        <section aria-labelledby="sec-address" className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
<h3 id="sec-address" className="text-base font-semibold">3. Address</h3>
                            <div className="space-y-2">
                                <Label htmlFor="billingStreet">Street address</Label>
                                <Input
                                    id="billingStreet"
                                    value={form.billingStreet}
                                    onChange={(e) => update("billingStreet", e.target.value)}
                                    placeholder="Enter street address"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="billingCountry">Country</Label>
                                    <AutoSuggestInput
                                        id="billingCountry"
                                        value={form.billingCountry}
                                        onChange={(e) => update("billingCountry", e.target.value)}
                                        options={searchCountries(form.billingCountry).map((c) => ({
                                            label: c.name,
                                            value: c.name,
                                            subLabel: c.code,
                                            icon: c.flag,
                                        }))}
                                        onSelectOption={(opt) => {
                                            update("billingCountry", opt.value)
                                            if (opt.subLabel) update("countryCode", opt.subLabel)
                                        }}
                                        placeholder="Start typing a country"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="billingState">State / province</Label>
                                    <AutoSuggestInput
                                        id="billingState"
                                        value={form.billingState}
                                        onChange={(e) => update("billingState", e.target.value)}
                                        loadOptions={(q) => findStates(q, form.billingCountry || "")}
                                        options={[]}
                                        onSelectOption={(opt) => update("billingState", opt.value)}
                                        placeholder="Start typing a state or province"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="billingCity">City</Label>
                                    <AutoSuggestInput
                                        id="billingCity"
                                        value={form.billingCity}
                                        onChange={(e) => update("billingCity", e.target.value)}
                                        loadOptions={(q) => findCities(q, form.billingState || "", form.billingCountry || "")}
                                        options={[]}
                                        onSelectOption={(opt) => {
                                            update("billingCity", opt.value)
                                            if (opt.subLabel) {
                                                const parts = opt.subLabel.split(" • ")
                                                if (parts[0] && !form.billingState) {
                                                    update("billingState", parts[0])
                                                }
                                                if (parts[1] && !form.billingZip) {
                                                    update("billingZip", parts[1])
                                                }
                                            }
                                        }}
                                        placeholder="Start typing a city"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="billingZip">ZIP / postal code</Label>
                                    <Input
                                        id="billingZip"
                                        value={form.billingZip}
                                        onChange={(e) => {
                                            const pin = e.target.value
                                            update("billingZip", pin)
                                            // A full Indian PIN fills empty City and State
                                            void placeForPin(pin, form.billingCountry || form.countryCode).then((place) => {
                                                if (!place) return
                                                setForm((prev) => ({ ...prev, billingCity: prev.billingCity || place.city, billingState: prev.billingState || place.state }))
                                            })
                                        }}
                                        placeholder="Enter ZIP or postal code"
                                    />
                                </div>
                                {isSaudiCustomer && (
                                    <>
                                        <div className="space-y-2">
                                            <Label htmlFor="billingBuildingNo">Building No.</Label>
                                            <Input id="billingBuildingNo" value={form.billingBuildingNo ?? ""} onChange={(e) => update("billingBuildingNo", e.target.value)} placeholder="Enter building number" />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="billingDistrict">District</Label>
                                            <Input id="billingDistrict" value={form.billingDistrict ?? ""} onChange={(e) => update("billingDistrict", e.target.value)} placeholder="Enter district" />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="billingAdditionalNo">Additional No.</Label>
                                            <Input id="billingAdditionalNo" value={form.billingAdditionalNo ?? ""} onChange={(e) => update("billingAdditionalNo", e.target.value)} placeholder="Enter additional number" />
                                        </div>
                                    </>
                                )}
                            </div>
                        </section>

                        {/* ── Financial ── */}
                        <section aria-labelledby="sec-financial" className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
<h3 id="sec-financial" className="text-base font-semibold">4. Financial Details</h3>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="currencyCode">Base currency</Label>
                                    <Select value={form.currencyCode} onValueChange={(v) => update("currencyCode", v)}>
                                        <SelectTrigger id="currencyCode">
                                            <SelectValue placeholder="Select currency" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="INR">₹ (INR) Indian Rupee</SelectItem>
                                            <SelectItem value="USD">$ (USD) US Dollar</SelectItem>
                                            <SelectItem value="EUR">€ (EUR) Euro</SelectItem>
                                            <SelectItem value="AED">د.إ (AED) UAE Dirham</SelectItem>
                                            <SelectItem value="GBP">£ (GBP) British Pound</SelectItem>
                                            <SelectItem value="SAR">﷼ (SAR) Saudi Riyal</SelectItem>
                                            <SelectItem value="AUD">$ (AUD) Australian Dollar</SelectItem>
                                            {form.currencyCode && !["INR", "USD", "EUR", "AED", "GBP", "SAR", "AUD"].includes(form.currencyCode) && (
                                                <SelectItem value={form.currencyCode}>{form.currencyCode}</SelectItem>
                                            )}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="creditLimit">Credit limit</Label>
                                    <Input
                                        id="creditLimit"
                                        type="number"
                                        value={form.creditLimit}
                                        onChange={(e) => update("creditLimit", e.target.value)}
                                        placeholder="0.00"
                                    />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="notes">Internal notes</Label>
                                <textarea
                                    id="notes"
                                    className="flex min-h-[120px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                                    placeholder="Add any internal payment terms or financial notes here..."
                                    value={form.notes}
                                    onChange={(e) => update("notes", e.target.value)}
                                />
                            </div>
                        </section>
            </div>

            {/* Save stays at the bottom of the screen while scrolling */}
            <div className="sticky bottom-0 -mx-3 sm:-mx-4 md:-mx-6 border-t bg-background px-3 sm:px-4 md:px-6 py-3 flex justify-end gap-3">
                <Button variant="outline" onClick={() => leave("/crm/contacts")} disabled={isSubmitting}>Cancel</Button>
                <Button onClick={handleSave} disabled={isSubmitting}>
                    {isSubmitting ? "Saving..." : mode === "create" ? "Save Customer" : "Save Changes"}
                </Button>
            </div>
        </div>
    )
}
