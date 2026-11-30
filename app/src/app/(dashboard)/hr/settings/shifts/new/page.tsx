import { getShifts } from "@/app/actions/hr/shifts"
import { canManageHR } from "../../leave-types/can-manage"
import { ShiftForm } from "../shift-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "New Shift | Genesoft ERP" }

export default async function NewShiftPage() {
    const [{ enabled }, canEdit] = await Promise.all([getShifts(), canManageHR()])
    return <ShiftForm shift={null} canEdit={canEdit && enabled} />
}
