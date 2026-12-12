import React from "react"
import { getTenantId, getTenantRole } from "@/lib/get-tenant-id"
import { isAdminRole } from "@/lib/access"
import { parseInvoiceDesign } from "@/lib/invoice-design"
import { prisma } from "@/lib/prisma"
import { getTenantTaxContext } from "@/lib/tenant-tax"
import { isOwnStorageUrl } from "@/lib/storage"
import type { TenantDB } from "@/app/actions/sales/invoices"
import { InvoiceTemplateId } from "@/app/actions/sales/invoices"
import { TemplatesClient } from "./templates-client"

export const metadata = { title: "Invoice templates | Genesoft ERP" }

export const dynamic = "force-dynamic"

export default async function InvoiceTemplatesPage() {
    const tenantId = await getTenantId("sales")
    const role = await getTenantRole()
    const [tenant, tax] = await Promise.all([
        prisma.tenant.findUnique({
            where: { id: tenantId },
            select: { id: true, settings: true, name: true, logoUrl: true, address: true, phone: true, email: true, website: true, domain: true, fiscalYearStart: true }
        }),
        getTenantTaxContext(tenantId),
    ])

    const tenantSettings = (tenant?.settings as Record<string, unknown>) || {}
    const defaultTemplate: InvoiceTemplateId = (tenantSettings.invoice_template as InvoiceTemplateId) || "CLASSIC"

    // The preview shows the business's own details; settings reach the browser only as bank details
    const previewTenant: TenantDB = {
        id: tenantId,
        name: tenant?.name || "",
        subdomain: tenant?.domain ?? null,
        logo_url: tenant?.logoUrl && isOwnStorageUrl(tenant.logoUrl, "tenant-logos") ? tenant.logoUrl : null,
        address: (tenant?.address ?? null) as TenantDB["address"],
        phone: tenant?.phone ?? null,
        email: tenant?.email ?? null,
        website: tenant?.website ?? null,
        fiscal_year_start: tenant?.fiscalYearStart || 4,
        settings: { bank_details: tenantSettings.bank_details ?? null, legal_ids: tenantSettings.legal_ids ?? null },
    }

    return (
        <TemplatesClient
            business={{ tenant: previewTenant, taxId: tax.supplierTaxId, state: tax.supplierState }}
            regime={{
                mode: tax.regime.mode,
                taxLabel: tax.regime.taxLabel,
                taxIdLabel: tax.regime.taxIdLabel,
                currency: tax.currency,
                locale: tax.regime.locale,
                invoiceTitle: tax.regime.invoiceTitle,
                defaultRate: tax.regime.defaultRate,
                countryCode: tax.regime.countryCode,
            }}
            defaultTemplate={defaultTemplate}
            initialDesign={parseInvoiceDesign(tenantSettings.invoice_design)}
            canEdit={isAdminRole(role)}
        />
    )
}
