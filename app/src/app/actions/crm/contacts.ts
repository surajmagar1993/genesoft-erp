"use server"

import { parseDefaultTerms } from "@/lib/payment-terms"
import { prisma } from "@/lib/prisma"
import { recordContactTransaction } from "@/lib/contact-ledger"
import { getTenantId, getTenantManagerId, getTenantWriterId, hasModuleAccess } from "@/lib/get-tenant-id"
import { revalidatePath } from "next/cache"
import { planLimitError } from "@/lib/plan-limits"
import { getTenantDefaults } from "@/lib/tenant-defaults"
import { errorMessage } from "@/lib/utils";
import type { Prisma } from "@prisma/client"
import type { AddressJson } from "@/lib/json-types"
import { normalizePhone, phoneProblem, postcodeProblem } from "@/lib/phone"
import { abnProblem, formatAbn } from "@/lib/australia-tax-engine"
import { COUNTRIES } from "@/lib/constants/countries"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "crm" as const
/** Customers and vendors are picked on sales, finance and purchase documents too */
const CONTACT_LOOKUP = ["crm", "sales", "finance", "purchase"] as const

export interface Contact {
  id: string
  display_name: string
  type: "INDIVIDUAL" | "COMPANY"
  first_name?: string | null
  last_name?: string | null
  company_name?: string | null
  email: string | null
  phone: string | null
  mobile?: string | null
  website?: string | null
  gstin?: string | null
  pan: string | null
  cin?: string | null
  tan?: string | null
  msme_udyam?: string | null
  trn?: string | null
  trade_license?: string | null
  vat_number_ksa?: string | null
  cr_number?: string | null
  ein?: string | null
  tax_number?: string | null
  is_tax_exempt?: boolean | null
  tax_exemption_reason?: string | null
  tax_exemption_certificate?: string | null
  customer_group: string
  /** PaymentTerms code; empty = the business default */
  payment_terms?: string | null
  country_code?: string | null
  currency_code: string
  credit_limit?: number | null
  balance: number
  billing_address?: AddressJson
  shipping_address?: AddressJson
  notes?: string | null
  is_active: boolean
  tenant_id: string
  created_at: string
}

export async function getContacts(
  page: number = 1,
  limit: number = 10,
  search?: string,
  /** Businesses or individuals only */
  type?: "COMPANY" | "INDIVIDUAL",
  /** Customers who owe you (balance above 0) or whom you owe (in credit, below 0) */
  balance?: "owing" | "credit"
): Promise<{ data: Contact[]; total: number; /** The business's currency: balances are kept in it */ currency?: string }> {
  const tenantId = await getTenantId(CONTACT_LOOKUP)
  const offset = (page - 1) * limit

  try {
    const whereClause: Prisma.ContactWhereInput = { tenantId }
    if (type === "COMPANY" || type === "INDIVIDUAL") whereClause.type = type
    if (balance === "owing") whereClause.balance = { gt: 0 }
    if (balance === "credit") whereClause.balance = { lt: 0 }
    if (search) {
      whereClause.OR = [
        { displayName: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
        { companyName: { contains: search, mode: "insensitive" } },
      ]
    }

    const [items, total, tenant] = await Promise.all([
      prisma.contact.findMany({
        where: whereClause,
        skip: offset,
        take: limit,
        orderBy: { createdAt: "desc" },
      }),
      prisma.contact.count({ where: whereClause }),
      prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }),
    ])

    const formatted: Contact[] = items.map((c) => ({
      id: c.id,
      display_name: c.displayName,
      type: c.type as "INDIVIDUAL" | "COMPANY",
      first_name: c.firstName,
      last_name: c.lastName,
      company_name: c.companyName,
      email: c.email,
      phone: c.phone,
      mobile: c.mobile,
      website: c.website,
      customer_group: c.customerGroup || "retail",
      payment_terms: c.paymentTerms,
      country_code: c.countryCode,
      currency_code: c.currencyCode,
      gstin: c.gstin,
      pan: c.pan,
      cin: c.cin,
      tan: c.tan,
      msme_udyam: c.msmeUdyam,
      trn: c.trn,
      trade_license: c.tradeLicense,
      vat_number_ksa: c.vatNumberKsa,
      cr_number: c.crNumber,
      ein: c.ein,
      tax_number: c.taxNumber,
      is_tax_exempt: c.isTaxExempt,
      tax_exemption_reason: c.taxExemptionReason,
      tax_exemption_certificate: c.taxExemptionCertificate,
      credit_limit: c.creditLimit ? Number(c.creditLimit) : null,
      balance: Number(c.balance || 0),
      billing_address: c.billingAddress as AddressJson,
      shipping_address: c.shippingAddress as AddressJson,
      notes: c.notes,
      is_active: c.isActive,
      tenant_id: c.tenantId,
      created_at: c.createdAt.toISOString(),
    }))

    return { data: formatted, total, currency: tenant?.currencyCode }
  } catch (err) {
    console.error("Error in getContacts with Prisma:", err)
    return { data: [], total: 0 }
  }
}

