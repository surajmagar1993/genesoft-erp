import { getLeaveYearSetting } from "@/app/actions/hr/leave-balances"
import { canManageHR } from "../leave-types/can-manage"
import { LeaveYearForm } from "./leave-year-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Leave Year | Genesoft ERP" }

export default async function LeaveYearPage() {
    const [setting, canEdit] = await Promise.all([getLeaveYearSetting(), canManageHR()])
    return <LeaveYearForm {...setting} canEdit={canEdit} />
}
