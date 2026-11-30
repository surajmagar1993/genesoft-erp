import { notFound } from "next/navigation"
import { getLeaveType } from "@/app/actions/hr/leave-types"
import { LeaveTypeForm } from "../leave-type-form"
import { canManageHR } from "../can-manage"

export const dynamic = "force-dynamic"
export const metadata = { title: "Leave Type | Genesoft ERP" }

export default async function LeaveTypePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const [{ type, policies }, canEdit] = await Promise.all([getLeaveType(id), canManageHR()])
    if (!type) notFound()
    return <LeaveTypeForm type={type} policies={policies} canEdit={canEdit} />
}