export async function getContactById(id: string): Promise<Contact | null> {
  const tenantId = await getTenantId(CONTACT_LOOKUP)

  try {
    const c = await prisma.contact.findFirst({
      where: { id, tenantId },
    })

    if (!c) return null

    return {
      id: c.id,
      display_name: c.displayName,
      type: c.type as "INDIVIDUAL" | "COMPANY",
      first_name: c.firstName,
      last_name: c.lastName,
      company_name: c.companyName,
      email: c.email,
      phone: c.phone,
      mobile: c.mobile,
      website: c.website,
      customer_group: c.customerGroup || "retail",
      payment_terms: c.paymentTerms,
      country_code: c.countryCode,
      currency_code: c.currencyCode,
      gstin: c.gstin,
      pan: c.pan,
      cin: c.cin,
      tan: c.tan,
      msme_udyam: c.msmeUdyam,
      trn: c.trn,
      trade_license: c.tradeLicense,
      vat_number_ksa: c.vatNumberKsa,
      cr_number: c.crNumber,
      ein: c.ein,
      tax_number: c.taxNumber,
      is_tax_exempt: c.isTaxExempt,
      tax_exemption_reason: c.taxExemptionReason,
      tax_exemption_certificate: c.taxExemptionCertificate,
      credit_limit: c.creditLimit ? Number(c.creditLimit) : null,
      balance: Number(c.balance || 0),
      billing_address: c.billingAddress as AddressJson,
      shipping_address: c.shippingAddress as AddressJson,
      notes: c.notes,
      is_active: c.isActive,
      tenant_id: c.tenantId,
      created_at: c.createdAt.toISOString(),
    }
  } catch (err) {
    console.error("Error in getContactById:", err)
    return null
  }
}

/** Phone length and postcode format (src/lib/phone.ts); the form runs the same checks first. */
function contactInputProblem(formData: Partial<Omit<Contact, "id" | "created_at" | "tenant_id">>): string | null {
  const address = (formData.billing_address ?? {}) as AddressJson & { zip?: string; country?: string }
  const countryName = String(address.country ?? "").trim().toLowerCase()
  const country = COUNTRIES.find((c) => c.name.toLowerCase() === countryName)?.code || formData.country_code || ""
  const email = String(formData.email ?? "").trim()
  // One address: name@domain.tld, no spaces, a single @
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter one valid email address (name@example.com)."
  return phoneProblem(formData.phone) || phoneProblem(formData.mobile) || postcodeProblem(address.zip ?? address.pincode ?? address.postalCode, country)
    || (formData.country_code === "AU" ? abnProblem(formData.tax_number) : null)
}

/** The customer's tax number: an Australian customer's ABN is checked and saved as "51 824 753 556" */
function taxNumberOf(formData: { tax_number?: string | null; country_code?: string | null }): string | null | undefined {
  if (formData.tax_number === undefined) return undefined
  const value = formData.tax_number?.trim() || null
  return value && formData.country_code === "AU" ? formatAbn(value) : value
}

