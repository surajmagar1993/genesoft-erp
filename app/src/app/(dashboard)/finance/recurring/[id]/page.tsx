import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getTenantId } from "@/lib/get-tenant-id"
import { recurringPurchaseLookups } from "@/app/actions/finance/recurring-purchases"
import { isUuid } from "@/lib/utils"
import { ScheduleForm, type ScheduleFormValue } from "../schedule-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Recurring bill or expense | Genesoft ERP" }

/** New (/new) or existing schedule */
export default async function SchedulePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const lookups = await recurringPurchaseLookups()
    // Viewing the list needs Finance VIEW; opening a schedule is for changing it (Finance EDIT)
    if (!lookups.success) return <p className="mx-auto max-w-xl rounded-lg border bg-card p-6 text-sm">{lookups.error} Changing a schedule needs Edit access to Finance; the list shows each one.</p>
    let value: ScheduleFormValue | null = null
    if (id !== "new") {
        if (!isUuid(id)) notFound()
        const s = await prisma.recurringPurchase.findFirst({ where: { id, tenantId: await getTenantId("finance") } })
        if (!s) notFound()
        value = {
            id: s.id, kind: s.kind as "BILL" | "EXPENSE", name: s.name, frequency: s.frequency, firstRunDate: s.nextRunDate.toISOString().slice(0, 10), endDate: s.endDate?.toISOString().slice(0, 10) ?? "",
            contactId: s.contactId ?? "", lines: (Array.isArray(s.lines) ? s.lines : []) as never, dueDays: s.dueDays, title: s.title ?? "", category: s.category ?? "", accountId: s.accountId ?? "",
            paymentAccountId: s.paymentAccountId ?? "", amount: s.amount ? String(s.amount) : "", taxAmount: s.taxAmount ? String(s.taxAmount) : "", notes: s.notes ?? "", status: s.status,
        }
    }
    return <ScheduleForm lookups={lookups.data} value={value} />
}
