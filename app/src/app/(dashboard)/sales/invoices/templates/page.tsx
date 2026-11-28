import React from "react"
import { getTenantId, getTenantRole } from "@/lib/get-tenant-id"
import { isAdminRole } from "@/lib/access"
import { parseInvoiceDesign } from "@/lib/invoice-design"
import { prisma } from "@/lib/prisma"
import { InvoiceTemplateId } from "@/app/actions/sales/invoices"
import { TemplatesClient } from "./templates-client"

export const dynamic = "force-dynamic"

export default async function InvoiceTemplatesPage() {
    const tenantId = await getTenantId("sales")
    const role = await getTenantRole()
    const tenant = await prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { settings: true, name: true }
    })

    const tenantSettings = (tenant?.settings as Record<string, unknown>) || {}
    const defaultTemplate: InvoiceTemplateId = (tenantSettings.invoice_template as InvoiceTemplateId) || "MODERN"

    return (
        <TemplatesClient
            defaultTemplate={defaultTemplate}
            initialDesign={parseInvoiceDesign(tenantSettings.invoice_design)}
            canEdit={isAdminRole(role)}
            tenantName={tenant?.name || "Company"}
        />
    )
}