export async function createContact(
  formData: Omit<Contact, "id" | "created_at" | "tenant_id">
): Promise<{ error: string | null; id?: string }> {
  try {
    const tenantId = await getTenantWriterId(MODULE)
    const inputProblem = contactInputProblem(formData)
    if (inputProblem) return { error: inputProblem }

    // Determine safe displayName
    let displayName = (formData.display_name || "").trim()
    if (!displayName) {
      if (formData.company_name) {
        displayName = formData.company_name.trim()
      } else if (formData.first_name || formData.last_name) {
        displayName = `${formData.first_name || ""} ${formData.last_name || ""}`.trim()
      } else if (formData.email) {
        displayName = formData.email.split("@")[0]
      } else {
        // A contact is known by a name or an email; never by a made-up name
        return { error: "Enter a name, a company name or an email." }
      }
    }
    // The credit limit is a finance control: only people with full Finance access set it
    const mayControlCredit = await hasModuleAccess("finance", "FULL")
    const openingBalance = Number(formData.balance || 0)
    if (!Number.isFinite(openingBalance)) return { error: "The opening balance isn't a number." }

    const limit = await planLimitError(tenantId, "contacts")
    if (limit) return { error: limit }

    const defaults = await getTenantDefaults(tenantId)
    const created = await prisma.contact.create({
      data: {
        tenantId,
        displayName,
        type: formData.type || "INDIVIDUAL",
        firstName: formData.first_name || null,
        lastName: formData.last_name || null,
        companyName: formData.company_name || null,
        email: formData.email || null,
        phone: normalizePhone(formData.phone) || null,
        mobile: normalizePhone(formData.mobile) || null,
        website: formData.website || null,
        customerGroup: formData.customer_group || "retail",
        paymentTerms: parseDefaultTerms(formData.payment_terms),
        // Left blank on the form → the business's own country and currency
        countryCode: formData.country_code || defaults.countryCode,
        currencyCode: formData.currency_code || defaults.currencyCode,
        gstin: formData.gstin || null,
        pan: formData.pan || null,
        cin: formData.cin || null,
        tan: formData.tan || null,
        msmeUdyam: formData.msme_udyam || null,
        trn: formData.trn || null,
        tradeLicense: formData.trade_license || null,
        vatNumberKsa: formData.vat_number_ksa || null,
        crNumber: formData.cr_number || null,
        ein: formData.ein || null,
        taxNumber: taxNumberOf(formData) ?? null,
        isTaxExempt: Boolean(formData.is_tax_exempt),
        taxExemptionReason: formData.tax_exemption_reason || null,
        taxExemptionCertificate: formData.tax_exemption_certificate || null,
        creditLimit: mayControlCredit && formData.credit_limit ? formData.credit_limit : null,
        balance: 0,
        billingAddress: (formData.billing_address || {}) as Prisma.InputJsonObject,
        shippingAddress: (formData.shipping_address || {}) as Prisma.InputJsonObject,
        notes: formData.notes || null,
        isActive: formData.is_active ?? true,
      },
    })

    // An opening balance is an entry on the customer's statement, not a bare number
    if (openingBalance !== 0) {
      await recordContactTransaction(tenantId, { contactId: created.id, type: "OPENING_BALANCE", amount: openingBalance, description: "Opening balance" })
    }

    revalidatePath("/crm/contacts")
    return { error: null, id: created.id }
  } catch (err) {
    console.error("createContact failed:", err)
    return { error: errorMessage(err) || "Failed to create contact" }
  }
}

export async function updateContact(
  id: string,
  formData: Partial<Omit<Contact, "id" | "created_at" | "tenant_id">>
): Promise<{ error: string | null }> {
  try {
    const tenantId = await getTenantWriterId(MODULE)
    const inputProblem = contactInputProblem(formData)
    if (inputProblem) return { error: inputProblem }

    let displayName = formData.display_name?.trim()
    if (displayName === "") {
      if (formData.company_name) {
        displayName = formData.company_name.trim()
      } else if (formData.first_name || formData.last_name) {
        displayName = `${formData.first_name || ""} ${formData.last_name || ""}`.trim()
      }
    }

    // The balance belongs to the ledger (invoices, payments, credit notes): the form never writes it.
    // The credit limit changes only for people with full Finance access.
    const mayControlCredit = await hasModuleAccess("finance", "FULL")

    await prisma.contact.update({
      where: {
        id,
        tenantId,
      },
      data: {
        ...(displayName ? { displayName } : {}),
        ...(formData.type ? { type: formData.type } : {}),
        firstName: formData.first_name,
        lastName: formData.last_name,
        companyName: formData.company_name,
        email: formData.email,
        phone: normalizePhone(formData.phone),
        mobile: normalizePhone(formData.mobile),
        website: formData.website,
        customerGroup: formData.customer_group,
        // Blank = back to the business default; left out = unchanged
        paymentTerms: formData.payment_terms === undefined ? undefined : parseDefaultTerms(formData.payment_terms),
        // A blank country or currency on the form leaves the saved one as it is
        countryCode: formData.country_code || undefined,
        currencyCode: formData.currency_code || undefined,
        gstin: formData.gstin,
        pan: formData.pan,
        cin: formData.cin,
        tan: formData.tan,
        msmeUdyam: formData.msme_udyam,
        trn: formData.trn,
        tradeLicense: formData.trade_license,
        vatNumberKsa: formData.vat_number_ksa,
        crNumber: formData.cr_number,
        ein: formData.ein,
        taxNumber: taxNumberOf(formData),
        isTaxExempt: formData.is_tax_exempt !== undefined ? Boolean(formData.is_tax_exempt) : undefined,
        taxExemptionReason: formData.tax_exemption_reason,
        taxExemptionCertificate: formData.tax_exemption_certificate,
        creditLimit: mayControlCredit ? formData.credit_limit : undefined,
        billingAddress: formData.billing_address as Prisma.InputJsonObject | undefined,
        shippingAddress: formData.shipping_address as Prisma.InputJsonObject | undefined,
        notes: formData.notes,
        isActive: formData.is_active,
      },
    })

    revalidatePath("/crm/contacts")
    return { error: null }
  } catch (err) {
    console.error("updateContact failed:", err)
    return { error: errorMessage(err) || "Failed to update contact" }
  }
}

