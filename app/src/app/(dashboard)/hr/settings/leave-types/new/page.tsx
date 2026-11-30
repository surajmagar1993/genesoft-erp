import { getLeaveTypes } from "@/app/actions/hr/leave-types"
import { LeaveTypeForm } from "../leave-type-form"
import { canManageHR } from "../can-manage"

export const dynamic = "force-dynamic"
export const metadata = { title: "New Leave Type | Genesoft ERP" }

export default async function NewLeaveTypePage() {
    const [{ policies }, canEdit] = await Promise.all([getLeaveTypes(), canManageHR()])
    return <LeaveTypeForm type={null} policies={policies} canEdit={canEdit} />
}
