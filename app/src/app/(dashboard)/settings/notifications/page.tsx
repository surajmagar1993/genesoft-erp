import { redirect } from "next/navigation"

export const metadata = { title: "Notifications | Genesoft ERP" }

export const dynamic = "force-dynamic"

export default function NotificationsSettingsPage() {
    redirect("/settings")
}
