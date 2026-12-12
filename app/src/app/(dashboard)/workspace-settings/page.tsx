import { redirect } from "next/navigation"

export const metadata = { title: "Workspace settings | Genesoft ERP" }

export const dynamic = "force-dynamic"

export default function WorkspaceSettingsIndexPage() {
    redirect("/workspace-settings/support")
}