export async function deleteContact(id: string): Promise<{ error: string | null }> {
  try {
    const tenantId = await getTenantManagerId(MODULE)

    // Customers/suppliers with business records can't be deleted (the records keep them)
    const [invoices, bills, payments] = await Promise.all([
      prisma.invoice.count({ where: { tenantId, contactId: id } }),
      prisma.bill.count({ where: { tenantId, contactId: id } }),
      prisma.payment.count({ where: { tenantId, contactId: id } }),
    ])
    if (invoices + bills + payments > 0) {
      const what = [invoices && `${invoices} invoice(s)`, bills && `${bills} bill(s)`, payments && `${payments} payment(s)`].filter(Boolean).join(", ")
      return { error: `This contact has ${what}, so it can't be deleted. Mark it inactive instead.` }
    }

    await prisma.contact.delete({
      where: {
        id,
        tenantId,
      },
    })

    revalidatePath("/crm/contacts")
    return { error: null }
  } catch (err) {
    console.error("deleteContact failed:", err)
    if ((err as { code?: unknown }).code === "P2003") return { error: "This contact is still used by other records (deals, quotes, orders…), so it can't be deleted. Mark it inactive instead." }
    return { error: errorMessage(err) || "Failed to delete contact" }
  }
}

export async function exportContacts(limit: number = 1000): Promise<Contact[]> {
  const result = await getContacts(1, limit)
  return result.data
}

export async function importContacts(
  contacts: Record<string, unknown>[]
): Promise<{ error: string | null; count: number; skipped?: number }> {
  try {
    const tenantId = await getTenantWriterId(MODULE)
    if (!Array.isArray(contacts) || contacts.length === 0) return { error: "The file has no contacts", count: 0 }
    if (contacts.length > 5000) return { error: "Import up to 5,000 contacts at a time", count: 0 }
    const tenant = await getTenantDefaults(tenantId)

    // Skip people already in the CRM (same email) and repeats within the file
    const existing = new Set(
      (await prisma.contact.findMany({ where: { tenantId, email: { not: null } }, select: { email: true } }))
        .map((c: { email: string | null }) => (c.email || "").toLowerCase())
    )
    const rows: { data: Record<string, unknown>; balance: number }[] = []
    let skipped = 0
    for (const [i, c] of contacts.entries()) {
      const email = String(c.email || "").trim().toLowerCase() || null
      if (email && existing.has(email)) { skipped++; continue }
      if (email) existing.add(email)
      const type = String(c.type || "INDIVIDUAL").toUpperCase()
      if (type !== "INDIVIDUAL" && type !== "COMPANY") return { error: `Row ${i + 1}: type must be INDIVIDUAL or COMPANY`, count: 0 }
      const balance = Number(c.balance || 0)
      if (!Number.isFinite(balance)) return { error: `Row ${i + 1}: balance isn't a number`, count: 0 }
      // A contact is known by its name, or failing that its email; never by a made-up name
      const displayName = String(c.display_name || c.displayName || c.name || email || "").trim()
      if (!displayName) return { error: `Row ${i + 1}: add a name or an email`, count: 0 }
      rows.push({
        balance,
        data: {
          tenantId,
          displayName,
          type,
          email,
          phone: c.phone ? String(c.phone) : null,
          customerGroup: c.customer_group || "retail",
          countryCode: String(c.country_code || tenant.countryCode).toUpperCase(),
          currencyCode: String(c.currency_code || tenant.currencyCode).toUpperCase(),
          isActive: c.is_active === undefined || c.is_active === "" ? true : c.is_active === true || c.is_active === "true",
        },
      })
    }

    const limit = await planLimitError(tenantId, "contacts", { adding: rows.length })
    if (limit) return { error: limit, count: 0 }

    const created = await prisma.$transaction(rows.map((r) => prisma.contact.create({ data: r.data as never, select: { id: true } })))
    // An imported balance becomes an opening entry on the customer's statement (not a bare number)
    for (const [i, r] of rows.entries()) {
      if (r.balance !== 0) {
        await recordContactTransaction(tenantId, { contactId: created[i].id, type: "OPENING_BALANCE", amount: r.balance, description: "Opening balance (import)" })
      }
    }

    revalidatePath("/crm/contacts")
    return { error: null, count: created.length, skipped }
  } catch (err) {
    console.error("importContacts error:", err)
    return { error: errorMessage(err) || "Failed to import contacts", count: 0 }
  }
}
