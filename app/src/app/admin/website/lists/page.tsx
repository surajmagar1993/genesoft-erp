import { redirect } from "next/navigation"

export const metadata = { title: "Website lists | Super Admin" }

export default function ListsIndex() {
    redirect("/admin/website/lists/portfolio")
}
