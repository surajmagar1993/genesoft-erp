import { redirect } from "next/navigation"

export const metadata = { title: "Super Admin | Super Admin" }

export const dynamic = "force-dynamic"

export default function AdminIndexPage() {
    redirect("/admin/dashboard")
}
