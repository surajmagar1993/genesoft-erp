import { notFound } from "next/navigation"
import { getShift } from "@/app/actions/hr/shifts"
import { canManageHR } from "../../leave-types/can-manage"
import { ShiftForm } from "../shift-form"
import { AssignShift } from "./assign-shift"

export const dynamic = "force-dynamic"
export const metadata = { title: "Shift | Genesoft ERP" }

export default async function ShiftPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const [data, canEdit] = await Promise.all([getShift(id), canManageHR()])
    if (!data) notFound()
    const edit = canEdit && data.enabled
    return (
        <div className="space-y-6">
            <ShiftForm shift={data.shift} canEdit={edit} />
            {data.shift.isActive && (
                <div className="mx-auto max-w-2xl">
                    <AssignShift shiftId={data.shift.id} today={data.today} employees={data.employees} canEdit={edit} />
                </div>
            )}
        </div>
    )
}
