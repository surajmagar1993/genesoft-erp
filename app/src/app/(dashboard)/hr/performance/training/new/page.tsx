import { canManageHR } from "../../../settings/leave-types/can-manage"
import { ProgramForm } from "../program-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "New Training Programme | Genesoft ERP" }

export default async function NewProgramPage() {
    return <ProgramForm program={null} canEdit={await canManageHR()} />
}
