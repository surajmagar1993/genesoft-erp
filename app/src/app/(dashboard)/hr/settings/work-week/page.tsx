import { getWorkWeek } from "@/app/actions/hr/holidays"
import { canManageHR } from "../leave-types/can-manage"
import { WorkWeekForm } from "./work-week-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Work Week | Genesoft ERP" }

export default async function WorkWeekPage() {
    const [data, canEdit] = await Promise.all([getWorkWeek(), canManageHR()])
    return <WorkWeekForm {...data} canEdit={canEdit} />
}
